import { describe, expect, it } from 'vitest';
import { buildHill, HILL_CATALOG } from '@esj/hills';
import { halfWidth, inrunClearanceM, terrainFor } from './terrain.ts';

const HILLS = Object.values(HILL_CATALOG).map((d) => buildHill(d));

describe('venue terrain (Phase 7 WP5)', () => {
  it('is finite across the whole mesh extent on every catalog hill', () => {
    for (const b of HILLS) {
      const t = terrainFor(b);
      const e = t.extent;
      for (let i = 0; i <= 40; i++) {
        for (let j = 0; j <= 20; j++) {
          const x = e.minX + ((e.maxX - e.minX) * i) / 40;
          const z = e.minZ + ((e.maxZ - e.minZ) * j) / 20;
          expect(Number.isFinite(t.height(x, z)), `${b.def.id} (${x}, ${z})`).toBe(true);
        }
      }
    }
  });

  it('never pokes through the landing hill or outrun track', () => {
    for (const b of HILLS) {
      const t = terrainFor(b);
      const m = b.poly.marks;
      for (let s = m.tableEdgeS + 0.5; s < m.endS; s += 3) {
        const p = b.poly.atS(s);
        const hw = halfWidth(b, s);
        for (const z of [-hw, -hw / 2, 0, hw / 2, hw]) {
          expect(t.height(p.x, z), `${b.def.id} s=${s.toFixed(1)} z=${z}`).toBeLessThanOrEqual(
            p.y - 0.04,
          );
        }
      }
    }
  });

  it('keeps clear ground under the inrun deck (embankment or tower)', () => {
    for (const b of HILLS) {
      const t = terrainFor(b);
      const minClear = inrunClearanceM(b) - 1e-9;
      for (let s = 0; s < b.poly.marks.tableEdgeS; s += 2) {
        const p = b.poly.atS(s);
        expect(p.y - t.height(p.x, 0), `${b.def.id} s=${s}`).toBeGreaterThanOrEqual(minClear);
        expect(t.inrunClearance(p.x)).toBeGreaterThanOrEqual(minClear);
      }
    }
  });

  it('meets the outrun on a flat valley floor past the profile end', () => {
    for (const b of HILLS) {
      const t = terrainFor(b);
      const n = b.poly.pointCount;
      const xEnd = b.poly.xs[n - 1]!;
      const yEnd = b.poly.ys[n - 1]!;
      expect(t.groundLine(xEnd + 50)).toBe(yEnd);
      expect(t.height(xEnd + 50, 0)).toBe(yEnd);
    }
  });

  it('is deterministic per hill and differs between hills', () => {
    const a = HILLS[1]!;
    const fresh = buildHill(a.def); // new object → fresh cache entry
    expect(terrainFor(fresh).height(123, 210)).toBe(terrainFor(a).height(123, 210));
    const other = HILLS[2]!;
    expect(terrainFor(other).height(123, 210)).not.toBe(terrainFor(a).height(123, 210));
  });

  it('keeps the camera side (+z) lower than the far valley wall', () => {
    for (const b of HILLS) {
      const t = terrainFor(b);
      const s = Math.max(1, b.def.kM / 90);
      const kp = b.poly.atS(b.poly.marks.kPointS);
      const near = t.height(kp.x, 60 * s) - t.groundLine(kp.x);
      const far = t.height(kp.x, -160 * s) - t.groundLine(kp.x);
      expect(near, b.def.id).toBeLessThan(18 * s);
      expect(far, b.def.id).toBeGreaterThan(near - 10 * s);
    }
  });
});
