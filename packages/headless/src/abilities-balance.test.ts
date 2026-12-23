import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import { computeJumpScore, type ScoredOutcome } from '@esj/scoring';
import { ABILITY_KEYS, NO_ABILITIES, type Abilities } from '@esj/sim';
import { runJumpOnHill } from './runner.ts';

/**
 * No trait may be the one to have (Phase 13): in practised hands every full trade
 * of two points has to come out about even, on every size of hill. Same winds and
 * the same pilot for both sides, so a handful of jumps is enough to compare.
 */
const N = 12;

function meanPoints(hillId: string, abilities: Abilities): { points: number; falls: number } {
  const hill = getHill(hillId);
  let points = 0;
  let falls = 0;
  for (let i = 0; i < N; i++) {
    const r = runJumpOnHill(hill, {
      hillId,
      profileId: 'sport',
      windSeed: 1000 + i * 17,
      seed: 50 + i,
      humanKeyboard: {},
      skill: { timingSigmaM: 1.2 },
      abilities,
    });
    const land = r.events.find((e) => e.kind === 'landing');
    if (r.outcome === 'fall' || r.outcome === 'crash') falls++;
    points += computeJumpScore(
      { kM: hill.kM, hsM: hill.hsM, windFactorHeadMs: hill.scoring?.windFactorHeadMs },
      {
        distanceM: r.distanceM,
        outcome: r.outcome as ScoredOutcome,
        telemarkQuality: land?.kind === 'landing' ? land.telemarkQuality : 0,
        flight: r.telemetry.filter((f) => f.phase === 'flight'),
        avgWindMs: r.flightAvgWindMs,
        seed: i,
      },
    ).totalPoints;
  }
  return { points: points / N, falls };
}

describe('traits are a trade, not a gift', () => {
  for (const hill of ['frenstat-106', 'oberstdorf-137', 'planica-240'])
    it(`every two-point trade stays within 2.5 % on ${hill}`, () => {
      const base = meanPoints(hill, NO_ABILITIES);
      for (const up of ABILITY_KEYS)
        for (const down of ABILITY_KEYS) {
          if (up === down) continue;
          const got = meanPoints(hill, { ...NO_ABILITIES, [up]: 2, [down]: -2 });
          const share = got.points / base.points - 1;
          expect(Math.abs(share), `${up} for ${down}: ${(share * 100).toFixed(1)} %`).toBeLessThan(
            0.025,
          );
          expect(got.falls, `${up} for ${down}`).toBeLessThanOrEqual(base.falls + 1);
        }
    });
});
