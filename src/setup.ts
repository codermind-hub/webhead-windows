import './ui.css';
import { api, App, Config, Hearing } from './api';
import { GloveView, upright, vectors } from './glove3d';
import { PER_PAGE, layout, pages } from './layout';
import { POSES } from './poses';
import { drawWeb } from './scene2d';
import { HUB } from './silk';
import { flatTile, letter, study } from './tile';

const MAX = 24;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name = '', text = '') => Object.assign(document.createElement(tag), { className: name, textContent: text });
const state = await api.state();
let hearing: Hearing = state.hearing, config: Config = state.config, keyWorks = state.keyWorks, installed: App[] = [], page = 0, pressed = false, recording = false;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pretty = (key: string) => key.replace('Control', 'Ctrl').replaceAll('+', ' + ');

// ---- Icons ----
const icons = new Map<string, string | null>();
function icon(id: string) {
  const url = icons.get(id), el = url ? Object.assign(new Image(), { src: url, alt: '', draggable: false }) : make('span', 'blank');
  el.dataset.icon = id;
  return el;
}
/** Fetched in small batches, so the list fills in quickly. */
async function fetchIcons(ids: string[]) {
  const need = [...new Set(ids)].filter(id => !icons.has(id));
  for (let i = 0; i < need.length; i += 30) {
    const part = need.slice(i, i + 30), urls = await api.icons(part, 64);
    part.forEach((id, k) => {
      icons.set(id, urls[k]);
      if (urls[k]) document.querySelectorAll(`[data-icon="${CSS.escape(id)}"]`).forEach(el => el.replaceWith(icon(id)));
    });
  }
}

