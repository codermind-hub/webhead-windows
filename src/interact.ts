import type { P } from './gesture';

const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** All four fingers curled. The thumb is ignored, so any comfortable fist works. */
export const isFist = (p: P[]) =>
  [[8, 6], [12, 10], [16, 14], [20, 18]].every(([tip, joint]) => d(p[tip], p[0]) < 1.1 * d(p[joint], p[0]));

export type Target = { name: string; x: number; y: number; radius: number };
/** `size` is how large the hand looks. It shrinks as the hand moves back from the camera. */
export type Hand = { x: number; y: number; fist: boolean; size?: number } | null;

/** A fast pull blurs the picture, so a hand may go missing this long, in ms, without losing its grip. */
const BLUR = 300;
/** Pulling back towards yourself makes the hand look this much smaller. */
const PULLED_BACK = 0.78;

export class Interaction {
  hover: string | null = null;
  grabbed: string | null = null;
  private hoverAt = 0;
  private seenAt = -Infinity;
  private from = { x: 0, y: 0, size: 0 };
  private since: number | null = null;
  private smaller = 0;

  /** Aim with an open hand, close to grab, pull to launch. Returns the app to launch. */
  update(hand: Hand, targets: Target[], now: number, yank: number): string | null {
    if (!hand) { // a hand that stays lost never launches
      if (now - this.seenAt > BLUR) this.reset();
      return null;
    }
    this.seenAt = now;
    if (this.grabbed) {
      if (!hand.fist) {
        this.since ??= now;
        if (now - this.since >= 150) this.reset(); // opened without pulling: let go
        return null;
      }
      this.since = null;
      this.smaller = hand.size && this.from.size && hand.size < this.from.size * PULLED_BACK ? this.smaller + 1 : 0;
      if (Math.hypot(hand.x - this.from.x, hand.y - this.from.y) < yank && this.smaller < 2) return null;
      const name = this.grabbed;
      this.reset();
      return name;
    }
    if (!hand.fist) {
      // Magnetic aim: the closest app within twice its size.
      const gap = (t: Target) => Math.hypot(t.x - hand.x, t.y - hand.y) / t.radius;
      const near = targets.filter(t => gap(t) < 2).sort((a, b) => gap(a) - gap(b))[0];
      if (near) { this.hover = near.name; this.hoverAt = now; }
      else if (now - this.hoverAt > 600) this.hover = null;
      this.since = null;
    } else if (this.hover && now - this.hoverAt < 600) {
      this.since ??= now;
      if (now - this.since >= 80) {
        this.grabbed = this.hover;
        this.from = { x: hand.x, y: hand.y, size: hand.size ?? 0 };
        this.since = null; this.smaller = 0;
      }
    }
    return null;
  }

  reset() { this.hover = this.grabbed = this.since = null; this.smaller = 0; }
}
