import { isProfileId, isRankedProfile } from '@esj/sim';
import type { DifficultyTier } from './difficulty.ts';
import {
  humanIdx,
  overallBoard,
  stageRank,
  type TourState,
  type TournamentProfile,
} from './tournament.ts';
import { careerRivals, isFieldKind, type FieldKind } from './rivals.ts';
import { fx, msg, t } from '../i18n.ts';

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
 *   weekend counts toward promotion only if it was flown clean — a ranked
 *   physics profile (Sport or realistic), no assists, no mid-weekend profile/assist swap. Tagged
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
 *
 * M38 seasoning (ADR-0015), all of it DERIVED from booked weekends — never a
 * separately stored claim a tampered profile could fake from thin air:
 * - each cup weekend stores its decided aggregate board (names + real cup
 *   point totals) so the division season standing and the rivalry records are
 *   recomputable from exactly what the events produced;
 * - the season standing counts CLEAN cup weekends only (same doctrine as
 *   promotion); weekends you did not qualify for are not simulated — rival
 *   results there are unknown and the UI says so;
 * - achievements are a pure view over the validated state;
 * - `beatGhost` records whether your qualification jump out-pointed a
 *   server-verified multiplayer jump on the same hill (M38 ghost fields;
 *   null = none loaded at booking — an honest "not compared").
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
  { tier: 'club', name: msg('Club'), promoteTop: 15 },
  { tier: 'continental', name: msg('Continental Cup'), promoteTop: 10 },
  { tier: 'world-cup', name: msg('World Cup'), promoteTop: 8 },
  { tier: 'legend', name: msg('Legend'), promoteTop: null },
];

/** Season scoring (game-defined, approximated lineage — see module header). */
export const SEASON_POINTS: readonly number[] = [
  100, 80, 60, 50, 40, 36, 34, 32, 30, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6,
  5, 4, 3, 2, 1,
];

export function placingPoints(cupFinish: number | null): number {
  return cupFinish === null ? 0 : (SEASON_POINTS[cupFinish - 1] ?? 0);
}

/** One row of a booked weekend's decided aggregate board (M38): a rival's
 *  REAL cup-point total in overall-board order. Captured only for cup
 *  weekends (null when you did not qualify — the cup did not run for you). */
export interface CareerBoardRow {
  name: string;
  cupPoints: number;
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
  /** Decided aggregate board in overall-board order (cup weekends only;
   *  pre-M38 v1 weekends decode to null — honestly unavailable, never faked). */
  board: CareerBoardRow[] | null;
  /** Qualification out-pointed a verified multiplayer jump on the same hill
   *  (M38 ghost fields); null = no verified jump loaded when it was booked. */
  beatGhost: boolean | null;
}

export interface CareerSeason {
  seasonNum: number;
  divisionIdx: number;
  weekends: CareerWeekend[];
  /** null while the season runs; decided by bookWeekend at the last weekend. */
  promoted: boolean | null;
}

export interface CareerState {
  /** Wire version this state normalizes to (v1 profiles migrate at decode). */
  v: 2;
  seed: number;
  /** Oldest first; the LAST season is the one being played. */
  seasons: CareerSeason[];
  /** Booking/season summary line shown in the panel (survives reload). */
  note: string | null;
  /** Who races in it; absent = the older circuit, for careers begun with it. */
  field?: Exclude<FieldKind, 'classic'>;
}

export const fieldOf = (c: CareerState): FieldKind => c.field ?? 'classic';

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
  /** Best server-verified jump points on the qualification hill at booking
   *  (M38 ghosts); null when none were loaded — then no comparison is made. */
  ghostBestPoints: number | null;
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

export function startCareer(seed: number, field: FieldKind = 'classic'): CareerState {
  return {
    v: 2,
    seed,
    ...(field === 'classic' ? {} : { field }),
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

/** Capture the decided aggregate board as stored rows, overall-board order.
 *  Cup weekends only: on a DNQ weekend the cup never ran against you, rival
 *  results there are not simulated, and the weekend stores null — the UI
 *  says so instead of inventing a field. Structural gaps throw. */
function extractBoard(t: TourState): CareerBoardRow[] | null {
  if (t.phase !== 'final') return null;
  const rows = overallBoard(t);
  for (const r of rows) {
    for (let st = 1; st < t.cells.length; st++) {
      if (!t.cells[st]?.[r.idx]) throw new Error('career: board row missing a cup cell');
    }
  }
  return rows.map((r) => ({ name: r.name, cupPoints: r.total }));
}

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
  const ranked = !cond.mixed && isRankedProfile(cond.profileId) && cond.assist === 'off';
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
    board: extractBoard(t),
    beatGhost:
      cond.ghostBestPoints === null
        ? null
        : (t.cells[0]?.[you]?.points ?? Number.NEGATIVE_INFINITY) > cond.ghostBestPoints,
  };
}

