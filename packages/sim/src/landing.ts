import { DEG_TO_RAD } from '@esj/shared';
import type { LandingParams } from './tuning.ts';
import type { LandingOutcome } from './types.ts';

/**
 * Landing outcome matrix — pure classification of a contact event.
 *
 * Calibrated against measured landing loads (physics.md §7): telemark landings
 * routinely absorb 1.5–3× body weight (≈ 4–7 m/s normal velocity) — those loads
 * are NORMAL landings, not failures. "Jump-out" is therefore *positional*: it
 * means landing beyond the hill-size point (outside the designed landing zone),
 * never a mere load threshold. Loads only decide telemark vs landed vs fall:
 * above `telemarkMaxNormalMs` (or beyond style mismatch) a telemark degrades to
 * a plain landing, and without telemark it becomes a fall.
 * [seed→cal] thresholds live in TuningProfile.landing.
 */
export function classifyLanding(
  vnMs: number,
  mismatchRad: number,
  telemarkOk: boolean,
  l: LandingParams,
  flewOffEnd: boolean,
  beyondHs: boolean,
): LandingOutcome {
  if (flewOffEnd) return 'crash';
  const hardFall = mismatchRad > l.maxMismatchDeg * DEG_TO_RAD + 0.06;
  if (vnMs > l.fallNormalMs || hardFall) return 'fall';
  if (beyondHs) return telemarkOk ? 'jump-out' : 'fall'; // landed outside the designed zone
  const hardLanding = vnMs > l.telemarkMaxNormalMs || mismatchRad > l.maxMismatchDeg * DEG_TO_RAD;
  if (hardLanding) return telemarkOk ? 'landed' : 'fall';
  return telemarkOk ? 'telemark' : 'landed';
}
