import { describe, expect, it } from 'vitest';
import { Web, anchors } from './web';

describe('web', () => {
  it('anchors sit on the screen edge', () => {
    for (const p of anchors()) expect([p.x, p.y].some(v => v === 0 || v === 1)).toBe(true);
  });
  it('opens, retracts, and reverses smoothly', () => {
    const web = new Web(), o = { x: 0.5, y: 0.5 };
    web.toggle(o, 0);
    expect(web.amount(1000)).toBe(1);
    web.toggle(o, 2000);
    expect(web.amount(3000)).toBe(0);
    web.toggle(o, 4000);
    const half = web.amount(4300);
    web.toggle(o, 4300);
    expect(web.amount(4300)).toBeCloseTo(half);
  });
});
