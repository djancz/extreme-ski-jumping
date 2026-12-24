import { describe, expect, it } from 'vitest';
import { getHill, HILL_CATALOG, START_GATE_SLOPE } from '@esj/hills';
import { gateSamples, gateSlope, gateUnfairness } from './start-gates.ts';

describe('start gates', () => {
  it('has a measured slope for every hill an event can be held on', () => {
    for (const h of Object.values(HILL_CATALOG))
      if (h.hsM <= 260) expect(START_GATE_SLOPE[h.id], h.id).toBeGreaterThan(0.2);
  });

  it.each(['frenstat-106', 'liberec-136', 'planica-240'])(
    '%s: the table is what the physics does, and a lower gate is a fair trade',
    (id) => {
      const hill = getHill(id);
      expect(Math.abs(gateSlope(hill, 40) / START_GATE_SLOPE[id]! - 1)).toBeLessThan(0.06);
      for (const gate of [5, 12]) {
        const share = gateUnfairness(hill, gate, 40);
        expect(share, `gate ${gate}`).toBeGreaterThan(-0.002);
        expect(share, `gate ${gate}`).toBeLessThan(0.022);
      }
      const [top, low] = gateSamples(hill, [0, 12], 40);
      expect(low!.falls).toBeLessThanOrEqual(top!.falls + 1);
      expect(low!.exitMs).toBeLessThan(top!.exitMs);
    },
  );
});
