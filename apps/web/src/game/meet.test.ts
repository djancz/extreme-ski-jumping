import { describe, expect, it } from 'vitest';
import { proto100 } from '@esj/hills';
import { BOTS, buildMeet, playerRank } from './meet.ts';

describe('bot meet', () => {
  it('five fictional competitors, deterministic for the same jump index', () => {
    const a = buildMeet(proto100, 'realistic', 3);
    const b = buildMeet(proto100, 'realistic', 3);
    expect(a.length).toBe(BOTS.length);
    expect(a.map((r) => r.name)).toEqual(b.map((r) => r.name));
    expect(a.map((r) => r.points)).toEqual(b.map((r) => r.points));
    expect(a.map((r) => r.distanceM)).toEqual(b.map((r) => r.distanceM));
  });

  it('another jump index gives another round (fresh winds)', () => {
    const a = buildMeet(proto100, 'realistic', 3);
    const b = buildMeet(proto100, 'realistic', 4);
    expect(a.map((r) => r.points)).not.toEqual(b.map((r) => r.points));
  });

  it('bot scores are plausible competition numbers', () => {
    for (const r of buildMeet(proto100, 'realistic', 1)) {
      expect(r.distanceM).toBeGreaterThan(40);
      expect(r.points).toBeGreaterThan(0);
      expect(r.points).toBeLessThan(400);
      expect(r.score.judgeScores.length).toBe(5);
    }
  });

  it('the strongest tier outscores the rookie tier over many rounds', () => {
    let eliteWins = 0;
    const n = 12;
    for (let j = 0; j < n; j++) {
      const meet = buildMeet(proto100, 'realistic', j);
      const elite = meet.find((r) => r.name === 'E. Solheim')!;
      const rookie = meet.find((r) => r.name === 'J. Duval')!;
      if (elite.points > rookie.points) eliteWins++;
    }
    expect(eliteWins).toBeGreaterThanOrEqual(n - 2);
  });

  it('player rank counts strictly better bots', () => {
    const pts = [250, 240, 230, 220, 210];
    const bots = pts.map((p) => ({
      name: `b${p}`,
      country: '',
      isPlayer: false,
      distanceM: 90,
      outcome: 'telemark',
      points: p,
      score: {} as never,
    }));
    expect(playerRank(bots, 245)).toBe(2);
    expect(playerRank(bots, 300)).toBe(1);
    expect(playerRank(bots, 100)).toBe(6);
    expect(playerRank(bots, null)).toBeNull();
  });
});
