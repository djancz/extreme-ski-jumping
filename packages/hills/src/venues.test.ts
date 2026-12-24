import { describe, expect, it } from 'vitest';
import { HILL_CATALOG } from './index.ts';
import { alongRight, placeAt, VENUES } from './venues.ts';

const real = Object.values(HILL_CATALOG).filter(
  (h) => h.country && h.country !== 'ESJ' && !h.theme,
);

describe('venues of the real hills', () => {
  it('cover every real hill and nothing else', () => {
    const ids = real.filter((h) => h.category !== 'extreme').map((h) => h.id);
    expect(Object.keys(VENUES).sort()).toEqual(ids.sort());
  });

  it('hold plausible places', () => {
    for (const [id, v] of Object.entries(VENUES)) {
      expect(v.lat, id).toBeGreaterThan(40);
      expect(v.lat, id).toBeLessThan(70);
      expect(v.headingDeg, id).toBeGreaterThanOrEqual(0);
      expect(v.headingDeg, id).toBeLessThan(360);
      expect(v.forest, id).toBeGreaterThan(0);
      expect(v.forest, id).toBeLessThanOrEqual(1);
      for (const n of v.neighbours) {
        const { along, right } = alongRight(v, n);
        expect(Math.hypot(along, right), `${id} K${n.kM}`).toBeLessThan(620);
      }
      for (const l of v.landmarks) {
        const { along, right } = alongRight(v, l);
        expect(Math.hypot(along, right), `${id} ${l.name}`).toBeLessThan(9000);
        expect(l.heightM).toBeGreaterThan(0);
      }
    }
  });

  it('puts Ještěd uphill to the left behind the Liberec jump', () => {
    const v = VENUES['liberec-136']!;
    const { along, right } = alongRight(v, v.landmarks[0]!);
    expect(along).toBeLessThan(-200); // behind the jumper's back
    expect(right).toBeLessThan(-500); // on the left hand
    expect(Math.hypot(along, right)).toBeGreaterThan(600);
    expect(Math.hypot(along, right)).toBeLessThan(900);
  });

  it('turns places into track coordinates and back', () => {
    for (const v of Object.values(VENUES)) {
      const p = placeAt(v, 750, -320);
      const back = alongRight(v, p);
      expect(back.along).toBeCloseTo(750, 3);
      expect(back.right).toBeCloseTo(-320, 3);
    }
    const north = { ...VENUES['oslo-134']!, headingDeg: 0 };
    const p = placeAt(north, 1000, 0);
    expect(p.lat).toBeGreaterThan(north.lat);
    expect(p.lon).toBeCloseTo(north.lon, 9);
    expect(placeAt(north, 0, 500).lon).toBeGreaterThan(north.lon); // right of north is east
  });
});
