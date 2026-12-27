import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, MessageChannelMain, powerMonitor, protocol, screen, session as browser, shell, Tray, utilityProcess } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepIconsIn, listApps, loadIcons } from './apps.js';
import { clean, DEFAULTS, pickDefaults, target, usableKey } from './config.js';
import { log, openLog } from './log.js';
import { Session } from './session.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');
const icon = path.join(here, 'icon.ico');
const ORIGIN = 'app://webhead';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
const POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src 'self' blob: mediastream:";
const PILL = { width: 600, height: 170 }, TRAINER = { width: 640, height: 700 };

app.setAppUserModelId('app.webhead.desktop'); // also names the start-with-Windows entry
if (process.env.WEBHEAD_PROFILE) app.setPath('userData', process.env.WEBHEAD_PROFILE);
const folder = app.getPath('userData'), settingsFile = path.join(folder, 'config.json');
const logFile = openLog(folder);
keepIconsIn(path.join(folder, 'icons'));

let config;
try { config = clean(JSON.parse(readFileSync(settingsFile, 'utf8'))); } catch { config = clean(DEFAULTS); }
if (config.simple) app.disableHardwareAcceleration();
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // hand tracking needs WebGL, even without a working graphics driver
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

process.on('uncaughtException', e => { log('[main]', e); try { session.end('crashed'); } catch { /* still starting */ } });
process.on('unhandledRejection', e => log('[main]', e));

