import type { DifficultyTier } from './difficulty.ts';
import {
  humanIdx,
  overallBoard,
  stageRank,
  type TourState,
  type TournamentProfile,
} from './tournament.ts';

/**
 * M37 — career v1 (ADR-0015): a local profile in `localStorage`, a
 * multi-weekend season arc composed of M36 Four Hills events, and unlocks by
 * genuine results only.
 *
 * Shape of the story:
 * - A career is a run of SEASONS; each season is WEEKENDS_PER_SEASON weekends,
 *   each weekend one complete Four Hills event (qualification + 4 cup rounds).
 *   A real calendar is far longer — this is a stated v1 compression, not a
 *   fake: every weekend is a real M36 event against the real AI field.
 * - Divisions map 1:1 onto the difficulty axis (field strength, difficulty.ts):
 *   Club → Continental Cup → World Cup → Legend. The division IS the field;
 *   you cannot select it — only genuine finishes move you up. No relegation
 *   in v1 (stated, not hidden).
 * - Honesty (ADR-0015 "competitive profile", ADR-0007 quarantine pattern): a
 *   weekend counts toward promotion only if it was flown clean — realistic
 *   physics profile, no assists, no mid-weekend profile/assist swap. Tagged
 *   weekends stay in the history as honest history, never as unlocks.
 * - A weekend books the MOMENT its event decides (final or did-not-qualify):
 *   a true finish cannot be discarded by switching modes; abandoning an
 *   UNdecided weekend replays the same seeded weekend (solo retry convention,
 *   nothing booked).
 * - Seeds: the initial career seed comes from the wall clock once, at profile
 *   creation (persistence layer only — the records.ts tsMs precedent). From
 *   then on every event seed derives from the STORED seed, so a career is
 *   replayable forever.
 *
 * Provenance: the season points list is GAME-DEFINED (adapted from the FIS
 * World Cup list, not the official table); promotion thresholds are game
 * tuning, stated in the UI. AI opponents are the M36 field — labelled AI.
 */

export type CareerAssist = 'off' | 'standard' | 'beginner';

export const CAREER_STORAGE_KEY = 'esj-career-v1';
export const WEEKENDS_PER_SEASON = 3;

export interface Division {
  tier: DifficultyTier;
  name: string;
  /** Best CLEAN cup finish ≤ this promotes at season end; null = top rung. */
  promoteTop: number | null;
}

export const DIVISIONS: readonly Division[] = [
  { tier: 'club', name: 'Club', promoteTop: 15 },
  { tier: 'continental', name: 'Continental Cup', promoteTop: 10 },
  { tier: 'world-cup', name: 'World Cup', promoteTop: 8 },
  { tier: 'legend', name: 'Legend', promoteTop: null },
];

/** Season scoring (game-defined, approximated lineage — see module header). */
export const SEASON_POINTS: readonly number[] = [
  100, 80, 60, 50, 40, 36, 34, 32, 30, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6,
  5, 4, 3, 2, 1,
];

export function placingPoints(cupFinish: number | null): number {
  return cupFinish === null ? 0 : (SEASON_POINTS[cupFinish - 1] ?? 0);
}

/** One booked weekend — a real M36 event result with its conditions tags. */
export interface CareerWeekend {
  seed: number;
  seasonNum: number;
  divisionIdx: number;
  /** 0-based within the season. */
  weekendIdx: number;
  /** Qualification field size (you included). */
  starters: number;
  /** Cup finalists (null on a did-not-qualify weekend). */
  finishers: number | null;
  /** Aggregate cup rank 1..finishers; null = did not qualify. */
  cupFinish: number | null;
  /** Qualification rank when eliminated; null otherwise. */
  dnqRank: number | null;
  /** Real FIS-point sum over the cup rounds (0 when DNQ — the cup never came). */
  cupPoints: number;
  /** Season points earned (0 unless the weekend counts, see `ranked`). */
  seasonPts: number;
  profileId: TournamentProfile;
  assist: CareerAssist;
  /** Profile/assist changed mid-weekend — nothing about it is one clean run. */
  mixed: boolean;
  /** Counts toward promotion and season points: realistic + assist off + clean. */
  ranked: boolean;
}

export interface CareerSeason {
  seasonNum: number;
  divisionIdx: number;
  weekends: CareerWeekend[];
  /** null while the season runs; decided by bookWeekend at the last weekend. */
  promoted: boolean | null;
}

