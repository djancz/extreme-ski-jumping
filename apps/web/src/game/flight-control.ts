import { clamp } from '@esj/shared';
import { msg, t } from '../i18n.ts';

/**
 * Mouse flight control (M17; control model rebuilt in M18). With M16/M17
 * the flight did not feel under control, and the closed-loop
 * gate showed why: (1) a pilot reacting to α 150 ms late on the old
 * proportional law launches, swims and rides ~4° below the line they hold;
 * (2) the pointer was an altimeter with an invisible calibration (screen
 * height ≙ 12–54°) — a scripted pilot can read α exactly, a human cannot.
 *
 * M18 model: the pointer AIMs relative to the corridor ribbon — screen centre
 * means "ride the ribbon's racing line", offset from centre means offset from
 * it, in degrees. The pilot sees the ribbon, points at it, and the follow
 * loop flies the ski there. The loop itself (FollowLoop) closes the attitude
 * error at a reaction-delay-safe rate, cancels the ski's own motion, feeds
 * forward the pointer's motion, and trims steady-state aero lag with a slow,
 * anti-wound-up integral term.
 *
 * These pure mappings turn pointer input into the sim's continuous `pitch`
 * command (−1..1) — the simulation itself does not know which device produced
 * it (determinism contract unchanged).
 *
 * Modes:
 *  hold       keys trim a held attitude target; FollowLoop flies there
 *             (Phase 7 default — see controls.ts AttitudeHold)
 *  keyboard   keys own pitch rate directly (classic bang-bang)
 *  follow     pointer aims relative to the ribbon; the loop flies there
 *  drag       vertical pointer velocity = pitch rate request (feather input;
 *             still pointer → neutral)
 */

export type FlightControlMode = 'hold' | 'keyboard' | 'follow' | 'drag';
export const FLIGHT_MODES: readonly FlightControlMode[] = ['hold', 'keyboard', 'follow', 'drag'];

/** Menu names: the device first, then what the player does with it. */
export const FLIGHT_MODE_LABELS: Record<FlightControlMode, string> = {
  hold: msg('Keys: steady (recommended)'),
  keyboard: msg('Keys: raw (hard)'),
  follow: msg('Mouse: point'),
  drag: msg('Mouse: push (hard)'),
};

/** One short plain-language explanation per mode, shown under the selector.
 *  `up`/`down` are the player's live key labels. */
export function flightModeHint(mode: FlightControlMode, up: string, down: string): string {
  switch (mode) {
    case 'hold':
      return t(
        'Tap {up} or {down} to set the ski angle; the jumper holds it. Raise it little by little as the green band climbs.',
        { up, down },
      );
    case 'keyboard':
      return t(
        '{up} and {down} turn the skis directly and nothing holds them for you. Hold {up} too long and the jump stalls.',
        { up, down },
      );
    case 'follow':
      return t(
        'Aim with the cursor height. The middle of the screen rides the ideal line; higher or lower tilts the skis off it.',
      );
    case 'drag':
      return t(
        'Move the mouse up or down to tilt the skis, no button needed. When it stops, nothing holds them for you.',
      );
  }
}

/** Half-span of pointer-aim authority around the ribbon line, in deg [~]:
 * ±18° reaches past the band edges (±7°) and the stall edge with headroom. */
export const AIM_HALF_SPAN_DEG = 18;
/** Time the follow loop allows itself to close an attitude error [~→cal M18]. */
export const FOLLOW_LEAD_S = 0.25;
/** Attitude-rate demand clamp in deg/s [~]: near the sim's full authority. */
export const FOLLOW_MAX_RATE_DEG_S = 60;
/** Rate-feedback overweight [~→cal M18]: small — the delayed rate channel
 * adds phase lag at this plant's crossover, so it only trims, never steers. */
export const FOLLOW_RATE_GAIN = 0.25;
/** How far ahead the pilot extrapolates α (≈ reaction time) [~→cal M18]. */
export const FOLLOW_PREDICT_S = 0.15;
/** Integral time of the trim term [~→cal M18]: deliberately slow (~1 rad/s)
 * so the reaction-delayed human never fights it. */
export const FOLLOW_INTEGRAL_S = 0.6;
/** Integrate only inside this error band (anti-windup): during aggressive
 * manoeuvres the pointer legitimately runs ahead of α, and accumulating that
 * error would hold full attitude AFTER the flick ends — measured a +10° hang
 * that rode the jumper out of the corridor top and crashed the jump. */
export const FOLLOW_INTEGRAL_BAND_DEG = 2;
/** Integral-term authority clamp in rate-demand units (deg/s). */
const FOLLOW_INTEGRAL_RATE_CLAMP_DEG_S = 25;
/** Pointer speed (px/s of upward motion) demanding full pitch-up. */
export const DRAG_FULL_PX_S = 550;

export function isFlightControlMode(v: string | null | undefined): v is FlightControlMode {
  return FLIGHT_MODES.includes(v as FlightControlMode);
}

/**
 * Pointer aim (M18): normalized pointer height (0 = top, 1 = bottom) as an
 * aim offset around the ribbon's racing line — the only corridor reference a
 * human can actually see — mapped linearly to ±AIM_HALF_SPAN_DEG around it.
 */
export function alphaAimFromPointer(ny: number, bandDeg: number): number {
  return bandDeg + (0.5 - clamp(ny, 0, 1)) * 2 * AIM_HALF_SPAN_DEG;
}

