import { describe, expect, it } from 'vitest';
import { DRILLS, evaluateDrill, kBandM, type DrillObservables } from './drills.ts';

function obs(over: Partial<DrillObservables>): DrillObservables {
  return {
    distanceM: 90,
    kM: 90,
    outcome: 'telemark',
    telemarkQuality: 0.9,
    meanWobble: 0.08,
    ...over,
  };
}

describe('training drills (M13)', () => {
  it('every drill is labelled and instructed', () => {
    expect(DRILLS.length).toBeGreaterThanOrEqual(3);
    for (const d of DRILLS) {
      expect(d.label.length).toBeGreaterThan(3);
      expect(d.instruction.length).toBeGreaterThan(10);
    }
  });

  it('takeoff-k passes inside the band and names the miss', () => {
    expect(evaluateDrill('takeoff-k', obs({ distanceM: 92 }))).toMatchObject({ pass: true });
    const v = evaluateDrill('takeoff-k', obs({ distanceM: 84.5 }));
    expect(v.pass).toBe(false);
    expect(v.metricText).toContain('5.5');
    expect(v.metricText).toContain('vs K');
  });

  it('the K band widens on big hills only', () => {
    expect(kBandM(90)).toBe(3);
    expect(kBandM(130)).toBe(3);
    expect(kBandM(200)).toBe(4);
  });

  it('telemark drill needs the stance, not just a landing', () => {
    expect(evaluateDrill('telemark', obs({})).pass).toBe(true);
    expect(evaluateDrill('telemark', obs({ outcome: 'landed', telemarkQuality: 0 })).pass).toBe(
      false,
    );
    expect(evaluateDrill('telemark', obs({ outcome: 'telemark', telemarkQuality: 0.5 })).pass).toBe(
      false,
    );
  });

  it('stability drill reads mean wobble and punishes crashes', () => {
    expect(evaluateDrill('stability', obs({ meanWobble: 0.14 }))).toMatchObject({ pass: true });
    expect(evaluateDrill('stability', obs({ meanWobble: 0.16 })).pass).toBe(false);
    expect(evaluateDrill('stability', obs({ meanWobble: 0.05, outcome: 'crash' })).pass).toBe(
      false,
    );
  });

  it('all-in needs all three at once', () => {
    expect(evaluateDrill('all-in', obs({})).pass).toBe(true);
    expect(evaluateDrill('all-in', obs({ distanceM: 96 })).pass).toBe(false);
    expect(evaluateDrill('all-in', obs({ outcome: 'landed', telemarkQuality: 0 })).pass).toBe(
      false,
    );
    expect(evaluateDrill('all-in', obs({ meanWobble: 0.3 })).pass).toBe(false);
  });
});
