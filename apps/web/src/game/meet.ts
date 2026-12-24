import { runJumpOnHill, type JumpResult } from '@esj/headless';
import type { HillDefinition } from '@esj/hills';
import type { Abilities, ProfileId } from '@esj/sim';
import { computeJumpScore, type JumpScore, type ScoredOutcome } from '@esj/scoring';
import { scaleBots, type DifficultyTier } from './difficulty.ts';
import { conditionsOf, gateInput, PLAIN_SLOT, scoreParams, type Slot } from './start-gate.ts';

/**
 * Bot competition (Phase 2 M9): opponents jump the same hill under the same
 * physics profile via the deterministic headless runner, each facing their own
 * seeded wind — exactly like a real competition round, where wind
 * compensation (ruleset-fis-v1) levels the playing field. Competitors are
 * FICTIONAL athletes (no real-name likenesses); skill tiers mirror the
 * measured keyboard-human ladder (docs/physics.md).
 *
 * timingSigmaM was re-scaled ×1.7 (2026-12-07) when realistic takeoff τ
 * widened 0.085 → 0.15 s: a metre of timing error now costs less distance,
 * so the same distance-spread tiers need proportionally wider press spread.
 * Verified headless: per-bot distance σ on proto-100/Willingen matches the
 * pre-change ladder (0.8–6.0 m / 1.6–8.9 m).
 */

export interface BotDef {
  name: string;
  country: string;
  timingSigmaM: number;
  alphaSigmaDeg: number;
  telemarkSkipChance: number;
  /** Set for athletes of the World Cup field: who they are and what they can do. */
  athleteId?: string;
  abilities?: Abilities;
}

export const BOTS: readonly BotDef[] = [
  {
    name: 'E. Solheim',
    country: 'NOR',
    timingSigmaM: 0.7,
    alphaSigmaDeg: 1.0,
    telemarkSkipChance: 0,
  },
  {
    name: 'K. Aaltonen',
    country: 'FIN',
    timingSigmaM: 1.2,
    alphaSigmaDeg: 1.5,
    telemarkSkipChance: 0,
  },
  {
    name: 'M. Novák',
    country: 'CZE',
    timingSigmaM: 2.0,
    alphaSigmaDeg: 2.0,
    telemarkSkipChance: 0,
  },
  {
    name: 'T. Gruber',
    country: 'AUT',
    timingSigmaM: 3.1,
    alphaSigmaDeg: 2.5,
    telemarkSkipChance: 0.1,
  },
  {
    name: 'J. Duval',
    country: 'FRA',
    timingSigmaM: 4.4,
    alphaSigmaDeg: 3.0,
    telemarkSkipChance: 0.3,
  },
];

export interface Competitor {
  name: string;
  athleteId?: string;
  country: string;
  isPlayer: boolean;
  distanceM: number;
  outcome: string;
  points: number;
}

export interface MeetResult extends Competitor {
  score: JumpScore;
}

export function scoreJumpResult(
  hill: HillDefinition,
  r: JumpResult,
  judgeSeed: number,
  start: Slot & { request: number } = { ...PLAIN_SLOT, request: 0 },
): JumpScore {
  const land = r.events.find((e) => e.kind === 'landing');
  const teleQ = land && land.kind === 'landing' ? land.telemarkQuality : 0;
  return computeJumpScore(scoreParams(hill), {
    ...gateInput(start, start.request),
    distanceM: r.distanceM,
    outcome: r.outcome as ScoredOutcome,
    telemarkQuality: teleQ,
    flight: r.telemetry
      .filter((f) => f.phase === 'flight')
      .map((f) => ({ alphaDeg: f.alphaDeg, wobble: f.wobble, vOpen: f.vOpen })),
    avgWindMs: r.flightAvgWindMs,
    seed: judgeSeed,
  });
}

/** All bots jump this hill/profile with per-jump-seeded winds. ~1 ms per bot.
 *  The difficulty tier scales the σ ladder (difficulty.ts) — seeds and wind
 *  are untouched, so a weaker field fails in exactly the measured ways. */
