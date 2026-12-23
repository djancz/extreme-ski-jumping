import { describe, expect, it } from 'vitest';
import { HILL_CATALOG } from '@esj/hills';
import { catalogHill, pilotStats, SPORT_GATE_HILLS, sportGateFailures } from './sport-gates.ts';

/** The gates themselves run in full from `cli.ts check`; here a smaller sample
 *  keeps every commit honest. */
describe('Sport profile gates (Phase 8)', () => {
  it('the ideal pilot stands on every catalog hill it is meant for', { timeout: 60_000 }, () => {
    for (const id of SPORT_GATE_HILLS) expect(pilotStats(catalogHill(id), 8).fallRate, id).toBe(0);
  });

  it('meets the balance and distance targets', { timeout: 60_000 }, () => {
    // One hill; `cli.ts check` runs the whole catalog on a larger sample.
    expect(sportGateFailures(30, undefined, ['proto-100'])).toEqual([]);
  });

  it('covers every hill a career or a cup can visit', () => {
    for (const h of Object.values(HILL_CATALOG))
      if (h.category === 'normal' || h.category === 'large' || h.category === 'flying')
        expect(SPORT_GATE_HILLS).toContain(h.id);
  });
});
