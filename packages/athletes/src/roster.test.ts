import { describe, expect, it } from 'vitest';
import { isKitNation } from './kits.ts';
import { readLook } from './look.ts';
import { athleteById, ATHLETES_MEN, ATHLETES_WOMEN, seededTraits } from './roster.ts';

const all = [...ATHLETES_MEN, ...ATHLETES_WOMEN];

describe('the World Cup field', () => {
  it('has fifty men and forty women, each with an id, a name and a known nation', () => {
    expect(ATHLETES_MEN).toHaveLength(50);
    expect(ATHLETES_WOMEN).toHaveLength(40);
    expect(new Set(all.map((a) => a.id)).size).toBe(90);
    for (const list of [ATHLETES_MEN, ATHLETES_WOMEN])
      expect(new Set(list.map((a) => a.name)).size).toBe(list.length); // boards key on names
    for (const a of all) {
      expect(a.name, a.id).toMatch(/^\p{Lu}\. \p{Lu}[\p{L}'-]+$/u);
      expect(isKitNation(a.nation), `${a.name} ${a.nation}`).toBe(true);
      expect(athleteById(a.id)).toBe(a);
    }
    expect(athleteById('nobody')).toBeNull();
  });

  it('looks different, person by person', () => {
    expect(new Set(all.map((a) => JSON.stringify(a.look))).size).toBe(90);
    for (const a of all) expect(readLook(a.look)).toEqual(a.look);
  });

  it('trades strengths against weaknesses, never for free', () => {
    const kinds = new Set<string>();
    for (const a of all) {
      const t = Object.values(a.traits);
      expect(
        t.reduce((x, y) => x + y, 0),
        a.name,
      ).toBe(0);
      expect(Math.max(...t.map(Math.abs)), a.name).toBeLessThanOrEqual(2);
      expect(Math.max(...t), a.name).toBeGreaterThan(0);
      kinds.add(t.join());
    }
    expect(kinds.size).toBeGreaterThan(20);
    expect(seededTraits(5)).toEqual(seededTraits(5));
  });
});
