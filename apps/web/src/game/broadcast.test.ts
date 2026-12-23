import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import { distancePoints, windPoints } from '@esj/scoring';
import {
  AirPlayer,
  airtime,
  directorCut,
  highlight,
  leadDistance,
  recordRival,
  rivalsAround,
} from './broadcast.ts';
import { humanIdx, playerBib, recordHumanJump, startTournament } from './tournament.ts';

/** An event in which the player starts somewhere in the middle. */
const tour = () => {
  for (let seed = 1; ; seed++) {
    const t = startTournament(seed, 'world-cup', 'sport', { field: 'men' });
    if (playerBib(t) > 12 && playerBib(t) < 30) return t;
  }
};

describe('who is on the air', () => {
  const t = tour();
  const before = rivalsAround(t, false);
  const after = rivalsAround(t, true);
  const bib = (i: number): number => t.bibs[0]![i]!;

  it('everybody, in start order, around the player', () => {
    expect(before.length + after.length).toBe(40);
    expect(before).not.toContain(humanIdx(t));
    const all = airtime(t, before, 'all', false);
    expect(all).toHaveLength(playerBib(t) - 1);
    expect(all.map(bib)).toEqual([...all.map(bib)].sort((a, b) => a - b));
    expect(airtime(t, before, 'off', false)).toEqual([]);
  });

  it('or only those who matter', () => {
    const key = airtime(t, before, 'key', false);
    expect(key.length).toBeLessThanOrEqual(3);
    const pts = (i: number): number => t.cells[0]![i]!.points;
    const best = [...before].sort((a, b) => pts(b) - pts(a))[0]!;
    expect(key).toContain(best);
    expect(key.at(-1)).toBe([...before].sort((a, b) => bib(b) - bib(a))[0]); // the one before you
    recordHumanJump(t, { distanceM: 120, points: 100, outcome: 'landed' });
    const threats = airtime(t, after, 'key', true);
    expect(threats.length).toBeGreaterThan(0);
    expect(threats.length).toBeLessThanOrEqual(5);
    for (const i of threats.slice(0, 4)) expect(after).toContain(i);
  });
});

describe('a rival on the air', () => {
  const t = tour();
  const idx = rivalsAround(t, false)[0]!;
  const item = recordRival(t, idx);

  it('flies exactly the jump on the board', () => {
    const c = t.cells[0]![idx]!;
    expect(item.file.header.distanceM).toBe(c.distanceM);
    expect(item.file.header.outcome).toBe(c.outcome);
    expect(item.score!.totalPoints).toBe(c.points);
  });

  it('plays from the bar to a little after the landing', () => {
    const p = new AirPlayer(item);
    expect(p.view().phase).toBe('inrun');
    expect(p.from('takeoff')).toBeLessThan(0);
    let steps = 0;
    while (!p.done && steps++ < 10_000) p.advance(0.05, 4);
    expect(p.done).toBe(true);
    expect(p.from('landing')).toBeGreaterThan(3);
    const slow = new AirPlayer(item);
    const fast = new AirPlayer(item);
    slow.advance(1, 1);
    fast.advance(1, 4);
    expect(slow.currentTick).toBe(240);
    expect(fast.currentTick).toBe(960);
  });

  it('is replayed slowly at takeoff and landing', () => {
    const h = highlight(item.file, idx, item.score)!;
    expect(h.segments).toHaveLength(2);
    const p = new AirPlayer(h);
    p.advance(1, 4); // the speed of the show does not touch the slow motion
    expect(p.currentTick - h.segments[0]!.from).toBe(72);
    let cuts = 0;
    while (!p.done) if (p.advance(0.1, 1)) cuts++;
    expect(cuts).toBe(1);
    expect(highlight({ ...item.file, events: [] }, idx, null)).toBeNull();
  });

  it('is shot from beside the table and from beside the landing', () => {
    const v = (phase: 'inrun' | 'flight' | 'outrun') => ({ ...item.file.snapshots[0]!, phase });
    expect(directorCut(v('inrun'), -3, -7, 0)).toBe('side');
    expect(directorCut(v('inrun'), -0.5, -4.5, 0)).toBe('table');
    expect(directorCut(v('flight'), 0.3, -4, 0)).toBe('table');
    expect(directorCut(v('flight'), 2, -2, 0)).toBe('side');
    expect(directorCut(v('flight'), 2, -2, 2)).toBe('chase');
    expect(directorCut(v('flight'), 3.5, -0.5, 0)).toBe('finish');
    expect(directorCut(v('outrun'), 7, 3, 0)).toBe('chase');
    expect(directorCut(v('inrun'), null, null, 0)).toBe('side');
  });
});

describe('the line to beat', () => {
  it('is the distance that takes the lead', () => {
    const hill = getHill('oberstdorf-137');
    const wind = 0.8;
    const d = leadDistance(hill, 260, 130, wind)!;
    const total = (m: number): number =>
      130 +
      distancePoints(hill.kM, m) +
      54 +
      windPoints(wind, hill.kM, hill.scoring?.windFactorHeadMs).points;
    expect(total(d)).toBeGreaterThanOrEqual(260);
    expect(total(d - 0.5)).toBeLessThan(260);
    // Headwind costs points, so it pushes the line down the hill.
    expect(leadDistance(hill, 260, 130, 2)!).toBeGreaterThan(d);
  });

  it('is not drawn where no jump goes', () => {
    const hill = getHill('oberstdorf-137');
    expect(leadDistance(hill, 400, 0, 0)).toBeNull();
    expect(leadDistance(hill, 0, 0, 0)).toBeNull();
  });
});
