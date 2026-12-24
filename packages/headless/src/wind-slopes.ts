import type { HillDefinition } from '@esj/hills';
import { meterValue } from '@esj/scoring';
import { runJumpOnHill } from './runner.ts';

/**
 * What the wind of a flight does to its length (Phase 22, ADR-0024). One flawless pilot
 * jumps in many winds, so that nothing but the wind differs; the distance is then set
 * against the mean headwind met in the air, the very number the wind points go by.
 * `cli.ts wind` prints the table kept in `packages/hills/src/wind-slopes.ts`.
 */
export interface WindSample {
  windMs: number;
  distanceM: number;
}

export function windSamples(hill: HillDefinition, n: number, firstSeed = 20_000): WindSample[] {
  const out: WindSample[] = [];
  for (let i = 0; i < n; i++) {
    const r = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: 'sport',
      telemetryEvery: 100_000,
      seed: 1,
      windSeed: firstSeed + i,
      skill: { timingSigmaM: 0, alphaSigmaDeg: 0, telemarkSkipChance: 0 },
    });
    if (r.outcome !== 'fall' && r.outcome !== 'crash')
      out.push({ windMs: r.flightAvgWindMs, distanceM: r.distanceM });
  }
  return out;
}

const mean = (v: readonly number[]): number => v.reduce((a, x) => a + x, 0) / v.length;

/** Metres per m/s of headwind: least squares through the samples. */
export function windSlope(samples: readonly WindSample[]): number {
  const w = mean(samples.map((s) => s.windMs));
  const d = mean(samples.map((s) => s.distanceM));
  let cov = 0;
  let varW = 0;
  for (const s of samples) {
    cov += (s.windMs - w) * (s.distanceM - d);
    varW += (s.windMs - w) ** 2;
  }
  return cov / varW;
}

/** Spread (σ, points) that the wind alone leaves in the scores of one flawless pilot,
 *  when `pointsPerMs` are taken for every m/s of headwind. */
export function windLottery(
  hill: HillDefinition,
  samples: readonly WindSample[],
  pointsPerMs: number,
): number {
  const p = samples.map((s) => s.distanceM * meterValue(hill.kM) - s.windMs * pointsPerMs);
  const m = mean(p);
  return Math.sqrt(mean(p.map((x) => (x - m) ** 2)));
}
