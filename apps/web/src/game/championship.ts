import { anyAthleteById, athleteById, isKitNation } from '@esj/athletes';
import type { ProfileId } from '@esj/sim';
import { createRng, hashString } from '@esj/shared';
import { msg } from '../i18n.ts';
import { isDifficultyTier, scaleBots, type DifficultyTier } from './difficulty.ts';
import { cupField } from './rivals.ts';
import { startTeamEvent, type TeamKind, type TeamRole } from './team.ts';
import {
  cupTotal,
  humanIdx,
  playOut,
  startTournament,
  teamOf,
  type TourAthlete,
  type TourState,
} from './tournament.ts';

/**
 * Championships (Phase 19): a few events for medals. The Ski Flying Championships fly
 * four rounds on one flying hill, then the teams; the Winter Games have a normal and a
 * large hill, a mixed event and one for pairs. Numbers of starters and rounds follow
 * FIS ICR 454.4.2 and the Games of 2026.
 */
export type ChampId = 'flying' | 'games';
export const CHAMP_IDS: readonly ChampId[] = ['flying', 'games'];
export const isChampId = (v: unknown): v is ChampId =>
  (CHAMP_IDS as readonly unknown[]).includes(v);

export const CHAMP_LABELS: Record<ChampId, string> = {
  flying: msg('Ski Flying Championships'),
  games: msg('Winter Games'),
};

export const FLYING_HILLS: readonly string[] = [
  'planica-240',
  'vikersund-240',
  'kulm-235',
  'klopfer-235',
  'harrachov-210',
];

export interface ChampEvent {
  kind: 'solo' | TeamKind;
  hillId: string;
  /** Rounds of an individual event; a team event has its own. */
  rounds: number;
  name: string;
  night?: boolean;
}

const NORMAL = 'frenstat-106';
const LARGE = 'liberec-136';

const GAMES: readonly ChampEvent[] = [
  { kind: 'solo', hillId: NORMAL, rounds: 2, name: msg('Normal hill') },
  { kind: 'mixed', hillId: NORMAL, rounds: 2, name: msg('Mixed team'), night: true },
  { kind: 'solo', hillId: LARGE, rounds: 2, name: msg('Large hill'), night: true },
  { kind: 'duo', hillId: LARGE, rounds: 3, name: msg('Pairs') },
];

/** A finished event: the three on the podium and the player's place. */
export interface ChampResult {
  podium: { key: string; nation: string; total: number }[];
  place: number;
}

export interface ChampState {
  v: 1;
  id: ChampId;
  seed: number;
  /** Hill of the Ski Flying Championships. */
  hillId: string;
  women: boolean;
  /** Athlete the player jumps as; null = their own jumper. */
  pick: string | null;
  /** Team the player belongs to in team events. */
  nation: string;
  role: TeamRole;
  difficulty: DifficultyTier;
  results: ChampResult[];
}

export function startChamp(o: Omit<ChampState, 'v' | 'results'>): ChampState {
  return {
    ...o,
    v: 1,
    hillId: FLYING_HILLS.includes(o.hillId) ? o.hillId : FLYING_HILLS[0]!,
    results: [],
  };
}

export function champEvents(s: Pick<ChampState, 'id' | 'hillId'>): readonly ChampEvent[] {
  return s.id === 'games'
    ? GAMES
    : [
        { kind: 'solo', hillId: s.hillId, rounds: 4, name: msg('Individual') },
        { kind: 'team', hillId: s.hillId, rounds: 2, name: msg('Team') },
      ];
}

export const champOver = (s: ChampState): boolean => s.results.length >= champEvents(s).length;
export const nextChampEvent = (s: ChampState): ChampEvent | null =>
  champEvents(s)[s.results.length] ?? null;

/** Key of the player's own result; a team is listed by its nation. */
export const ME = 'you';

/** Starters of an individual event, the player among them. */
const STARTERS: Record<ChampId, number> = { flying: 40, games: 50 };

export function startChampEvent(s: ChampState, profileId: ProfileId, gates: boolean): TourState {
  const e = nextChampEvent(s)!;
  const seed = hashString(`champ:${s.id}:${s.seed}:${s.results.length}`) >>> 1;
  if (e.kind !== 'solo')
    return startTeamEvent(seed, s.difficulty, profileId, {
      kind: e.kind,
      nation: s.nation,
      role: s.role,
      me: { athleteId: s.pick, women: s.women },
      hillId: e.hillId,
      gates,
      name: e.name,
    });
  const rng = createRng(seed);
  const field = cupField(s.women ? 'women' : 'men', s.pick, STARTERS[s.id] - 1);
  const athletes: TourAthlete[] = scaleBots(
    s.difficulty,
    field.map((b) => {
      const form = 0.65 + rng.next() * 0.9;
      return {
        ...b,
        id: b.athleteId!,
        isPlayer: false,
        timingSigmaM: b.timingSigmaM * form,
        alphaSigmaDeg: b.alphaSigmaDeg * form,
      };
    }),
  );
  athletes.push({
    id: ME,
    name: 'YOU',
    country: '',
    isPlayer: true,
    timingSigmaM: 0,
    alphaSigmaDeg: 0,
    telemarkSkipChance: 0,
  });
  return startTournament(seed, s.difficulty, profileId, {
    format: {
      id: `champ-${s.id}`,
      name: e.name,
      stageHills: Array.from({ length: e.rounds }, () => e.hillId),
      qualifies: false,
      order: 'reverse',
      fieldSize: athletes.length - 1,
      cutTo: 30,
    },
    athletes,
    playerSeedPlace: Math.ceil(athletes.length / 2),
    gates,
  });
}

