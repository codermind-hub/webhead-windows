import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

let file = null;
/** A short text log for finding problems on someone else's PC. It never holds pictures or app names. */
export function openLog(folder) {
  file = path.join(folder, 'webhead.log');
  try {
    mkdirSync(folder, { recursive: true });
    if (statSync(file).size > 200_000) renameSync(file, `${file}.old`);
  } catch { /* no log yet */ }
  return file;
}
export function log(...words) {
  const line = words.map(w => w instanceof Error ? w.stack ?? w.message : typeof w === 'string' ? w : JSON.stringify(w)).join(' ');
  console.log(line);
  if (file) try { appendFileSync(file, `${new Date().toISOString()} ${line}\n`); } catch { /* a full disk must not stop the app */ }
}
