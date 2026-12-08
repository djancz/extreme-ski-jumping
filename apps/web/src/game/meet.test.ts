import { describe, expect, it } from 'vitest';
import { proto100 } from '@esj/hills';
import { BOTS, buildMeet, compPlayerRank, compStandings, playerRank } from './meet.ts';

describe('bot meet', () => {
  it('five fictional competitors, deterministic for the same jump index', () => {
    const a = buildMeet(proto100, 'realistic', 3, 'world-cup');
    const b = buildMeet(proto100, 'realistic', 3, 'world-cup');
    expect(a.length).toBe(BOTS.length);
    expect(a.map((r) => r.name)).toEqual(b.map((r) => r.name));
    expect(a.map((r) => r.points)).toEqual(b.map((r) => r.points));
    expect(a.map((r) => r.distanceM)).toEqual(b.map((r) => r.distanceM));
  });

  it('another jump index gives another round (fresh winds)', () => {
    const a = buildMeet(proto100, 'realistic', 3, 'world-cup');
    const b = buildMeet(proto100, 'realistic', 4, 'world-cup');
    expect(a.map((r) => r.points)).not.toEqual(b.map((r) => r.points));
  });

  it('bot scores are plausible competition numbers', () => {
    for (const r of buildMeet(proto100, 'realistic', 1, 'world-cup')) {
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
      const meet = buildMeet(proto100, 'realistic', j, 'world-cup');
      const elite = meet.find((r) => r.name === 'E. Solheim')!;
      const rookie = meet.find((r) => r.name === 'J. Duval')!;
      if (elite.points > rookie.points) eliteWins++;
    }
    expect(eliteWins).toBeGreaterThanOrEqual(n - 2);
  });

  it('the difficulty axis is real: mean field points rise club → legend', () => {
    // Same hills, same seeds per jumpIndex — only the σ ladder is scaled.
    // Averaged over 12 rounds; deterministic, so these are exact numbers.
    const meanPoints = (tier: 'club' | 'continental' | 'world-cup' | 'legend'): number => {
      let sum = 0;
      let n = 0;
      for (let j = 0; j < 12; j++) {
        for (const r of buildMeet(proto100, 'realistic', j, tier)) {
          sum += r.points;
          n++;
        }
      }
      return sum / n;
    };
    const club = meanPoints('club');
    const cont = meanPoints('continental');
    const wc = meanPoints('world-cup');
    const legend = meanPoints('legend');
    expect(club).toBeLessThan(cont);
    expect(cont).toBeLessThan(wc);
    expect(wc).toBeLessThan(legend);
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

  it('2-round standings sum the jumped rounds and rank live', () => {
    const standings = compStandings([
      { name: 'A', country: '', isPlayer: false, dist: [100, 100], pts: [220, 210] },
      { name: 'B', country: '', isPlayer: false, dist: [95, null], pts: [200, null] },
      { name: 'YOU', country: '', isPlayer: true, dist: [98, null], pts: [215, null] },
    ]);
    expect(standings.map((s) => s.row.name)).toEqual(['A', 'YOU', 'B']);
    expect(standings[0]!.total).toBe(430);
    expect(
      compPlayerRank([
        { name: 'YOU', country: '', isPlayer: true, dist: [90, 90], pts: [180, 180] },
      ]),
    ).toBe(1);
    // provisional totals while round 2 is still being jumped
    const live = compStandings([
      { name: 'A', country: '', isPlayer: false, dist: [100, 100], pts: [220, 210] },
      { name: 'YOU', country: '', isPlayer: true, dist: [98, null], pts: [215, null] },
    ]);
    expect(live.map((s) => s.row.name)).toEqual(['A', 'YOU']); // A's 430 > player's 215
  });
});
