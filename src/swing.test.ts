import { expect, it } from 'vitest';
import { swing } from './swing';

it('swings back and settles', () => {
  let s = { angle: 0.5, speed: 0 }, crossed = false;
  for (let i = 0; i < 900; i++) { s = swing(s, 1 / 60, 250); crossed ||= s.angle < 0; }
  expect(crossed).toBe(true);
  expect(Math.abs(s.angle)).toBeLessThan(0.02);
});
