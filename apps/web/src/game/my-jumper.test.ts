import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, seededLook } from '@esj/athletes';
import {
  cleanName,
  decodeJumper,
  DEFAULT_JUMPER,
  encodeJumper,
  JUMPER_NAME_MAX,
} from './my-jumper.ts';

describe('my jumper', () => {
  it('comes back from storage as it was saved', () => {
    const j = { name: 'Eva Skokanová', nation: 'CZE', look: seededLook('CZE', 9, true) };
    expect(decodeJumper(encodeJumper(j))).toEqual(j);
  });

  it('survives missing and damaged storage', () => {
    for (const bad of [null, '', '{', '3', 'null', '[]'])
      expect(decodeJumper(bad)).toEqual(DEFAULT_JUMPER);
    const part = decodeJumper('{"name":"A","nation":"XXX","look":{"suit":1193046}}');
    expect(part.name).toBe('A');
    expect(part.nation).toBe('');
    expect(part.look).toEqual({ ...DEFAULT_LOOK, suit: 1193046 });
  });

  it('keeps names printable and short', () => {
    expect(cleanName('Jan\u0000\n Novák')).toBe('Jan Novák');
    expect(cleanName('x'.repeat(99))).toHaveLength(JUMPER_NAME_MAX);
    expect(cleanName(undefined)).toBe('');
  });
});
