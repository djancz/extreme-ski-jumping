import { ATHLETES_MEN, ATHLETES_WOMEN, athleteById } from '@esj/athletes';
import { createRng, hashString } from '@esj/shared';
import { isDifficultyTier, scaleBots, type DifficultyTier } from './difficulty.ts';
import { cupField } from './rivals.ts';
import {
  humanIdx,
  playOut,
  type TourAthlete,
  type TournamentFormat,
  type TourState,
} from './tournament.ts';
import { msg } from '../i18n.ts';

/**
 * World Cup season (Phase 14): one competition on every real hill of the game, the
 * Four Hills among them, with the real points table and an overall standing. The
 * calendar follows the usual course of a winter, not one particular year.
 */
export interface SeasonEvent {
  hillId: string;
  /** Under floodlights. */
  night?: boolean;
  /** Counts for the Four Hills Tournament as well. */
  fourHills?: boolean;
}

export const CALENDAR: readonly SeasonEvent[] = [
  { hillId: 'lillehammer-140' },
  { hillId: 'ruka-142', night: true },
  { hillId: 'wisla-134', night: true },
  { hillId: 'engelberg-140' },
  { hillId: 'oberstdorf-137', night: true, fourHills: true },
  { hillId: 'garmisch-142', fourHills: true },
  { hillId: 'innsbruck-128', fourHills: true },
  { hillId: 'bischofshofen-142', night: true, fourHills: true },
  { hillId: 'zakopane-140', night: true },
  { hillId: 'liberec-136' },
  { hillId: 'harrachov-210' },
  { hillId: 'sapporo-137', night: true },
  { hillId: 'willingen-147' },
  { hillId: 'frenstat-106' },
  { hillId: 'kulm-235' },
  { hillId: 'klopfer-235' },
  { hillId: 'lahti-130', night: true },
  { hillId: 'oslo-134' },
  { hillId: 'vikersund-240', night: true },
  { hillId: 'planica-240' },
];

/** Points for places 1–30, as in the real World Cup. */
export const CUP_POINTS: readonly number[] = [
  100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6,
  5, 4, 3, 2, 1,
];

export const cupPointsFor = (place: number): number => CUP_POINTS[place - 1] ?? 0;

/** Starters: fifty men or forty women, the player among them. */
export const STARTERS = { men: ATHLETES_MEN.length, women: ATHLETES_WOMEN.length } as const;

export const SEASON_FORMAT: Omit<TournamentFormat, 'stageHills' | 'fieldSize'> = {
  id: 'world-cup',
  name: msg('World Cup'),
  qualifies: false,
  order: 'reverse',
  cutTo: 30,
};

/** Key of the player in results and standings. */
export const YOU = 'you';

/** One finished competition: keys best first, with their total points. */
export interface SeasonResult {
  hillId: string;
  board: { key: string; total: number }[];
}

export interface SeasonState {
  v: 1;
  seed: number;
  women: boolean;
  difficulty: DifficultyTier;
  /** Athlete the season was begun as; out of the field. */
  pick: string | null;
  results: SeasonResult[];
}

export function startSeason(
  seed: number,
  women: boolean,
  difficulty: DifficultyTier,
  pick: string | null,
): SeasonState {
  return { v: 1, seed, women, difficulty, pick, results: [] };
}

export const seasonOver = (s: SeasonState): boolean => s.results.length >= CALENDAR.length;
export const nextEvent = (s: SeasonState): SeasonEvent | null => CALENDAR[s.results.length] ?? null;

export interface SeasonRow {
  key: string;
  points: number;
  /** Places that decide a tie: best first. */
  places: number[];
}

/** Overall standing: points, then the better places. Everybody is listed. */
export function standings(s: SeasonState, fourHills = false): SeasonRow[] {
  const field = (s.women ? ATHLETES_WOMEN : ATHLETES_MEN).filter((a) => a.id !== s.pick);
  const rows = new Map<string, SeasonRow>();
  for (const a of field) rows.set(a.id, { key: a.id, points: 0, places: [] });
  rows.set(YOU, { key: YOU, points: 0, places: [] });
  s.results.forEach((r, i) => {
    if (fourHills && !CALENDAR[i]!.fourHills) return;
    r.board.forEach(({ key, total }, place) => {
      const row = rows.get(key);
      if (!row) return;
      // The Four Hills add up the points of the jumps, the cup those of the places.
      row.points += fourHills ? total : cupPointsFor(place + 1);
      row.places.push(place + 1);
    });
  });
  const list = [...rows.values()];
  for (const r of list) r.places.sort((a, b) => a - b);
  const seedRank = (key: string): number => athleteById(key)?.rank ?? 999;
  return list
    .map((r) => ({ ...r, points: Math.round(r.points * 10) / 10 }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      for (let i = 0; i < Math.max(a.places.length, b.places.length); i++) {
        const d = (a.places[i] ?? 99) - (b.places[i] ?? 99);
        if (d !== 0) return d;
      }
      return seedRank(a.key) - seedRank(b.key);
    });
}