// ── booking + season closure ────────────────────────────────────────────────

function isWeekend(w: CareerWeekend): boolean {
  const nat = (v: number) => Number.isInteger(v) && v >= 0;
  const rank = (v: number | null) => v === null || (Number.isInteger(v) && v >= 1);
  const row = (r: CareerBoardRow) =>
    typeof r.name === 'string' &&
    r.name.length > 0 &&
    r.name.length <= 40 &&
    Number.isFinite(r.cupPoints);
  const board = (b: CareerBoardRow[] | null) => {
    if (b === null) return true;
    if (!Array.isArray(b) || b.length === 0 || !b.every(row)) return false;
    if (new Set(b.map((r) => r.name)).size !== b.length) return false; // no duplicate rivals
    if (!b.every((r, i) => i === 0 || b[i - 1]!.cupPoints >= r.cupPoints)) return false; // board order
    // A DNQ weekend stores no board: you did not finish, so the captured
    // aggregate would be a phantom — rivals' results there were never produced
    // against you and the standing counts only weekends that ran.
    if (w.cupFinish === null) return false;
    return (
      b.length === w.finishers &&
      b[w.cupFinish - 1]?.name === 'YOU' &&
      b[w.cupFinish - 1]!.cupPoints === w.cupPoints
    ); // your booked result IS a board row
  };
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
        isRankedProfile(w.profileId) &&
        w.assist === 'off' &&
        w.seasonPts === placingPoints(w.cupFinish)) &&
    isProfileId(w.profileId) &&
    (['off', 'standard', 'beginner'] as string[]).includes(w.assist) &&
    board(w.board) &&
    (w.beatGhost === null || typeof w.beatGhost === 'boolean')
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
    board: w.board === null ? null : w.board.map((r) => ({ name: r.name, cupPoints: r.cupPoints })),
    beatGhost: typeof w.beatGhost === 'boolean' ? w.beatGhost : null,
  };
}

function tagText(w: CareerWeekend): string {
  if (!w.ranked) {
    return w.mixed
      ? t('profile/assist changed — cannot promote')
      : w.assist !== 'off'
        ? t('assist {level} — cannot promote', { level: t(w.assist) })
        : t('{profile} profile — cannot promote', { profile: t(w.profileId) });
  }
  if (w.cupFinish === null) return t('did not qualify');
  if (w.seasonPts === 0) return t('no season points outside the top 30');
  return t('{n} season pts', { n: w.seasonPts });
}

export function weekendText(w: CareerWeekend): string {
  const res =
    w.cupFinish !== null ? `P${w.cupFinish}/${w.finishers}` : `DNQ P${w.dnqRank}/${w.starters}`;
  const pts = w.cupFinish !== null ? ` · ${t('{pts} cup pts', { pts: fx(w.cupPoints, 1) })}` : '';
  const ghost = w.beatGhost === true ? ` · ${t('beat a verified MP jump')}` : '';
  return `S${w.seasonNum}·W${w.weekendIdx + 1} ${t(DIVISIONS[w.divisionIdx]!.name)} — ${res}${pts}${ghost} · ${tagText(w)}`;
}

function bookingNote(w: CareerWeekend): string {
  const res =
    w.cupFinish !== null
      ? `P${w.cupFinish}/${w.finishers} (${t('{pts} cup pts', { pts: fx(w.cupPoints, 1) })})`
      : `${t('did not qualify')} — P${w.dnqRank}/${w.starters}`;
  return `${t('Weekend {i} booked', { i: w.weekendIdx + 1 })} — ${res}${w.ranked ? '' : ` · ${tagText(w)}`}`;
}

