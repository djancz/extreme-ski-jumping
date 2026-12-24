import { athleteById } from '@esj/athletes';
import { getHill } from '@esj/hills';
import { t } from '../i18n.ts';
import {
  achievementRows,
  bestRankedFinish,
  careerPoints,
  currentSeason,
  DIVISIONS,
  divisionOf,
  rivalryRecords,
  seasonPoints,
  seasonStanding,
  WEEKENDS_PER_SEASON,
  weekendIdxOf,
  weekendText,
  type CareerState,
} from './career.ts';
import {
  CHAMP_LABELS,
  champEvents,
  finalOrder,
  ME,
  medalTable,
  type ChampState,
  type Placed,
} from './championship.ts';
import { NATION_NAMES } from './nations.ts';
import type {
  CareerView,
  ChampView,
  PodiumView,
  GameMode,
  SeasonLine,
  SeasonView,
  TourRowView,
  TourView,
} from './engine-types.ts';
import { ghostBoardNote, type GhostEntry } from './ghosts.ts';
import type { MeetState } from './meet.ts';
import { CALENDAR, seasonOver, standings, YOU, type SeasonState } from './season.ts';
import {
  fieldCount,
  humanIdx,
  NOBODY,
  overallBoard,
  pointsBefore,
  playerBib,
  stageBoard,
  stageHillId,
  stageLabel,
  stageRank,
  waitingCount,
  type TourAthlete,
  type TourRow,
  type TeamSetup,
  type TourState,
} from './tournament.ts';

/**
 * The competitions as the HUD shows them: pure functions of the event state,
 * recomputed for every snapshot.
 */

/** The player and the names they gave to others. */
export interface Naming {
  me: { name: string; nation: string };
  nameOf(a: Pick<TourAthlete, 'name' | 'athleteId'>): string;
  /** Name for the id of an athlete. */
  nameOfId(id: string): string;
}

export function tourView(
  tour: TourState,
  o: {
    /** Rivals whose jump has not been on the air. */
    unseen: ReadonlySet<number>;
    names: Naming;
    hillName: string;
    ghosts: GhostEntry[];
    /** The history server has answered about this hill. */
    ghostsKnown: boolean;
  },
): TourView {
  if (tour.teams) return teamView(tour, tour.teams, o);
  const { unseen, names } = o;
  const final = tour.phase === 'final';
  const pending = unseen.size > 0;
  const all = final && !pending ? overallBoard(tour) : stageBoard(tour);
  const seen = (r: TourRow): boolean => r.revealed && !unseen.has(r.idx);
  // Whoever has not been on the air waits below, in start order.
  const rows = pending
    ? [...all.filter(seen), ...all.filter((r) => !seen(r)).sort((a, b) => a.bib - b.bib)]
    : all;
  const bothRounds = !tour.format.qualifies && tour.stageIdx > 0;
  if (bothRounds && !(final && !pending))
    rows.sort((a, b) => Number(seen(b)) - Number(seen(a)) || (seen(a) ? b.total - a.total : 0));
  const viewRows: TourRowView[] = rows.map((r, i) => ({
    rank: seen(r)
      ? (final && !pending) || pending || bothRounds
        ? i + 1
        : stageRank(tour, tour.stageIdx, r.idx)
      : null,
    bib: r.bib,
    name: names.nameOf(r),
    country: r.isPlayer ? names.me.nation : r.country,
    isPlayer: r.isPlayer,
    dist: seen(r) ? (r.cell?.distanceM ?? null) : null,
    pts: seen(r) ? (r.cell?.points ?? null) : null,
    total: seen(r) ? r.total : 0,
    revealed: seen(r),
  }));
  let message: string | null = null;
  if (pending)
    message = null; // no result before everybody has jumped
  else if (tour.phase === 'eliminated') {
    message = t('Did not qualify — P{p} of {all}; top {top} advance.', {
      p: stageRank(tour, tour.stageIdx, humanIdx(tour)) ?? '?',
      all: fieldCount(tour),
      top: tour.format.cutTo,
    });
  } else if (final && rows[0]) {
    const top = rows[0];
    const event = t(tour.format.name);
    message = top.isPlayer
      ? t('You win the {event}', { event })
      : t('{name} wins the {event}', { name: names.nameOf(top), event });
  }
  return {
    format: t(tour.format.name),
    stageIdx: tour.stageIdx,
    stageLabel: stageLabel(tour),
    hillId: stageHillId(tour),
    hillName: o.hillName,
    phase: tour.phase,
    bib: playerBib(tour),
    fieldCount: fieldCount(tour),
    waiting: Math.max(waitingCount(tour), unseen.size),
    sitsOut: false,
    cutTo: tour.stageIdx === 0 ? tour.format.cutTo : null,
    rows: viewRows,
    message,
    showOverall: (final && !pending) || bothRounds,
    ghosts: o.ghosts,
    ghostNote: ghostBoardNote(o.ghosts, o.hillName, o.ghostsKnown, tour.stageIdx === 0),
  };
}

