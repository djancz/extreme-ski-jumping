import { describe, expect, it } from 'vitest';
import { isKitNation, JUMPER_NATIONS, kitColors, seededLook } from './kits.ts';
import { DEFAULT_LOOK, readLook, sameLook, SIZE_MAX, SIZE_MIN, type JumperLook } from './look.ts';

describe('jumper looks', () => {
  it('survive a trip through JSON unchanged', () => {
    const mine: JumperLook = { ...DEFAULT_LOOK, suit: 0x123456, pattern: 'hoops', size: 1.03 };
    const back = readLook(JSON.parse(JSON.stringify(mine)))!;
    expect(back).toEqual(mine);
    expect(sameLook(back, mine)).toBe(true);
    expect(sameLook(back, DEFAULT_LOOK)).toBe(false);
  });

  it('take valid fields and replace the rest, whatever arrives', () => {
    const got = readLook({
      suit: 0xffffff + 1,
      suit2: 0x00ff00,
      helmet: '#fff',
      pattern: 'constructor',
      hair: 'braid',
      skin: 99,
      hairColor: 2,
      size: 40,
      extra: '<script>',
    })!;
    expect(got.suit).toBe(DEFAULT_LOOK.suit);
    expect(got.suit2).toBe(0x00ff00);
    expect(got.helmet).toBe(DEFAULT_LOOK.helmet);
    expect(got.pattern).toBe(DEFAULT_LOOK.pattern);
    expect(got.hair).toBe('braid');
    expect(got.skin).toBe(DEFAULT_LOOK.skin);
    expect(got.hairColor).toBe(2);
    expect(got.size).toBe(SIZE_MAX);
    expect(Object.keys(got).sort()).toEqual(Object.keys(DEFAULT_LOOK).sort());
    expect(readLook({ size: -3 })!.size).toBe(SIZE_MIN);
    expect(readLook({ size: Number.NaN })!.size).toBe(1);
  });

  it('are refused when they are no object at all', () => {
    for (const v of [null, undefined, 3, 'look', [1, 2]]) expect(readLook(v)).toBeNull();
  });
});

describe('team kits', () => {
  it('give every nation colours that read as two colours', () => {
    expect(JUMPER_NATIONS.length).toBeGreaterThan(20);
    for (const n of JUMPER_NATIONS) {
      const k = kitColors(n);
      expect(k.suit, n).not.toBe(k.suit2);
      expect(k.helmet, n).not.toBe(k.helmet2);
    }
    expect(isKitNation('toString')).toBe(false);
  });

  it('seed the same person every time, and different ones for different seeds', () => {
    expect(seededLook('NOR', 5)).toEqual(seededLook('NOR', 5));
    const team = Array.from({ length: 40 }, (_, i) => seededLook('NOR', i * 977));
    expect(new Set(team.map((l) => JSON.stringify(l))).size).toBeGreaterThan(38);
    for (const l of team) expect(readLook(l)).toEqual(l); // valid as wire data
    expect(seededLook('???', 3)).toEqual(readLook(seededLook('???', 3)));
  });
});