function seasonNote(season: CareerSeason, promoted: boolean, nextDivisionIdx: number): string {
  const d = DIVISIONS[season.divisionIdx]!;
  const pts = season.weekends.reduce((a, w) => a + w.seasonPts, 0);
  const best = season.weekends
    .filter((w) => w.ranked && w.cupFinish !== null)
    .map((w) => w.cupFinish!)
    .sort((a, b) => a - b)[0];
  const head = t('Season {i} closed — {pts} pts, best clean finish {best}', {
    i: season.seasonNum,
    pts,
    best: best === undefined ? t('none') : `P${best}`,
  });
  if (promoted)
    return `${head} → ${t('promoted to {division}', { division: t(DIVISIONS[nextDivisionIdx]!.name) })}`;
  return d.promoteTop === null
    ? `${head} — ${t('{division} is the top division', { division: t(d.name) })}`
    : `${head} — ${t('top {top} promotes; Season {i} starts in {division}', {
        top: d.promoteTop,
        i: season.seasonNum + 1,
        division: t(d.name),
      })}`;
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
    v: 2,
    seed: c.seed,
    ...(c.field ? { field: c.field } : {}),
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

/** Strict validator over the normalized v2 shape. A profile that fails it is
 *  treated as absent (fresh) — corrupt or tampered payloads are never trusted. */
export function isCareerState(c: unknown): c is CareerState {
  if (typeof c !== 'object' || c === null) return false;
  const s = c as CareerState;
  if (s.v !== 2 || !Number.isInteger(s.seed) || s.seed < 0) return false;
  if (s.note !== null && typeof s.note !== 'string') return false;
  if (s.field !== undefined && !(isFieldKind(s.field) && s.field !== ('classic' as FieldKind)))
    return false;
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

/**
 * Wire migration: a v1 payload (pre-M38) lacks the board and ghost fields.
 * It migrates by ADDING them as honestly-absent (`null`) — a v1 weekend never
 * captured a board, so season standings report those weekends as unavailable
 * rather than backfilling invented rival rows. Anything else (v2, unknown
 * versions) passes through for strict validation.
 */
function migrateWire(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null) return payload;
  const p = payload as { v?: unknown; seasons?: unknown };
  if (p.v !== 1 || !Array.isArray(p.seasons)) return payload;
  return {
    ...p,
    v: 2,
    seasons: p.seasons.map((season) => {
      const s = season as { weekends?: CareerWeekend[] };
      return {
        ...(season as object),
        weekends: (s.weekends ?? []).map((w) => ({ ...w, board: null, beatGhost: null })),
      };
    }),
  };
}

export function decodeCareer(raw: string | null): CareerState | null {
  if (!raw) return null;
  try {
    const migrated = migrateWire(JSON.parse(raw) as unknown);
    return isCareerState(migrated) ? migrated : null;
  } catch {
    return null;
  }
}

// ── M38 views: season standing, rivalries, achievements ─────────────────────
// All of these are DERIVED from the booked weekends — a profile stores no
// separate claim they would trust blindly. The board rows are captured from
// decided TourStates at booking and re-validated on every decode.

/** Your row's name inside stored weekend boards (tournament.ts roster). */
export const PLAYER_BOARD_NAME = 'YOU';

export interface StandingRow {
  rank: number;
  name: string;
  pts: number;
  isPlayer: boolean;
}

/**
 * Division standing for one season: every competitor's placingPoints over
 * the season's CLEAN CUP weekends, recomputed from the stored boards.
 * Counted weekends only — a tagged weekend is not a comparable clean cup,
 * a DNQ weekend simulated no cup against you, and a pre-M38 weekend captured
 * no board; the standing's UI line states this. Null while nothing counts.
 * Ties: season pts, then best single finish, then name — game-defined list.
 */
export function seasonStanding(
  c: CareerState,
  seasonIdx = c.seasons.length - 1,
): StandingRow[] | null {
  const season = c.seasons[seasonIdx];
  if (!season) return null;
  const tally = new Map<string, { pts: number; best: number }>();
  let counted = 0;
  for (const w of season.weekends) {
    if (!w.ranked || w.board === null) continue;
    counted++;
    w.board.forEach((r, i) => {
      const t = tally.get(r.name) ?? { pts: 0, best: i + 1 };
      t.pts += placingPoints(i + 1);
      if (i + 1 < t.best) t.best = i + 1;
      tally.set(r.name, t);
    });
  }
  if (counted === 0) return null;
  return [...tally.entries()]
    .map(([name, t]) => ({ name, pts: t.pts, best: t.best, isPlayer: name === PLAYER_BOARD_NAME }))
    .sort((a, b) => b.pts - a.pts || a.best - b.best || (a.name < b.name ? -1 : 1))
    .map((r, i) => ({ rank: i + 1, name: r.name, pts: r.pts, isPlayer: r.isPlayer }));
}

export interface RivalryRecord {
  name: string;
  country: string;
  /** Clean cup weekends where you and this rival both finished. */
  met: number;
  wins: number;
  losses: number;
  /** Sum of (your cup points − theirs) over those weekends. */
  margin: number;
}

/** Head-to-head with five recurring rivals of the career's field (invented
 *  athletes, labelled AI). Read from stored boards only. */
export function rivalryRecords(c: CareerState): RivalryRecord[] {
  const out = careerRivals(fieldOf(c)).map((r) => ({
    name: r.name,
    country: r.country,
    met: 0,
    wins: 0,
    losses: 0,
    margin: 0,
  }));
  for (const season of c.seasons) {
    for (const w of season.weekends) {
      if (!w.ranked || w.board === null || w.cupFinish === null) continue;
      const mine = w.board.find((r) => r.name === PLAYER_BOARD_NAME);
      if (!mine) continue;
      for (const rec of out) {
        const row = w.board.find((r) => r.name === rec.name);
        if (!row) continue; // the rival missed the cup — no duel that weekend
        rec.met++;
        rec.margin += mine.cupPoints - row.cupPoints;
        if (mine.cupPoints > row.cupPoints) rec.wins++;
        else if (mine.cupPoints < row.cupPoints) rec.losses++;
      }
    }
  }
  return out;
}

export interface Achievement {
  id: string;
  name: string;
  /** The condition, shown while locked. */
  text: string;
}

/** Game-defined badges (honesty: nothing is stored — earnedAchievements
 *  recomputes them from validated booked results on every view). */
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-finish', name: msg('First cup finish'), text: msg('Finish a Four Hills weekend') },
  { id: 'podium', name: msg('Podium'), text: msg('A top-3 cup finish') },
  { id: 'win', name: msg('Event win'), text: msg('Win a Four Hills weekend') },
  {
    id: 'clean-weekend',
    name: msg('Clean weekend'),
    text: msg('A weekend flown realistic, no assist, no swaps'),
  },
  {
    id: 'clean-season',
    name: msg('Clean season'),
    text: msg('Every weekend of a closed season clean'),
  },
  { id: 'iron-season', name: msg('Full season'), text: msg('Close a season without a single DNQ') },
  { id: 'promoted', name: msg('Promotion'), text: msg('End a season promoted') },
  { id: 'legend', name: msg('Legend division'), text: msg('Play in the top division') },
  {
    id: 'rival-scalp',
    name: msg('Beat a pro'),
    text: msg('Out-point a named circuit rival over a weekend'),
  },
  {
    id: 'ghost-breaker',
    name: msg('Ghost breaker'),
    text: msg('Out-point a verified multiplayer jump in qualification'),
  },
];

