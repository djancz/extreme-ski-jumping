import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD } from '@esj/shared';
import { classifyLanding } from './landing.ts';
import { REALISTIC } from './tuning.ts';

const l = REALISTIC.landing; // fall > 8.5, telemarkMax 6.0, jumpOut > 3.5, mismatch 12°

describe('landing outcome matrix', () => {
  it('clean soft impact with telemark → telemark', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, true, l, false)).toBe('telemark');
  });

  it('soft impact without telemark → landed', () => {
    expect(classifyLanding(3.0, 2 * DEG_TO_RAD, false, l, false)).toBe('landed');
  });

  it('firm impact (5 m/s) with telemark → jump-out', () => {
    expect(classifyLanding(5.0, 3 * DEG_TO_RAD, true, l, false)).toBe('jump-out');
  });

  it('firm impact without telemark → landed', () => {
    expect(classifyLanding(5.0, 3 * DEG_TO_RAD, false, l, false)).toBe('landed');
  });

  it('hard impact (7 m/s) with telemark → jump-out; without → fall', () => {
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, true, l, false)).toBe('jump-out');
    expect(classifyLanding(7.0, 3 * DEG_TO_RAD, false, l, false)).toBe('fall');
  });

  it('impact above fall threshold → fall even with telemark', () => {
    expect(classifyLanding(9.0, 0, true, l, false)).toBe('fall');
  });

  it('mismatch beyond tolerance with telemark → jump-out; well beyond → fall', () => {
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, true, l, false)).toBe('jump-out');
    expect(classifyLanding(4.0, 13 * DEG_TO_RAD, false, l, false)).toBe('fall');
    expect(classifyLanding(4.0, 20 * DEG_TO_RAD, true, l, false)).toBe('fall');
  });

  it('landing past the built profile is always a crash', () => {
    expect(classifyLanding(0.5, 0, true, l, true)).toBe('crash');
  });
});