/** The same board with a row per nation: the points of its jumpers so far. */
function teamView(tour: TourState, setup: TeamSetup, o: Parameters<typeof tourView>[1]): TourView {
  const { unseen, names } = o;
  const group = tour.stageIdx % setup.size;
  const you = humanIdx(tour);
  const bibs = tour.bibs[tour.stageIdx]!;
  const seen = (i: number): boolean => !!tour.revealed[tour.stageIdx]?.[i] && !unseen.has(i);
  const rows = setup.teams
    .map((team, k) => ({ team, k, now: team.members[group]! }))
    .filter((q) => bibs[q.now]! > 0)
    .map(({ team, k, now }) => {
      const cell = seen(now) ? (tour.cells[tour.stageIdx]?.[now] ?? null) : null;
      // The last jump of each member that has been shown.
      const lastOf = (g: number) => {
        for (let st = tour.stageIdx; st >= 0; st--) {
          if (st % setup.size !== g) continue;
          const c = tour.cells[st]?.[team.members[g]!];
          if (c && (st < tour.stageIdx || seen(team.members[g]!))) return c;
        }
        return null;
      };
      return {
        rank: null as number | null,
        bib: bibs[now]!,
        name: nationName(team.nation),
        country: team.nation,
        isPlayer: k === setup.mine,
        dist: cell?.distanceM ?? null,
        pts: cell?.points ?? null,
        total: pointsBefore(tour, now, tour.stageIdx) + (cell?.points ?? 0),
        revealed: cell !== null,
        team: team.members.map((i, g) => {
          const a = tour.athletes[i]!;
          const c = lastOf(g);
          return {
            name: a.isPlayer && !a.athleteId ? names.me.name || t('YOU') : names.nameOf(a),
            dist: c?.distanceM ?? null,
            pts: c?.points ?? null,
            isPlayer: a.isPlayer,
          };
        }),
      };
    })
    .sort(
      (a, b) =>
        Number(b.revealed) - Number(a.revealed) ||
        (a.revealed ? b.total - a.total : 0) ||
        a.bib - b.bib,
    );
  rows.forEach((r, i) => (r.rank = r.revealed ? i + 1 : null));
  const round = Math.floor(tour.stageIdx / setup.size);
  const cut = setup.cuts[round] ?? null;
  const pending = unseen.size > 0;
  let message: string | null = null;
  if (!pending && tour.phase === 'eliminated')
    message = t('{nation} is out: {top} teams go on.', {
      nation: nationName(setup.teams[setup.mine]!.nation),
      top: cut ?? 0,
    });
  else if (!pending && tour.phase === 'final' && rows[0])
    message = t('{nation} wins: {event}', { nation: rows[0].name, event: t(tour.format.name) });
  return {
    format: t(tour.format.name),
    stageIdx: tour.stageIdx,
    stageLabel: stageLabel(tour),
    hillId: stageHillId(tour),
    hillName: o.hillName,
    phase: tour.phase,
    bib: you === NOBODY ? 0 : bibs[you]!,
    fieldCount: fieldCount(tour),
    waiting: Math.max(waitingCount(tour), unseen.size),
    sitsOut: you === NOBODY,
    cutTo: cut !== null && cut < rows.length ? cut : null,
    rows,
    message,
    showOverall: true,
    ghosts: [],
    ghostNote: '',
  };
}