export interface CareerState {
  v: 1;
  seed: number;
  /** Oldest first; the LAST season is the one being played. */
  seasons: CareerSeason[];
  /** Booking/season summary line shown in the panel (survives reload). */
  note: string | null;
}

/** The weekend an event belongs to — the engine books with exactly this. */
export interface CareerEventRef {
  seed: number;
  seasonNum: number;
  divisionIdx: number;
  weekendIdx: number;
}

export interface WeekendConditions {
  profileId: TournamentProfile;
  assist: CareerAssist;
  mixed: boolean;
}

// ── pure state ──────────────────────────────────────────────────────────────

/** Independent per-(career,division,season,weekend) event stream. */
export function eventSeed(
  seed: number,
  divisionIdx: number,
  seasonNum: number,
  weekendIdx: number,
): number {
  return (
    ((Math.imul(seed ^ 0x5150000, 100003) ^
      Math.imul(divisionIdx + 1, 7919) ^
      Math.imul(seasonNum, 104729) ^
      Math.imul(weekendIdx + 1, 131)) >>>
      0) %
    1_000_000_000
  );
}

export function startCareer(seed: number): CareerState {
  return {
    v: 1,
    seed,
    seasons: [{ seasonNum: 1, divisionIdx: 0, weekends: [], promoted: null }],
    note: null,
  };
}

export function currentSeason(c: CareerState): CareerSeason {
  return c.seasons[c.seasons.length - 1]!;
}

export function divisionOf(c: CareerState): Division {
  return DIVISIONS[currentSeason(c).divisionIdx]!;
}

/** Which weekend of the season is being played right now (0-based count of booked). */
export function weekendIdxOf(c: CareerState): number {
  return currentSeason(c).weekends.length;
}

/** The event the engine should run next — seed and coordinates included. */
export function currentEvent(c: CareerState): CareerEventRef {
  const s = currentSeason(c);
  return {
    seed: eventSeed(c.seed, s.divisionIdx, s.seasonNum, s.weekends.length),
    seasonNum: s.seasonNum,
    divisionIdx: s.divisionIdx,
    weekendIdx: s.weekends.length,
  };
}

export function seasonPoints(c: CareerState): number {
  return currentSeason(c).weekends.reduce((a, w) => a + w.seasonPts, 0);
}

export function careerPoints(c: CareerState): number {
  return c.seasons.reduce((a, s) => a + s.weekends.reduce((x, w) => x + w.seasonPts, 0), 0);
}

/** Best CLEAN cup finish of the season being played (promotion candidate). */
export function bestRankedFinish(c: CareerState): number | null {
  let best: number | null = null;
  for (const w of currentSeason(c).weekends) {
    if (w.ranked && w.cupFinish !== null && (best === null || w.cupFinish < best))
      best = w.cupFinish;
  }
  return best;
}

// ── weekend results (pure functions over a decided TourState) ───────────────

/**
 * Turn a DECIDED tournament state into a career weekend. Structural misuse
 * (undecided board, missing human cells) throws — those are engine bugs, and
 * this project fails loudly on them. A stale coordinate mismatch is NOT
 * misuse: the engine's guard against double-booking lives in bookWeekend.
 */
export function weekendResult(
  ev: CareerEventRef,
  t: TourState,
  cond: WeekendConditions,
): CareerWeekend {
  if (t.phase === 'playing') throw new Error('career: weekend is not decided yet');
  const you = humanIdx(t);
  const starters = t.athletes.length;
  if (!t.cells[0]?.[you]) throw new Error('career: human qualification cell missing');
  let cupFinish: number | null = null;
  let dnqRank: number | null = null;
  let finishers: number | null = null;
  let cupPoints = 0;
  if (t.phase === 'eliminated') {
    dnqRank = stageRank(t, 0, you);
    if (dnqRank === null) throw new Error('career: eliminated without a qual rank');
    if (t.qualified?.includes(you)) throw new Error('career: eliminated athlete qualified');
  } else {
    finishers = t.qualified?.length ?? null;
    if (finishers === null || !t.qualified?.includes(you)) {
      throw new Error('career: final without a qualified human');
    }
    const pos = overallBoard(t).findIndex((r) => r.idx === you);
    if (pos === -1) throw new Error('career: human missing from the aggregate board');
    cupFinish = pos + 1;
    for (let st = 1; st < t.cells.length; st++) cupPoints += t.cells[st]?.[you]?.points ?? 0;
  }
  const ranked = !cond.mixed && cond.profileId === 'realistic' && cond.assist === 'off';
  return {
    seed: ev.seed,
    seasonNum: ev.seasonNum,
    divisionIdx: ev.divisionIdx,
    weekendIdx: ev.weekendIdx,
    starters,
    finishers,
    cupFinish,
    dnqRank,
    cupPoints,
    seasonPts: ranked ? placingPoints(cupFinish) : 0,
    profileId: cond.profileId,
    assist: cond.assist,
    mixed: cond.mixed,
    ranked,
  };
}

