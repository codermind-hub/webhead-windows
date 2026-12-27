let ctx: AudioContext | null = null;
let out: GainNode;
export const audio = { volume: 0.7, muted: false };

export function unlock() {
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); }
  void ctx.resume();
}
/** Lets the sound device sleep while WEBHEAD waits. */
export const rest = () => void ctx?.suspend();

/** Filtered noise sweeping from one pitch to another. */
function whoosh(from: number, to: number, length: number, level: number, delay = 0) {
  if (!ctx || audio.muted) return;
  out.gain.value = audio.volume;
  const t = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = buffer;
  band.type = 'bandpass'; band.Q.value = 3;
  band.frequency.setValueAtTime(from, t);
  band.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  src.connect(band).connect(gain).connect(out);
  src.start(t);
}

export function shootSound() {
  whoosh(7000, 900, 0.2, 2);          // thwip
  whoosh(1800, 3200, 0.3, 0.5, 0.08); // stretch
  whoosh(300, 90, 0.14, 2.5, 0.4);    // attach
}
export function retractSound() {
  whoosh(500, 4500, 0.4, 1.2);
}
export const selectSound = () => whoosh(2500, 3500, 0.07, 1);
export const grabSound = () => whoosh(600, 200, 0.12, 2);
export const launchSound = () => whoosh(400, 6000, 0.35, 1.5);

/** A short soft note. */
function note(from: number, to: number, length: number, level: number, delay = 0) {
  if (!ctx || audio.muted) return;
  out.gain.value = audio.volume;
  const t = ctx.currentTime + delay, tone = ctx.createOscillator(), gain = ctx.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(from, t); tone.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  tone.connect(gain).connect(out);
  tone.start(t); tone.stop(t + length + 0.02);
}
export const watchingSound = () => { note(520, 540, 0.09, 0.12); note(780, 800, 0.12, 0.12, 0.08); };
export const missedSound = () => note(420, 250, 0.2, 0.12);
