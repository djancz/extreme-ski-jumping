import { describe, expect, it } from 'vitest';
import { getHill, HILL_CATALOG, WIND_SLOPE } from '@esj/hills';
import { windPoints } from '@esj/scoring';
import { windLottery, windSamples, windSlope } from './wind-slopes.ts';

/** Points per m/s that the published sheets take on a hill. */
const published = (id: string): number => getHill(id).scoring!.windFactorHeadMs;

describe('wind points', () => {
  it('have a measured slope on every hill an event can be held on', () => {
    for (const h of Object.values(HILL_CATALOG))
      if (h.hsM <= 260) expect(WIND_SLOPE[h.id], h.id).toBeTypeOf('number');
  });

  it.each(['frenstat-106', 'liberec-136', 'planica-240'])(
    '%s: equal jumps in unequal winds come closer together, not further apart',
    (id) => {
      const hill = getHill(id);
      // Other winds than the ones the table was made of.
      const samples = windSamples(hill, 70, 600_000);
      expect(Math.abs(windSlope(samples) - WIND_SLOPE[id]!)).toBeLessThan(
        id.startsWith('p') ? 2.5 : 0.6,
      );
      const ours = windLottery(hill, samples, windPoints(1, hill.kM, WIND_SLOPE[id]).factor);
      expect(ours).toBeLessThanOrEqual(windLottery(hill, samples, 0) + 1e-9);
      expect(ours).toBeLessThan(windLottery(hill, samples, published(id)) * 0.75);
    },
  );
});
