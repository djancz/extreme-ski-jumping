import { runJumpOnHill, type JumpResult } from '@esj/headless';
import type { HillDefinition } from '@esj/hills';
import { computeJumpScore, type JumpScore, type ScoredOutcome } from '@esj/scoring';

/**
 * Bot competition (Phase 2 M9): opponents jump the same hill under the same
 * physics profile via the deterministic headless runner, each facing their own
 * seeded wind — exactly like a real competition round, where wind
 * compensation (ruleset-fis-v1) levels the playing field. Competitors are
 * FICTIONAL athletes (no real-name likenesses); skill tiers mirror the
 * measured keyboard-human ladder (docs/physics.md).
 */

export interface BotDef {
  name: string;
  country: string;
  timingSigmaM: number;
  alphaSigmaDeg: number;
  telemarkSkipChance: number;
}

export const BOTS: readonly BotDef[] = [
  {
    name: 'E. Solheim',
    country: 'NOR',
    timingSigmaM: 0.4,
    alphaSigmaDeg: 1.0,
    telemarkSkipChance: 0,
  },
  {
    name: 'K. Aaltonen',
    country: 'FIN',
    timingSigmaM: 0.7,
    alphaSigmaDeg: 1.5,
    telemarkSkipChance: 0,
  },
  {
    name: 'M. Novák',
    country: 'CZE',
    timingSigmaM: 1.2,
    alphaSigmaDeg: 2.0,
    telemarkSkipChance: 0,
  },
  {
    name: 'T. Gruber',
    country: 'AUT',
    timingSigmaM: 1.8,
    alphaSigmaDeg: 2.5,
    telemarkSkipChance: 0.1,
  },
  {
    name: 'J. Duval',
    country: 'FRA',
    timingSigmaM: 2.6,
    alphaSigmaDeg: 3.0,
    telemarkSkipChance: 0.3,
  },
];

export interface Competitor {
  name: string;
  country: string;
  isPlayer: boolean;
  distanceM: number;
  outcome: string;
  points: number;
}

export interface MeetResult extends Competitor {
  score: JumpScore;
}

export function scoreJumpResult(hill: HillDefinition, r: JumpResult, judgeSeed: number): JumpScore {
  const land = r.events.find((e) => e.kind === 'landing');
  const teleQ = land && land.kind === 'landing' ? land.telemarkQuality : 0;
  return computeJumpScore(
    { kM: hill.kM, hsM: hill.hsM },
    {
      distanceM: r.distanceM,
      outcome: r.outcome as ScoredOutcome,
      telemarkQuality: teleQ,
      flight: r.telemetry
        .filter((f) => f.phase === 'flight')
        .map((f) => ({ alphaDeg: f.alphaDeg, wobble: f.wobble, vOpen: f.vOpen })),
      avgWindMs: r.flightAvgWindMs,
      seed: judgeSeed,
    },
  );
}

/** All bots jump this hill/profile with per-jump-seeded winds. ~1 ms per bot. */
export function buildMeet(
  hill: HillDefinition,
  profileId: 'realistic' | 'arcade' | 'extreme',
  jumpIndex: number,
): MeetResult[] {
  return BOTS.map((b, i) => {
    const k = jumpIndex * 7 + i;
    const r = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId,
      seed: 7000 + k,
      windSeed: 4000 + k,
      skill: {
        timingSigmaM: b.timingSigmaM,
        alphaSigmaDeg: b.alphaSigmaDeg,
        telemarkSkipChance: b.telemarkSkipChance,
      },
    });
    const score = scoreJumpResult(hill, r, 8000 + k);
    return {
      name: b.name,
      country: b.country,
      isPlayer: false,
      distanceM: r.distanceM,
      outcome: r.outcome,
      points: score.totalPoints,
      score,
    };
  });
}

/** Player's rank among bots, 1-based; null while the jump is unfinished. */
export function playerRank(bots: MeetResult[], playerPoints: number | null): number | null {
  if (playerPoints === null) return null;
  return bots.filter((b) => b.points > playerPoints).length + 1;
}