const nationName = (code: string): string => (NATION_NAMES[code] ? t(NATION_NAMES[code]) : code);

/** The podium of a decided event, once everybody has been on the air. */
export function podiumView(tour: TourState, names: Naming): PodiumView {
  const order = finalOrder(tour);
  const label = (p: Placed): string =>
    tour.teams ? nationName(p.nation) : p.isMe ? names.me.name || t('YOU') : names.nameOfId(p.key);
  return {
    event: t(tour.format.name),
    isTeam: tour.teams !== undefined,
    rows: order.slice(0, 3).map((p, i) => ({
      place: i + 1,
      name: label(p),
      nation: p.isMe && !tour.teams ? names.me.nation : p.nation,
      total: p.total,
      isMe: p.isMe,
    })),
    myPlace: order.findIndex((p) => p.isMe) + 1,
  };
}

export function champView(s: ChampState, names: Naming, nation: string): ChampView {
  const events = champEvents(s);
  const winner = (key: string): string =>
    key === ME
      ? names.me.name || t('YOU')
      : NATION_NAMES[key]
        ? nationName(key)
        : names.nameOfId(key);
  return {
    id: s.id,
    name: t(CHAMP_LABELS[s.id]),
    hillId: s.hillId,
    begun: s.results.length > 0,
    over: s.results.length >= events.length,
    events: events.map((e, i) => {
      const r = s.results[i];
      return {
        name: t(e.name),
        hill: getHill(e.hillId).name.replace(/\s*HS\d+$/, ''),
        night: e.night === true,
        state: r ? 'done' : i === s.results.length ? 'now' : 'later',
        winner: r ? winner(r.podium[0]!.key) : null,
        myPlace: r?.place ?? null,
      };
    }),
    medals: medalTable(s).map((m) => ({ ...m, isMine: m.nation === nation })),
  };
}

/** JSON-safe raw cell matrix for E2E honesty checks (see global.d.ts). */
export function tourMatrix(tour: TourState) {
  return {
    seed: tour.seed,
    phase: tour.phase,
    stageIdx: tour.stageIdx,
    cutTo: tour.format.cutTo,
    athletes: tour.athletes.map((a) => ({ name: a.name, isPlayer: a.isPlayer })),
    qualifiedNames: tour.qualified?.map((i) => tour.athletes[i]!.name) ?? null,
    cells: tour.cells.map((stage) => stage.map((c) => (c ? { ...c } : null))),
    revealed: tour.revealed.map((stage) => [...stage]),
    bibs: tour.bibs.map((stage) => [...stage]),
  };
}

export function careerView(c: CareerState, saved: boolean): CareerView {
  const d = divisionOf(c);
  const next = DIVISIONS[Math.min(currentSeason(c).divisionIdx + 1, DIVISIONS.length - 1)]!;
  const promoteLine =
    d.promoteTop === null
      ? t('Top division — nothing higher to earn')
      : t('Clean top-{top} cup finish (realistic profile, no assist) promotes to {division}', {
          top: d.promoteTop,
          division: t(next.name),
        });
  const all = c.seasons.flatMap((s) => s.weekends);
  const standing = seasonStanding(c);
  return {
    divisionName: t(d.name),
    seasonNum: currentSeason(c).seasonNum,
    weekend: weekendIdxOf(c) + 1,
    weekends: WEEKENDS_PER_SEASON,
    promoteLine,
    seasonPts: seasonPoints(c),
    careerPts: careerPoints(c),
    bestFinish: bestRankedFinish(c),
    history: all.slice(-6).map(weekendText).reverse(),
    message: c.note,
    saved,
    standing,
    standingYou: standing?.find((r) => r.isPlayer)?.rank ?? null,
    rivalries: rivalryRecords(c),
    achievements: achievementRows(c),
  };
}

