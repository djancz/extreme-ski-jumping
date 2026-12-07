import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD } from '@esj/shared';
import { classifyLanding } from './landing.ts';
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

  it('hard impact (7 m/s) degrades telemark to landed; without telemark → fall', () => {
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, true, l, false, false)).toBe('landed');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, false, l, false, false)).toBe('fall');
  });

  it('impact above fall threshold → fall even with telemark', () => {
    expect(classifyLanding(9.0, 0, true, l, false, false)).toBe('fall');
  });

  it('mismatch beyond tolerance with telemark → landed; well beyond → fall', () => {
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, true, l, false, false)).toBe('landed');
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, false, l, false, false)).toBe('fall');
    expect(classifyLanding(4.0, 20 * DEG_TO_RAD, true, l, false, false)).toBe('fall');
  });

  it('beyond the hill-size point: telemark → jump-out, without telemark → fall', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, true, l, false, true)).toBe('jump-out');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, false, l, false, true)).toBe('fall');
  });

  it('fall thresholds outrank the jump-out position', () => {
    expect(classifyLanding(9.0, 2 * DEG_TO_RAD, true, l, false, true)).toBe('fall');
  });

  it('landing past the built profile is always a crash', () => {
    expect(classifyLanding(0.5, 0, true, l, true, true)).toBe('crash');
  });
});