export function earnedAchievements(c: CareerState): Set<string> {
  const ids = new Set<string>();
  const rivals = new Set(careerRivals(fieldOf(c)).map((r) => r.name));
  for (const w of c.seasons.flatMap((s) => s.weekends)) {
    if (w.cupFinish !== null) ids.add('first-finish');
    if (w.cupFinish !== null && w.cupFinish <= 3) ids.add('podium');
    if (w.cupFinish === 1) ids.add('win');
    if (w.ranked) ids.add('clean-weekend');
    if (w.beatGhost === true) ids.add('ghost-breaker');
    if (w.ranked && w.board !== null && w.cupFinish !== null) {
      const mine = w.board.find((r) => r.name === PLAYER_BOARD_NAME);
      if (mine && w.board.some((r) => rivals.has(r.name) && r.cupPoints < mine.cupPoints))
        ids.add('rival-scalp');
    }
  }
  for (const s of c.seasons) {
    if (s.divisionIdx === DIVISIONS.length - 1) ids.add('legend');
    if (s.promoted === true) ids.add('promoted');
    if (s.promoted !== null && s.weekends.length === WEEKENDS_PER_SEASON) {
      if (s.weekends.every((w) => w.ranked)) ids.add('clean-season');
      if (s.weekends.every((w) => w.cupFinish !== null)) ids.add('iron-season');
    }
  }
  return ids;
}

export interface AchievementRow extends Achievement {
  earned: boolean;
}

export function achievementRows(c: CareerState): AchievementRow[] {
  const earned = earnedAchievements(c);
  return ACHIEVEMENTS.map((a) => ({ ...a, earned: earned.has(a.id) }));
}
