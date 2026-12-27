import './ui.css';
import { api, Config, FromLens, ToLens } from './api';
import { explain, isBlocked } from './camera';
import { DEFAULT_BOX, P, Trigger, advice, boxFrom, detectPose, distance, features, smooth, toScreen, usableRecording } from './gesture';
import { GloveView, upright, vectors } from './glove3d';
import { isFist } from './interact';
import { POSES } from './poses';
import { audio, missedSound, rest, unlock, watchingSound } from './sound';
import { Seen, Tracker } from './tracker';

type XY = { x: number; y: number };
type Mode = 'idle' | 'look' | 'web' | 'train' | 'over';
const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const video = $<HTMLVideoElement>('video'), canvas = $<HTMLCanvasElement>('canvas'), g = canvas.getContext('2d')!;
const card = $<HTMLElement>('#card'), fix = $<HTMLButtonElement>('#fix'), again = $<HTMLButtonElement>('#again'), done = $<HTMLButtonElement>('#done'), icon = $<HTMLImageElement>('#icon');
const tell = (m: FromLens) => api.lens(m);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const { classList: body } = document.body;
const glove = new GloveView(), example = upright(vectors(POSES.shoot), 0.12, -0.3, 0.06);
glove.ready.catch(e => tell({ type: 'note', text: `the glove did not load: ${explain(e)}` }));

const between = (p: P[], i: number[]) => ({ x: i.reduce((t, k) => t + p[k].x, 0) / i.length, y: i.reduce((t, k) => t + p[k].y, 0) / i.length });
/** The point that follows the hand about: the middle of the triangle between the wrist and the outer knuckles. */
const palmCentre = (p: P[]) => between(p, [0, 5, 17]);

let config: Config = (await api.state()).config;
const tracker = new Tracker(video);
let mode: Mode = 'idle', turn = 0;
let trigger = new Trigger(), raw: XY | null = null, point: XY | null = null, lastSeen = 0, sawHand = false, frames = 0;
let began = 0, until = 0, latest = 0, black = false, copying = false;
let far = 0; // cm from the camera, smoothed
let onHand: ((seen: Seen | undefined, now: number) => void) | null = null;

function show(title: string, sub = '') {
  if ($('#title').textContent !== title) $('#title').textContent = title;
  if ($('#sub').textContent !== sub) $('#sub').textContent = sub;
}
function reset() {
  turn++; tracker.stop(); onHand = null;
  raw = point = null; sawHand = black = false; frames = far = 0;
  body.remove('timed', 'shut');
  card.style.setProperty('--hold', '0');
  fix.hidden = icon.hidden = again.hidden = true; $('#far').textContent = '';
  g.clearRect(0, 0, canvas.width, canvas.height);
}

const isDark = () => tracker.light < 36;

/** The hand to follow: the one making the pose, otherwise the one followed so far. */
function choose(hands: Seen[]) {
  if (hands.length < 2) return hands[0];
  if (mode !== 'web') {
    const posing = hands.find(h => detectPose(h.world, config.taught));
    if (posing) return posing;
  }
  if (!raw) return hands[0];
  const far = (h: Seen) => { const c = palmCentre(h.image); return Math.hypot(1 - c.x - raw!.x, c.y - raw!.y); };
  return far(hands[0]) <= far(hands[1]) ? hands[0] : hands[1];
}

