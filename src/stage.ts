import './ui.css';
import { api, FromStage, HandMessage, Hint, ToStage } from './api';
import { Interaction, Target } from './interact';
import { EdgeTurn, PER_PAGE, layout, pages } from './layout';
import { nearness } from './gesture';
import { BURST, Looks, Placed, Scene, createScene } from './scene';
import { createSimpleScene } from './scene2d';
import { FACE, letter, study } from './tile';
import { audio, grabSound, launchSound, retractSound, selectSound, shootSound, unlock } from './sound';
import { Web } from './web';

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const tell = (m: FromStage) => api.stage(m);
const dim = $<HTMLElement>('#dim'), hands = $<HTMLCanvasElement>('#hands'), g = hands.getContext('2d')!;

const init = await api.stageState();
audio.volume = init.volume; audio.muted = init.muted;
document.body.classList.toggle('solid', init.simple);

const web = new Web(), interaction = new Interaction(), edge = new EdgeTurn(), total = pages(init.apps.length);
let page = 0, placed: Placed[] = [], targets: Target[] = [], origin = { x: 0.5, y: 0.5 };
let goal: HandMessage = null, shown: NonNullable<HandMessage> | null = null, handAt = -Infinity, wentAt = 0;
let mouse: { x: number; y: number; at: number } | null = null, picked = -1;
let launching: string | null = null, burstAt = -Infinity, closing = false, finished = false, beatAt = 0, said = '', quietUntil = 0;

const looks: Looks = new Map();
await Promise.all([
  document.fonts.load(`500 18px ${FACE}`), document.fonts.load(`600 18px ${FACE}`),
  ...init.apps.map(async a => {
    if (!a.icon) return void looks.set(a.id, letter(a.name));
    const image = new Image(); image.src = a.icon;
    await image.decode().then(() => looks.set(a.id, study(image)), () => looks.set(a.id, letter(a.name)));
  }),
]);

// ---- 3D when the PC can, simple when it can't ----
let scene: Scene, simple = false;
const showPage = () => scene.setApps(layout(init.apps.slice(page * PER_PAGE, (page + 1) * PER_PAGE)));
function useSimple(why: string, slow = false) {
  simple = true;
  tell({ type: slow ? 'slow' : 'note', text: `flat drawing: ${why}` });
  const old = $<HTMLCanvasElement>('#web'), fresh = document.createElement('canvas');
  fresh.id = 'web'; old.replaceWith(fresh); // a canvas can't change from 3D to 2D
  scene = createSimpleScene(fresh, looks);
  showPage();
}
if (init.simple || init.flat) useSimple(init.simple ? 'chosen' : '3D was slow before');
else {
  try {
    const canvas = $<HTMLCanvasElement>('#web');
    canvas.addEventListener('webglcontextlost', () => { if (!finished) useSimple('3D was lost'); }, { once: true });
    scene = createScene(canvas, looks);
    showPage();
    await scene.ready;
    // Draw one open web out of sight, so the first visible frame doesn't stutter.
    const rehearsal = new Web(), now = performance.now();
    rehearsal.toggle({ x: 0.5, y: 0.5 }, now - 5000);
    const relaxed = Array.from({ length: 63 }, (_, i) => Math.sin(i * 1.7) * 0.05);
    for (const side of ['Left', 'Right'] as const) scene.frame(rehearsal, now, { x: 9, y: 9, hover: null, grabbed: null }, { joints: relaxed, side, near: 1 });
    scene.frame(new Web(), now + 1, null, null);
  } catch (e) { useSimple((e as Error).message); }
}

function hint(h: Hint) {
  const key = `${h.kind}|${h.name ?? ''}`;
  if (key !== said && performance.now() > quietUntil) { said = key; tell({ type: 'hint', ...h }); }
}
const nameOf = (id: string) => init.apps.find(a => a.id === id)?.name ?? '';

function launch(id: string) {
  if (launching || closing) return;
  const now = performance.now();
  launching = id; burstAt = now;
  scene.burst(id, now); launchSound();
  tell({ type: 'launch', id });
}
function dismiss() { if (!closing) tell({ type: 'dismiss' }); }
function turn(by: number) {
  if (total < 2 || launching) return;
  page = (page + by + total) % total; picked = -1;
  interaction.reset(); showPage(); selectSound();
}

function onHand(hand: HandMessage) {
  const now = performance.now();
  if (closing || launching || !web.open) { goal = hand; return; }
  const before = { hover: interaction.hover, grabbed: interaction.grabbed };
  const id = interaction.update(hand && { x: hand.x * innerWidth, y: hand.y * innerHeight, fist: hand.fist, size: hand.size }, targets, now, innerHeight * 0.12);
  if (hand) {
    if (!shown) shown = { ...hand, joints: [...hand.joints] };
    goal = hand; handAt = now;
    if (mouse && now - mouse.at > 700) { mouse = null; picked = -1; document.body.classList.remove('mouse'); }
  } else if (now - handAt > 300) goal = shown = null;
  if (interaction.grabbed && !before.grabbed) grabSound();
  else if (interaction.hover && interaction.hover !== before.hover) selectSound();
  if (id) return launch(id);

  if (!init.apps.length) hint({ kind: 'empty' });
  else if (interaction.grabbed) hint({ kind: 'pull', name: nameOf(interaction.grabbed) });
  else if (interaction.hover) hint({ kind: 'grab', name: nameOf(interaction.hover) });
  else if (hand || now - handAt < 1200) hint({ kind: 'aim' });
  else if (now - Math.max(handAt, wentAt, mouse?.at ?? 0) > 1200) hint({ kind: 'lost' });
  const by = edge.update(!hand || interaction.grabbed || hand.fist ? null : hand.x, now);
  if (by) turn(by);
  if (now - Math.max(handAt, wentAt, mouse?.at ?? 0) > 10000) dismiss(); // nobody is there
}

