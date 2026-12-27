export type Swing = { angle: number; speed: number };

/** Damped pendulum step. length is in pixels, dt in seconds. */
export function swing(s: Swing, dt: number, length: number): Swing {
  const speed = (s.speed - (2400 / length) * Math.sin(s.angle) * dt) * Math.exp(-0.7 * dt);
  return { angle: s.angle + speed * dt, speed };
}
