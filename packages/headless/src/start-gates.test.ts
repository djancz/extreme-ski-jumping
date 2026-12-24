import { describe, expect, it } from 'vitest';
import { getHill, HILL_CATALOG, START_GATE_SLOPE } from '@esj/hills';
import { START_GATE_M } from '@esj/sim';
import { gateSamples, gateUnfairness, type GateSample } from './start-gates.ts';

describe('start gates', () => {
  it('has a measured slope for every hill an event can be held on', () => {
    for (const h of Object.values(HILL_CATALOG))
      if (h.hsM <= 260) expect(START_GATE_SLOPE[h.id], h.id).toBeGreaterThan(0.2);
  });

  it.each(['frenstat-106', 'liberec-136', 'planica-240'])(
    '%s: the table is what the physics does, and a gate of the jury is a fair trade',
    (id) => {
      const hill = getHill(id);
      const [top, five, eight, twelve] = gateSamples(hill, [0, 5, 8, 12], 30) as GateSample[];
      const slope = (top!.meanM - eight!.meanM) / (8 * START_GATE_M);
      expect(Math.abs(slope / START_GATE_SLOPE[id]! - 1)).toBeLessThan(0.06);
      for (const low of [five!, twelve!])
        expect(Math.abs(gateUnfairness(hill, top!, low)), `gate ${low.gate}`).toBeLessThan(0.01);
      expect(twelve!.falls).toBeLessThanOrEqual(top!.falls + 1);
      expect(twelve!.exitMs).toBeLessThan(top!.exitMs);
    },
  );
});
