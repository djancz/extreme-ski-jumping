import { clamp } from '@esj/shared';

/**
 * Mouse flight control (M17). Keyboard-only corridor tracking (M16) felt
 * clumsy: bang-bang keys give no finesse
 * channel for an analog corridor. These pure mappings turn pointer input into
 * the sim's continuous `pitch` command (−1..1) — the simulation itself does
 * not know which device produced it (determinism contract unchanged).
 *
 * Modes:
 *  keyboard   keys own pitch (classic bang-bang) — the default
 *  follow     pointer height = target ski attitude; the jumper tracks it
 *             proportionally (the law the measured best pilots flew)
 *  drag       vertical pointer velocity = pitch rate request (feather input;
 *             still pointer → neutral)
 */

export type FlightControlMode = 'keyboard' | 'follow' | 'drag';
export const FLIGHT_MODES: readonly FlightControlMode[] = ['keyboard', 'follow', 'drag'];

/** Screen-spanning attitude range for pointer-height mapping. */
export const ALPHA_TOP_DEG = 54; // top edge: stall-side beyond the corridor
export const ALPHA_BOTTOM_DEG = 12; // bottom edge: fully flattened
/** Proportional gain of the follow law: full authority at this much error. */
export const FOLLOW_GAIN_DEG = 8;
/** Pointer speed (px/s of upward motion) demanding full pitch-up. */
export const DRAG_FULL_PX_S = 800;

export function isFlightControlMode(v: string | null | undefined): v is FlightControlMode {
  return FLIGHT_MODES.includes(v as FlightControlMode);
}

/** Normalized pointer height (0 = top of view, 1 = bottom) → target α in deg. */
export function alphaFromPointer(ny: number): number {
  const t = clamp(ny, 0, 1);
  return ALPHA_TOP_DEG - t * (ALPHA_TOP_DEG - ALPHA_BOTTOM_DEG);
}

/** Inverse: target α → normalized pointer height (for scripted pilots/tests). */
export function pointerForAlpha(alphaDeg: number): number {
  return clamp((ALPHA_TOP_DEG - alphaDeg) / (ALPHA_TOP_DEG - ALPHA_BOTTOM_DEG), 0, 1);
}

/** Follow law: proportional pitch toward the pointer's attitude target. */
export function followPitchCmd(targetDeg: number, alphaDeg: number): number {
  return clamp((targetDeg - alphaDeg) / FOLLOW_GAIN_DEG, -1, 1);
}

/** Drag law: smoothed vertical pointer velocity → pitch command. */
export function dragPitchCmd(pointerVelUpPxS: number): number {
  return clamp(pointerVelUpPxS / DRAG_FULL_PX_S, -1, 1);
}

/**
 * Velocity estimate for drag mode: an EMA over pointer-move events, decaying
 * toward 0 between events so a still pointer flies neutral. Consumed by the
 * engine's fixed-step loop, which never sees raw events.
 */
export class PointerVelocityEstimator {
  private velPxS = 0;
  private lastMoveMs = -1;

  /** Record a pointer move of `dyPx` (up = positive) at time `nowMs`. */
  addMove(dyPx: number, nowMs: number): void {
    const dt = this.lastMoveMs < 0 ? 0 : Math.max(1e-3, (nowMs - this.lastMoveMs) / 1000);
    this.lastMoveMs = nowMs;
    if (dt > 0) {
      const v = dyPx / dt;
      const a = clamp(dt / 0.06, 0, 1); // ~60 ms time constant
      this.velPxS = this.velPxS * (1 - a) + v * a;
    }
  }

  /** Advance decay between moves (called per frame with elapsed seconds). */
  tick(dtS: number): void {
    const halfLife = 0.08; // px velocity trust halves fast → responsive feel
    this.velPxS *= Math.pow(0.5, Math.max(0, dtS) / halfLife);
  }

  get velocityUpPxS(): number {
    return this.velPxS;
  }

  reset(): void {
    this.velPxS = 0;
    this.lastMoveMs = -1;
  }
}
