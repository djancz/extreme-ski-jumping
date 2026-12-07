export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}

/** Smooth exponential approach (frame-rate independent given dt). */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/**
 * Guard against NaN/Infinity creeping into the simulation.
 * Throws with context so numerical bugs fail loudly in tests instead of
 * producing silently broken jumps.
 */
export function assertFinite(value: number, what: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Non-finite simulation value: ${what} = ${value}`);
  }
  return value;
}
