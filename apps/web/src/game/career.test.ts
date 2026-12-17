import { describe, expect, it } from 'vitest';
import {
  DIVISIONS,
  bestRankedFinish,
  bookWeekend,
  careerPoints,
  currentEvent,
  currentSeason,
  decodeCareer,
  divisionOf,
  encodeCareer,
  eventSeed,
  placingPoints,
  seasonPoints,
  startCareer,
  weekendIdxOf,
  weekendResult,
  weekendText,
  type CareerAssist,
  type CareerState,
  type CareerWeekend,
} from './career.ts';
import {
  advanceStage,
  recordHumanJump,
  startTournament,
  type TourAthlete,
  type TourCell,
  type TourState,
} from './tournament.ts';

const cell = (points: number): TourCell => ({ distanceM: 120, points, outcome: 'telemark' });

function athlete(i: number): TourAthlete {
  return {
    id: `ai-${i}`,
    name: `Rival ${i}`,
    country: 'NOR',
    isPlayer: false,
    timingSigmaM: 1,
    alphaSigmaDeg: 1,
    telemarkSkipChance: 0,
  };
}

/** Decided board over rivals + human (last row), all cells revealed.
 *  Rival cup cells drift +1 per stage, so cup rank follows the rival bases. */
function fixture(o: {
  phase: 'eliminated' | 'final';
  humanQual: number;
  rivalQual: readonly number[];
  humanCup?: readonly number[]; // stages 1..4, final only
}): TourState {
  const n = o.rivalQual.length;
  const athletes = [
    ...o.rivalQual.map((_, i) => athlete(i)),
    { ...athlete(n), id: 'you', name: 'YOU', country: '', isPlayer: true },
  ];
  const you = athletes.length - 1;
  const stageIdx = o.phase === 'final' ? 4 : 0;
  const cells: (TourCell | null)[][] = [];
  const revealed: boolean[][] = [];
  const bibs: number[][] = [];
  for (let st = 0; st <= stageIdx; st++) {
    const row: (TourCell | null)[] = new Array(athletes.length).fill(null);
    o.rivalQual.forEach((p, i) => (row[i] = cell(p + st)));
    row[you] = cell(st === 0 ? o.humanQual : (o.humanCup?.[st - 1] ?? 0));
    cells[st] = row;
    revealed[st] = new Array(athletes.length).fill(true);
    bibs[st] = athletes.map((_, i) => i + 1);
  }
  const order = athletes
    .map((_, i) => i)
    .sort((a, b) => (cells[0]![b]!.points ?? -1e9) - (cells[0]![a]!.points ?? -1e9));
  return {
    seed: 5,
    difficulty: 'club',
    profileId: 'realistic',
    athletes,
    stageIdx,
    phase: o.phase,
    cells,
    revealed,
    bibs,
    qualified: o.phase === 'final' ? order : order.filter((i) => i !== you),
  };
}

const cond = (
  over: Partial<{
    profileId: 'realistic' | 'arcade' | 'extreme';
    assist: CareerAssist;
    mixed: boolean;
  }> = {},
) => ({ profileId: 'realistic' as const, assist: 'off' as CareerAssist, mixed: false, ...over });

const ev = (c: CareerState) => currentEvent(c);

/** Book one weekend: fixture board → weekendResult → bookWeekend. */
function book(
  c: CareerState,
  o: Parameters<typeof fixture>[0],
  over: Parameters<typeof cond>[0] = {},
): boolean {
  return bookWeekend(c, weekendResult(ev(c), fixture(o), cond(over)));
}

const WIN = {
  phase: 'final',
  humanQual: 130,
  rivalQual: [120, 110, 100, 90, 80],
  humanCup: [130, 130, 130, 130],
} as const;
const DNQ = { phase: 'eliminated', humanQual: 10, rivalQual: [120, 110, 100, 90, 80] } as const;

describe('career state', () => {
  it('starts in Club, season 1, weekend 1 — deterministic per seed', () => {
    expect(JSON.stringify(startCareer(7))).toBe(JSON.stringify(startCareer(7)));
    expect(startCareer(8).seed).toBe(8);
    expect(currentSeason(startCareer(7)).seasonNum).toBe(1);
    expect(divisionOf(startCareer(7))).toBe(DIVISIONS[0]);
    expect(weekendIdxOf(startCareer(7))).toBe(0);
    expect(currentEvent(startCareer(7)).seed).toBe(eventSeed(7, 0, 1, 0));
  });

  it('event seeds are stable while a weekend is unbooked and change once booked', () => {
    const c = startCareer(7);
    const first = currentEvent(c);
    expect(currentEvent(c)).toEqual(first); // an abandoned weekend replays identically
    expect(book(c, WIN)).toBe(true);
    const second = currentEvent(c);
    expect(second.seed).not.toBe(first.seed);
    expect(second.weekendIdx).toBe(1);
  });
});

