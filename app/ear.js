// Runs in its own process. Gets sound from the microphone page and says when it hears its name. Keeps no sound.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alone, phrases } from './phrases.js';

const RATE = 16000, voice = path.join(path.dirname(fileURLToPath(import.meta.url)), 'voice'), model = name => path.join(voice, `${name}.onnx`);
const say = message => process.parentPort.postMessage(message);

let spotter, stream, levels = [], unsure = 0;
/** Forgets what came before. Loudness is kept in tenths of a second. */
function afresh() { stream = spotter.createStream(); levels = []; unsure = 0; }

try {
  const { KeywordSpotter } = createRequire(import.meta.url)('sherpa-onnx-node');
  const folder = mkdtempSync(path.join(tmpdir(), 'webhead-')), list = path.join(folder, 'phrases.txt');
  try {
    writeFileSync(list, phrases());
    spotter = new KeywordSpotter({
      featConfig: { sampleRate: RATE, featureDim: 80 },
      modelConfig: { transducer: { encoder: model('encoder'), decoder: model('decoder'), joiner: model('joiner') }, tokens: path.join(voice, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 },
      maxActivePaths: 8, numTrailingBlanks: 1, keywordsScore: 1, keywordsThreshold: 0.25, keywordsFile: list,
    });
  } finally { rmSync(folder, { recursive: true, force: true }); }
  afresh();
  say({ type: 'ready' });
} catch (e) { say({ type: 'failed', text: String(e?.message ?? e) }); }

let now = 0, last = -99;
process.parentPort.on('message', ({ ports: [port] }) => {
  port.on('message', ({ data: samples }) => {
    now++;
    if (samples === null) return afresh(); // silence
    let sum = 0;
    for (const v of samples) sum += v * v;
    levels.push(Math.sqrt(sum / samples.length));
    if (levels.length > 40) levels.shift();
    stream.acceptWaveform({ sampleRate: RATE, samples });
    while (spotter.isReady(stream)) {
      spotter.decode(stream);
      const { keyword } = spotter.getResult(stream);
      if (!keyword) continue;
      spotter.reset(stream);
      const again = now - last < 30; // someone who says it twice in a row means it
      last = now;
      if (keyword === 'PLAIN' || again) { unsure = 0; say({ type: 'heard' }); } else unsure = 4;
    }
    if (!unsure) return;
    const called = alone(levels);
    if (called === undefined && --unsure) return;
    unsure = 0;
    say(called ? { type: 'heard' } : { type: 'passed', text: levels.map(v => Math.round(v * 1000)).join(' ') });
  });
  port.start();
});
