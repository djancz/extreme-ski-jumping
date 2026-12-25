import { describe, expect, it } from 'vitest';
import { SCORING_RULES } from '@esj/scoring';
import { HILL_CATALOG } from '@esj/hills';
import { countsOverall, fictionalLabels, HILL_GROUPS, hillGroup } from './hillgroups.ts';
import { summarizeStats } from './stats.ts';

const all = Object.values(HILL_CATALOG);
const inGroup = (g: string) => all.filter((h) => hillGroup(h) === g).map((h) => h.id);

describe('hill groups (Phase 8)', () => {
  it('sorts every shipped hill into exactly one group', () => {
    expect(inGroup('training')).toEqual(['rookie-valley', 'proto-100']);
    expect(inGroup('fictional')).toEqual(['moon-60', 'floe-70', 'alley-80', 'volcano-110']);
    expect(inGroup('giant')).toEqual([
      'kilometer-1000',
      'montblanc-2000',
      'k2-3200',
      'abyss-5000',
      'everest-8849',
    ]);
    expect(inGroup('real').length + 11).toBe(all.length);
    for (const h of all) expect(HILL_GROUPS).toContain(hillGroup(h));
  });

  it('real hills never carry a theme or a made-up country, fictional ones always do', () => {
    for (const h of all) {
      const real = hillGroup(h) === 'real';
      expect(h.country === '???' || h.theme !== undefined, h.id).toBe(
        !real && hillGroup(h) !== 'training',
      );
      if (hillGroup(h) === 'fictional') {
        expect(h.theme, h.id).toBeDefined();
        expect(h.tagline, h.id).toBeTruthy();
      }
    }
  });

  it('states a gravity deviation, and says so when the physics are real', () => {
    expect(fictionalLabels(HILL_CATALOG['moon-60']!)).toEqual(['fictional hill — gravity ×0.35']);
    expect(fictionalLabels(HILL_CATALOG['alley-80']!)[0]).toContain('real physics');
    expect(fictionalLabels(HILL_CATALOG['oslo-134']!)).toEqual([]);
    expect(fictionalLabels(HILL_CATALOG['everest-8849']!)).toEqual([
      'fictional hill on a real mountain — real physics, air of 8 849 m',
    ]);
  });

  it('made-up distances never headline the record book', () => {
    const e = {
      profileId: 'sport',
      points: 100,
      outcome: 'telemark',
      tsMs: 0,
      rules: SCORING_RULES,
    };
    const s = summarizeStats([
      { ...e, hillId: 'oslo-134', distanceM: 130 },
      { ...e, hillId: 'abyss-5000', distanceM: 4900, points: 900 },
      { ...e, hillId: 'moon-60', distanceM: 58, points: 300 },
    ]);
    expect(s.longestRankedM).toBe(130);
    expect(s.bestRankedPoints).toBe(100);
    expect(s.jumps).toBe(3); // still history
    expect(countsOverall('gone-hill')).toBe(true);
  });
});
