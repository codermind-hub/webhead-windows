// Puts the hand-tracking engine and model inside the app, so it works offline.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

const from = 'node_modules/@mediapipe/tasks-vision/wasm/', to = 'public/wasm/', model = 'public/hand_landmarker.task';
mkdirSync(to, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'])
  copyFileSync(from + f, to + f);
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(`${from}../${f}`, `${to}${f}.txt`); // must travel with it
if (!existsSync(model)) {
  const res = await fetch('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task');
  if (!res.ok) throw new Error(`Model download failed: ${res.status}`);
  writeFileSync(model, Buffer.from(await res.arrayBuffer()));
}