// ---- Settings ----
function save(patch) {
  config = clean({ ...config, ...patch });
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${settingsFile}.tmp`, JSON.stringify(config, null, 2));
    renameSync(`${settingsFile}.tmp`, settingsFile);
  } catch (e) { log('[settings]', e); }
  send(lens, 'config', config); send(setup, 'config', config);
  if ('listen' in patch) { hearing.problem = ''; hear(); }
  if (patch.apps) void icons(config.apps.map(a => a.id), 256); // ready before the next web
}
const icons = (ids, size) => loadIcons(ids.map(target), size).catch(e => { log('[icons]', e); return ids.map(() => null); });
let installed = null;
const apps = () => (installed ??= listApps().catch(e => { installed = null; throw e; }));

const LOGIN = { path: process.execPath, args: ['--hidden'] };
const startsWithWindows = () => { const s = app.getLoginItemSettings(LOGIN); return s.openAtLogin && s.executableWillLaunchAtLogin !== false; };
function startWithWindows(on) {
  app.setLoginItemSettings({ ...LOGIN, openAtLogin: on, enabled: on });
  drawTray();
  return startsWithWindows();
}

// ---- Windows ----
let lens = null, setup = null, stage = null, tray = null, bound = null, hiding = null, quitting = false;
let display = null, opened = null, began = null, falls = 0, lensUp = deferred(), cooling = null;

const send = (w, channel, value) => { if (w && !w.isDestroyed()) w.webContents.send(channel, value); };
const tell = (w, type, more) => send(w, 'do', { type, ...more });
const page = more => ({ preload: path.join(here, 'preload.cjs'), spellcheck: false, ...more });
const within = (promise, ms, otherwise) => Promise.race([promise, new Promise(r => setTimeout(r, ms, otherwise))]);
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function lockDown(w) {
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('console-message', e => { if (e.level === 'error' && !e.message.startsWith('INFO:')) log(`[${w.getTitle()}]`, e.message); });
}

/** Hand tracking holds a few hundred megabytes, so a fresh page takes over once nobody has used it for a while. */
const COOL = 90_000;

/** The camera page: a small strip near the taskbar, or a larger window while teaching. Hidden and camera off otherwise. */
function makeLens() {
  lensUp = deferred();
  const w = lens = new BrowserWindow({
    ...PILL, show: false, title: 'WEBHEAD camera', icon, transparent: true, frame: false, hasShadow: false, resizable: false, type: 'toolbar',
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    webPreferences: page({ backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }),
  });
  lockDown(w);
  w.setAlwaysOnTop(true, 'screen-saver');
  w.on('close', e => { if (!quitting) { e.preventDefault(); session.end('cancelled'); } });
  const lost = why => {
    if (quitting || lens !== w) return;
    log('[lens] lost:', why);
    session.end('crashed'); w.destroy(); lens = null;
    setTimeout(makeLens, Math.min(60000, 1500 * 2 ** falls++)); // don't spin if it keeps happening
  };
  w.webContents.on('render-process-gone', (_, d) => lost(d.reason));
  w.on('unresponsive', () => lost('unresponsive'));
  void w.loadURL(`${ORIGIN}/lens.html`);
}
function placeLens(size) {
  const area = display.workArea, screenEnd = display.bounds.y + display.bounds.height;
  // Clear of the taskbar, and of docks that sit where it was.
  const y = size === PILL ? Math.min(area.y + area.height - 10, screenEnd - 86) - size.height : area.y + Math.max(0, (area.height - size.height) / 2);
  const bounds = { x: Math.round(area.x + (area.width - size.width) / 2), y: Math.round(y), ...size };
  lens.setBounds(bounds); lens.setBounds(bounds); // twice, because the first may use the scale of the screen it came from
}
function showLens(size) {
  clearTimeout(hiding);
  placeLens(size);
  lens.show(); // taking focus now is what lets the chosen app come to the front later
  lens.moveTop();
}

/**
 * The full-screen page. It exists only during a session and stays hidden until there is a web to show.
 * It is see-through, except on PCs with graphics trouble, where it has a plain dark backdrop.
 */
function makeStage() {
  dropStage();
  const win = new BrowserWindow({
    ...display.bounds, show: false, title: 'WEBHEAD web', icon, frame: false, thickFrame: false, hasShadow: false, roundedCorners: false, type: 'toolbar',
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    ...(config.simple ? { backgroundColor: '#07080b' } : { transparent: true }),
    webPreferences: page({ backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }),
  });
  const mine = stage = { win, ready: deferred() };
  lockDown(win);
  win.setAlwaysOnTop(true, 'screen-saver');
  const lost = why => { if (stage === mine && !quitting) { log('[stage] lost:', why); session.end('crashed'); dropStage(); } };
  win.webContents.on('render-process-gone', (_, d) => lost(d.reason));
  win.on('unresponsive', () => lost('unresponsive'));
  win.on('closed', () => { if (stage === mine) { stage = null; session.end('cancelled'); } });
  void win.loadURL(`${ORIGIN}/stage.html`);
}
function dropStage() {
  const old = stage; stage = null;
  if (old && !old.win.isDestroyed()) old.win.destroy(); // works even when the page has hung
}

function openSetup() {
  if (setup && !setup.isDestroyed()) { if (setup.isMinimized()) setup.restore(); setup.show(); setup.focus(); return; }
  setup = new BrowserWindow({
    width: 1180, height: 780, minWidth: 940, minHeight: 640, title: 'WEBHEAD', icon, backgroundColor: '#1e3fae', autoHideMenuBar: true,
    webPreferences: page(),
  });
  setup.removeMenu();
  lockDown(setup);
  setup.on('closed', () => { setup = null; bindKey(config.key); });
  void setup.loadURL(`${ORIGIN}/setup.html`);
}

// ---- One press of the key ----
const session = new Session({
  log: text => log('[session]', text),

  begin() {
    if (!lens) return session.end('failed');
    display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    opened = null;
    globalShortcut.register('Escape', () => session.end('cancelled'));
    clearTimeout(cooling);
    const mine = began = {};
    void lensUp.promise.then(() => { if (mine === began && session.phase === 'opening') tell(lens, 'look', { seconds: config.seconds }); });
    showLens(PILL);
    setTimeout(() => { if (mine === began && session.phase !== 'idle' && session.phase !== 'closing') makeStage(); }, 130); // the strip first
    news();
  },

  train(kind) {
    if (!lens) return session.end('failed');
    display = screen.getDisplayMatching(setup?.getBounds() ?? screen.getPrimaryDisplay().bounds);
    globalShortcut.register('Escape', () => session.end('cancelled'));
    clearTimeout(cooling);
    const mine = began = {};
    void lensUp.promise.then(() => { if (mine === began && session.phase === 'train') tell(lens, 'train', { kind }); });
    showLens(TRAINER);
    news();
  },

  async open(origin) {
    if (!stage) makeStage();
    const mine = stage, asked = Date.now();
    const current = () => stage === mine && session.phase === 'web';
    const busy = setInterval(() => session.beat(), 400); // the page can't report yet
    const ready = await within(mine.ready.promise, 6000, false);
    clearInterval(busy);
    if (!current()) return;
    if (!ready) { log('[stage] never became ready'); return session.end('crashed'); }
    session.beat();
    mine.win.show();
    lens.moveTop();
    tell(lens, 'web');
    tell(mine.win, 'go', { origin });
    log(`[stage] open after ${Date.now() - asked} ms`);
    news();
  },

  close(reason) { tell(stage?.win, 'close', { launched: reason === 'launched' ? opened?.id : null }); lens?.moveTop(); },
  cameraOff() { tell(lens, 'off'); },
  say(reason) { tell(lens, 'say', { reason, name: opened?.name, icon: opened?.icon }); },
  clear() {
    globalShortcut.unregister('Escape');
    dropStage();
    tell(lens, 'gone');
    clearTimeout(hiding);
    hiding = setTimeout(() => { if (session.phase === 'idle' && lens && !lens.isDestroyed()) lens.hide(); }, 240);
    clearTimeout(cooling);
    cooling = setTimeout(() => { if (session.phase === 'idle' && lens && !lens.isDestroyed()) { lensUp = deferred(); lens.webContents.reload(); } }, COOL);
    news();
  },
});
const news = () => send(setup, 'news', { phase: session.phase });

async function launch(id) {
  const picked = config.apps.find(a => a.id === id); // the page can only name an app the user has picked
  if (!picked || session.phase !== 'web') return;
  const item = target(id);
  let error = '';
  if (process.env.WEBHEAD_DRY_RUN) log('LAUNCH', item);
  else if (id.startsWith('file:') && !existsSync(item)) error = 'It has moved. Pick it again in setup.';
  // Not explorer.exe: starting apps through it froze this process for five seconds.
  else error = await within(shell.openPath(item), 3000, '');
  if (error) {
    log('[launch]', error);
    tell(stage?.win, 'refused');
    return tell(lens, 'hint', { kind: 'refused', name: picked.name, text: error });
  }
  opened = { id, name: picked.name, icon: (await icons([id], 256))[0] };
  session.end('launched');
}

const fromLens = {
  up: () => lensUp.resolve(true),
  live: () => { falls = 0; session.live(); news(); },
  hand: m => { if (session.phase === 'web') tell(stage?.win, 'hand', { hand: m.hand }); },
  shot: m => session.shot(m.origin),
  missed: m => session.end(m.unclear ? 'unclear' : 'missed'), // unclear: a hand, but not the pose
  error: m => { log('[camera]', m.text); session.end('camera'); },
  cancel: () => session.end('cancelled'),
  trained: m => { if (m.patch) save(m.patch); session.end('trained'); },
  privacy: () => { void shell.openExternal('ms-settings:privacy-webcam'); session.finish(); },
  teach: () => { session.finish(); session.train('pose'); },
  note: m => log('[lens]', m.text),
};
const fromStage = {
  ready: () => stage?.ready.resolve(true),
  beat: () => session.beat(),
  hint: m => tell(lens, 'hint', m),
  launch: m => void launch(m.id),
  dismiss: () => session.end('closed'),
  closed: () => session.closed(),
  note: m => log('[stage]', m.text),
  slow: m => { log('[stage]', m.text); save({ flat: true }); }, // draw it flat from the start next time
};
ipcMain.on('lens', (e, m) => { if (e.sender === lens?.webContents && Object.hasOwn(fromLens, m?.type)) fromLens[m.type](m); });
ipcMain.on('stage', (e, m) => { if (e.sender === stage?.win.webContents && Object.hasOwn(fromStage, m?.type)) fromStage[m.type](m); });

// ---- "Hey Spidey" ----
const hearing = { on: false, ready: false, problem: '' };
let ear = null, away = false, retry = null, tries = 0;
/** Opens or closes the microphone to match the setting. It is always closed while the PC is locked or asleep. */
function hear() {
  const wanted = config.listen && !away && !quitting;
  clearTimeout(retry);
  if (wanted === !!ear) return tellHearing();
  if (!wanted) { const old = ear; ear = null; old.win.destroy(); old.work.kill(); hearing.on = hearing.ready = false; log('[ear] off'); return tellHearing(); }
  hearing.on = true; hearing.ready = false;
  const work = utilityProcess.fork(path.join(here, 'ear.js'), [], { serviceName: 'WEBHEAD listening' });
  const win = new BrowserWindow({ show: false, width: 200, height: 100, title: 'WEBHEAD ear', webPreferences: page({ backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }) });
  const mine = ear = { win, work, up: deferred(), ready: deferred() };
  const fail = why => {
    if (ear !== mine) return;
    log('[ear]', why); ear = null; win.destroy(); work.kill();
    hearing.ready = false; hearing.problem = why; tellHearing();
    retry = setTimeout(hear, Math.min(300_000, 4000 * 2 ** tries++)); // a microphone may come back
  };
  lockDown(win);
  win.webContents.on('render-process-gone', () => fail('The microphone page stopped.'));
  work.on('exit', () => fail('Listening stopped.'));
  work.on('message', m => {
    if (m.type === 'ready') mine.ready.resolve(true);
    if (m.type === 'failed') fail(m.text);
    if (ear !== mine) return;
    if (m.type === 'heard') { log('[ear] heard its name'); if (session.phase === 'idle') session.press(); }
    if (m.type === 'passed') log('[ear] sounded like its name, but not on its own. Loudness:', m.text);
  });
  void Promise.all([mine.up.promise, mine.ready.promise]).then(() => {
    if (ear !== mine) return;
    const { port1, port2 } = new MessageChannelMain(); // sound goes straight from one to the other
    work.postMessage('sound', [port1]); win.webContents.postMessage('sound', null, [port2]);
  });
  mine.fail = fail;
  void win.loadURL(`${ORIGIN}/ear.html`);
  tellHearing();
}
const tellHearing = () => { send(setup, 'news', { hearing: { ...hearing } }); if (tray) drawTray(); };
ipcMain.on('ear', (e, m) => {
  if (e.sender !== ear?.win.webContents) return;
  if (m.type === 'up') ear.up.resolve(true);
  if (m.type === 'listening') { tries = 0; hearing.ready = true; hearing.problem = ''; log('[ear] listening through', m.text); tellHearing(); }
  if (m.type === 'lost') ear.fail('The microphone was disconnected.');
  if (m.type === 'failed') ear.fail(m.text);
});

// ---- The key ----
function bindKey(key) {
  if (bound) globalShortcut.unregister(bound);
  try { bound = globalShortcut.register(key, () => session.press()) ? key : null; } catch { bound = null; }
  if (tray) drawTray();
  return !!bound;
}
function changeKey(key) {
  if (!usableKey(key)) return { ok: false, text: key === 'F12' ? 'Windows keeps F12 for itself. Try another F key.' : 'Use an F key, or a letter with two of Ctrl, Alt and Shift.' };
  if (!bindKey(key)) { bindKey(config.key); return { ok: false, text: `Another app already uses ${key.replace('Control', 'Ctrl')}. Try a different key.` }; }
  save({ key });
  return { ok: true };
}

function drawTray() {
  const key = config.key.replace('Control', 'Ctrl');
  tray.setToolTip(!bound ? `WEBHEAD: ${key} is taken, pick another key` : `WEBHEAD: ${hearing.ready ? 'say “Hey Spidey” or ' : ''}press ${key}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Shoot a web', accelerator: bound ? config.key : undefined, registerAccelerator: false, click: () => session.press() },
    { label: 'Set up WEBHEAD', click: openSetup },
    { type: 'separator' },
    { label: 'Listen for “Hey Spidey”', type: 'checkbox', checked: config.listen, click: i => save({ listen: i.checked }) },
    { label: 'Start with Windows', type: 'checkbox', checked: startsWithWindows(), visible: app.isPackaged, click: i => startWithWindows(i.checked) },
    { label: 'Show the problem log', click: () => shell.showItemInFolder(logFile) },
    { type: 'separator' },
    { label: 'Quit WEBHEAD', click: () => app.quit() },
  ]));
}