export function seasonView(s: SeasonState, names: Naming): SeasonView {
  const name = (key: string): string =>
    key === YOU ? names.me.name || t('YOU') : names.nameOfId(key);
  const table = (fourHills: boolean): SeasonLine[] => {
    const rows = standings(s, fourHills).map((q, i) => ({
      place: i + 1,
      name: name(q.key),
      nation: q.key === YOU ? names.me.nation : athleteById(q.key)!.nation,
      points: q.points,
      isPlayer: q.key === YOU,
    }));
    const top = rows.slice(0, 10);
    const me = rows.find((q) => q.isPlayer)!;
    return top.includes(me) ? top : [...top, me];
  };
  const four = CALENDAR.map((e, i) => (e.fourHills ? i : -1)).filter((i) => i >= 0);
  const inFour = s.results.length > four[0]! && s.results.length <= four.at(-1)! + 1;
  return {
    women: s.women,
    done: s.results.length,
    of: CALENDAR.length,
    over: seasonOver(s),
    standings: table(false),
    fourHills: inFour ? table(true) : null,
    calendar: CALENDAR.map((e, i) => {
      const board = s.results[i]?.board;
      return {
        hill: getHill(e.hillId).name.replace(/\s*HS\d+$/, ''),
        night: e.night === true,
        myPlace: board ? board.findIndex((b) => b.key === YOU) + 1 : null,
        winner: board ? name(board[0]!.key) : null,
      };
    }),
  };
}

/** What pressing restart does right now, naming the key or button in hand. */
export function retryHint(o: {
  mode: GameMode;
  key: string;
  /** The jump of this attempt has been scored. */
  scored: boolean;
  tour: TourState | null;
  season: SeasonState | null;
  career: CareerState;
  comp: MeetState | null;
  /** Events left of the championship once this one is decided; null outside one. */
  champLeft: number | null;
}): string {
  const { mode, key, scored, tour, career, comp } = o;
  const again = (): string => t('Press {key} to jump again', { key });
  const cupRound = (event: TourState): string =>
    event.stageIdx === 0
      ? t('Cut is in — {key} starts cup round 1', { key })
      : t('Cup round {i} done — {key} starts round {next}', {
          i: event.stageIdx,
          key,
          next: event.stageIdx + 1,
        });
  if (mode === 'training') return t('{key} — next attempt', { key });
  if (mode === 'tournament' && tour) {
    if (tour.phase !== 'playing') return t('{key} starts a new tournament', { key });
    if (!scored) return again();
    if (tour.stageIdx < tour.format.stageHills.length - 1) return cupRound(tour);
    return t('{key} starts a new tournament', { key });
  }
  if (mode === 'season' && tour) {
    if (tour.phase !== 'playing')
      return seasonOver(o.season!)
        ? t('{key} starts a new season', { key })
        : t('{key} — on to the next hill', { key });
    return scored ? t('{key} starts round 2', { key }) : again();
  }
  if ((mode === 'team' || mode === 'champ') && tour) {
    if (tour.phase !== 'playing') {
      if (o.champLeft === null) return t('{key} starts a new event', { key });
      return o.champLeft > 0
        ? t('{key} — on to the next event', { key })
        : t('{key} starts a new championship', { key });
    }
    if (!scored) return again();
    return tour.teams
      ? t('{key} — the next group', { key })
      : t('{key} starts round {i}', { key, i: tour.stageIdx + 2 });
  }
  if (mode === 'career' && tour) {
    if (tour.phase !== 'playing')
      return weekendIdxOf(career) === 0
        ? t('{key} starts Season {i}', { key, i: currentSeason(career).seasonNum })
        : t('{key} starts weekend {i}/{all}', {
            key,
            i: weekendIdxOf(career) + 1,
            all: WEEKENDS_PER_SEASON,
          });
    if (!scored) return again();
    if (tour.stageIdx < tour.format.stageHills.length - 1) return cupRound(tour);
    return t('{key} moves the season on', { key });
  }
  if (!comp || !scored) return again();
  if (comp.rounds > 1 && comp.roundIdx === comp.rounds - 1)
    return t('{key} starts a new competition', { key });
  if (comp.rounds > 1)
    return t('Round {i} done — {key} starts round {next}', {
      i: comp.roundIdx + 1,
      key,
      next: comp.roundIdx + 2,
    });
  return t('{key} — rivals jump again', { key });
}
