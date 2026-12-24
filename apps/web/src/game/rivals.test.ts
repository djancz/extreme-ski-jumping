import { describe, expect, it } from 'vitest';
import { readAbilities } from '@esj/sim';
import { BOTS } from './meet.ts';
import { careerRivals, cupField, fieldAthletes, meetField, placeSkill } from './rivals.ts';
import {
  advanceStage,
  fieldCount,
  FOUR_HILLS,
  humanIdx,
  overallBoard,
  playerBib,
  recordHumanJump,
  rivalRun,
  startTournament,
  tournamentRoster,
  type TournamentFormat,
} from './tournament.ts';

describe('the fields', () => {
  it('leave out the athlete the player has taken, strongest first', () => {
    const all = fieldAthletes('men', null);
    const rest = fieldAthletes('men', 'm01');
    expect(rest).toHaveLength(all.length - 1);
    expect(rest[0]!.id).toBe('m02');
    const bots = cupField('women', 'w03', 40);
    expect(bots).toHaveLength(39);
    expect(bots.some((b) => b.athleteId === 'w03')).toBe(false);
    for (let i = 1; i < bots.length; i++)
      expect(bots[i]!.timingSigmaM).toBeGreaterThan(bots[i - 1]!.timingSigmaM);
    for (const b of bots) expect(readAbilities(b.abilities), b.name).not.toBeNull();
  });

  it('keep the measured skills of the small meet, with new faces', () => {
    expect(meetField('classic', null)).toBe(BOTS);
    const five = meetField('men', 'm01');
    expect(five.map((b) => b.timingSigmaM)).toEqual(BOTS.map((b) => b.timingSigmaM));
    expect(five.some((b) => b.athleteId === 'm01')).toBe(false);
    expect(careerRivals('men')).toHaveLength(5);
    expect(careerRivals('classic').map((r) => r.name)).toEqual(BOTS.map((b) => b.name));
    expect(placeSkill(0, 40)).toEqual({
      timingSigmaM: 0.7,
      alphaSigmaDeg: 1,
      telemarkSkipChance: 0,
    });
  });
});

describe('tournaments on the World Cup field', () => {
  it('run the Four Hills with athletes, and the older circuit as before', () => {
    const now = tournamentRoster('world-cup', 'men', 'm07');
    expect(now).toHaveLength(41);
    expect(now[0]).toMatchObject({ athleteId: 'm01', isPlayer: false });
    expect(now.some((a) => a.athleteId === 'm07')).toBe(false);
    const old = tournamentRoster('world-cup');
    expect(old[0]!.name).toBe('E. Solheim');
    expect(old.every((a) => a.athleteId === undefined)).toBe(true);
  });

  const weekend: TournamentFormat = {
    id: 'one',
    name: 'One hill',
    stageHills: ['frenstat-106', 'frenstat-106'],
    qualifies: false,
    order: 'reverse',
    fieldSize: 12,
    cutTo: 8,
  };

  it('fly a two-round weekend: both rounds count, the leader starts last', () => {
    const s = startTournament(7, 'world-cup', 'sport', {
      format: weekend,
      field: 'men',
      playerSeedPlace: 5,
    });
    const you = humanIdx(s);
    expect(s.athletes).toHaveLength(13);
    expect(playerBib(s)).toBe(9); // fifth best of thirteen starts ninth
    expect(s.bibs[0]![0]).toBe(13); // the leader is the last one on the bar
    recordHumanJump(s, { distanceM: 110, points: 400, outcome: 'telemark' });
    expect(s.qualified).toHaveLength(8);
    advanceStage(s);
    expect(fieldCount(s)).toBe(8);
    expect(playerBib(s)).toBe(8); // leading after round one: last to go
    recordHumanJump(s, { distanceM: 100, points: 90, outcome: 'landed' });
    expect(s.phase).toBe('final');
    const board = overallBoard(s);
    expect(board).toHaveLength(8);
    expect(board.find((r) => r.idx === you)!.total).toBe(490); // round one counts
  });

  it('tells how to fly a rival again', () => {
    const s = startTournament(7, 'world-cup', 'sport', { format: weekend, field: 'men' });
    const run = rivalRun(s, 0, 3);
    expect(run.hillId).toBe('frenstat-106');
    expect(run.athlete).toBe(s.athletes[3]);
    expect(new Set([run.seed, run.windSeed, run.judgeSeed]).size).toBe(3);
    expect(FOUR_HILLS.qualifies).toBe(true);
  });
});
