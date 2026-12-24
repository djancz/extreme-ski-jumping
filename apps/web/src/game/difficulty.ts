import type { BotDef } from './meet.ts';
import { msg } from '../i18n.ts';

/**
 * Difficulty axes (Phase 2 M20), per game-design §6: "difficulty controls
 * skill/consistency/risk". This axis is RIVAL field strength only — it scales
 * the measured bot σ ladder (meet.ts); the player's physics is untouched by
 * it. The player-facing axis is the assist level (sim assistFactors), surfaced
 * separately in the HUD and honestly tagged into records (ADR-0007).
 *
 * `world-cup` is the identity: today's ladder was calibrated as the measured
 * keyboard-human field (ADR-0011), so the default build
 * behaves bit-identically to pre-M20.
 */

export type DifficultyTier = 'club' | 'continental' | 'world-cup' | 'legend';

export const DIFFICULTY_TIERS: readonly DifficultyTier[] = [
  'club',
  'continental',
  'world-cup',
  'legend',
];

export const DEFAULT_DIFFICULTY: DifficultyTier = 'world-cup';

export const DIFFICULTY_LABELS: Record<DifficultyTier, string> = {
  club: msg('Club'),
  continental: msg('Continental Cup'),
  'world-cup': msg('World Cup'),
  legend: msg('Legend'),
};

export function isDifficultyTier(v: unknown): v is DifficultyTier {
  return (DIFFICULTY_TIERS as readonly string[]).includes(String(v));
}

interface TierScale {
  /** Takeoff-timing σ multiplier (m of press error). */
  timingMul: number;
  /** Attitude-noise σ multiplier (deg). */
  alphaMul: number;
  /** Added probability of skipping the telemark (riskier, sloppier field). */
  skipAdd: number;
}

/**
 * Multipliers on the same fictional-athlete ladder, weakest field first.
 * Legend compresses toward — but never below — a superhuman floor, so the
 * field stays beatable and the σ ladder keeps its ordering at every tier.
 */
const SCALE: Record<DifficultyTier, TierScale> = {
  club: { timingMul: 2.6, alphaMul: 2.0, skipAdd: 0.25 },
  continental: { timingMul: 1.6, alphaMul: 1.4, skipAdd: 0.1 },
  'world-cup': { timingMul: 1, alphaMul: 1, skipAdd: 0 },
  legend: { timingMul: 0.5, alphaMul: 0.5, skipAdd: 0 },
};

/** Superhuman floor: tighter pilot noise than the ladder's elite tier. */
const TIMING_FLOOR_M = 0.25;
const ALPHA_FLOOR_DEG = 0.5;
/** A field that skips telemark more often is weaker, not harder. */
const SKIP_CAP = 0.6;

/** Scale a bot roster to a tier — pure, order-preserving, non-mutating. */
export function scaleBots<T extends BotDef>(tier: DifficultyTier, bots: readonly T[]): T[] {
  const s = SCALE[tier];
  return bots.map((b) => ({
    ...b,
    timingSigmaM: Math.max(TIMING_FLOOR_M, b.timingSigmaM * s.timingMul),
    alphaSigmaDeg: Math.max(ALPHA_FLOOR_DEG, b.alphaSigmaDeg * s.alphaMul),
    telemarkSkipChance: Math.min(SKIP_CAP, b.telemarkSkipChance + s.skipAdd),
  }));
}
