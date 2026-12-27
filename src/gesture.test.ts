import { describe, expect, it } from 'vitest';
import { DEFAULT_BOX, P, Trigger, isWebShooter, toScreen, usableBox, boxFrom, features, matchesTaught, usableRecording, detectPose, advice, distance, nearness } from './gesture';

// Synthetic hand: wrist at origin, fingers along y. open[i]: thumb, index, middle, ring, little.
function hand(open: boolean[]): P[] {
  const p = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  [5, 9, 13, 17].forEach((mcp, f) => {
    const x = (f - 1) * 0.2;
    p[mcp] = { x, y: 1, z: 0 };
    p[mcp + 1] = { x, y: 1.4, z: 0 };
    p[mcp + 3] = { x, y: open[f + 1] ? 1.9 : 0.8, z: 0 };
  });
  p[4] = open[0] ? { x: -1.2, y: 0.8, z: 0 } : { x: -0.2, y: 0.9, z: 0 };
  return p;
}
const run = (t: Trigger, posing: boolean, from: number, to: number) => {
  let n = 0;
  for (let now = from; now < to; now += 33) if (t.update(posing, now)) n++;
  return n;
};

describe('pose', () => {
  it('accepts only the web-shooter shape, with or without the thumb', () => {
    expect(isWebShooter(hand([true, true, false, false, true]))).toBe(true);
    expect(isWebShooter(hand([false, true, false, false, true]))).toBe(true);
    for (const other of [[true, true, true, true, true], [false, true, true, true, true], [false, false, false, false, false],
      [true, true, false, false, false], [true, false, false, false, true], [false, true, true, false, false], [true, false, false, false, false]])
      expect(isWebShooter(hand(other))).toBe(false);
  });
});
describe('relaxed pose', () => {
  it('accepts half-bent middle and ring fingers', () => {
    const p = hand([true, true, false, false, true]);
    p[12].y = p[16].y = 1.5;
    expect(isWebShooter(p)).toBe(true);
  });
});
describe('trigger', () => {
  it('fires once while held', () => expect(run(new Trigger(), true, 0, 5000)).toBe(1));
  it('ignores a brief flash', () => expect(run(new Trigger(), true, 0, 200)).toBe(0));
  it('survives a one-frame dropout', () => {
    const t = new Trigger();
    run(t, true, 0, 200); t.update(false, 200);
    expect(run(t, true, 233, 500)).toBe(1);
  });
  it('does not close the web with the pose that opened it', () => {
    const t = new Trigger(400, false);
    expect(run(t, true, 0, 5000)).toBe(0);
    run(t, false, 5000, 5500);
    expect(run(t, true, 5500, 6200)).toBe(1);
  });
  it('re-arms after release', () => {
    const t = new Trigger();
    run(t, true, 0, 600); run(t, false, 600, 1100);
    expect(run(t, true, 1100, 1800)).toBe(1);
  });
});
describe('calibration', () => {
  it('maps and clamps', () => {
    const p = toScreen(0.5, 0, DEFAULT_BOX);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.y).toBe(0);
    expect(usableBox({ x1: 0.6, y1: 0.2, x2: 0.4, y2: 0.8 })).toBe(false);
  });
});
describe('boxFrom', () => {
  it('takes corners in any order and rejects tiny areas', () => {
    expect(boxFrom({ x: 0.8, y: 0.7 }, { x: 0.2, y: 0.3 })).toEqual({ x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.7 });
    expect(boxFrom({ x: 0.5, y: 0.5 }, { x: 0.55, y: 0.9 })).toBeNull();
  });
});
describe('taught pose', () => {
  const pose = features(hand([true, true, false, false, true]));
  const open5 = features(hand([true, true, true, true, true]));
  it('matches the recorded shape but not an open hand', () => {
    expect(matchesTaught(pose, [pose])).toBe(true);
    expect(matchesTaught(open5, [pose])).toBe(false);
  });
  it('rejects a recording of the wrong shape', () => {
    expect(usableRecording(Array(30).fill(pose))).toBe(true);
    expect(usableRecording(Array(30).fill(open5))).toBe(false);
  });
});
describe('detectPose', () => {
  const pose = hand([true, true, false, false, true]);
  it('accepts the usual shape whether or not one was taught', () => {
    expect(detectPose(pose, [])).toBe(true);
    expect(detectPose(pose, [[9, 9, 9, 9, 9]])).toBe(true);
  });
  it('also accepts the way this person makes it', () => {
    const curled = hand([true, true, false, false, true]);
    curled[8].y = 1.3; // an index finger that never quite straightens
    expect(detectPose(curled, [])).toBe(false);
    expect(detectPose(curled, [features(curled)])).toBe(true);
  });
  it('never accepts an open hand or a fist, even if taught', () => {
    for (const other of [hand([true, true, true, true, true]), hand([false, false, false, false, false])])
      expect(detectPose(other, [features(other)])).toBe(false);
  });
});
describe('advice', () => {
  it('names the fingers to change', () => {
    expect(advice(hand([true, true, false, false, true]))).toBeNull();
    expect(advice(hand([true, true, true, true, true]))).toBe('Fold your two middle fingers');
    expect(advice(hand([false, false, false, false, false]))).toBe('Stick out your index and little fingers');
    expect(advice(hand([true, true, false, false, false]))).toBe('Stick out your little finger');
    expect(advice(hand([false, true, false, false, true]))).toBeNull();
  });
});
describe('distance', () => {
  // A pinhole camera 640 wide looking at a real hand, turned and moved about.
  const see = (cm: number, turn: number) => {
    const world = hand([true, true, false, false, true]).map(p => ({ x: p.x * 0.08 * Math.cos(turn) - p.y * 0.08 * Math.sin(turn), y: p.x * 0.08 * Math.sin(turn) + p.y * 0.08 * Math.cos(turn) }));
    const image = world.map(p => ({ x: 300 + (p.x * 640 * 0.86) / (cm / 100), y: 200 + (p.y * 640 * 0.86) / (cm / 100) }));
    return distance(image, world, 640);
  };
  it('measures near and far, whichever way the hand is turned', () => {
    for (const cm of [25, 50, 90]) for (const turn of [0, 1, -2]) expect(see(cm, turn)).toBeCloseTo(cm, 3);
  });
  it('makes the glove larger up close, within limits', () => {
    expect(nearness(48)).toBe(1);
    expect(nearness(30)).toBeGreaterThan(nearness(60));
    expect(nearness(5)).toBe(1.9); expect(nearness(400)).toBe(0.55);
  });
});