/** Inverse: where to point for attitude `alphaDeg` riding band `bandDeg`
 * (scripted pilots/tests; 0 = top of view, 1 = bottom). */
export function pointerForAim(alphaDeg: number, bandDeg: number): number {
  return clamp(0.5 - (alphaDeg - bandDeg) / (2 * AIM_HALF_SPAN_DEG), 0, 1);
}

/**
 * Follow law: rate command with own-rate cancellation and target-rate feed
 * forward. The attitude plant integrates `pitch` at ~pitchRateDegS, so
 * (wantedRate − currentRate)/pitchRateDegS is the authority that produces the
 * wanted rate; the demand closes the error over leadS and clamps at
 * FOLLOW_MAX_RATE_DEG_S. All rate arguments are deg/s, α convention (up = +).
 */
export function followPitchCmd(
  targetDeg: number,
  alphaDeg: number,
  targetRateDegS = 0,
  alphaRateDegS = 0,
  pitchRateDegS = 45,
  leadS = FOLLOW_LEAD_S,
): number {
  const wantedRateDegS = clamp(
    (targetDeg - alphaDeg) / leadS + targetRateDegS,
    -FOLLOW_MAX_RATE_DEG_S,
    FOLLOW_MAX_RATE_DEG_S,
  );
  return clamp((wantedRateDegS - alphaRateDegS) / pitchRateDegS, -1, 1);
}

/** Drag law: smoothed vertical pointer velocity → pitch command. */
export function dragPitchCmd(pointerVelUpPxS: number): number {
  return clamp(pointerVelUpPxS / DRAG_FULL_PX_S, -1, 1);
}

/**
 * Rate estimate: EMA derivative over a stream of samples.
 */
export class RateEstimator {
  private prev = Number.NaN;
  rate = 0;

  sample(value: number, dtS: number): number {
    if (Number.isFinite(this.prev) && dtS > 1e-4) {
      const inst = (value - this.prev) / dtS;
      this.rate = this.rate * 0.4 + inst * 0.6; // fast-tracking EMA [~]
    }
    this.prev = value;
    return this.rate;
  }

  reset(): void {
    this.prev = Number.NaN;
    this.rate = 0;
  }
}

/**
 * Stateful follow loop (M18). The pilot flies the attitude FOLLOW_PREDICT_S
 * ahead — α + αRate·τ is where the ski will be at the end of their reaction
 * time, so errors shrink in real time and brakes arrive before the overshoot
 * — cancels a small share of the observed rate, feeds the pointer's own rate
 * forward at gain 1 (proprioception carries no reaction delay), and trims the
 * aero plant's steady-state pull with the slow integral term.
 */
export class FollowLoop {
  private readonly alphaRate = new RateEstimator();
  private readonly targetRate = new RateEstimator();
  private errSumDegS = 0;
  private pitchRateDegS: number;
  private readonly leadS: number;
  private readonly integralS: number;
  private readonly rateGain: number;
  private readonly predictS: number;

  constructor(
    pitchRateDegS = 45,
    leadS = FOLLOW_LEAD_S,
    integralS = FOLLOW_INTEGRAL_S,
    rateGain = FOLLOW_RATE_GAIN,
    predictS = FOLLOW_PREDICT_S,
  ) {
    this.pitchRateDegS = pitchRateDegS;
    this.leadS = leadS;
    this.integralS = integralS;
    this.rateGain = rateGain;
    this.predictS = predictS;
  }

  /** One pilot update at dtS with the pilot's (delayed) view of aim and α. */
  update(targetDeg: number, alphaDeg: number, dtS: number): number {
    const aRate = this.alphaRate.sample(alphaDeg, dtS);
    const tRate = this.targetRate.sample(targetDeg, dtS);
    const predictedAlpha = alphaDeg + aRate * this.predictS;
    const err = targetDeg - predictedAlpha;
    if (this.integralS > 0 && Math.abs(err) <= FOLLOW_INTEGRAL_BAND_DEG) {
      const clampSumDegS = FOLLOW_INTEGRAL_RATE_CLAMP_DEG_S * this.integralS;
      this.errSumDegS = clamp(this.errSumDegS + err * dtS, -clampSumDegS, clampSumDegS);
    }
    const integralDemand = this.integralS > 0 ? this.errSumDegS / this.integralS : 0;
    return followPitchCmd(
      targetDeg,
      predictedAlpha,
      tRate + integralDemand,
      this.rateGain * aRate,
      this.pitchRateDegS,
      this.leadS,
    );
  }

  /** Keep the loop matched to the active tuning profile's pitch authority. */
  setPitchRate(pitchRateDegS: number): void {
    this.pitchRateDegS = pitchRateDegS;
  }

  reset(): void {
    this.alphaRate.reset();
    this.targetRate.reset();
    this.errSumDegS = 0;
  }
}

/**
 * Velocity estimate for drag mode: an EMA over pointer-move events, decaying
 * toward 0 between events so a still pointer flies neutral.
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
      const a = clamp(dt / 0.05, 0, 1); // ~50 ms time constant (M18: faster trust)
      this.velPxS = this.velPxS * (1 - a) + v * a;
    }
  }

  /** Advance decay between moves (called per frame with elapsed seconds). */
  tick(dtS: number): void {
    const halfLife = 0.06; // px velocity trust halves fast → responsive feel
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
