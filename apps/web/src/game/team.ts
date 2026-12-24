import { squad, TEAM_NATIONS, type Athlete } from '@esj/athletes';
import type { ProfileId } from '@esj/sim';
import { createRng, type Rng } from '@esj/shared';
import { scaleBots, type DifficultyTier } from './difficulty.ts';
import { placeSkill } from './rivals.ts';
import {
  startTournament,
  type Team,
  type TourAthlete,
  type TournamentFormat,
  type TourState,
} from './tournament.ts';
import { msg } from '../i18n.ts';

/**
 * Team events (Phase 19): four jumpers of a nation in two rounds, two women and two men
 * in the mixed event, or two jumpers in three rounds. One jumper of every team jumps in
 * a group; the points of all of them add up. The rounds themselves are the tournament
 * machine's (tournament.ts), a group at a time.
 */
export type TeamKind = 'team' | 'mixed' | 'duo';
export const TEAM_KINDS: readonly TeamKind[] = ['team', 'mixed', 'duo'];
export const isTeamKind = (v: unknown): v is TeamKind =>
  (TEAM_KINDS as readonly unknown[]).includes(v);

export const TEAM_LABELS: Record<TeamKind, string> = {
  team: msg('Team event (4 jumpers)'),
  mixed: msg('Mixed team (2 women, 2 men)'),
  duo: msg('Pairs (2 jumpers, 3 rounds)'),
};

/** Which of the team the player jumps as: the last one, or everybody. */
export type TeamRole = 'one' | 'all';

interface Rules {
  size: number;
  rounds: number;
  /** Teams that start, and how many go on after each round but the last. */
  teams: number;
  cuts: readonly number[];
}

const RULES: Record<TeamKind, Rules> = {
  team: { size: 4, rounds: 2, teams: 12, cuts: [8] },
  mixed: { size: 4, rounds: 2, teams: 12, cuts: [8] },
  duo: { size: 2, rounds: 3, teams: 16, cuts: [12, 8] },
};

/** Who the player is, as far as a team needs to know. */
export interface TeamMe {
  /** Athlete of the field, or null for the player's own jumper. */
  athleteId: string | null;
  women: boolean;
}

/** A place in a team: an athlete, or null for the player's own jumper. */
type Member = Athlete | null;

/** Order in which a team of four or two jumps, by strength: the best one closes. */
const LINE_UP: Record<number, readonly number[]> = { 4: [1, 3, 2, 0], 2: [1, 0] };

/** The jumpers of one team by group. With `me` the player's own jumper takes the last
 *  place of their sex, and an athlete the player has picked is in it in any case. */
export function lineUp(
  nation: string,
  kind: TeamKind,
  women: boolean,
  me: TeamMe | null,
): Member[] {
  const pick = (w: boolean, n: number): Member[] => {
    const all = squad(nation, w);
    const best: Member[] = all.slice(0, n);
    if (me && me.women === w) {
      if (me.athleteId === null) best[n - 1] = null;
      else if (!best.some((a) => a!.id === me.athleteId)) {
        const picked = all.find((a) => a.id === me.athleteId);
        if (picked) best[n - 1] = picked;
      }
    }
    return best;
  };
  const isMe = (m: Member): boolean => me !== null && (m?.id ?? null) === me.athleteId;
  // The player closes; the others follow the usual order.
  const order = (list: Member[]): Member[] => {
    const by = LINE_UP[list.length]!.map((i) => list[i]!);
    const at = by.findIndex(isMe);
    if (at >= 0) by.push(...by.splice(at, 1));
    return by;
  };
  if (kind !== 'mixed') return order(pick(women, RULES[kind].size));
  const w = order(pick(true, 2));
  const m = order(pick(false, 2));
  // Women and men take turns; the player's sex closes.
  return me?.women ? [m[0]!, w[0]!, m[1]!, w[1]!] : [w[0]!, m[0]!, w[1]!, m[1]!];
}

const FIELD = 50;

function row(m: Member, nation: string, rng: Rng, isPlayer: boolean): TourAthlete {
  if (!m)
    return {
      id: 'you',
      name: 'YOU',
      country: nation,
      isPlayer: true,
      timingSigmaM: 0,
      alphaSigmaDeg: 0,
      telemarkSkipChance: 0,
    };
  const skill = placeSkill(Math.min(FIELD, m.rank) - 1, FIELD);
  // Everybody has better and worse days.
  const form = 0.65 + rng.next() * 0.8;
  return {
    id: m.id,
    name: m.name,
    country: m.nation,
    isPlayer,
    ...skill,
    timingSigmaM: skill.timingSigmaM * form,
    alphaSigmaDeg: skill.alphaSigmaDeg * form,
    athleteId: m.id,
    abilities: m.traits,
  };
}

/** Mean place of a line-up in the field; the player's own jumper counts as a regular. */
const strength = (team: readonly Member[]): number =>
  team.reduce((a, m) => a + (m?.rank ?? 20), 0) / team.length;

export function startTeamEvent(
  seed: number,
  difficulty: DifficultyTier,
  profileId: ProfileId,
  o: {
    kind: TeamKind;
    nation: string;
    role: TeamRole;
    me: TeamMe;
    hillId: string;
    gates?: boolean;
    name?: string;
  },
): TourState {
  const rules = RULES[o.kind];
  const rng = createRng(seed ^ 0x7ea3);
  const women = o.me.women;
  const nation = TEAM_NATIONS.includes(o.nation) ? o.nation : TEAM_NATIONS[0]!;
  // The best nations, and the player's among them whatever its strength.
  const others = TEAM_NATIONS.filter((n) => n !== nation)
    .map((n) => ({ n, line: lineUp(n, o.kind, women, null) }))
    .sort((a, b) => strength(a.line) - strength(b.line))
    .slice(0, rules.teams - 1);
  const mine = { n: nation, line: lineUp(nation, o.kind, women, o.me) };
  const lines = [...others, mine].sort((a, b) => strength(a.line) - strength(b.line));
  const isMe = (m: Member): boolean => (m?.id ?? null) === o.me.athleteId;

  const athletes: TourAthlete[] = [];
  const teams: Team[] = lines.map((l) => ({
    nation: l.n,
    members: l.line.map((m) => {
      const human = l === mine && (o.role === 'all' || isMe(m));
      athletes.push(row(m, l.n, rng, human));
      return athletes.length - 1;
    }),
  }));
  const at = lines.indexOf(mine);
  const turns =
    o.role === 'all'
      ? mine.line.map((_, g) => g)
      : [
          Math.max(
            0,
            mine.line.findIndex((m) => isMe(m)),
          ),
        ];
  const stages = rules.size * rules.rounds;
  const format: TournamentFormat = {
    id: `team-${o.kind}`,
    name: o.name ?? TEAM_LABELS[o.kind],
    stageHills: Array.from({ length: stages }, () => o.hillId),
    qualifies: false,
    order: 'reverse',
    fieldSize: athletes.length,
    cutTo: 0,
  };
  return startTournament(seed, difficulty, profileId, {
    format,
    athletes: scaleBots(difficulty, athletes),
    teams: { size: rules.size, cuts: rules.cuts, teams, mine: at, turns },
    gates: o.gates,
  });
}