describe('weekendResult over a decided board', () => {
  it('final weekend: rank, finalists and the REAL cup point sum', () => {
    const w = weekendResult(ev(startCareer(1)), fixture(WIN), cond());
    expect(w.cupFinish).toBe(1); // 4·130 beats every rival's drifted sum
    expect(w.finishers).toBe(6);
    expect(w.dnqRank).toBeNull();
    expect(w.cupPoints).toBeCloseTo(4 * 130, 6);
    expect(w.seasonPts).toBe(100);
    expect(w.ranked).toBe(true);
  });

  it('DNQ weekend: honest qualification rank, no cup points', () => {
    const w = weekendResult(ev(startCareer(1)), fixture(DNQ), cond());
    expect(w.cupFinish).toBeNull();
    expect(w.dnqRank).toBe(6); // last of six
    expect(w.starters).toBe(6);
    expect(w.cupPoints).toBe(0);
    expect(w.seasonPts).toBe(0);
  });

  it('refuses an undecided board (engine misuse fails loudly)', () => {
    const t = fixture(WIN);
    t.phase = 'playing';
    expect(() => weekendResult(ev(startCareer(1)), t, cond())).toThrow(/not decided/);
  });

  it('a clean finish scores; assist, mixed and tuning modes record without credit', () => {
    const a = weekendResult(ev(startCareer(1)), fixture(WIN), cond({ assist: 'beginner' }));
    expect(a.ranked).toBe(false);
    expect(a.seasonPts).toBe(0);
    expect(a.cupPoints).toBeCloseTo(520, 6); // the REAL result stays on record
    expect(weekendResult(ev(startCareer(1)), fixture(WIN), cond({ mixed: true })).ranked).toBe(
      false,
    );
    expect(
      weekendResult(ev(startCareer(1)), fixture(WIN), cond({ profileId: 'arcade' })).ranked,
    ).toBe(false);
  });

  it('season points: game-defined top-30 list, nothing for a DNQ', () => {
    expect(placingPoints(1)).toBe(100);
    expect(placingPoints(10)).toBe(26);
    expect(placingPoints(30)).toBe(1);
    expect(placingPoints(31)).toBe(0);
    expect(placingPoints(null)).toBe(0);
  });
});

describe('booking + promotion', () => {
  it('rejects stale or double bookings without touching the state', () => {
    const c = startCareer(7);
    const w = weekendResult(ev(c), fixture(WIN), cond());
    expect(bookWeekend(c, { ...w, weekendIdx: 2 })).toBe(false);
    expect(bookWeekend(c, { ...w, seed: 999 })).toBe(false);
    expect(weekendIdxOf(c)).toBe(0);
    expect(bookWeekend(c, w)).toBe(true);
    expect(bookWeekend(c, w)).toBe(false); // that address is history now
  });

  it('promotion needs a CLEAN top-N finish — a tagged P1 does not promote', () => {
    const c = startCareer(7);
    book(c, WIN, { assist: 'standard' }); // P1, tagged
    book(c, DNQ);
    expect(book(c, DNQ)).toBe(true); // season 1 closes
    expect(currentSeason(c).seasonNum).toBe(2);
    expect(currentSeason(c).divisionIdx).toBe(0); // still Club
    expect(c.seasons[0]!.promoted).toBe(false);
    expect(c.note).toMatch(/best clean finish none/);
  });

  it('Club top 15 promotes — the exact threshold books in, P16 stays', () => {
    const ahead = Array.from({ length: 14 }, (_, i) => 200 + i);
    const at = startCareer(7); // 14 rivals ahead + 1 behind → P15 of 16
    expect(
      book(at, {
        ...WIN,
        humanQual: 100,
        rivalQual: [...ahead, 50],
        humanCup: [100, 100, 100, 100],
      }),
    ).toBe(true);
    expect(currentSeason(at).weekends[0]!.cupFinish).toBe(15);
    expect(bestRankedFinish(at)).toBe(15);
    book(at, DNQ);
    book(at, DNQ);
    expect(at.seasons[0]!.promoted).toBe(true);
    expect(divisionOf(at).tier).toBe('continental');
    const miss = startCareer(7); // one more rival ahead → P16, outside the line
    expect(
      book(miss, {
        ...WIN,
        humanQual: 100,
        rivalQual: [...ahead, 214],
        humanCup: [100, 100, 100, 100],
      }),
    ).toBe(true);
    expect(currentSeason(miss).weekends[0]!.cupFinish).toBe(16);
    book(miss, DNQ);
    book(miss, DNQ);
    expect(miss.seasons[0]!.promoted).toBe(false);
    expect(miss.note).toMatch(/top 15 promotes; Season 2 starts in Club/);
  });

  it('a season closes on its third weekend and career points accumulate', () => {
    const c = startCareer(7);
    book(c, WIN); // P1 → 100 pts
    expect(c.note).toMatch(/^Weekend 1 booked — P1\/6 \(520\.0 cup pts\)$/);
    expect(seasonPoints(c)).toBe(100);
    expect(careerPoints(c)).toBe(100);
    book(c, DNQ);
    expect(book(c, DNQ)).toBe(true);
    expect(c.seasons).toHaveLength(2);
    expect(c.seasons[0]!.promoted).toBe(true);
    expect(divisionOf(c).tier).toBe('continental');
    expect(seasonPoints(c)).toBe(0);
    expect(careerPoints(c)).toBe(100); // history is permanent
    expect(c.note).toMatch(
      /Season 1 closed — 100 pts, best clean finish P1 → promoted to Continental Cup/,
    );
  });

  it('Legend is the top division — even a perfect season stays there', () => {
    const c = startCareer(7);
    for (let d = 0; d < DIVISIONS.length - 1; d++) {
      // A clean P1 each weekend walks one promotion step at season close.
      book(c, WIN);
      book(c, WIN);
      book(c, WIN);
      expect(divisionOf(c).tier).toBe(DIVISIONS[d + 1]!.tier);
    }
    book(c, WIN);
    book(c, WIN);
    book(c, WIN);
    expect(divisionOf(c).tier).toBe('legend');
    expect(currentSeason(c).seasonNum).toBe(5);
    expect(c.note).toMatch(/Legend is the top division/);
  });

  it('DNQ at the cut rank itself books honestly (tie lost on bib order)', () => {
    const c = startCareer(7);
    const w = weekendResult(ev(c), fixture(DNQ), cond());
    expect(bookWeekend(c, { ...w, starters: 41, dnqRank: 30 })).toBe(true);
  });

  it('weekend history text is honest and pinned', () => {
    const w: CareerWeekend = {
      seed: 5,
      seasonNum: 1,
      divisionIdx: 0,
      weekendIdx: 0,
      starters: 41,
      finishers: 30,
      cupFinish: 7,
      dnqRank: null,
      cupPoints: 288.4,
      seasonPts: 24,
      profileId: 'realistic',
      assist: 'off',
      mixed: false,
      ranked: true,
    };
    expect(weekendText(w)).toBe('S1·W1 Club — P7/30 · 288.4 cup pts · 24 season pts');
    expect(weekendText({ ...w, ranked: false, seasonPts: 0, assist: 'beginner' })).toContain(
      'assist beginner — cannot promote',
    );
    expect(weekendText({ ...w, cupFinish: null, dnqRank: 38, cupPoints: 0, seasonPts: 0 })).toBe(
      'S1·W1 Club — DNQ P38/41 · did not qualify',
    );
  });
});

