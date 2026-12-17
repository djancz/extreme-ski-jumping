import { describe, expect, it } from 'vitest';
import { buildHill } from './build.ts';
import { generateHill, GEN_K_MAX, GEN_K_MIN, PROC_ID_PREFIX } from './generate.ts';
import { validateHill } from './validate.ts';

/**
 * M39 procedural generation gates. Every tolerance here is MEASURED — from
 * the 500-seed structural sweep below and the 540-jump playability sweep
 * (docs/roadmap.md M39 / `node packages/headless/src/cli.ts gen`).
 */

describe('procedural hill generator (M39)', () => {
  it('is byte-deterministic per seed', () => {
    for (const seed of [0, 7, 12345, 4294967295]) {
      expect(JSON.stringify(generateHill(seed))).toBe(JSON.stringify(generateHill(seed)));
    }
  });

  it('rejects malformed seeds', () => {
    for (const bad of [Number.NaN, -1, 1.5, 2 ** 32]) {
      expect(() => generateHill(bad)).toThrow(/seed/);
    }
  });

  it('distinct seeds give distinct hills', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const d = generateHill(i * 104729 + 7);
      seen.add(JSON.stringify(d.geometry));
    }
    expect(seen.size).toBe(100);
  });

  it('every sampled hill is catalog-shaped, honest, buildable and x-monotone', () => {
    // 500 seeds. buildHill throws on x-monotonicity or NaN — passing IS the assert.
    // Drop-ratio must stay near the catalog's fitted line (measured max 0.043;
    // gate 0.07 with honest margin — catalog itself spreads ±0.02 around it).
    const catalogRatio = (k: number): number =>
      k <= 130
        ? 0.486 + ((k - 90) * (0.57 - 0.486)) / 40
        : 0.57 + ((k - 130) * (0.647 - 0.57)) / 70;
    let worst = 0;
    for (let i = 0; i < 500; i++) {
      const d = generateHill(i * 7919 + 11);
      validateHill(d);
      const b = buildHill(d);
      expect(d.id).toBe(`${PROC_ID_PREFIX}${i * 7919 + 11}`);
      expect(d.category).toBe('fictional'); // never poses as a real venue
      expect(d.scoring).toBeUndefined(); // M22: fictional hills claim no wind factor
      expect(Object.values(d.provenance).every((p) => p === 'seed')).toBe(true);
      expect(d.kM).toBeGreaterThanOrEqual(GEN_K_MIN);
      expect(d.kM).toBeLessThanOrEqual(GEN_K_MAX);
      expect(d.hsM).toBeGreaterThan(d.kM);
      expect(d.environment.defaultWind.baseHeadwindMs).toBeGreaterThanOrEqual(1.0);
      expect(d.environment.defaultWind.baseHeadwindMs).toBeLessThanOrEqual(1.6);
      expect(d.name.length).toBeGreaterThan(3);
      const kPt = b.poly.atS(b.poly.marks.kPointS);
      const ratio = (b.tableEdge.y - kPt.y) / (kPt.x - b.tableEdge.x);
      worst = Math.max(worst, Math.abs(ratio - catalogRatio(d.kM)));
    }
    expect(worst).toBeLessThanOrEqual(0.07);
  });

  it('geometry follows the documented rule anchors', () => {
    // Rule anchors from hill-catalog.md: transition 0.73·K; inrun angle
    // 25°@K90→28°@K200; breakover 28°@K90→36°@K200 — catalog agrees ±0.1°.
    for (let i = 0; i < 200; i++) {
      const d = generateHill(i * 31337 + 5);
      const g = d.geometry;
      expect(Math.abs(g.transitionRadiusM - 0.73 * d.kM)).toBeLessThanOrEqual(0.06); // 0.1 m rounding
      const inrunRule = 25 + ((d.kM - 90) * 3) / 110;
      expect(Math.abs(g.inrunAngleDeg - inrunRule)).toBeLessThanOrEqual(0.55); // 0.5° jitter + 0.1° grid
      const startRule = 28 + ((d.kM - 90) * 8) / 110;
      expect(Math.abs(g.landingStartAngleDeg - startRule)).toBeLessThanOrEqual(0.55); // 0.1° grid
      expect(g.landingStartAngleDeg - g.landingAngleAtKDeg).toBeGreaterThanOrEqual(1.2 - 1e-9); // 0.1° grid, float-tolerant
    }
  });
});
