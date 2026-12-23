import { DEG_TO_RAD } from '@esj/shared';
import type { BalanceParams, LandingParams } from './tuning.ts';
import type { LandingOutcome } from './types.ts';

/**
 * Reference impact speed at which `maxMismatchDeg` is calibrated (m/s) — the
 * normal/large-hill landing speed band (docs/physics.md §7).
 */
export const MISMATCH_REF_SPEED_MS = 25;

/**
 * Trajectory-vs-slope angle limit at a given impact speed (rad).
 *
 * The angle only matters through the slope-normal load it produces
 * (vn = v·sin θ), so at low speed the same load allows a steeper angle. At or
 * above the reference speed the calibrated limit applies unchanged — every
 * normal/large/flying hill keeps its pre-Phase-7 behaviour — while small
 * hills (HS20 lands at ~15 m/s) stop being unlandable: the absolute 12° rule
 * failed the ideal runner on Rookie Valley at a soft 4.7 m/s normal speed
 * (Phase 7 review P3).
 */
export function mismatchLimitRad(l: LandingParams, speedMs: number): number {
  const base = l.maxMismatchDeg * DEG_TO_RAD;
  if (!(speedMs > 0) || speedMs >= MISMATCH_REF_SPEED_MS) return base;
  const scaled = Math.asin(Math.min(1, (Math.sin(base) * MISMATCH_REF_SPEED_MS) / speedMs));
  return Math.max(base, scaled);
}

/**
 * Landing outcome matrix — pure classification of a contact event.
 *
 * Calibrated against measured landing loads (physics.md §7): telemark landings
 * routinely absorb 1.5–3× body weight (≈ 4–7 m/s normal velocity) — those loads
 * are NORMAL landings, not failures. "Jump-out" is therefore *positional*: it
 * means landing beyond the hill-size point (outside the designed landing zone),
 * never a mere load threshold.
 *
 * Phase 7 (review P2): a hard landing without a telemark is a two-footed
 * landing — in real ski jumping a style deduction, never a fall. It used to be
 * classified as a fall, which made "no telemark" a 100 % fall rate for every
 * pilot (the ideal one landed only 0.8° inside the limit). Falls are now what
 * they are physically: an impact beyond `fallNormalMs`, or a landing so
 * crooked it exceeds the (speed-scaled) angle limit by a clear margin.
 * A hard landing can never be a telemark; scoring deducts the missing
 * telemark (@esj/scoring).
 * [seed→cal] thresholds live in TuningProfile.landing.
 */
export function classifyLanding(
  vnMs: number,
  mismatchRad: number,
  telemarkOk: boolean,
  l: LandingParams,
  flewOffEnd: boolean,
  beyondHs: boolean,
  speedMs = Infinity,
): LandingOutcome {
  if (flewOffEnd) return 'crash';
  const limit = mismatchLimitRad(l, speedMs);
  const hardFall = mismatchRad > limit + 0.06;
  if (vnMs > l.fallNormalMs || hardFall) return 'fall';
  const hardLanding = vnMs > l.telemarkMaxNormalMs || mismatchRad > limit;
  // Beyond HS (outside the designed zone): only a hard, unsupported landing
  // goes down; anything else is a positional jump-out.
  if (beyondHs) return telemarkOk || !hardLanding ? 'jump-out' : 'fall';
  if (hardLanding) return 'landed';
  return telemarkOk ? 'telemark' : 'landed';
}

/**
 * How unsettled the body is at touchdown, in degrees: the deviation from trim
 * plus what the remaining rotation is about to add (ADR-0017).
 */
export function unsteadinessDeg(devDeg: number, rateDegS: number, b: BalanceParams): number {
  return Math.abs(devDeg + rateDegS * b.rateWeightS);
}

/**
 * Balance verdict on top of the impact verdict: a settled body keeps the
 * outcome, an unsettled one stumbles out of the telemark, a badly unsettled
 * one goes down however soft the contact was.
 */
export function steadyOutcome(
  outcome: LandingOutcome,
  unsteadyDeg: number,
  b: BalanceParams,
): LandingOutcome {
  if (outcome === 'crash' || outcome === 'fall') return outcome;
  if (unsteadyDeg >= b.unsteadyFallDeg) return 'fall';
  if (outcome === 'telemark' && unsteadyDeg > b.steadyDeg) return 'landed';
  return outcome;
}