// ---- The web, as a small map of the real thing ----
/** The map's labels are large for its size, so its two rows sit further apart than on the screen. */
const down = (s: { hang: boolean; y: number }) => s.hang ? s.y - 0.035 : s.y + 0.075;
const faces = new Map<string, HTMLCanvasElement>();
/** The app's glass tile, exactly as it hangs in the web. */
function face(app: App) {
  if (!faces.has(app.id)) {
    const c = flatTile(letter(app.name)); faces.set(app.id, c);
    void api.icons([app.id], 256).then(async ([url]) => { if (!url) return; const i = Object.assign(new Image(), { src: url }); await i.decode(); c.getContext('2d')!.clearRect(0, 0, c.width, c.height); c.getContext('2d')!.drawImage(flatTile(study(i)), 0, 0); }).catch(() => {});
  }
  return faces.get(app.id)!;
}
const board = $('#board'), strands = $<HTMLCanvasElement>('#board canvas');
let opened = Infinity; // when the web on the map began to open
const growth = () => Math.min(1, Math.max(0, (performance.now() - opened) / 620));
const setApps = (apps: App[]) => api.save({ apps });
function move(from: number, to: number) {
  const apps = [...config.apps];
  if (to < 0 || to >= apps.length || from === to) return;
  [apps[from], apps[to]] = [apps[to], apps[from]];
  void setApps(apps);
}
function drawBoard() {
  const total = pages(config.apps.length);
  page = Math.min(page, total - 1);
  const slots = layout(config.apps.slice(page * PER_PAGE, (page + 1) * PER_PAGE)), first = page * PER_PAGE;
  const focused = (document.activeElement as HTMLElement | null)?.dataset.id;
  board.querySelectorAll('.tile').forEach(t => t.remove());
  slots.forEach((s, i) => {
    const tile = make('div', 'tile'), off = make('button', 'off', '×');
    tile.tabIndex = 0; tile.dataset.id = s.id; tile.setAttribute('role', 'group');
    tile.setAttribute('aria-label', `${s.name}. Arrow keys move it, Delete takes it off.`);
    tile.style.left = `${s.x * 100}%`; tile.style.top = `${down(s) * 100}%`;
    off.title = `Take ${s.name} off`; off.tabIndex = -1;
    const remove = () => void setApps(config.apps.filter(a => a.id !== s.id));
    off.onpointerdown = e => e.stopPropagation(); off.onclick = remove;
    tile.append(face(s), make('span', 'name', s.name), off);
    tile.onkeydown = e => {
      if (e.key === 'Delete' || e.key === 'Backspace') remove();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(first + i, first + i - 1);
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(first + i, first + i + 1);
    };
    tile.onpointerdown = e => {
      if (e.button) return;
      tile.setPointerCapture(e.pointerId); tile.classList.add('held');
      const r = board.getBoundingClientRect(), dx = e.clientX - r.left - tile.offsetLeft - 63, dy = e.clientY - r.top - tile.offsetTop - 31;
      let x = s.x, y = down(s);
      tile.onpointermove = m => { x = (m.clientX - r.left - dx) / r.width; y = (m.clientY - r.top - dy) / r.height; tile.style.left = `${x * 100}%`; tile.style.top = `${y * 100}%`; };
      tile.onpointerup = tile.onpointercancel = () => {
        tile.onpointermove = null; tile.classList.remove('held');
        const far = slots.map(q => Math.hypot((q.x - x) * 2, down(q) - y)), to = far.indexOf(Math.min(...far));
        if (to === i) drawBoard(); else move(first + i, first + to);
      };
    };
    board.append(tile);
    if (s.id === focused) tile.focus();
  });
  $('#empty').hidden = !!config.apps.length;
  $('#total').textContent = `${config.apps.length} of ${MAX} apps`;
  $('#pages').replaceChildren(...(total < 2 ? [] : Array.from({ length: total }, (_, i) => {
    const b = make('button', '', String(i + 1));
    b.setAttribute('aria-label', `Page ${i + 1}`); b.setAttribute('aria-current', String(i === page));
    b.onclick = () => { page = i; drawBoard(); paintBoard(); };
    return b;
  })));
}
function paintBoard() {
  const w = board.clientWidth, h = board.clientHeight, dpr = devicePixelRatio, g = strands.getContext('2d')!;
  strands.width = w * dpr; strands.height = h * dpr; g.scale(dpr, dpr);
  const grown = growth();
  g.globalAlpha = 0.72; drawWeb(g, grown, 0, w, h, 0.62); g.globalAlpha = 1;
  g.strokeStyle = 'rgba(235,241,255,.6)'; g.lineWidth = 1.1; g.beginPath();
  for (const s of layout(config.apps.slice(page * PER_PAGE, (page + 1) * PER_PAGE))) if (s.hang) { g.moveTo(s.x * w, 0); g.lineTo(s.x * w, Math.max(0, down(s) * h * grown - 28)); }
  g.stroke();
}

// ---- The list of installed apps ----
function drawList() {
  if (!installed.length) return;
  const words = $<HTMLInputElement>('#search').value.toLowerCase().trim(), list = $('#list'), top = list.scrollTop;
  const found = installed.filter(a => a.name.toLowerCase().includes(words));
  list.replaceChildren(...found.map(a => {
    const li = make('li'), label = make('label'), box = make('input'), on = config.apps.some(x => x.id === a.id);
    box.type = 'checkbox'; box.checked = on; box.disabled = !on && config.apps.length >= MAX;
    box.onchange = () => {
      if (box.checked) page = pages(config.apps.length + 1) - 1; // show where it lands
      void setApps(box.checked ? [...config.apps, a] : config.apps.filter(x => x.id !== a.id));
    };
    label.append(box, icon(a.id), make('span', '', a.name)); li.append(label);
    return li;
  }));
  if (!found.length) list.append(make('li', 'hint', 'Nothing by that name. Use “Add a game or file” to pick it yourself.'));
  list.scrollTop = top;
}

