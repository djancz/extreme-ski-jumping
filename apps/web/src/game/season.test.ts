import { describe, expect, it } from 'vitest';
import { HILL_CATALOG, VENUES } from '@esj/hills';
import {
  bookEvent,
  CALENDAR,
  CUP_POINTS,
  cupPointsFor,
  decodeSeason,
  encodeSeason,
  eventField,
  eventFormat,
  eventResult,
  eventSeed,
  nextEvent,
  seasonOver,
  standings,
  startSeason,
  YOU,
  type SeasonResult,
  type SeasonState,
} from './season.ts';
import {
  advanceStage,
  humanIdx,
  playerBib,
  recordHumanJump,
  startTournament,
} from './tournament.ts';

const cell = (points: number) => ({ distanceM: 120, points, outcome: 'telemark' });

/** A made-up result: the given keys on top, a few others behind. */
function result(s: SeasonState, order: string[]): SeasonResult {
  const rest = standings(s)
    .map((r) => r.key)
    .filter((k) => !order.includes(k));
  return {
    hillId: nextEvent(s)!.hillId,
    board: [...order, ...rest].map((key, i) => ({ key, total: 300 - i })),
  };
}

describe('the calendar', () => {
  it('visits every real hill once, the Four Hills in a row', () => {
    expect(CALENDAR.map((e) => e.hillId).sort()).toEqual(Object.keys(VENUES).sort());
    const four = CALENDAR.map((e, i) => (e.fourHills ? i : -1)).filter((i) => i >= 0);
    expect(four).toEqual([4, 5, 6, 7]);
    expect(CALENDAR.some((e) => e.night)).toBe(true);
    for (const e of CALENDAR) expect(HILL_CATALOG[e.hillId]).toBeDefined();
  });

  it('gives points to thirty places', () => {
    expect(CUP_POINTS).toHaveLength(30);
    expect([1, 2, 3, 30, 31].map(cupPointsFor)).toEqual([100, 80, 60, 1, 0]);
  });
});

describe('a season', () => {
  it('ranks by points, then by the better places', () => {
    const s = startSeason(1, false, 'world-cup', null);
    expect(standings(s)).toHaveLength(51); // fifty athletes and the player
    expect(standings(s)[0]!.key).toBe('m01'); // before the start: the real order
    expect(standings(s).at(-1)!.key).toBe(YOU);
    expect(bookEvent(s, result(s, [YOU, 'm05', 'm02']))).toBe(true);
    expect(bookEvent(s, result(s, ['m05', YOU, 'm09']))).toBe(true);
    const top = standings(s).slice(0, 3);
    expect(top.map((r) => [r.key, r.points])).toEqual(
      [
        ['m05', 180],
        [YOU, 180],
        ['m02', expect.any(Number)],
      ]
        .slice(0, 2)
        .concat([[top[2]!.key, top[2]!.points]]),
    );
    expect(top[0]!.places.slice(0, 2)).toEqual([1, 2]);
    // The athlete the player has taken is nobody else.
    const as = startSeason(1, true, 'world-cup', 'w01');
    expect(standings(as).some((r) => r.key === 'w01')).toBe(false);
    expect(standings(as)).toHaveLength(40);
  });

  it('adds the points of the jumps for the Four Hills', () => {
    const s = startSeason(1, false, 'world-cup', null);
    for (let i = 0; i < 8; i++) bookEvent(s, result(s, [YOU]));
    expect(standings(s, true)[0]).toMatchObject({ key: YOU, points: 1200 });
    expect(standings(s)[0]).toMatchObject({ key: YOU, points: 800 });
  });

  it('refuses a result of another event and ends after the last one', () => {
    const s = startSeason(1, false, 'world-cup', null);
    expect(bookEvent(s, { hillId: 'planica-240', board: [] })).toBe(false);
    while (!seasonOver(s)) bookEvent(s, result(s, [YOU]));
    expect(nextEvent(s)).toBeNull();
    expect(standings(s)[0]!.points).toBe(2000);
  });

  it('comes back from storage, and a tampered one does not', () => {
    const s = startSeason(77, true, 'legend', 'w04');
    bookEvent(s, result(s, ['w09', YOU]));
    expect(decodeSeason(encodeSeason(s))).toEqual(s);
    const bend = (f: (q: SeasonState) => void): string => {
      const q = structuredClone(s);
      f(q);
      return encodeSeason(q);
    };
    for (const bad of [
      null,
      '',
      '{}',
      bend((q) => (q.results[0]!.hillId = 'oslo-134')),
      bend((q) => (q.results[0]!.board[0]!.key = 'nobody')),
      bend((q) => (q.results[0]!.board[1]!.key = 'w09')),
      bend((q) => (q.results[0]!.board = q.results[0]!.board.filter((b) => b.key !== YOU))),
      bend((q) => (q.pick = 'x')),
      bend((q) => (q.difficulty = 'god' as never)),
    ])
      expect(decodeSeason(bad)).toBeNull();
  });
});

describe('a competition of the season', () => {
  const s = startSeason(5, true, 'world-cup', null);
  const start = () => {
    const f = eventField(s);
    return startTournament(eventSeed(s), s.difficulty, 'sport', {
      format: { ...eventFormat(s), stageHills: ['frenstat-106', 'frenstat-106'] },
      athletes: f.athletes,
      playerSeedPlace: f.playerPlace,
    });
  };

  it('starts forty women, the player first when last in the standing', () => {
    const t = start();
    expect(t.athletes).toHaveLength(40);
    expect(t.athletes[0]!.athleteId).toBe('w01');
    expect(playerBib(t)).toBe(1);
    expect(eventField(s)).toEqual(eventField(s)); // the same event, the same form
  });

  it('counts both rounds for the finalists and lists everybody', () => {
    const t = start();
    recordHumanJump(t, cell(500));
    advanceStage(t);
    recordHumanJump(t, cell(500));
    const r = eventResult(t);
    expect(r.board).toHaveLength(40);
    expect(r.board[0]).toEqual({ key: YOU, total: 1000 });
    for (let i = 1; i < 30; i++)
      expect(r.board[i]!.total).toBeLessThanOrEqual(r.board[i - 1]!.total);
    for (let i = 31; i < 40; i++)
      expect(r.board[i]!.total).toBeLessThanOrEqual(r.board[i - 1]!.total);
    expect(new Set(r.board.map((b) => b.key)).size).toBe(40);
  });

  it('goes on without the player who misses the final', () => {
    const t = start();
    recordHumanJump(t, cell(-50));
    expect(t.phase).toBe('eliminated');
    const r = eventResult(t);
    const place = r.board.findIndex((b) => b.key === YOU);
    expect(place).toBeGreaterThanOrEqual(30);
    expect(r.board[0]!.total).toBeGreaterThan(150); // two jumps, not one
    expect(t.stageIdx).toBe(0); // the event on screen is untouched
    expect(t.cells[humanIdx(t)]).toBeUndefined();
  });
});
