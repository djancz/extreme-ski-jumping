import { describe, expect, it } from 'vitest';
import { anyAthleteById, squad, TEAM_NATIONS } from './reserves.ts';
import { athleteById, ATHLETES_MEN, ATHLETES_WOMEN } from './roster.ts';

describe('squads', () => {
  it('give every nation four men and four women, regulars first', () => {
    expect(TEAM_NATIONS.length).toBeGreaterThan(20);
    for (const n of TEAM_NATIONS)
      for (const women of [false, true]) {
        const s = squad(n, women);
        expect(s.length, `${n} ${women ? 'women' : 'men'}`).toBeGreaterThanOrEqual(4);
        expect(s.every((a) => a.nation === n && a.women === women)).toBe(true);
        for (let i = 1; i < s.length; i++)
          expect(s[i]!.rank).toBeGreaterThanOrEqual(s[i - 1]!.rank);
      }
  });

  it('keep the reserves out of the World Cup field, under names of their own', () => {
    const field = new Set([...ATHLETES_MEN, ...ATHLETES_WOMEN].map((a) => a.name));
    const names = new Set<string>();
    for (const n of TEAM_NATIONS)
      for (const women of [false, true])
        for (const a of squad(n, women)) {
          expect(anyAthleteById(a.id)).toBe(a);
          if (!a.id.startsWith('r-')) continue;
          expect(athleteById(a.id)).toBeNull();
          expect(field.has(a.name), a.name).toBe(false);
          expect(names.has(a.name), a.name).toBe(false);
          expect(a.name).toMatch(/^\p{Lu}\. \p{Lu}[\p{L}'-]+$/u);
          names.add(a.name);
        }
    expect(names.size).toBeGreaterThan(90);
  });
});