const pixels = (p: P[]) => p.map(q => ({ x: q.x * video.videoWidth, y: q.y * video.videoHeight, z: q.z * video.videoWidth }));
/** The camera picture with the glove fitted over the real hand, both from the same moment. The page mirrors it. */
function paint(seen: Seen | undefined) {
  const w = canvas.width = Math.round(canvas.clientWidth * devicePixelRatio), h = canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
  g.fillStyle = '#15171d'; g.fillRect(0, 0, w, h);
  if (video.videoWidth && video.srcObject) {
    const k = Math.max(w / video.videoWidth, h / video.videoHeight), dx = (w - video.videoWidth * k) / 2, dy = (h - video.videoHeight * k) / 2;
    g.filter = `saturate(.72) contrast(1.06) brightness(${Math.min(3, Math.max(0.9, 92 / Math.max(tracker.light, 1))).toFixed(2)})`;
    g.drawImage(video, dx, dy, video.videoWidth * k, video.videoHeight * k);
    g.filter = 'none';
    if (seen) {
      const image = pixels(seen.image), wrist = image[0], knuckles = between(image, [5, 17]), reach = Math.hypot(...(['x', 'y', 'z'] as const).map(a => seen.world[9][a] - seen.world[0][a]));
      const metre = (100 * video.videoWidth * 0.86) / distance(image, seen.world, video.videoWidth); // how many pixels a metre covers at the hand
      const at = { x: wrist.x + (knuckles.x - wrist.x) * 0.62, y: wrist.y + (knuckles.y - wrist.y) * 0.62 };
      if (glove.draw(w, h, seen.world.map(p => vectors([p.x, p.y, p.z])[0]), seen.side, at.x * k + dx, at.y * k + dy, metre * reach * k * 1.05)) g.drawImage(glove.canvas, 0, 0);
      return;
    }
  }
  if (mode !== 'look' && !(mode === 'train' && copying)) return;
  if (glove.draw(w, h, example, 'Right', w * 0.5, h * 0.62, h * 0.25)) { g.globalAlpha = 0.5; g.drawImage(glove.canvas, 0, 0); g.globalAlpha = 1; } // nobody there yet: a hand to copy
}

function frame(hands: Seen[], now: number) {
  frames++; black = tracker.light < 6;
  const seen = choose(hands);
  paint(seen);
  if (seen) {
    const c = palmCentre(seen.image), next = { x: 1 - c.x, y: c.y };
    // Following one hand can land on somebody else's. If so, go back to watching both.
    if (mode === 'web' && raw && hands.length === 1 && Math.hypot(next.x - raw.x, next.y - raw.y) > 0.3 && now - lastSeen < 400) void tracker.follow(2);
    raw = next;
    point = smooth(point, toScreen(raw.x, raw.y, config.box ?? DEFAULT_BOX));
    lastSeen = now; sawHand = true;
    const cm = distance(pixels(seen.image), seen.world, video.videoWidth);
    far = far ? far + (cm - far) * 0.25 : cm;
  } else if (now - lastSeen > 250) { raw = point = null; far = 0; }
  $('#far').textContent = far ? `${Math.round(far)} cm` : '';
  if (onHand) return onHand(seen, now);

  const posing = !!seen && detectPose(seen.world, config.taught);
  const fired = trigger.update(posing, now);
  if (mode === 'look') {
    card.style.setProperty('--hold', String(trigger.progress));
    if (fired && point) return tell({ type: 'shot', origin: point });
    // Someone still working on the pose gets a little longer.
    if (now > until && (now > latest || now - lastSeen > 500) && trigger.progress === 0) { mode = 'over'; return tell({ type: 'missed', unclear: sawHand && !black }); }
    if (until < Infinity) card.style.setProperty('--left', String(Math.max(0, (until - now) / (until - began))));
    if (black) show('The picture is black', 'Open the camera shutter or turn on a light');
    else if (!seen) show('Show the web-shooter', isDark() ? "It's dark here. A lamp would help" : 'Thumb, index and little finger out');
    else show(posing ? 'Hold it' : advice(seen.world) ?? 'Hold it', posing ? '' : 'Then hold still');
  } else if (mode === 'web') {
    if (seen && point) {
      // Turned round to its owner's view, so on the screen it looks the way it does to them.
      tell({ type: 'hand', hand: { ...point, fist: isFist(seen.world), size: 1 / far, side: seen.side, far, joints: seen.world.flatMap(p => [-p.x, -p.y, p.z]) } });
    } else tell({ type: 'hand', hand: null });
    if (fired && point) tell({ type: 'shot', origin: point });
  }
}

function failed(e: unknown) {
  if ((e as Error).name === 'AbortError') return;
  mode = 'over'; tracker.stop(); body.remove('timed'); body.add('shut');
  show(explain(e), isBlocked(e) ? 'Allow it for desktop apps, then try again' : '');
  if (isBlocked(e)) { fix.textContent = 'Open camera settings'; fix.hidden = false; fix.onclick = () => tell({ type: 'privacy' }); }
  tell({ type: 'error', text: `${(e as Error).name}: ${(e as Error).message}` });
}

