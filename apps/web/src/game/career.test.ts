import type { ProfileId } from '@esj/sim';
import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  DIVISIONS,
  achievementRows,
  bestRankedFinish,
  bookWeekend,
  careerPoints,
  currentEvent,
  currentSeason,
  decodeCareer,
  fieldOf,
  divisionOf,
  earnedAchievements,
  encodeCareer,
  eventSeed,
  placingPoints,
  rivalryRecords,
  seasonPoints,
  seasonStanding,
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
  FOUR_HILLS,
  recordHumanJump,
  startTournament,
  type TourAthlete,
  type TourCell,
  type TourState,
} from './tournament.ts';
import { careerRivals } from './rivals.ts';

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
    format: FOUR_HILLS,
    playerSeedPlace: 1,
    seed: 5,
    difficulty: 'club',
    profileId: 'realistic',
    athletes,
    stageIdx,
    phase: o.phase,
    cells,
    revealed,
    bibs,
    starts: [],
    gates: false,
    qualified: o.phase === 'final' ? order : order.filter((i) => i !== you),
  };
}

const cond = (
  over: Partial<{
    profileId: ProfileId;
    assist: CareerAssist;
    mixed: boolean;
    ghostBestPoints: number | null;
  }> = {},
) => ({
  profileId: 'realistic' as const,
  assist: 'off' as CareerAssist,
  mixed: false,
  ghostBestPoints: null as number | null,
  ...over,
});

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
    // M38: the decided board is captured in overall-board order — YOU first.
    expect(w.board?.map((r) => r.name)).toEqual([
      'YOU',
      'Rival 0',
      'Rival 1',
      'Rival 2',
      'Rival 3',
      'Rival 4',
    ]);
    expect(w.board?.map((r) => r.cupPoints)).toEqual([520, 490, 450, 410, 370, 330]);
    expect(w.beatGhost).toBeNull(); // cond default: no verified jump loaded
  });

  it('DNQ weekend: honest qualification rank, no cup points, no board', () => {
    const w = weekendResult(ev(startCareer(1)), fixture(DNQ), cond());
    expect(w.cupFinish).toBeNull();
    expect(w.dnqRank).toBe(6); // last of six
    expect(w.starters).toBe(6);
    expect(w.cupPoints).toBe(0);
    expect(w.seasonPts).toBe(0);
    expect(w.board).toBeNull(); // the cup never ran against you — nothing stored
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
      board: null,
      beatGhost: null,
    };
    expect(weekendText(w)).toBe('S1·W1 Club — P7/30 · 288.4 cup pts · 24 season pts');
    expect(weekendText({ ...w, ranked: false, seasonPts: 0, assist: 'beginner' })).toContain(
      'assist beginner — cannot promote',
    );
    expect(weekendText({ ...w, cupFinish: null, dnqRank: 38, cupPoints: 0, seasonPts: 0 })).toBe(
      'S1·W1 Club — DNQ P38/41 · did not qualify',
    );
    expect(weekendText({ ...w, beatGhost: true })).toContain('beat a verified MP jump');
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
    expect(decodeCareer(fresh.replace('"v":2', '"v":3'))).toBeNull(); // unknown versions die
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

describe('M38 boards, standings, rivalries, achievements', () => {
  it('beatGhost records the honest comparison; null means not compared', () => {
    const e = ev(startCareer(1));
    expect(weekendResult(e, fixture(WIN), cond({ ghostBestPoints: 100 })).beatGhost).toBe(true); // qual 130 > 100
    expect(weekendResult(e, fixture(WIN), cond({ ghostBestPoints: 130 })).beatGhost).toBe(false); // equal loses
    expect(weekendResult(e, fixture(WIN), cond({ ghostBestPoints: 200 })).beatGhost).toBe(false);
    expect(weekendResult(e, fixture(WIN), cond()).beatGhost).toBeNull();
  });

  const patchFirstWeekend = (raw: string, f: (w: Record<string, unknown>) => void): string => {
    const p = JSON.parse(raw) as { seasons: { weekends: Record<string, unknown>[] }[] };
    f(p.seasons[0]!.weekends[0]!);
    return JSON.stringify(p);
  };

  it('a tampered weekend board decodes to null — bookings must match their board', () => {
    const c = startCareer(42);
    book(c, WIN);
    const raw = encodeCareer(c);
    // Swapping the top two breaks the captured board order.
    expect(
      decodeCareer(
        patchFirstWeekend(raw, (w) => {
          const b = w.board as { name: string; cupPoints: number }[];
          [b[0], b[1]] = [b[1]!, b[0]!];
        }),
      ),
    ).toBeNull();
    // Bumping YOUR board row past the booked cupPoints breaks the cross-check.
    expect(
      decodeCareer(
        patchFirstWeekend(raw, (w) => {
          (w.board as { name: string; cupPoints: number }[])[0]!.cupPoints += 5;
        }),
      ),
    ).toBeNull();
    // A duplicated rival is not a board.
    expect(
      decodeCareer(
        patchFirstWeekend(raw, (w) => {
          const b = w.board as { name: string; cupPoints: number }[];
          b[5]!.name = b[4]!.name;
        }),
      ),
    ).toBeNull();
    // A DNQ weekend may not smuggle in a cup board at all.
    const d = startCareer(42);
    book(d, DNQ);
    expect(
      decodeCareer(
        patchFirstWeekend(encodeCareer(d), (w) => {
          w.board = [{ name: 'Rival 0', cupPoints: 1 }];
        }),
      ),
    ).toBeNull();
  });

  it('a v1 (pre-M38) profile migrates: boards honestly absent, rules intact', () => {
    const c = startCareer(42);
    book(c, WIN);
    book(c, DNQ);
    const stripped = JSON.parse(encodeCareer(c)) as {
      v: number;
      seasons: { weekends: Record<string, unknown>[] }[];
    };
    stripped.v = 1;
    for (const s of stripped.seasons)
      for (const w of s.weekends) {
        delete w.board;
        delete w.beatGhost;
      }
    const back = decodeCareer(JSON.stringify(stripped));
    expect(back).not.toBeNull();
    expect(back!.v).toBe(2);
    expect(back!.seasons[0]!.weekends[0]!.board).toBeNull(); // never backfilled
    expect(back!.seasons[0]!.weekends[0]!.cupFinish).toBe(1);
    expect(encodeCareer(back!)).toBe(encodeCareer(decodeCareer(encodeCareer(back!))!)); // stable
    // Migrated weekend = the same booked facts with the board honestly absent
    // (a v1 profile never captured one — migration never backfills it).
    expect(back!.seasons[0]!.weekends[0]).toEqual({
      ...c.seasons[0]!.weekends[0],
      board: null,
    });
    // The strict season rules still apply to the migrated payload: a closed
    // season may not claim a promotion its weekends never earned.
    const done = startCareer(42);
    book(done, WIN);
    book(done, WIN);
    book(done, WIN);
    const doneV1 = JSON.parse(encodeCareer(done)) as {
      v: number;
      seasons: { promoted: boolean | null; weekends: Record<string, unknown>[] }[];
    };
    doneV1.v = 1;
    for (const s of doneV1.seasons)
      for (const w of s.weekends) {
        delete w.board;
        delete w.beatGhost;
      }
    doneV1.seasons[0]!.promoted = false; // a closed season may not lie, v1 or v2
    expect(decodeCareer(JSON.stringify(doneV1))).toBeNull();
  });

  it('division standing sums CLEAN cup weekends only', () => {
    const c = startCareer(7);
    expect(seasonStanding(c)).toBeNull();
    book(c, WIN); // P1 → 100; rivals 80/60/50/40/36
    book(c, WIN, { assist: 'beginner' }); // tagged — a real finish, not a clean cup
    const st = seasonStanding(c)!;
    expect(st).toHaveLength(6);
    expect(st[0]).toEqual({ rank: 1, name: 'YOU', pts: 100, isPlayer: true });
    expect(st[1]).toMatchObject({ name: 'Rival 0', pts: 80 });
    expect(st.find((r) => r.isPlayer)!.pts).toBe(seasonPoints(c)); // consistent with the panel line
    // Determinism: the same booked career always yields the same standing.
    const twin = startCareer(7);
    book(twin, WIN);
    book(twin, WIN, { assist: 'beginner' });
    expect(JSON.stringify(seasonStanding(twin))).toBe(JSON.stringify(st));
    // Two clean weekends sum:
    book(c, WIN); // closes season 1 — standings move to the fresh season 2
    expect(seasonStanding(c)).toBeNull();
    expect(seasonStanding(c, 0)!.find((r) => r.isPlayer)!.pts).toBe(200); // 2 clean × 100
  });

  it('remembers its field; careers from before keep the older circuit', () => {
    const c = startCareer(9, 'women');
    const back = decodeCareer(encodeCareer(c))!;
    expect(fieldOf(back)).toBe('women');
    expect(rivalryRecords(back).map((r) => r.name)).toEqual(
      careerRivals('women').map((r) => r.name),
    );
    const old = startCareer(9);
    expect(encodeCareer(old)).not.toContain('field');
    expect(fieldOf(decodeCareer(encodeCareer(old))!)).toBe('classic');
    expect(decodeCareer(encodeCareer(c).replace('"women"', '"everyone"'))).toBeNull();
  });

  it('rivalry records come from the stored real-engine boards', () => {
    const c = startCareer(9);
    const e = ev(c);
    const t = startTournament(e.seed, 'club', 'realistic');
    recordHumanJump(t, cell(90));
    for (let st = 1; st <= 4; st++) {
      advanceStage(t);
      recordHumanJump(t, cell(100 + st));
    }
    expect(bookWeekend(c, weekendResult(e, t, cond()))).toBe(true);
    const recs = rivalryRecords(c);
    expect(recs.map((r) => r.name)).toEqual(careerRivals('classic').map((r) => r.name));
    const board = c.seasons[0]!.weekends[0]!.board!;
    const mine = board.find((r) => r.name === 'YOU')!.cupPoints;
    for (const rec of recs) {
      const row = board.find((r) => r.name === rec.name);
      if (!row) {
        expect(rec.met).toBe(0); // the rival missed the cup — no duel
        continue;
      }
      expect(rec.met).toBe(1);
      expect(rec.wins + rec.losses).toBeLessThanOrEqual(1);
      expect(rec.margin).toBeCloseTo(mine - row.cupPoints, 6);
    }
    expect(earnedAchievements(c).has('rival-scalp')).toBe(recs.some((r) => r.wins > 0));
  });

  it('achievements derive from booked results — never from thin air', () => {
    const rows = achievementRows(startCareer(7));
    expect(rows).toHaveLength(ACHIEVEMENTS.length);
    expect(rows.every((r) => !r.earned)).toBe(true);
    const c = startCareer(7);
    book(c, WIN, { ghostBestPoints: 100 }); // clean P1, qual 130 beat a verified 100
    expect([...earnedAchievements(c)].sort()).toEqual(
      ['clean-weekend', 'first-finish', 'ghost-breaker', 'podium', 'win'].sort(),
    );
    const done = startCareer(7);
    book(done, WIN);
    book(done, WIN);
    book(done, WIN);
    const e2 = earnedAchievements(done);
    expect(e2.has('clean-season')).toBe(true);
    expect(e2.has('iron-season')).toBe(true);
    expect(e2.has('promoted')).toBe(true);
    // A tagged 3-weekend season is a real season but not a CLEAN one.
    const tagged = startCareer(7);
    book(tagged, WIN, { assist: 'standard' });
    book(tagged, WIN, { assist: 'standard' });
    book(tagged, WIN, { assist: 'standard' });
    const e3 = earnedAchievements(tagged);
    expect(e3.has('iron-season')).toBe(true);
    expect(e3.has('clean-season')).toBe(false);
    expect(e3.has('promoted')).toBe(false); // no clean finish → no promotion claim
    // The Legend division shows up the moment a season is played there.
    const climb = startCareer(7);
    for (let d = 0; d < DIVISIONS.length; d++) {
      book(climb, WIN);
      book(climb, WIN);
      book(climb, WIN);
    }
    expect(earnedAchievements(climb).has('legend')).toBe(true);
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
