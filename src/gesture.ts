export type P = { x: number; y: number; z: number };
export const TIMING = { hold: 400, grace: 120, release: 300, cooldown: 800 }; // ms

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** p = 21 world landmarks. Each check carries its measured value so failures can be seen. */
export function poseChecks(p: P[]) {
  const reach = (tip: number, joint: number) => dist(p[tip], p[0]) / dist(p[joint], p[0]);
  const index = reach(8, 6), middle = reach(12, 10), ring = reach(16, 14), little = reach(20, 18);
  const thumb = dist(p[4], p[5]) / dist(p[0], p[9]);
  // Middle and ring only need to be clearly more bent than index and little, not fully folded.
  const gap = Math.min(index, little) - Math.max(middle, ring);
  return [
    { name: 'index out', value: index, ok: index > 1 },
    { name: 'little out', value: little, ok: little > 0.95 },
    { name: 'middle bent', value: middle, ok: middle < 1.3 },
    { name: 'ring bent', value: ring, ok: ring < 1.3 },
    { name: 'difference', value: gap, ok: gap > 0.1 },
    { name: 'thumb out', value: thumb, ok: thumb > 0.45 },
  ];
}
/**
 * The thumb is measured but not required: seen from the front it often looks tucked in.
 * Fists, open hands and pointing stay far from passing without it.
 */
export const isWebShooter = (p: P[]) => poseChecks(p).every(c => c.ok || c.name === 'thumb out');

/** Fires once per held pose; re-arms only after a real release. */
export class Trigger {
  /** Pass armed = false when the pose is still being held from last time, so it must be released first. */
  constructor(private hold = TIMING.hold, private armed = true) {}
  private held: number | null = null;
  private lost: number | null = null;
  private last = -Infinity;
  progress = 0;

  update(posing: boolean, now: number): boolean {
    let fired = false;
    if (posing) {
      this.lost = null;
      this.held ??= now;
      if (this.armed && now - this.held >= this.hold && now - this.last >= TIMING.cooldown) {
        this.armed = false;
        this.last = now;
        fired = true;
      }
    } else {
      this.lost ??= now;
      if (now - this.lost >= TIMING.grace) this.held = null;
      if (now - this.lost >= TIMING.release) this.armed = true;
    }
    this.progress = this.held === null || !this.armed ? 0 : Math.min(1, (now - this.held) / this.hold);
    return fired;
  }
}

export type Box = { x1: number; y1: number; x2: number; y2: number };
export const DEFAULT_BOX: Box = { x1: 0.2, y1: 0.2, x2: 0.8, y2: 0.8 };
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Maps a mirrored camera position inside the comfort box to 0..1 of the screen. */
export const toScreen = (x: number, y: number, b: Box) =>
  ({ x: clamp((x - b.x1) / (b.x2 - b.x1)), y: clamp((y - b.y1) / (b.y2 - b.y1)) });

export const usableBox = (b: Box) => b.x2 - b.x1 > 0.15 && b.y2 - b.y1 > 0.15;

/** Steady when the hand is still, quick when it moves. */
export function smooth(prev: { x: number; y: number } | null, next: { x: number; y: number }) {
  if (!prev) return next;
  const a = Math.min(1, 0.2 + Math.hypot(next.x - prev.x, next.y - prev.y) * 6);
  return { x: prev.x + (next.x - prev.x) * a, y: prev.y + (next.y - prev.y) * a };
}

/** Box from two opposite corners in either order; null if the area is too small. */
export function boxFrom(a: { x: number; y: number }, b: { x: number; y: number }): Box | null {
  const box = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
  return usableBox(box) ? box : null;
}

/** Five finger measurements: index, little, middle, ring, thumb. */
export const features = (p: P[]) => poseChecks(p).filter(c => c.name !== 'difference').map(c => c.value);

/** True if every measurement is close to one recorded sample. */
export const matchesTaught = (f: number[], samples: number[][], tolerance = 0.18) =>
  samples.some(s => s.every((v, i) => Math.abs(v - f[i]) < tolerance));

/** Refuses recordings that look like an open hand or a fist. */
export function usableRecording(samples: number[][]) {
  if (samples.length < 20) return false;
  const mean = (i: number) => samples.reduce((t, s) => t + s[i], 0) / samples.length;
  return Math.min(mean(0), mean(1)) - Math.max(mean(2), mean(3)) > 0.05;
}

/**
 * The usual web-shooter shape, or one close to the shape this person taught.
 * The camera only runs after a key press, so missing a real shot is worse than accepting a sloppy one.
 */
export function detectPose(p: P[], taught: number[][]) {
  if (isWebShooter(p)) return true;
  if (!taught.length) return false;
  const gap = poseChecks(p).find(c => c.name === 'difference')!.value;
  return gap > 0.05 && matchesTaught(features(p), taught);
}

/** The one thing to change to get the pose right, or null when it is right. */
export function advice(p: P[]): string | null {
  if (isWebShooter(p)) return null;
  const wrong = new Set(poseChecks(p).filter(c => !c.ok).map(c => c.name));
  const out = ['index', 'little'].filter(f => wrong.has(`${f} out`));
  if (out.length) return out.length === 2 ? 'Stick out your index and little fingers' : `Stick out your ${out[0]} finger`;
  return 'Fold your two middle fingers';
}

/** How strongly a typical laptop webcam magnifies: its focal length as a share of the picture's width. */
const LENS = 0.86;
/**
 * How far the hand is from the camera, in centimetres.
 * `image` is in pixels and `world` in metres, so their ratio says how large a metre looks at that distance.
 * It compares the spread of all 21 points, which stays right while the hand turns, opens and closes.
 */
export function distance(image: { x: number; y: number }[], world: { x: number; y: number }[], width: number) {
  const spread = (p: { x: number; y: number }[]) => {
    const x = p.reduce((t, q) => t + q.x, 0) / p.length, y = p.reduce((t, q) => t + q.y, 0) / p.length;
    return Math.sqrt(p.reduce((t, q) => t + (q.x - x) ** 2 + (q.y - y) ** 2, 0) / p.length);
  };
  return (100 * width * LENS * spread(world)) / Math.max(spread(image), 1e-6);
}
/** How large to draw the glove for a hand that far away: 1 at arm's rest, larger as it nears the camera. */
export const nearness = (cm: number) => Math.min(1.9, Math.max(0.55, 48 / cm));