// ---- Drawings ----
const art = $<HTMLCanvasElement>('#art'), shooter = $<HTMLCanvasElement>('[data-pose=shoot]');
const gloves = new GloveView(['Right']);
async function paintGloves() {
  await gloves.ready;
  const how = { shoot: [0.1, 0.5, -1.36, 0.4, 0.5, 0.46], open: [-0.15, 2.75, 0.16, 0.52, 0.66, 0.4], fist: [-0.2, 2.8, 0.12, 0.52, 0.6, 0.5] } as const; // turned x, y and z; where; how large
  document.querySelectorAll<HTMLCanvasElement>('[data-pose]').forEach(c => {
    const name = c.dataset.pose as keyof typeof POSES, [x, y, z, across, down, palm] = how[name], w = c.width = c.clientWidth * devicePixelRatio, h = c.height = c.clientHeight * devicePixelRatio;
    if (gloves.draw(w, h, upright(vectors(POSES[name]), x, y, z), 'Right', w * across, h * down, h * palm)) c.getContext('2d')!.drawImage(gloves.canvas, 0, 0);
  });
}
/** One strand, from the first glove's wrist to the middle of the web. */
function paintStrand(reach: number) {
  const dpr = devicePixelRatio, g = art.getContext('2d')!;
  art.width = innerWidth * dpr; art.height = innerHeight * dpr; g.scale(dpr, dpr);
  const from = shooter.getBoundingClientRect(), to = board.getBoundingClientRect();
  if (from.top < 0 || reach <= 0) return;
  const a = { x: from.left + from.width * 0.3, y: from.top + from.height * 0.56 }, b = { x: to.left + to.width * HUB.x, y: to.top + to.height * HUB.y }, m = { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 16 };
  g.lineCap = 'round';
  for (const [colour, width] of [['rgba(190,208,255,.10)', 9], ['rgba(210,222,255,.2)', 4.5], ['#f4f7ff', 1.7]] as const) {
    g.strokeStyle = colour; g.lineWidth = width; g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40 * reach, u = 1 - t;
      g[i ? 'lineTo' : 'moveTo'](u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y);
    }
    g.stroke();
  }
}
/** The one flourish: the glove shoots, and the web opens where the strand lands. */
function intro() {
  const began = performance.now() + 250, fly = 240;
  if (calm) { opened = 0; paintStrand(1); return paintBoard(); }
  let landed = false;
  const step = () => {
    const now = performance.now(), t = (now - began) / fly;
    paintStrand(Math.min(1, Math.max(0, t)));
    if (t >= 1 && !landed) { landed = true; opened = now; }
    paintBoard();
    if (now < began + fly + 800) requestAnimationFrame(step);
  };
  step();
  setTimeout(() => { if (!landed) opened = 0; landed = true; paintStrand(1); paintBoard(); }, 1500); // if the window opened behind another
}

