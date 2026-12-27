export type XY = { x: number; y: number };
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** n points around the screen edge (0..1), in order, slightly uneven. */
export function anchors(n = 16): XY[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (((i + 0.5 + Math.sin(i * 7.3) * 0.3) / n) * 4) % 4;
    const side = Math.floor(t), f = t - side;
    return [{ x: f, y: 0 }, { x: 1, y: f }, { x: 1 - f, y: 1 }, { x: 0, y: 1 - f }][side];
  });
}

export class Web {
  open = false;
  private from = 0;
  private start = -1e9;
  origin: XY = { x: 0.5, y: 0.5 };
  readonly points = anchors();

  amount(now: number) {
    const t = clamp((now - this.start) / (this.open ? 650 : 450));
    return this.from + ((this.open ? 1 : 0) - this.from) * t;
  }

  toggle(origin: XY, now: number) {
    this.from = this.amount(now);
    this.open = !this.open;
    this.start = now;
    if (this.open && this.from === 0) this.origin = { ...origin };
  }

  reset() { this.open = false; this.from = 0; this.start = -1e9; }

  /** Seconds since the last toggle. */
  since(now: number) { return (now - this.start) / 1000; }
}
