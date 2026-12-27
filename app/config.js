export const MAX_APPS = 24;
export const DEFAULTS = {
  apps: [], key: 'F9', seconds: 6, camera: '', box: null, taught: [],
  volume: 0.7, muted: false, simple: false, flat: false, greeted: false, listen: false,
};

/**
 * Keys WEBHEAD may take over: an F key, or a letter or digit with two of Ctrl, Alt and Shift.
 * Windows keeps F12 for itself, and Alt+F4 has to keep closing windows.
 */
export function usableKey(key) {
  if (typeof key !== 'string') return false;
  const parts = key.split('+'), last = parts.pop();
  if (new Set(parts).size !== parts.length || !parts.every(p => ['Control', 'Alt', 'Shift'].includes(p))) return false;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(last)) return key !== 'F12' && key !== 'Alt+F4';
  return /^[A-Z0-9]$/.test(last) && parts.length >= 2;
}

/** Keeps only settings of the right shape, so a damaged file can't break startup. */
export function clean(c) {
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const seen = new Set();
  return {
    apps: (Array.isArray(c?.apps) ? c.apps : []).filter(a =>
      typeof a?.id === 'string' && /^(start|file):./.test(a.id) && typeof a.name === 'string' && !seen.has(a.id) && seen.add(a.id))
      .slice(0, MAX_APPS).map(({ id, name }) => ({ id, name })),
    key: usableKey(c?.key) ? c.key : DEFAULTS.key,
    seconds: num(c?.seconds) ? Math.min(15, Math.max(3, Math.round(c.seconds))) : DEFAULTS.seconds,
    camera: typeof c?.camera === 'string' ? c.camera : '',
    box: c?.box && ['x1', 'y1', 'x2', 'y2'].every(k => num(c.box[k])) ? c.box : null,
    taught: Array.isArray(c?.taught) ? c.taught.filter(s => Array.isArray(s) && s.length === 5 && s.every(num)).slice(0, 400) : [],
    volume: num(c?.volume) ? Math.min(1, Math.max(0, c.volume)) : DEFAULTS.volume,
    muted: c?.muted === true,
    simple: c?.simple === true, // no graphics chip and no see-through windows
    flat: c?.flat === true,     // 3D turned out to be too slow here
    greeted: c?.greeted === true,
    listen: c?.listen === true, // for "Hey Spidey"; off until someone asks for it, because it keeps the microphone on
  };
}

/** What Windows opens for a picked app: a Start menu entry or a file. */
export const target = id => id.startsWith('start:') ? `shell:AppsFolder\\${id.slice(6)}` : id.slice(5);

const POPULAR = [/^spotify$/i, /spider.?man/i, /^(google chrome|brave|firefox|microsoft edge)$/i, /^discord$/i, /^whatsapp$/i,
  /^steam$/i, /^visual studio code$/i, /^claude$/i, /^file explorer$/i, /^calculator$/i, /^photos$/i, /^notepad$/i, /^settings$/i];
/** First-run picks: up to eight familiar apps that are really installed. */
export const pickDefaults = apps => POPULAR.map(p => apps.find(a => p.test(a.name))).filter(Boolean).slice(0, 8);
