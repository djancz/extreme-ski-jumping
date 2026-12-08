import { describe, expect, it } from 'vitest';
import { BOTS } from './meet.ts';
import { DEFAULT_DIFFICULTY, DIFFICULTY_TIERS, isDifficultyTier, scaleBots } from './difficulty.ts';

describe('difficulty axes (M20)', () => {
  it('world-cup is the identity — the calibrated default build is unchanged', () => {
    expect(DEFAULT_DIFFICULTY).toBe('world-cup');
    expect(scaleBots('world-cup', BOTS)).toEqual(BOTS);
  });

  it('field strength is monotonic: σ shrinks and skip falls as the tier rises', () => {
    for (const b of BOTS) {
      const club = scaleBots('club', [b])[0]!;
      const cont = scaleBots('continental', [b])[0]!;
      const wc = scaleBots('world-cup', [b])[0]!;
      const leg = scaleBots('legend', [b])[0]!;
      expect(club.timingSigmaM).toBeGreaterThanOrEqual(cont.timingSigmaM);
      expect(cont.timingSigmaM).toBeGreaterThanOrEqual(wc.timingSigmaM);
      expect(wc.timingSigmaM).toBeGreaterThanOrEqual(leg.timingSigmaM);
      expect(club.alphaSigmaDeg).toBeGreaterThanOrEqual(leg.alphaSigmaDeg);
      expect(club.telemarkSkipChance).toBeGreaterThanOrEqual(leg.telemarkSkipChance);
    }
    // elite legend is strictly tighter than today's world-cup elite
    const legSolheim = scaleBots('legend', [BOTS[0]!])[0]!;
    expect(legSolheim.timingSigmaM).toBeLessThan(BOTS[0]!.timingSigmaM);
  });

  it('floors keep the legend field superhuman but beatable, never degenerate', () => {
    for (const b of scaleBots('legend', BOTS)) {
      expect(b.timingSigmaM).toBeGreaterThanOrEqual(0.25);
      expect(b.alphaSigmaDeg).toBeGreaterThanOrEqual(0.5);
      expect(b.telemarkSkipChance).toBeGreaterThanOrEqual(0);
    }
    // the ladder ordering survives scaling (Solheim tightest, Duval loosest)
    const leg = scaleBots('legend', BOTS);
    expect(leg[0]!.timingSigmaM).toBeLessThan(leg[leg.length - 1]!.timingSigmaM);
  });

  it('skip chance is capped so a weak field stays a competition, not a clown show', () => {
    for (const b of scaleBots('club', BOTS)) {
      expect(b.telemarkSkipChance).toBeLessThanOrEqual(0.6);
    }
  });

  it('scaleBots does not mutate the input roster', () => {
    const before = JSON.stringify(BOTS);
    scaleBots('club', BOTS);
    scaleBots('legend', BOTS);
    expect(JSON.stringify(BOTS)).toBe(before);
  });

  it('tier validator accepts the four tiers and rejects anything else', () => {
    for (const t of DIFFICULTY_TIERS) expect(isDifficultyTier(t)).toBe(true);
    expect(isDifficultyTier('insane')).toBe(false);
    expect(isDifficultyTier(null)).toBe(false);
    expect(isDifficultyTier(undefined)).toBe(false);
  });
});