async function look(seconds: number) {
  reset();
  const mine = turn; mode = 'look';
  audio.volume = config.volume; audio.muted = config.muted; unlock();
  trigger = new Trigger(260);
  void tracker.follow(2);
  show('Opening the camera', 'Get your web-shooter ready');
  paint(undefined);
  const asked = performance.now();
  // Counting starts with the first picture, not with the key press.
  until = latest = began = Infinity;
  tracker.load().then(() => tell({ type: 'note', text: `hand tracking ready in ${Math.round(performance.now() - asked)} ms` }), () => {});
  try { await tracker.start(config.camera, frame, why => failed(new Error(why))); } catch (e) { if (mine === turn) failed(e); return; }
  if (mine !== turn) return;
  began = performance.now(); until = began + seconds * 1000; latest = until + 5000;
  tell({ type: 'live' }); tell({ type: 'note', text: `camera ready in ${Math.round(began - asked)} ms` });
  body.add('timed');
  watchingSound();
}

// ---- Teaching, in the larger window ----
async function train(kind: 'pose' | 'reach') {
  reset();
  const mine = turn; mode = 'train';
  const on = () => mine === turn;
  body.add('train'); done.textContent = 'Cancel';
  show('Opening the camera');
  try { await tracker.start(config.camera, frame, why => failed(new Error(why))); } catch (e) { if (on()) failed(e); return; }
  if (!on()) return;
  tell({ type: 'live' });
  copying = kind === 'pose';
  const result = await (kind === 'pose' ? teach(on) : reach(on));
  if (!on() || !result) return;
  tracker.stop(); body.add('shut'); mode = 'over'; onHand = null;
  g.clearRect(0, 0, canvas.width, canvas.height); card.style.setProperty('--hold', '0');
  if (result.patch) await api.save(result.patch);
  show(result.title, result.sub);
  again.hidden = !!result.patch; again.onclick = () => void train(kind);
  done.textContent = result.patch ? 'Done' : 'Close';
}
type Result = { title: string; sub: string; patch?: Partial<Config> } | null;

/** Waits for a visible hand, then counts only the time it stays visible. */
async function hold(on: () => boolean, seconds: number, title: string, sub: string, each: (s: Seen) => void) {
  let total = 0, before = 0, gone = performance.now();
  onHand = (seen, now) => {
    if (seen) { if (before) total += Math.min(now - before, 100); before = gone = now; each(seen); }
    else before = 0;
    card.style.setProperty('--hold', String(Math.min(1, total / (seconds * 1000))));
    show(title, seen ? sub : 'I need to see your hand in the picture');
  };
  while (on() && total < seconds * 1000 && performance.now() - gone < 20000) await wait(40);
  onHand = () => {};
  return on() && total >= seconds * 1000;
}
async function countdown(on: () => boolean, title: string, sub: string) {
  onHand = () => {};
  card.style.setProperty('--hold', '0');
  for (let n = 3; n > 0 && on(); n--) { show(`${title} ${n}`, sub); await wait(900); }
  return on();
}
async function teach(on: () => boolean): Promise<Result> {
  if (!await countdown(on, 'Make your web-shooter in', 'Thumb, index and little finger out, middle two folded')) return null;
  const samples: number[][] = [];
  const full = await hold(on, 4, 'Hold it and turn your hand a little', 'So it works from more than one angle', s => samples.push(features(s.world)));
  if (!on()) return null;
  if (!full) return { title: "I lost sight of your hand", sub: 'Keep it inside the picture, with some light on it.' };
  if (!usableRecording(samples)) return { title: "That didn't look like a web-shooter", sub: 'Keep your index and little fingers out, and fold the middle two.' };
  return { title: 'Learned your web-shooter', sub: 'WEBHEAD now recognises it the way you make it.', patch: { taught: samples } };
}
async function reach(on: () => boolean): Promise<Result> {
  const corners: XY[] = [];
  for (const name of ['top left', 'bottom right']) {
    if (!await countdown(on, `Move your open hand to the ${name} in`, 'As far as is comfortable, without leaving the picture')) return null;
    const seen: XY[] = [];
    if (!await hold(on, 1, `Hold it at the ${name}`, '', () => { if (raw) seen.push(raw); })) return on() ? { title: 'I lost sight of your hand', sub: 'Keep it inside the picture and try again.' } : null;
    corners.push({ x: seen.reduce((t, p) => t + p.x, 0) / seen.length, y: seen.reduce((t, p) => t + p.y, 0) / seen.length });
  }
  const box = boxFrom(corners[0], corners[1]);
  if (!box) return { title: 'Those two corners were too close', sub: 'Move your hand further between them.' };
  return { title: 'Reach saved', sub: 'That area now covers the whole screen.', patch: { box } };
}

