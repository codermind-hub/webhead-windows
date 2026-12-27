import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function powershell(args, input, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...args],
      { windowsHide: true, env: { ...process.env, ...env }, timeout: 60000 });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', d => { out += d; });
    child.stderr.setEncoding('utf8').on('data', d => { err += d; });
    child.stdin.on('error', () => {});
    child.once('error', reject);
    child.once('close', code => code ? reject(new Error(err || `PowerShell stopped (${code})`)) : resolve(out));
    child.stdin.end(input ?? '');
  });
}

/** Everything in the Start menu, minus uninstallers, manuals and web links. */
export async function listApps() {
  const out = await powershell(['-Command',
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-StartApps | Select-Object Name,AppID)']);
  return JSON.parse(out)
    .filter(a => a.Name && a.AppID && !/^https?:|\.(chm|txt|html?|pdf|url)$/i.test(a.AppID) && !/uninstall|readme|release notes/i.test(a.Name))
    .map(a => ({ id: `start:${a.AppID}`, name: a.Name })).sort((a, b) => a.name.localeCompare(b.name));
}

const memory = new Map();
let folder = null;
/** Icons are kept on disk, because asking Windows for them takes seconds. */
export const keepIconsIn = dir => { folder = dir; };
const fileFor = key => path.join(folder, `${createHash('sha1').update(key).digest('hex')}.png`);
const asUrl = png => `data:image/png;base64,${png.toString('base64')}`;

/** Real app icons as data URLs, in order; null where Windows has none. */
export async function loadIcons(items, size = 256) {
  const px = size > 64 ? 256 : 64, key = i => `${px}|${i}`;
  const missing = [];
  for (const item of new Set(items)) {
    if (memory.has(key(item))) continue;
    try { memory.set(key(item), asUrl(await readFile(fileFor(key(item))))); } catch { missing.push(item); }
  }
  if (missing.length) {
    const script = path.join(here, 'icon.ps1');
    const out = await powershell(['-File', script], Buffer.from(JSON.stringify(missing)).toString('base64'), { WEBHEAD_SIZE: String(px) });
    const lines = out.split(/\r?\n/);
    if (folder) await mkdir(folder, { recursive: true });
    await Promise.all(missing.map(async (item, i) => {
      memory.set(key(item), lines[i] ? `data:image/png;base64,${lines[i]}` : null);
      if (lines[i] && folder) await writeFile(fileFor(key(item)), Buffer.from(lines[i], 'base64')).catch(() => {});
    }));
  }
  return items.map(i => memory.get(key(i)) ?? null);
}