// ---- Mouse and keyboard work too ----
const under = (x: number, y: number) => targets.find(t => Math.hypot(t.x - x, t.y - y) < t.radius * 0.9)?.name ?? null;
addEventListener('pointermove', e => {
  if (!mouse && Math.hypot(e.movementX, e.movementY) < 3) return; // a nudged desk is not a mouse user
  mouse = { x: e.clientX, y: e.clientY, at: performance.now() };
  document.body.classList.add('mouse');
});
addEventListener('pointerdown', e => { const id = under(e.clientX, e.clientY); if (id) launch(id); else dismiss(); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (e.key === 'Escape') return dismiss();
  if (!web.open || launching || !targets.length) return;
  if (e.key === 'PageDown') return turn(1);
  if (e.key === 'PageUp') return turn(-1);
  const step = ({ ArrowRight: 1, ArrowDown: 1, Tab: e.shiftKey ? -1 : 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
  if (step) { e.preventDefault(); picked = picked < 0 ? (step > 0 ? 0 : targets.length - 1) : (picked + step + targets.length) % targets.length; selectSound(); }
  if ((e.key === 'Enter' || e.key === ' ') && targets[picked]) launch(targets[picked].name);
});

// ---- Drawing ----
let seen = 0, since = 0, drawnAt = 0, judged = false;
function render() {
  if (finished) return;
  requestAnimationFrame(render);
  // Fast screens get every second frame: the rest is better spent on reading the hand.
  if (performance.now() - drawnAt < 11.5) return;
  const now = drawnAt = performance.now(), w = innerWidth, h = innerHeight, dpr = devicePixelRatio;
  if (now - beatAt > 400) { beatAt = now; tell({ type: 'beat' }); }
  // A PC that can't keep up gets the flat drawing. The first moments are always rough, so skip them.
  if (++seen === 6) since = now;
  if (!simple && !judged && seen > 10 && now - since > 700) {
    judged = true;
    const each = (now - since) / (seen - 6);
    if (each > 50) useSimple(`3D took ${Math.round(each)} ms a frame`, true);
  }

  if (shown && goal) {
    const k = 0.42;
    shown.x += (goal.x - shown.x) * k; shown.y += (goal.y - shown.y) * k; shown.fist = goal.fist; shown.side = goal.side;
    shown.far += (goal.far - shown.far) * 0.14; // the distance settles more slowly, so the glove grows and shrinks gently
    goal.joints.forEach((v, i) => { shown!.joints[i] += (v - shown!.joints[i]) * k; });
  }
  const amount = web.amount(now);
  dim.style.opacity = String(amount);
  const ui = mouse ? { hover: under(mouse.x, mouse.y), grabbed: null, x: mouse.x, y: mouse.y }
    : picked >= 0 && targets[picked] ? { hover: targets[picked].name, grabbed: null, x: targets[picked].x, y: targets[picked].y }
    : shown ? { hover: interaction.hover, grabbed: interaction.grabbed, x: shown.x * w, y: shown.y * h } : null;
  placed = scene.frame(web, now, ui, shown && !mouse && picked < 0 ? { joints: shown.joints, side: shown.side, near: nearness(shown.far) } : null);
  targets = amount >= 1 && web.open ? placed.map(p => ({ name: p.id, x: p.x, y: p.y, radius: p.size * 0.8 })) : [];

  if (hands.width !== Math.round(w * dpr) || hands.height !== Math.round(h * dpr)) { hands.width = Math.round(w * dpr); hands.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 9 * dpr;
  const text = Math.max(14, Math.min(w, h) * 0.0172);
  for (const p of placed) if (p.seen > 0.01) {
    g.globalAlpha = p.seen * Math.min(1, 0.8 + p.lift * 0.2);
    g.font = `${500 + Math.round(Math.max(0, Math.min(1, p.lift)) * 100)} ${text}px ${FACE}`;
    g.fillText(p.name.length > 24 ? `${p.name.slice(0, 23).trimEnd()}…` : p.name, p.x, p.y + p.size * (0.555 + p.lift * 0.09) + text * 1.35);
  }
  if (amount > 0.9 && total > 1) {
    g.globalAlpha = 0.75; g.font = `500 ${text}px ${FACE}`;
    g.fillText(`Page ${page + 1} of ${total}. Hold your hand at the edge for more`, w / 2, 34);
  }
  g.globalAlpha = 1; g.shadowBlur = 0;
  if (closing && amount <= 0 && now - burstAt > BURST) { finished = true; tell({ type: 'closed' }); }
}

const act: { [K in ToStage['type']]: (m: Extract<ToStage, { type: K }>) => void } = {
  go: m => {
    unlock();
    origin = m.origin; wentAt = handAt = performance.now();
    web.toggle(origin, wentAt); shootSound();
    render();
  },
  hand: m => onHand(m.hand),
  refused: () => { launching = null; burstAt = -Infinity; said = ''; quietUntil = performance.now() + 3000; scene.burst(null, 0); },
  close: m => {
    if (closing) return;
    closing = true;
    if (seen > 20) tell({ type: 'note', text: `${simple ? 'flat' : '3D'} drawing at ${(seen / (performance.now() - wentAt) * 1000).toFixed(0)} frames a second` });
    if (!m.launched) burstAt = -Infinity;
    if (web.open) { web.toggle(origin, performance.now()); retractSound(); }
  },
};
api.onDo<ToStage>(m => (act[m.type] as (m: ToStage) => void)(m));
tell({ type: 'ready' });