function answer() {
  // Only this app's own pages may talk to Windows.
  const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => {
    if (!e.senderFrame?.url.startsWith(`${ORIGIN}/`)) throw new Error('Refused');
    return fn(...args);
  });
  handle('state', () => ({ config, hearing, keyWorks: !!bound, login: startsWithWindows(), packaged: app.isPackaged }));
  handle('stage', async () => {
    const urls = await within(icons(config.apps.map(a => a.id), 256), 2500, []);
    return { apps: config.apps.map((a, i) => ({ ...a, icon: urls[i] ?? null })), volume: config.volume, muted: config.muted, simple: config.simple, flat: config.flat };
  });
  handle('save', ({ apps, seconds, camera, box, taught, volume, muted, simple, flat, listen }) => save(JSON.parse(JSON.stringify({ apps, seconds, camera, box, taught, volume, muted, simple, flat, listen }))));
  handle('apps', apps);
  handle('icons', icons);
  handle('key', changeKey);
  handle('recording', on => { if (on) { if (bound) globalShortcut.unregister(bound); bound = null; } else bindKey(config.key); return !!bound; });
  handle('try', () => session.press());
  handle('train', kind => session.train(kind === 'reach' ? 'reach' : 'pose'));
  handle('login', startWithWindows);
  handle('browse', async () => {
    const r = await dialog.showOpenDialog(setup, { title: 'Choose an app or game', properties: ['openFile', 'dontAddToRecent', 'noResolveAliases'],
      filters: [{ name: 'Apps and shortcuts', extensions: ['exe', 'lnk', 'url'] }] });
    return r.canceled ? null : { id: `file:${r.filePaths[0]}`, name: path.parse(r.filePaths[0]).name };
  });
}

