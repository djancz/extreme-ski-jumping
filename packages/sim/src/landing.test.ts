import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD } from '@esj/shared';
import { classifyLanding, mismatchLimitRad, MISMATCH_REF_SPEED_MS } from './landing.ts';
import { REALISTIC } from './tuning.ts';

const l = REALISTIC.landing; // fall > 8.5, telemarkMax 6.0, mismatch 12°; jump-out is positional

describe('landing outcome matrix', () => {
  it('clean soft impact with telemark → telemark', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, true, l, false, false)).toBe('telemark');
  });

  it('soft impact without telemark → landed', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, false, l, false, false)).toBe('landed');
  });

  it('routine telemark loads (1.5–3× BW ≈ 4–6 m/s) are landings, not failures', () => {
    expect(classifyLanding(5.0, 3 * DEG_TO_RAD, true, l, false, false)).toBe('telemark');
  });

  it('firm impact without telemark → landed', () => {
    expect(classifyLanding(5.0, 3 * DEG_TO_RAD, false, l, false, false)).toBe('landed');
  });

  it('hard impact (7 m/s) is a two-footed landing with or without telemark (Phase 7)', () => {
    // Real rules: no telemark = style deduction, never a fall by itself.
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, true, l, false, false)).toBe('landed');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, false, l, false, false)).toBe('landed');
  });

  it('impact above fall threshold → fall even with telemark', () => {
    expect(classifyLanding(9.0, 0, true, l, false, false)).toBe('fall');
    expect(classifyLanding(9.0, 0, false, l, false, false)).toBe('fall');
  });

  it('mismatch beyond tolerance → landed (no telemark possible); well beyond → fall', () => {
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, true, l, false, false)).toBe('landed');
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, false, l, false, false)).toBe('landed');
    expect(classifyLanding(4.0, 20 * DEG_TO_RAD, true, l, false, false)).toBe('fall');
  });

  it('beyond the hill-size point: telemark or soft → jump-out; hard and unsupported → fall', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, true, l, false, true)).toBe('jump-out');
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, false, l, false, true)).toBe('jump-out');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, true, l, false, true)).toBe('jump-out');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, false, l, false, true)).toBe('fall');
  });

  it('fall thresholds outrank the jump-out position', () => {
    expect(classifyLanding(9.0, 2 * DEG_TO_RAD, true, l, false, true)).toBe('fall');
  });

  it('landing past the built profile is always a crash', () => {
    expect(classifyLanding(0.5, 0, true, l, true, true)).toBe('crash');
  });
});

describe('speed-scaled angle limit (Phase 7 review P3)', () => {
  it('is the calibrated limit at and above the reference speed', () => {
    const base = l.maxMismatchDeg * DEG_TO_RAD;
    expect(mismatchLimitRad(l, MISMATCH_REF_SPEED_MS)).toBeCloseTo(base, 12);
    expect(mismatchLimitRad(l, 29)).toBeCloseTo(base, 12);
    expect(mismatchLimitRad(l, Infinity)).toBeCloseTo(base, 12);
  });

  it('widens at low speed so the implied normal load stays constant', () => {
    const vnAtRef = MISMATCH_REF_SPEED_MS * Math.sin(l.maxMismatchDeg * DEG_TO_RAD);
    for (const v of [10, 15, 20]) {
      const lim = mismatchLimitRad(l, v);
      expect(lim).toBeGreaterThan(l.maxMismatchDeg * DEG_TO_RAD);
      expect(v * Math.sin(lim)).toBeCloseTo(vnAtRef, 9);
    }
  });

  it('is monotonic and finite for degenerate speeds', () => {
    let prev = Infinity;
    for (let v = 1; v <= 40; v += 1) {
      const lim = mismatchLimitRad(l, v);
      expect(Number.isFinite(lim)).toBe(true);
      expect(lim).toBeLessThanOrEqual(prev + 1e-12);
      prev = lim;
    }
    expect(Number.isFinite(mismatchLimitRad(l, 0))).toBe(true);
    expect(Number.isFinite(mismatchLimitRad(l, Number.NaN))).toBe(true);
  });

  it('a soft small-hill landing (Rookie Valley: 15 m/s, 18.8°) is no longer a fall', () => {
    const v = 15;
    const theta = 18.8 * DEG_TO_RAD;
    const vn = v * Math.sin(theta);
    expect(classifyLanding(vn, theta, false, l, false, false, v)).toBe('landed');
    expect(classifyLanding(vn, theta, false, l, false, false)).toBe('fall'); // old absolute rule
  });
});
