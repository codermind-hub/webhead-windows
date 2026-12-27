import type { App } from './api';
export const PER_PAGE = 8;
/** Where an app sits, as shares of the screen. Apps in the upper row hang from a thread. */
export type Slot = App & { x: number; y: number; hang: boolean };

/** Sets the apps on a ring around the middle of the web: the first half above it, the rest below. */
export function layout(apps: App[]): Slot[] {
  const top = Math.ceil(apps.length / 2), low = apps.length - top;
  const along = (i: number, n: number) => n === 1 ? 0 : (i / (n - 1)) * 2 - 1; // -1 at the left end, 1 at the right
  const wide = (n: number) => [0, 0, 0.15, 0.27, 0.345][n];
  return apps.map((a, i) => {
    const up = i < top, u = up ? along(i, top) : along(i - top, low);
    return up ? { ...a, x: 0.5 + u * wide(top), y: 0.335 - 0.1 * (1 - u * u), hang: true } : { ...a, x: 0.5 + u * wide(low) * 0.9, y: 0.585 + 0.065 * (1 - u * u), hang: false };
  });
}
export const pages = (n: number) => Math.max(1, Math.ceil(n / PER_PAGE));

/** Holding an open hand at the left or right screen edge turns the page once. */
export class EdgeTurn {
  private side = 0; private since = 0; private done = false;
  update(x: number | null, now: number): number {
    const side = x === null ? 0 : x > 0.97 ? 1 : x < 0.03 ? -1 : 0;
    if (side !== this.side) { this.side = side; this.since = now; this.done = false; }
    if (!side || this.done || now - this.since < 600) return 0;
    this.done = true;
    return side;
  }
}