// ── booking + season closure ────────────────────────────────────────────────

function isWeekend(w: CareerWeekend): boolean {
  const nat = (v: number) => Number.isInteger(v) && v >= 0;
  const rank = (v: number | null) => v === null || (Number.isInteger(v) && v >= 1);
  return (
    nat(w.seed) &&
    nat(w.seasonNum) &&
    nat(w.weekendIdx) &&
    nat(w.starters) &&
    w.divisionIdx >= 0 &&
    w.divisionIdx < DIVISIONS.length &&
    (w.cupFinish === null) !== (w.dnqRank === null) &&
    rank(w.cupFinish) &&
    rank(w.dnqRank) &&
    (w.cupFinish === null || (w.finishers !== null && w.cupFinish <= w.finishers)) &&
    (w.dnqRank === null || w.dnqRank <= w.starters) &&
    Number.isFinite(w.cupPoints) &&
    Number.isFinite(w.seasonPts) &&
    typeof w.ranked === 'boolean' &&
    w.ranked ===
      (!w.mixed &&
        w.profileId === 'realistic' &&
        w.assist === 'off' &&
        w.seasonPts === placingPoints(w.cupFinish)) &&
    (['realistic', 'arcade', 'extreme'] as string[]).includes(w.profileId) &&
    (['off', 'standard', 'beginner'] as string[]).includes(w.assist)
  );
}

function cleanWeekend(w: CareerWeekend): CareerWeekend {
  return {
    seed: w.seed,
    seasonNum: w.seasonNum,
    divisionIdx: w.divisionIdx,
    weekendIdx: w.weekendIdx,
    starters: w.starters,
    finishers: w.finishers,
    cupFinish: w.cupFinish,
    dnqRank: w.dnqRank,
    cupPoints: w.cupPoints,
    seasonPts: w.seasonPts,
    profileId: w.profileId,
    assist: w.assist,
    mixed: w.mixed,
    ranked: w.ranked,
  };
}

function tagText(w: CareerWeekend): string {
  if (!w.ranked) {
    return w.mixed
      ? 'profile/assist changed — cannot promote'
      : w.assist !== 'off'
        ? `assist ${w.assist} — cannot promote`
        : `${w.profileId} profile — cannot promote`;
  }
  if (w.cupFinish === null) return 'did not qualify';
  if (w.seasonPts === 0) return 'no season points outside the top 30';
  return `${w.seasonPts} season pts`;
}

export function weekendText(w: CareerWeekend): string {
  const res =
    w.cupFinish !== null ? `P${w.cupFinish}/${w.finishers}` : `DNQ P${w.dnqRank}/${w.starters}`;
  const pts = w.cupFinish !== null ? ` · ${w.cupPoints.toFixed(1)} cup pts` : '';
  return `S${w.seasonNum}·W${w.weekendIdx + 1} ${DIVISIONS[w.divisionIdx]!.name} — ${res}${pts} · ${tagText(w)}`;
}

function bookingNote(w: CareerWeekend): string {
  const res =
    w.cupFinish !== null
      ? `P${w.cupFinish}/${w.finishers} (${w.cupPoints.toFixed(1)} cup pts)`
      : `did not qualify — P${w.dnqRank}/${w.starters}`;
  return `Weekend ${w.weekendIdx + 1} booked — ${res}${w.ranked ? '' : ` · ${tagText(w)}`}`;
}

function seasonNote(season: CareerSeason, promoted: boolean, nextDivisionIdx: number): string {
  const d = DIVISIONS[season.divisionIdx]!;
  const pts = season.weekends.reduce((a, w) => a + w.seasonPts, 0);
  const best = season.weekends
    .filter((w) => w.ranked && w.cupFinish !== null)
    .map((w) => w.cupFinish!)
    .sort((a, b) => a - b)[0];
  const head = `Season ${season.seasonNum} closed — ${pts} pts, best clean finish ${
    best === undefined ? 'none' : `P${best}`
  }`;
  if (promoted) return `${head} → promoted to ${DIVISIONS[nextDivisionIdx]!.name}`;
  return d.promoteTop === null
    ? `${head} — ${d.name} is the top division`
    : `${head} — top ${d.promoteTop} promotes; Season ${season.seasonNum + 1} starts in ${d.name}`;
}

