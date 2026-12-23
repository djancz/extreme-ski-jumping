import { describe, expect, it } from 'vitest';
import { buildHill, distanceFromEdge } from './build.ts';
import { HILL_CATALOG, abyss5000, proto100, rookieValley, vikersund240 } from './catalog/index.ts';
import type { HillDefinition } from './types.ts';
import { validateHill } from './validate.ts';

const RAD2DEG = 180 / Math.PI;

function headingDegAtS(hill: ReturnType<typeof buildHill>, s: number): number {
  return -hill.poly.atS(s).angleRad * RAD2DEG;
}

describe('hill builder', () => {
  const hills = Object.values(HILL_CATALOG);

  it('builds every catalog hill with sane geometry', () => {
    for (const def of hills) {
      const hill = buildHill(def);
      expect(hill.poly.pointCount).toBeGreaterThan(100);
      // Strictly increasing arc length and x.
      const { xs, s } = hill.poly;
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
        expect(s[i]!).toBeGreaterThan(s[i - 1]!);
      }
      // Unit normals everywhere.
      for (let i = 0; i < xs.length; i += 50) {
        const p = hill.poly.atS(s[i]!);
        expect(Math.hypot(p.nx, p.ny)).toBeCloseTo(1, 9);
      }
      expect(hill.bounds.minY).toBeLessThan(hill.bounds.maxY);
    }
  });

  it('passes through K-point with the configured landing angle at exactly K distance', () => {
    for (const def of hills) {
      const hill = buildHill(def);
      const atK = hill.poly.marks.kPointS - hill.poly.marks.tableEdgeS;
      expect(atK).toBeCloseTo(def.kM, 6);
      expect(headingDegAtS(hill, hill.poly.marks.kPointS)).toBeCloseTo(
        def.geometry.landingAngleAtKDeg,
        1, // ± ~0.1° — chord sampling vs analytic arc length
      );
    }
  });

  it('reaches HS exactly at the configured hill size, flattening all the way', () => {
    for (const def of hills) {
      const hill = buildHill(def);
      const atHS = hill.poly.marks.hsPointS - hill.poly.marks.tableEdgeS;
      expect(atHS).toBeCloseTo(def.hsM, 6);
      const angleAtHS = headingDegAtS(hill, hill.poly.marks.hsPointS);
      expect(angleAtHS).toBeLessThan(def.geometry.landingAngleAtKDeg);
      expect(angleAtHS).toBeGreaterThan(def.geometry.tableAngleDeg);
    }
  });

  it('curvature is piecewise smooth: jumps occur only at primitive joins and bounded', () => {
    for (const def of hills) {
      const hill = buildHill(def);
      let prev = hill.poly.curvatures[0]!;
      let maxJump = 0;
      for (let i = 1; i < hill.poly.pointCount; i++) {
        const c = hill.poly.curvatures[i]!;
        maxJump = Math.max(maxJump, Math.abs(c - prev));
        prev = c;
      }
      const maxCurv = Math.max(...Array.from(hill.poly.curvatures, Math.abs));
      // A join step equals the entering primitive's curvature; nothing may overshoot it.
      expect(maxJump).toBeLessThanOrEqual(maxCurv * 1.05 + 1e-9);
    }
  });

  it('atX/atS round-trips and range guards throw', () => {
    const hill = buildHill(proto100);
    for (const x of [10, 50, hill.bounds.maxX - 5]) {
      const p = hill.poly.atX(x);
      expect(p.x).toBeCloseTo(x, 1);
      const q = hill.poly.atS(p.s);
      expect(q.x).toBeCloseTo(p.x, 1);
    }
    expect(() => hill.poly.atX(-1)).toThrow(/out of range/);
    expect(() => hill.poly.atS(hill.poly.lengthM + 1)).toThrow(/out of range/);
  });

  it('distanceFromEdge measures along the landing curve like real judging', () => {
    const hill = buildHill(proto100);
    expect(distanceFromEdge(hill, hill.poly.marks.kPointS)).toBeCloseTo(proto100.kM, 6);
    expect(distanceFromEdge(hill, hill.poly.marks.tableEdgeS)).toBe(0);
  });

  it('extreme HS5000 hill builds efficiently without degeneracies', () => {
    const t0 = Date.now();
    const hill = buildHill(abyss5000);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(hill.poly.pointCount).toBeLessThan(200_000);
    expect(hill.poly.lengthM).toBeGreaterThan(abyss5000.hsM);
    // Every stored value finite.
    for (const arr of [hill.poly.xs, hill.poly.ys, hill.poly.s, hill.poly.curvatures]) {
      for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i]!)).toBe(true);
    }
  });

  it('every real-world hill carries its published wind factor (M22 honesty gate)', () => {
    // Fictional venues (ESJ/???, and the made-up hills on real summits)
    // legitimately fall back to the [~] ladder;
    // a real hill without a jury-sheet factor would silently present an
    // interpolation as the venue's published value.
    for (const hill of Object.values(HILL_CATALOG)) {
      if (hill.country === 'ESJ' || hill.country === '???' || hill.category === 'extreme') {
        expect(hill.scoring, `${hill.id}: fictional hill must NOT carry a factor`).toBeUndefined();
        continue;
      }
      // Real, but without a valid certificate: no published factor exists, so
      // it must not pretend to one either (fallback ladder, geometry [~]).
      if (hill.id === 'harrachov-210') {
        expect(hill.scoring).toBeUndefined();
        expect(hill.provenance.geometry).toBe('approximated');
        continue;
      }
      expect(
        hill.scoring?.windFactorHeadMs,
        `${hill.id}: missing published factor`,
      ).toBeGreaterThan(0);
      expect(hill.provenance.scoring, `${hill.id}: factor provenance`).toBe('verified');
    }
  });

  it('rejects contradictory hills', () => {
    const bad: HillDefinition = {
      ...rookieValley,
      id: 'bad',
      hsM: 10, // < kM
    };
    expect(() => validateHill(bad)).toThrow(/hsM/);
    expect(() =>
      validateHill({ ...rookieValley, geometry: { ...rookieValley.geometry, tableAngleDeg: 14 } }),
    ).toThrow(/tableAngleDeg/);
    // FIS table-angle rule enforced only for real-hill categories.
    expect(() =>
      validateHill({
        ...vikersund240,
        category: 'fictional',
        geometry: { ...vikersund240.geometry, tableAngleDeg: 12 },
      }),
    ).not.toThrow();
  });

  it('landing geometry sanity: landing flattens monotonically between knoll and HS', () => {
    const hill = buildHill(vikersund240);
    // Angle magnitude decreases (surface flattens) going down the landing curve.
    let prevAngle = headingDegAtS(hill, hill.poly.marks.kPointS);
    expect(prevAngle).toBeCloseTo(vikersund240.geometry.landingAngleAtKDeg, 1);
    for (let s = hill.poly.marks.kPointS; s < hill.poly.marks.hsPointS; s += 10) {
      const a = headingDegAtS(hill, s);
      expect(a).toBeLessThanOrEqual(prevAngle + 0.01);
      prevAngle = a;
    }
    expect(prevAngle).toBeLessThan(vikersund240.geometry.landingAngleAtKDeg);
  });
});
