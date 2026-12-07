import { DEG_TO_RAD } from '@esj/shared';
import type { LandingParams } from './tuning.ts';
import type { LandingOutcome } from './types.ts';

/**
 * Landing outcome matrix — pure classification of a contact event.
 *
 * Calibrated against measured landing loads: telemark landings routinely
 * absorb 1.5–3× body weight (≈ 4–7 m/s normal velocity) — a hard landing is
 * not a fall. Angle mismatch beyond style tolerance is.
 * [seed→cal] thresholds live in TuningProfile.landing.
 */
export function classifyLanding(
  vnMs: number,
  mismatchRad: number,
  telemarkOk: boolean,
  l: LandingParams,
  flewOffEnd: boolean,
): LandingOutcome {
  if (flewOffEnd) return 'crash';
  const hardFall = mismatchRad > l.maxMismatchDeg * DEG_TO_RAD + 0.06;
  if (vnMs > l.fallNormalMs || hardFall) return 'fall';
  const hardLanding = vnMs > l.telemarkMaxNormalMs || mismatchRad > l.maxMismatchDeg * DEG_TO_RAD;
  if (hardLanding) return telemarkOk ? 'jump-out' : 'fall';
  if (vnMs > l.jumpOutNormalMs) return telemarkOk ? 'jump-out' : 'landed';
  return telemarkOk ? 'telemark' : 'landed';
}