export function buildMeet(
  hill: HillDefinition,
  profileId: ProfileId,
  jumpIndex: number,
  difficulty: DifficultyTier,
  /** Only the first (strongest) rivals; default the whole roster. */
  count = BOTS.length,
  bots: readonly BotDef[] = BOTS,
  /** Gate and wind of the round, the same for everybody. */
  slot: Slot = PLAIN_SLOT,
): MeetResult[] {
  const roster = scaleBots(difficulty, bots.slice(0, count));
  return roster.map((b, i) => {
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
      abilities: b.abilities,
      start: conditionsOf(slot, 0),
    });
    const score = scoreJumpResult(hill, r, 8000 + k, { ...slot, request: 0 });
    return {
      name: b.name,
      ...(b.athleteId ? { athleteId: b.athleteId } : {}),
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

// ── 2-round competition (Phase 2 exit structure) ────────────────────────────

export interface CompEntry {
  name: string;
  athleteId?: string;
  country: string;
  isPlayer: boolean;
  /** Per-round measured distance; null = not jumped yet. */
  dist: (number | null)[];
  /** Per-round points; null = not jumped yet. */
  pts: (number | null)[];
}

export interface CompStanding {
  row: CompEntry;
  total: number; // sum of jumped rounds (unjumped = 0, provisional)
  rank: number; // 1-based position in the displayed standings
}

/** Total-point standings, real-world style: rounds add up, leader on top. */
export function compStandings(entries: CompEntry[]): CompStanding[] {
  const totals = entries.map((row) => ({
    row,
    total: row.pts.reduce<number>((acc, p) => acc + (p ?? 0), 0),
  }));
  totals.sort((a, b) => b.total - a.total);
  return totals.map((t, i) => ({ ...t, rank: i + 1 }));
}

export function compPlayerRank(entries: CompEntry[]): number | null {
  return compStandings(entries).find((s) => s.row.isPlayer)?.rank ?? null;
}

/** Live multi-round competition state (1 round = quick meet, 2 = competition). */
export interface MeetState {
  bots: readonly BotDef[];
  rounds: number;
  roundIdx: number; // current round, 0-based
  /** fields[r] = bot results of round r (only for jumped/started rounds). */
  fields: (MeetResult[] | undefined)[];
  playerPts: (number | null)[];
  playerDist: (number | null)[];
  /** Gate and wind of the current round. */
  slot: Slot;
}

export function newMeetState(rounds: number, bots: readonly BotDef[] = BOTS): MeetState {
  return {
    bots,
    rounds,
    roundIdx: 0,
    fields: [],
    playerPts: Array<number | null>(rounds).fill(null),
    playerDist: Array<number | null>(rounds).fill(null),
    slot: PLAIN_SLOT,
  };
}

/** Deterministic field for one round: same hill/profile/jumpIndex → same rivals. */
export function jumpRound(
  hill: HillDefinition,
  profileId: ProfileId,
  jumpIndex: number,
  roundIdx: number,
  difficulty: DifficultyTier,
  bots: readonly BotDef[] = BOTS,
  slot: Slot = PLAIN_SLOT,
): MeetResult[] {
  const k = jumpIndex + roundIdx * 991;
  return buildMeet(hill, profileId, k, difficulty, bots.length, bots, slot);
}

/** All competitors with per-round results (null = round not jumped yet). */
export function meetEntries(s: MeetState): CompEntry[] {
  const rows: CompEntry[] = s.bots.map((b, i) => ({
    name: b.name,
    ...(b.athleteId ? { athleteId: b.athleteId } : {}),
    country: b.country,
    isPlayer: false,
    dist: Array.from({ length: s.rounds }, (_, r) => s.fields[r]?.[i]?.distanceM ?? null) as (
      number | null
    )[],
    pts: Array.from({ length: s.rounds }, (_, r) => s.fields[r]?.[i]?.points ?? null) as (
      number | null
    )[],
  }));
  rows.push({
    name: 'YOU',
    country: '',
    isPlayer: true,
    dist: s.playerDist.map((d, r) => (s.fields[r] ? d : null)),
    pts: s.playerPts.map((p, r) => (s.fields[r] ? p : null)),
  });
  return rows;
}