// ---- Words and settings ----
function drawState() {
  const el = $('#state'), key = pretty(config.key), cap = $('#key');
  cap.textContent = recording ? 'press a key' : key; cap.classList.toggle('waiting', recording);
  el.classList.toggle('bad', !keyWorks && !recording);
  el.textContent = recording ? 'Press the key you want. Esc keeps the old one.'
    : !keyWorks ? `Another app is using ${key}. Click the key above to pick a different one.`
    : pressed ? 'It works. You can close this window: WEBHEAD waits by the clock with the camera off.'
    : `The camera stays off until you ${config.listen ? 'call it' : `press ${key}`}. If ${key} opens something else on your laptop, hold Fn as well.`;
}
function drawHearing() {
  $<HTMLInputElement>('#listen').checked = config.listen;
  $('#hearing').textContent = !config.listen ? 'Keeps the microphone on. Nothing you say is recorded or leaves this PC.'
    : hearing.problem ? `${hearing.problem} I’ll keep trying.` : !hearing.ready ? 'Getting ready to listen.'
    : 'Listening. Say it on its own, not in the middle of a sentence. Nothing is recorded or leaves this PC.';
}
function draw() {
  drawBoard(); drawList(); drawState(); drawHearing(); paintBoard();
  $<HTMLInputElement>('#volume').value = String(config.muted ? 0 : config.volume);
  $<HTMLInputElement>('#simple').checked = config.simple;
  const seconds = $<HTMLSelectElement>('#seconds');
  if (![...seconds.options].some(o => o.value === String(config.seconds))) seconds.add(new Option(`${config.seconds} seconds`, String(config.seconds)));
  seconds.value = String(config.seconds);
  $<HTMLSelectElement>('#camera').value = config.camera;
}
async function listCameras() {
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  $('#camera').replaceChildren(new Option(cams.length ? 'Choose for me' : 'No camera found', ''), ...cams.map((c, i) => new Option(c.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Camera ${i + 1}`, c.deviceId)));
  $<HTMLSelectElement>('#camera').value = config.camera;
}

async function record(on: boolean) {
  recording = on;
  if (on) await api.recording(true); else keyWorks = await api.recording(false);
  drawState();
}
$('#key').onclick = () => void record(!recording);
$('#key').onblur = () => { if (recording) void record(false); };
addEventListener('keydown', async e => {
  if (!recording) return;
  e.preventDefault();
  if (e.key === 'Escape') return record(false);
  const main = /^F\d+$/.test(e.key) ? e.key : /^(Key|Digit)(.)$/.exec(e.code)?.[2];
  if (!main) return; // still only holding Ctrl, Alt or Shift
  const key = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', main].filter(Boolean).join('+');
  const r = await api.key(key);
  recording = false; pressed = false;
  keyWorks = (await api.state()).keyWorks;
  drawState();
  if (!r.ok) $('#state').textContent = r.text ?? '';
});

api.onConfig(c => { config = c; draw(); void fetchIcons(c.apps.map(a => a.id)); });
api.onNews(n => {
  if (n.hearing) { hearing = n.hearing; drawHearing(); }
  if (!n.phase) return;
  if (n.phase === 'opening') { pressed = true; drawState(); }
  for (const id of ['#try', '#teach', '#reach']) $<HTMLButtonElement>(id).disabled = n.phase !== 'idle' && n.phase !== 'closing';
});
$('#try').onclick = () => void api.try();
$('#teach').onclick = () => void api.train('pose');
$('#reach').onclick = () => void api.train('reach');
$('#search').oninput = drawList;
$('#browse').onclick = async () => { const a = await api.browse(); if (a) { page = pages(config.apps.length + 1) - 1; void setApps([...config.apps, a]); } };
$('#volume').onchange = () => { const v = Number($<HTMLInputElement>('#volume').value); void api.save({ volume: v || config.volume, muted: v === 0 }); };
$('#camera').onchange = () => void api.save({ camera: $<HTMLSelectElement>('#camera').value });
$('#seconds').onchange = () => void api.save({ seconds: Number($<HTMLSelectElement>('#seconds').value) });
$('#simple').onchange = () => void api.save({ simple: $<HTMLInputElement>('#simple').checked, flat: false }); // unticking gives 3D another chance
$('#listen').onchange = () => void api.save({ listen: $<HTMLInputElement>('#listen').checked });
const login = $<HTMLInputElement>('#login');
login.checked = state.login; $('#loginRow').hidden = !state.packaged;
login.onchange = async () => { login.checked = await api.login(login.checked); };
navigator.mediaDevices.ondevicechange = () => void listCameras();
addEventListener('resize', () => { void paintGloves(); paintStrand(1); paintBoard(); });
$('#left').addEventListener('scroll', () => paintStrand(1));

await document.fonts.ready;
draw(); void paintGloves().then(intro, intro);
void listCameras();
try {
  installed = await api.apps(); draw();
  await fetchIcons([...config.apps, ...installed].map(a => a.id));
} catch (e) {
  console.error('[apps]', e);
  $('#list').replaceChildren(make('li', 'hint', 'Windows would not list your apps. Use “Add a game or file” instead.'));
}
