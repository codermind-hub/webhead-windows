import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, MESSAGE, Session } from '../app/session.js';

/** Stands in for the real windows and camera, and remembers what is switched on. */
function setup() {
  const now = { camera: false, web: false, strip: false, said: '' };
  const act = {
    log: () => {}, begin: () => { now.camera = now.strip = true; }, train: () => { now.camera = now.strip = true; },
    open: () => { now.web = true; }, close: () => {}, cameraOff: () => { now.camera = false; }, say: (r: string) => { now.said = r; },
    clear: () => { now.web = now.strip = false; },
  };
  return { s: new Session(act), now };
}
const clear = { camera: false, web: false, strip: false };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
afterEach(() => vi.useRealTimers());

describe('one press of the key', () => {
  it('looks, finds nothing, and switches everything off', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.end('missed');
    expect(now).toMatchObject({ camera: false, strip: true, said: 'missed' }); // camera first, message after
    vi.advanceTimersByTime(MESSAGE.missed + 1);
    expect(now).toMatchObject(clear); expect(s.phase).toBe('idle');
  });
  it('opens the web for the pose and closes it for the next one', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.shot({});
    expect(now.web).toBe(true);
    s.shot({}); s.closed();
    expect(now).toMatchObject(clear);
  });
  it('ignores a pose before the camera is live', () => {
    const { s, now } = setup();
    s.press(); s.shot({});
    expect(now.web).toBe(false);
  });
  it('cancels on a second press and starts again on a third', () => {
    const { s, now } = setup();
    s.press(); vi.advanceTimersByTime(1000); s.press();
    expect(now.camera).toBe(false);
    vi.advanceTimersByTime(300); s.press();
    expect(s.phase).toBe('opening'); expect(now.camera).toBe(true);
  });
  it('treats a held key as one press', () => {
    const { s } = setup();
    s.press();
    for (let t = 0; t < 3000; t += 33) { vi.advanceTimersByTime(33); if (t >= 500) s.press(); }
    expect(s.phase).toBe('opening');
  });
});

describe('nothing can get stuck', () => {
  it('gives up on a camera that never starts', () => {
    const { s, now } = setup();
    s.press(); vi.advanceTimersByTime(LIMITS.opening + MESSAGE.camera + 1);
    expect(now).toMatchObject(clear);
  });
  it('removes a web that stopped drawing', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.shot({});
    vi.advanceTimersByTime(LIMITS.silent + 1);
    expect(now).toMatchObject(clear);
  });
  it('removes a web whose closing animation never ends', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.shot({}); s.end('closed');
    vi.advanceTimersByTime(LIMITS.closing + 1);
    expect(now).toMatchObject(clear);
  });
  it('closes even a busy web after a minute', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.shot({});
    for (let t = 0; t < LIMITS.web + LIMITS.closing + 500; t += 400) { vi.advanceTimersByTime(400); s.beat(); }
    expect(now).toMatchObject(clear);
  });
  it('clears the screen at once after a crash', () => {
    const { s, now } = setup();
    s.press(); s.live(); s.shot({}); s.end('crashed');
    expect(now).toMatchObject(clear);
  });
  it('always ends with the camera off and the screen clear, whatever the order of events', () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 3000; round++) {
      const { s, now } = setup();
      for (let i = 0; i < 14; i++) {
        [() => s.press(), () => s.live(), () => s.shot({}), () => s.beat(), () => s.closed(), () => s.train('pose'),
          () => s.end(['missed', 'closed', 'launched', 'crashed', 'cancelled', 'camera', 'trained', 'hung'][pick(8)]),
          () => vi.advanceTimersByTime(pick(4000))][pick(8)]();
        if (s.phase === 'idle') expect(now).toMatchObject(clear);
        if (s.phase === 'closing') expect(now.camera).toBe(false);
      }
      vi.advanceTimersByTime(LIMITS.train + MESSAGE.camera + 5000);
      expect(s.phase).toBe('idle'); expect(now).toMatchObject(clear);
    }
  });
});