/**
 * Append a booked weekend to the season; close the season (promotion check +
 * next-season start) when the last weekend lands. Returns false — changing
 * nothing — when `w` does not address the current weekend exactly (stale or
 * double booking). Structurally impossible payloads throw.
 */
export function bookWeekend(c: CareerState, w: CareerWeekend): boolean {
  const ev = currentEvent(c);
  if (
    w.seed !== ev.seed ||
    w.seasonNum !== ev.seasonNum ||
    w.divisionIdx !== ev.divisionIdx ||
    w.weekendIdx !== ev.weekendIdx
  ) {
    return false;
  }
  if (!isWeekend(w)) throw new Error('career: malformed weekend');
  const season = currentSeason(c);
  season.weekends.push(cleanWeekend(w));
  c.note = bookingNote(w);
  if (season.weekends.length === WEEKENDS_PER_SEASON) {
    const d = DIVISIONS[season.divisionIdx]!;
    const best = season.weekends
      .filter((x) => x.ranked && x.cupFinish !== null)
      .map((x) => x.cupFinish!)
      .sort((a, b) => a - b)[0];
    const promoted = d.promoteTop !== null && best !== undefined && best <= d.promoteTop;
    const nextIdx = Math.min(season.divisionIdx + (promoted ? 1 : 0), DIVISIONS.length - 1);
    season.promoted = promoted;
    c.note = seasonNote(season, promoted, nextIdx);
    c.seasons.push({
      seasonNum: season.seasonNum + 1,
      divisionIdx: nextIdx,
      weekends: [],
      promoted: null,
    });
  }
  return true;
}

// ── persistence (encode/decode pure; storage IO lives in the engine) ────────

export function encodeCareer(c: CareerState): string {
  return JSON.stringify({
    v: 1,
    seed: c.seed,
    note: c.note,
    seasons: c.seasons.map((s) => ({
      seasonNum: s.seasonNum,
      divisionIdx: s.divisionIdx,
      promoted: s.promoted,
      weekends: s.weekends.map(cleanWeekend),
    })),
  });
}

function isSeason(s: CareerSeason): boolean {
  return (
    Number.isInteger(s.seasonNum) &&
    s.seasonNum >= 1 &&
    s.divisionIdx >= 0 &&
    s.divisionIdx < DIVISIONS.length &&
    Array.isArray(s.weekends) &&
    s.weekends.length <= WEEKENDS_PER_SEASON &&
    s.weekends.every(
      (w, i) =>
        isWeekend(w) &&
        w.weekendIdx === i &&
        w.seasonNum === s.seasonNum &&
        w.divisionIdx === s.divisionIdx,
    )
  );
}

/** Strict validator — a profile that fails it is treated as absent (fresh). */
export function isCareerState(c: unknown): c is CareerState {
  if (typeof c !== 'object' || c === null) return false;
  const s = c as CareerState;
  if (s.v !== 1 || !Number.isInteger(s.seed) || s.seed < 0) return false;
  if (s.note !== null && typeof s.note !== 'string') return false;
  if (!Array.isArray(s.seasons) || s.seasons.length === 0) return false;
  let seasonNum = 1;
  let divisionIdx = 0;
  for (const [i, season] of s.seasons.entries()) {
    if (!isSeason(season)) return false;
    // Canonical history: consecutive seasons, closed ones full and decided,
    // the last one open. Anything else is a tampered or corrupt payload.
    if (season.seasonNum !== seasonNum || season.divisionIdx !== divisionIdx) return false;
    const last = i === s.seasons.length - 1;
    if (last ? season.promoted !== null : season.promoted === null) return false;
    if (!last && season.weekends.length !== WEEKENDS_PER_SEASON) return false;
    if (!last) {
      const d = DIVISIONS[season.divisionIdx]!;
      const best = season.weekends
        .filter((w) => w.ranked && w.cupFinish !== null)
        .map((w) => w.cupFinish!)
        .sort((a, b) => a - b)[0];
      const expect = d.promoteTop !== null && best !== undefined && best <= d.promoteTop;
      if (season.promoted !== expect) return false;
      divisionIdx = Math.min(season.divisionIdx + (expect ? 1 : 0), DIVISIONS.length - 1);
    }
    seasonNum++;
  }
  return true;
}

export function decodeCareer(raw: string | null): CareerState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isCareerState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
