import { describe, expect, it } from 'vitest';
import { squad } from '@esj/athletes';
import { lineUp, startTeamEvent, type TeamKind, type TeamRole } from './team.ts';
import {
  advanceStage,
  closeStage,
  cupTotal,
  humanIdx,
  NOBODY,
  playOut,
  recordHumanJump,
  type TourState,
} from './tournament.ts';

const OWN = { athleteId: null, women: false };
const event = (kind: TeamKind, role: TeamRole = 'one', nation = 'CZE', seed = 4): TourState =>
  startTeamEvent(seed, 'world-cup', 'sport', {
    kind,
    nation,
    role,
    me: OWN,
    hillId: 'liberec-136',
  });

/** Play to the end with a fixed score for every jump of the player. */
function play(s: TourState, points: number): { turns: number } {
  let turns = 0;
  for (let guard = 0; guard < 20 && s.phase === 'playing'; guard++) {
    if (humanIdx(s) === NOBODY) closeStage(s);
    else {
      turns++;
      recordHumanJump(s, { distanceM: 130, points, outcome: 'telemark' });
    }
    advanceStage(s);
  }
  return { turns };
}

describe('line-ups', () => {
  it('the best closes, and a jumper of one’s own takes the last place', () => {
    const slo = squad('SLO', false);
    expect(lineUp('SLO', 'team', false, null).map((a) => a!.id)).toEqual(
      [1, 3, 2, 0].map((i) => slo[i]!.id),
    );
    const mine = lineUp('SLO', 'team', false, OWN);
    expect(mine.at(-1)).toBeNull();
    expect(mine.slice(0, 3).map((a) => a!.id)).not.toContain(slo[3]!.id);
  });

  it('a picked athlete is in the team, however weak, and closes it', () => {
    const weak = squad('NOR', false).at(-1)!;
    const team = lineUp('NOR', 'team', false, { athleteId: weak.id, women: false });
    expect(team.at(-1)!.id).toBe(weak.id);
    expect(team).toHaveLength(4);
  });

  it('women and men take turns in the mixed event', () => {
    expect(lineUp('GER', 'mixed', false, null).map((a) => a!.women)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    const w = lineUp('GER', 'mixed', true, { athleteId: null, women: true });
    expect(w.at(-1)).toBeNull();
    expect(w.map((a) => a?.women ?? true)).toEqual([false, true, false, true]);
  });
});

describe('a team event', () => {
  it('has twelve teams, one jumper of each in a group, the player’s nation always', () => {
    const s = event('team');
    expect(s.teams!.teams).toHaveLength(12);
    expect(s.teams!.teams[s.teams!.mine]!.nation).toBe('CZE');
    expect(new Set(s.teams!.teams.map((t) => t.nation)).size).toBe(12);
    expect(s.bibs[0]!.filter((b) => b > 0)).toHaveLength(12);
    expect(s.cells[0]!.filter(Boolean)).toHaveLength(12); // the first group is without the player
    expect(humanIdx(s, 0)).toBe(NOBODY);
    expect(s.athletes[humanIdx(s, 3)]!.isPlayer).toBe(true);
    expect(JSON.stringify(event('team'))).toBe(JSON.stringify(s));
  });

  it('adds up the jumps of all four and sends eight teams on', () => {
    const s = event('team');
    for (let g = 0; g < 4; g++) {
      if (humanIdx(s) === NOBODY) closeStage(s);
      else recordHumanJump(s, { distanceM: 135, points: 400, outcome: 'telemark' });
      if (g < 3) advanceStage(s);
    }
    const { teams, mine } = s.teams!;
    const sum = (t: number, rounds = 1): number =>
      Array.from(
        { length: rounds * 4 },
        (_, st) => s.cells[st]![teams[t]!.members[st % 4]!]!.points,
      ).reduce((a, b) => a + b, 0);
    expect(cupTotal(s, teams[mine]!.members[0]!)).toBeCloseTo(sum(mine), 6);
    expect(s.phase).toBe('playing');
    expect(s.qualified).toHaveLength(32);
    // The second round: the leader of the first starts last.
    advanceStage(s);
    const starters = s.bibs[4]!.map((b, i) => ({ b, i })).filter((q) => q.b > 0);
    expect(starters).toHaveLength(8);
    const totals = starters
      .sort((a, b) => a.b - b.b)
      .map(({ i }) => sum(teams.findIndex((t) => t.members.includes(i))));
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
  });

  it('is over after two rounds, or when the team misses the second', () => {
    const win = event('team');
    expect(play(win, 300).turns).toBe(2);
    expect(win.phase).toBe('final');
    const out = event('team');
    expect(play(out, -200).turns).toBe(1);
    expect(out.phase).toBe('eliminated');
    const end = playOut(out);
    expect(end.stageIdx).toBe(7);
    expect(end.cells[7]!.filter(Boolean)).toHaveLength(8);
  });

  it('can be jumped for the whole team', () => {
    const s = event('team', 'all');
    expect(s.athletes.filter((a) => a.isPlayer)).toHaveLength(4);
    expect(play(s, 200).turns).toBe(8);
  });

  it('pairs jump three rounds with two cuts', () => {
    const s = event('duo', 'all', 'NOR');
    expect(s.teams!.teams).toHaveLength(16);
    expect(play(s, 250).turns).toBe(6);
    expect(s.phase).toBe('final');
    const starters = [0, 2, 4].map((st) => s.bibs[st]!.filter((b) => b > 0).length);
    expect(starters).toEqual([16, 12, 8]);
  });
});