export function eventFormat(s: SeasonState): TournamentFormat {
  const e = nextEvent(s)!;
  return {
    ...SEASON_FORMAT,
    stageHills: [e.hillId, e.hillId],
    fieldSize: (s.women ? STARTERS.women : STARTERS.men) - 1,
  };
}

export const eventSeed = (s: SeasonState): number =>
  hashString(`season:${s.seed}:${s.results.length}`) >>> 1;

/**
 * The field of the next competition, leader of the standings first. How strong an
 * athlete is follows the real order; everybody has better and worse days, so the
 * same name does not win every week.
 */
export function eventField(s: SeasonState): { athletes: TourAthlete[]; playerPlace: number } {
  const kind = s.women ? 'women' : 'men';
  const size = eventFormat(s).fieldSize;
  const rng = createRng(eventSeed(s));
  const bots = scaleBots(s.difficulty, cupField(kind, s.pick, size)).map((b) => {
    const form = 0.65 + rng.next() * 0.9;
    return { ...b, timingSigmaM: b.timingSigmaM * form, alphaSigmaDeg: b.alphaSigmaDeg * form };
  });
  const order = standings(s).map((r) => r.key);
  const place = new Map(order.map((key, i) => [key, i]));
  bots.sort((a, b) => place.get(a.athleteId!)! - place.get(b.athleteId!)!);
  const athletes: TourAthlete[] = bots.map((b) => ({
    id: b.athleteId!,
    name: b.name,
    country: b.country,
    isPlayer: false,
    timingSigmaM: b.timingSigmaM,
    alphaSigmaDeg: b.alphaSigmaDeg,
    telemarkSkipChance: b.telemarkSkipChance,
    athleteId: b.athleteId!,
    ...(b.abilities ? { abilities: b.abilities } : {}),
  }));
  athletes.push({
    id: 'you',
    name: 'YOU',
    country: '',
    isPlayer: true,
    timingSigmaM: 0,
    alphaSigmaDeg: 0,
    telemarkSkipChance: 0,
  });
  return { athletes, playerPlace: order.indexOf(YOU) + 1 };
}

/** The decided competition as a result: finalists by total, the rest by round
 *  one. When the player is out after round one, the others jump it to the end. */
export function eventResult(decided: TourState): SeasonResult {
  const t = decided.phase === 'eliminated' ? playOut(decided) : decided;
  const you = humanIdx(t);
  const final = new Set(t.qualified);
  const total = (i: number): number =>
    (t.cells[0]![i]?.points ?? 0) + (t.cells[1]?.[i]?.points ?? 0);
  const board = t.athletes
    .map((_, i) => i)
    .filter((i) => t.cells[0]?.[i])
    .sort(
      (a, b) =>
        Number(final.has(b)) - Number(final.has(a)) ||
        total(b) - total(a) ||
        t.bibs[0]![a]! - t.bibs[0]![b]!,
    )
    .map((i) => ({
      key: i === you ? YOU : t.athletes[i]!.athleteId!,
      total: Math.round(total(i) * 10) / 10,
    }));
  return { hillId: t.format.stageHills[0]!, board };
}

/** File a finished competition; false when it is not the one that is due. */
export function bookEvent(s: SeasonState, r: SeasonResult): boolean {
  if (nextEvent(s)?.hillId !== r.hillId) return false;
  s.results.push(r);
  return true;
}

// ── storage ─────────────────────────────────────────────────────────────────

export const SEASON_KEY = 'esj-season';

export const encodeSeason = (s: SeasonState): string => JSON.stringify(s);

export function decodeSeason(json: string | null): SeasonState | null {
  if (!json) return null;
  let s: SeasonState;
  try {
    s = JSON.parse(json) as SeasonState;
  } catch {
    return null;
  }
  if (typeof s !== 'object' || s === null || s.v !== 1) return null;
  if (!Number.isInteger(s.seed) || typeof s.women !== 'boolean') return null;
  if (!isDifficultyTier(s.difficulty)) return null;
  if (s.pick !== null && !(typeof s.pick === 'string' && athleteById(s.pick))) return null;
  if (!Array.isArray(s.results) || s.results.length > CALENDAR.length) return null;
  const starters = s.women ? STARTERS.women : STARTERS.men;
  const good = s.results.every(
    (r, i) =>
      r?.hillId === CALENDAR[i]!.hillId &&
      Array.isArray(r.board) &&
      r.board.length <= starters &&
      r.board.some((b) => b?.key === YOU) &&
      new Set(r.board.map((b) => b?.key)).size === r.board.length &&
      r.board.every(
        (b) =>
          typeof b?.key === 'string' &&
          (b.key === YOU || athleteById(b.key)) &&
          Number.isFinite(b.total),
      ),
  );
  return good ? s : null;
}
