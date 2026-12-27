import { describe, expect, it } from 'vitest';
import { Hand, Interaction } from './interact';

const targets = [{ name: 'Brave', x: 100, y: 100, radius: 60 }];
const hand = (y: number, fist: boolean) => ({ x: 100, y, fist });
const run = (frames: Hand[]) => {
  const i = new Interaction();
  return frames.map((f, n) => i.update(f, targets, 1000 + n * 100, 80)).find(Boolean) ?? null;
};
const open = hand(100, false), shut = hand(100, true);

describe('aim, grab, yank', () => {
  it('launches on a yank', () => expect(run([open, shut, shut, hand(250, true)])).toBe('Brave'));
  it('needs a real yank', () => expect(run([open, shut, shut, hand(130, true)])).toBeNull());
  it('lets go when the hand opens', () => expect(run([open, shut, shut, open, open, open, hand(250, true)])).toBeNull());
  it('survives a frame blurred by a fast pull', () => expect(run([open, shut, shut, null, hand(250, true)])).toBe('Brave'));
  it('never launches while the hand is missing', () => expect(run([open, shut, shut, null, null])).toBeNull());
  it('lets go of a hand that stays lost', () => expect(run([open, shut, shut, null, null, null, null, hand(250, true)])).toBeNull());
  it('keeps its aim through one missed frame', () => expect(run([open, null, shut, shut, hand(250, true)])).toBe('Brave'));
  it('launches when the fist is pulled back from the camera', () => {
    const at = (size: number, fist = true) => ({ x: 100, y: 100, fist, size });
    expect(run([at(0.4, false), at(0.4), at(0.4), at(0.36), at(0.3), at(0.29)])).toBe('Brave');
    expect(run([at(0.4, false), at(0.4), at(0.4), at(0.36), at(0.3), at(0.4), at(0.3), at(0.4)])).toBeNull(); // flicker
  });
  it('ignores a fist that never aimed', () => expect(run([shut, shut, hand(250, true)])).toBeNull());
});