async function start() {
  log(`WEBHEAD ${app.getVersion()} on Windows ${process.getSystemVersion()}, ${config.simple ? 'simple' : 'full'} graphics`);
  protocol.handle('app', async req => {
    const full = path.normalize(path.join(dist, decodeURIComponent(new URL(req.url).pathname)));
    if (!full.startsWith(dist + path.sep)) return new Response('Not found', { status: 404 });
    try { return new Response(await readFile(full), { headers: { 'content-type': TYPES[path.extname(full)] ?? 'application/octet-stream', 'content-security-policy': POLICY } }); }
    catch { return new Response('Not found', { status: 404 }); }
  });
  // WEBHEAD has no business on the internet, so nothing it sees can leave this PC.
  browser.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(app|data|blob|devtools|chrome-extension):/.test(d.url) }));
  const ours = url => (url ?? '').startsWith(`${ORIGIN}/`);
  browser.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(permission === 'media' && ours(wc?.getURL())));
  browser.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && ours(wc?.getURL()));

  answer();
  tray = new Tray(icon);
  tray.on('click', openSetup);
  bindKey(config.key);
  if (!bound) log(`[key] ${config.key} is taken`);
  makeLens();

  screen.on('display-metrics-changed', (_, __, what) => { if (what.some(w => w !== 'workArea')) session.end('cancelled'); });
  screen.on('display-removed', () => session.end('cancelled'));
  const leave = () => { session.end('cancelled'); away = true; hear(); }, back = () => { away = false; hear(); };
  powerMonitor.on('suspend', leave); powerMonitor.on('lock-screen', leave);
  powerMonitor.on('resume', back); powerMonitor.on('unlock-screen', back);
  hear();
  let crashes = 0;
  app.on('child-process-gone', (_, d) => {
    if (d.type !== 'GPU' || quitting) return;
    log('[graphics] driver process stopped:', d.reason);
    if (session.phase === 'web') session.end('crashed');
    if (++crashes >= 2 && !config.simple) save({ simple: true });
  });

  const first = !config.greeted;
  if (first) {
    save({ greeted: true });
    app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.WEBHEAD' }); // left over from version 1
    if (app.isPackaged) startWithWindows(true);
  }
  if (first || !process.argv.includes('--hidden')) openSetup();
  if (!config.apps.length && first) save({ apps: pickDefaults(await apps().catch(() => [])) });
  else void icons(config.apps.map(a => a.id), 256);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', openSetup);
  app.on('window-all-closed', () => {}); // stays by the clock
  app.on('before-quit', () => { quitting = true; dropStage(); hear(); });
  app.whenReady().then(start).catch(e => { log('[start]', e); app.quit(); });
}