describe('persistence payload', () => {
  it('encode/decode round-trips byte-identically', () => {
    const c = startCareer(42);
    book(c, WIN);
    book(c, DNQ);
    const raw = encodeCareer(c);
    const back = decodeCareer(raw);
    expect(back).not.toBeNull();
    expect(encodeCareer(back!)).toBe(raw);
  });

  it('corrupt, foreign-version or re-ordered payloads decode to null (fresh start)', () => {
    const fresh = encodeCareer(startCareer(3));
    expect(decodeCareer(null)).toBeNull();
    expect(decodeCareer('not json')).toBeNull();
    expect(decodeCareer(fresh.replace('"v":1', '"v":2'))).toBeNull();
    expect(decodeCareer(fresh.replace('"note":null', '"note":{"x":1}'))).toBeNull();
    const c = startCareer(42);
    book(c, WIN);
    // A season numbered 7 with no history behind it is not a profile we accept.
    expect(decodeCareer(encodeCareer(c).replace('"seasonNum":1', '"seasonNum":7'))).toBeNull();
    // A closed season may not claim a promotion its weekends never earned.
    const done = startCareer(42);
    book(done, WIN);
    book(done, WIN);
    book(done, WIN);
    const fake = JSON.parse(encodeCareer(done)) as {
      seasons: { promoted: boolean | null }[];
    };
    fake.seasons[0]!.promoted = false;
    expect(decodeCareer(JSON.stringify(fake))).toBeNull();
  });
});

describe('career over the real tournament engine', () => {
  it('a played-out seeded event books with the SAME points the board shows', () => {
    const c = startCareer(9);
    const e = ev(c);
    const t = startTournament(e.seed, 'club', 'realistic');
    recordHumanJump(t, cell(90)); // comfortably over the measured club cut (~45)
    for (let st = 1; st <= 4; st++) {
      expect(t.phase).toBe('playing');
      advanceStage(t);
      recordHumanJump(t, cell(100 + st));
    }
    expect(t.phase).toBe('final');
    const w = weekendResult(e, t, cond());
    expect(bookWeekend(c, w)).toBe(true);
    let sum = 0;
    for (let st = 1; st <= 4; st++) sum += t.cells[st]![t.athletes.length - 1]!.points;
    expect(w.cupPoints).toBeCloseTo(sum, 6);
    expect(w.cupFinish).toBeGreaterThanOrEqual(1);
    expect(w.finishers).toBe(30);
    expect(c.seasons[0]!.weekends).toHaveLength(1);
    expect(currentEvent(c).seed).not.toBe(e.seed); // next weekend is its own event
  });
});