const REASONS: Record<string, () => [string, string]> = {
  missed: () => [black ? 'The picture was black' : isDark() ? 'Too dark to see a hand' : 'No hand seen', 'Camera off'],
  unclear: () => ['That was not a web-shooter', 'Camera off'],
  failed: () => ['WEBHEAD had a problem', 'Press the key to try again'],
};
const act: { [K in ToLens['type']]: (m: Extract<ToLens, { type: K }>) => void } = {
  look: m => { body.remove('train', 'small'); void look(m.seconds); requestAnimationFrame(() => body.add('up')); },
  train: m => { body.remove('small'); void train(m.kind); requestAnimationFrame(() => body.add('up')); },
  web: () => { mode = 'web'; trigger = new Trigger(400, false); void tracker.follow(1); body.remove('timed'); body.add('small'); card.style.setProperty('--hold', '0'); show('Open your hand to aim', 'Esc or a click puts the web away'); },
  hint: m => {
    if (mode !== 'web') return;
    if (m.kind === 'aim') show('Open your hand to aim', 'Esc or a click puts the web away');
    if (m.kind === 'grab') show(`Make a fist to grab ${m.name}`, '');
    if (m.kind === 'pull') show('Now pull', `${m.name} opens when you do`);
    if (m.kind === 'lost') show('Raise your hand', 'I need to see it in the picture');
    if (m.kind === 'empty') show('No apps on your web yet', 'Add some in WEBHEAD setup');
    if (m.kind === 'refused') show(`${m.name} didn't open`, m.text);
  },
  off: () => {
    if (frames > 5) tell({ type: 'note', text: `${frames} pictures from "${tracker.label}" at ${(frames / (performance.now() - began) * 1000).toFixed(0)} a second, ${tracker.cost.toFixed(0)} ms to read each` });
    tracker.stop(); mode = 'over'; body.remove('timed'); body.add('shut'); $('#far').textContent = ''; card.style.setProperty('--hold', '0'); g.clearRect(0, 0, canvas.width, canvas.height);
  },
  say: m => {
    if (m.reason === 'launched') { show(`Opening ${m.name}`); body.remove('shut'); if (m.icon) { icon.src = m.icon; icon.hidden = false; } }
    const words = REASONS[m.reason]?.();
    if (words) show(...words);
    if (m.reason === 'missed' || m.reason === 'unclear') missedSound();
    if (m.reason === 'unclear') { fix.textContent = 'Teach it my hand'; fix.hidden = false; fix.onclick = () => tell({ type: 'teach' }); }
  },
  gone: () => {
    body.remove('up'); turn++; tracker.stop(); mode = 'idle';
    setTimeout(() => { // once it has slid away
      if (mode !== 'idle') return;
      reset(); show(''); body.remove('train', 'small'); rest();
      void tracker.follow(2);
    }, 230);
  },
};
api.onDo<ToLens>(m => (act[m.type] as (m: ToLens) => void)(m));
api.onConfig(c => { config = c; });
done.onclick = () => tell({ type: mode === 'over' && again.hidden ? 'trained' : 'cancel' });
addEventListener('keydown', e => { if (e.key === 'Escape') tell({ type: 'cancel' }); });

tell({ type: 'up' });