export interface Placed {
  key: string;
  nation: string;
  total: number;
  isMe: boolean;
}

/**
 * Final order of a decided event, athletes or teams: whoever came further, then the
 * points. When the player was out early, the others jump it to the end.
 */
export function finalOrder(decided: TourState): Placed[] {
  const t = decided.phase === 'eliminated' ? playOut(decided) : decided;
  const last = t.stageIdx;
  const entries = t.teams
    ? t.teams.teams.map((q) => ({ idx: q.members[0]!, who: q.members, nation: q.nation }))
    : t.athletes.map((a, i) => ({ idx: i, who: [i] as readonly number[], nation: a.country }));
  const reached = (who: readonly number[]): number => {
    for (let st = last; st >= 0; st--) if (who.some((i) => t.cells[st]?.[i])) return st;
    return -1;
  };
  const you = t.teams ? -1 : humanIdx(t);
  return entries
    .map((e) => ({ ...e, reached: reached(e.who), total: cupTotal(t, e.idx) }))
    .filter((e) => e.reached >= 0)
    .sort((a, b) => b.reached - a.reached || b.total - a.total)
    .map((e) => ({
      key: t.teams ? e.nation : e.idx === you ? ME : t.athletes[e.idx]!.athleteId!,
      nation: e.nation,
      total: Math.round(e.total * 10) / 10,
      isMe: t.teams ? teamOf(t, e.idx) === t.teams.mine : e.idx === you,
    }));
}

/** File a decided event; `nation` is the player's, for the medal table. */
export function bookChampEvent(s: ChampState, decided: TourState, nation: string): boolean {
  const e = nextChampEvent(s);
  if (!e || e.hillId !== decided.format.stageHills[0]) return false;
  const order = finalOrder(decided);
  s.results.push({
    podium: order.slice(0, 3).map(({ key, nation: n, total }) => ({
      key,
      nation: key === ME ? nation : n,
      total,
    })),
    place: order.findIndex((p) => p.isMe) + 1,
  });
  return true;
}

export interface Medals {
  nation: string;
  medals: [number, number, number];
}

/** Medal table: gold first, then silver, then bronze. */
export function medalTable(s: ChampState): Medals[] {
  const by = new Map<string, Medals>();
  for (const r of s.results)
    r.podium.forEach((p, i) => {
      const row = by.get(p.nation) ?? { nation: p.nation, medals: [0, 0, 0] };
      row.medals[i as 0 | 1 | 2]++;
      by.set(p.nation, row);
    });
  return [...by.values()].sort(
    (a, b) =>
      b.medals[0] - a.medals[0] ||
      b.medals[1] - a.medals[1] ||
      b.medals[2] - a.medals[2] ||
      a.nation.localeCompare(b.nation),
  );
}

export const CHAMP_KEY = 'esj-champ';
export const encodeChamp = (s: ChampState): string => JSON.stringify(s);

/** A stored championship, or null when it is missing or makes no sense. */
export function decodeChamp(json: string | null): ChampState | null {
  let s: ChampState;
  try {
    s = JSON.parse(json ?? 'null') as ChampState;
  } catch {
    return null;
  }
  if (typeof s !== 'object' || s === null || s.v !== 1 || !isChampId(s.id)) return null;
  if (!Number.isInteger(s.seed) || typeof s.women !== 'boolean') return null;
  if (!FLYING_HILLS.includes(s.hillId) || !isKitNation(s.nation)) return null;
  if (s.role !== 'one' && s.role !== 'all') return null;
  if (!isDifficultyTier(s.difficulty)) return null;
  if (s.pick !== null && !(typeof s.pick === 'string' && athleteById(s.pick))) return null;
  if (!Array.isArray(s.results) || s.results.length > champEvents(s).length) return null;
  const known = (key: unknown): boolean =>
    key === ME || isKitNation(key) || (typeof key === 'string' && anyAthleteById(key) !== null);
  const good = s.results.every(
    (r) =>
      Number.isInteger(r?.place) &&
      r.place > 0 &&
      Array.isArray(r.podium) &&
      r.podium.length === 3 &&
      r.podium.every(
        (p) => known(p?.key) && typeof p.nation === 'string' && Number.isFinite(p.total),
      ),
  );
  return good ? s : null;
}
