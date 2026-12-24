import { describe, expect, it } from 'vitest';
import { athleteById, ATHLETES_MEN, DEFAULT_LOOK, seededLook } from '@esj/athletes';
import { NO_ABILITIES } from '@esj/sim';
import {
  activeJumper,
  cleanName,
  decodeJumper,
  decodeNames,
  DEFAULT_JUMPER,
  encodeJumper,
  encodeNames,
  JUMPER_NAME_MAX,
  type MyJumper,
} from './my-jumper.ts';

const mine: MyJumper = {
  name: 'Eva Skokanová',
  nation: 'CZE',
  women: true,
  look: seededLook('CZE', 9, true),
  traits: { push: 1, glide: 1, balance: 0, landing: -2 },
  pick: null,
};

describe('my jumper', () => {
  it('comes back from storage as it was saved', () => {
    expect(decodeJumper(encodeJumper(mine))).toEqual(mine);
    expect(decodeJumper(encodeJumper({ ...mine, pick: 'w03' })).pick).toBe('w03');
  });

  it('survives missing and damaged storage', () => {
    for (const bad of [null, '', '{', '3', 'null', '[]'])
      expect(decodeJumper(bad)).toEqual(DEFAULT_JUMPER);
    // A jumper saved before there were abilities and athletes.
    const part = decodeJumper('{"name":"A","nation":"XXX","look":{"suit":1193046}}');
    expect(part).toEqual({
      ...DEFAULT_JUMPER,
      name: 'A',
      look: { ...DEFAULT_LOOK, suit: 1193046 },
    });
    // Free points and unknown athletes do not get in.
    const cheat = decodeJumper(
      JSON.stringify({
        ...mine,
        traits: { push: 2, glide: 2, balance: 2, landing: 2 },
        pick: 'x99',
      }),
    );
    expect(cheat.traits).toEqual(NO_ABILITIES);
    expect(cheat.pick).toBeNull();
  });

  it('keeps names printable and short', () => {
    expect(cleanName('Jan\u0000\n Novák')).toBe('Jan Novák');
    expect(cleanName('x'.repeat(99))).toHaveLength(JUMPER_NAME_MAX);
    expect(cleanName(undefined)).toBe('');
  });
});

describe('who is on the hill', () => {
  it('is the own jumper, or the athlete taken from the field', () => {
    expect(activeJumper(mine, {})).toMatchObject({ key: 'own', name: mine.name, women: true });
    const a = ATHLETES_MEN[4]!;
    const as = activeJumper({ ...mine, pick: a.id }, {});
    expect(as).toEqual({
      key: a.id,
      name: a.name,
      nation: a.nation,
      women: false,
      look: a.look,
      traits: a.traits,
    });
    expect(activeJumper({ ...mine, pick: a.id }, { [a.id]: 'Můj' }).name).toBe('Můj');
  });

  it('takes names from a file, and only names of known athletes', () => {
    const names = { m01: 'První Skokan', w02: 'Druhá' };
    expect(decodeNames(encodeNames(names))).toEqual(names);
    expect(
      decodeNames('{"format":"esj-names-v1","names":{"m01":" A ","x1":"B","m02":7,"m03":"  "}}'),
    ).toEqual({ m01: 'A' });
    for (const bad of [null, '', '[]', '{"names":{}}', '{"format":"esj-names-v1"}'])
      expect(decodeNames(bad)).toBeNull();
    expect(athleteById('m01')).not.toBeNull();
  });
});
