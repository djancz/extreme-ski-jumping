import type { SimState } from '@esj/sim';

/**
 * Render-side interpolation between two consecutive simulation states
 * (fixed-timestep loop with interpolated presentation — roadmap M5).
 * Pure math on plain data so it is unit-testable without a DOM or WebGL.
 * When a frame straddles a phase transition we snap to the newer state:
 * blending an inrun state with a flight state would be meaningless.
 */
export function interpSimState(a: SimState, b: SimState, t: number): SimState {
  if (a.phase !== b.phase) return b;
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const lerp = (x: number, y: number): number => x + (y - x) * k;
  return {
    ...b,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    speed: lerp(a.speed, b.speed),
    vx: lerp(a.vx, b.vx),
    vy: lerp(a.vy, b.vy),
    alphaRad: lerp(a.alphaRad, b.alphaRad),
    chordRad: lerp(a.chordRad, b.chordRad),
    vOpen: lerp(a.vOpen, b.vOpen),
    wobble: lerp(a.wobble, b.wobble),
    charge: lerp(a.charge, b.charge),
    trackS: lerp(a.trackS, b.trackS),
    heightAboveSurfaceM: lerp(a.heightAboveSurfaceM, b.heightAboveSurfaceM),
    ...(a.balanceDeg !== undefined && b.balanceDeg !== undefined
      ? { balanceDeg: lerp(a.balanceDeg, b.balanceDeg) }
      : {}),
  };
}
