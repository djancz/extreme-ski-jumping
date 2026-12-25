import { describe, expect, it } from 'vitest';
import {
  computeJumpScore,
  distancePoints,
  headWindFactor,
  meterValue,
  requestedGatePoints,
  startGatePoints,
  sumAfterDropping,
  windPoints,
} from './index.ts';

describe('ICR 432 distance points [verified sheets]', () => {
  it('meter values by hill size', () => {
    expect(meterValue(78)).toBe(2.2);
    expect(meterValue(90)).toBe(2.0);
    expect(meterValue(120)).toBe(1.8);
    expect(meterValue(200)).toBe(1.2);
  });

  it('K-point is 60 points; Willingen: 146.5 m on K130 → 89.7', () => {
    expect(distancePoints(130, 130)).toBe(60);
    expect(distancePoints(130, 146.5)).toBe(89.7);
    expect(distancePoints(130, 155)).toBe(105); // 60 + 25 × 1.8
    expect(distancePoints(90, 88)).toBe(56); // 60 − 2 × 2.0
  });

  it('ski flying scores from 120 at K', () => {
    expect(distancePoints(200, 200)).toBe(120);
    expect(distancePoints(200, 239)).toBeCloseTo(166.8, 10);
  });
});

describe('wind compensation [FIS 2009+, current sheets]', () => {
  it('headwind costs: Willingen 0.86 m/s × 11.70 → −10.1', () => {
    const w = windPoints(0.86, 130);
    expect(w.factor).toBeCloseTo(11.7, 10);
    expect(w.points).toBeCloseTo(-10.1, 10);
  });

  it('tailwind earns at the 1.5× factor', () => {
    const w = windPoints(-0.8, 130);
    expect(w.factor).toBeCloseTo(17.55, 10);
    expect(w.points).toBeCloseTo(14.0, 10); // sheet example: 0.8 tail = +14.0
  });

  it('normal-hill factor matches the K90 sheet (8.00)', () => {
    expect(headWindFactor(90)).toBeCloseTo(8.0, 10);
  });

  it('per-hill published factor (M22) wins over the [~] ladder, both branches', () => {
    // Vikersund/Planica/Kulm sheets: 14.40 head / 21.60 tail pts per m/s.
    const head = windPoints(0.5, 200, 14.4);
    expect(head.factor).toBeCloseTo(14.4, 10);
    expect(head.points).toBeCloseTo(-7.2, 10);
    const tail = windPoints(-0.5, 200, 14.4);
    expect(tail.factor).toBeCloseTo(21.6, 10);
    expect(tail.points).toBeCloseTo(10.8, 10);
    // without the published factor the fallback ladder still answers
    expect(windPoints(0.5, 200).factor).toBeCloseTo(14.4, 10);
  });

  it('the fallback ladder carries the verified K200 flying anchor beyond large hill', () => {
    expect(headWindFactor(130)).toBeCloseTo(11.7, 10); // unchanged LH anchor
    expect(headWindFactor(200)).toBeCloseTo(14.4, 10); // measured flying sheets
    expect(headWindFactor(4200)).toBeCloseTo(14.4, 10); // abyss-5000 extrapolation [~]
  });
});

describe('ICR 433 style judging', () => {
  it('drop one highest and one lowest, sum three — Willingen round 1: 56.5', () => {
    expect(sumAfterDropping([18.5, 19.0, 19.0, 19.0, 18.0])).toBe(56.5);
  });

  it('Willingen final round heavy deductions: 41.0', () => {
    expect(sumAfterDropping([13.0, 14.0, 14.5, 13.0, 14.0])).toBe(41.0);
  });

  it('the judge model is deterministic for the same seed', () => {
    const flight = [
      { alphaDeg: 31, wobble: 0.05, vOpen: 1 },
      { alphaDeg: 33, wobble: 0.08, vOpen: 1 },
    ];
    const input = {
      distanceM: 96,
      outcome: 'telemark' as const,
      telemarkQuality: 0.9,
      flight,
      avgWindMs: 0.5,
      seed: 4242,
    };
    const a = computeJumpScore({ kM: 90, hsM: 100 }, input);
    const b = computeJumpScore({ kM: 90, hsM: 100 }, input);
    expect(a).toEqual(b);
  });

  it('a clean telemark jump scores near the top band, a fall loses its style', () => {
    const hill = { kM: 90, hsM: 100 };
    const clean = computeJumpScore(hill, {
      distanceM: 96,
      outcome: 'telemark',
      telemarkQuality: 0.95,
      flight: Array.from({ length: 40 }, () => ({ alphaDeg: 32, wobble: 0.04, vOpen: 1 })),
      avgWindMs: 0,
      seed: 11,
    });
    const dirty = computeJumpScore(hill, {
      distanceM: 96,
      outcome: 'fall',
      telemarkQuality: 0,
      flight: Array.from({ length: 40 }, () => ({ alphaDeg: 26, wobble: 0.5, vOpen: 0.6 })),
      avgWindMs: 0,
      seed: 11,
    });
    expect(clean.stylePoints).toBeGreaterThanOrEqual(57); // real winners land 55–58
    expect(clean.stylePoints).toBeLessThanOrEqual(60);
    expect(dirty.stylePoints).toBeLessThan(33); // real falls score ~11–16 per judge
    expect(clean.judgeScores.every((s) => s === Math.round(s * 2) / 2)).toBe(true); // 0.5 steps
  });

  it('computeJumpScore honors a published per-hill wind factor (M22)', () => {
    const s = computeJumpScore(
      { kM: 200, hsM: 240, windFactorHeadMs: 14.4 },
      {
        distanceM: 220,
        outcome: 'telemark',
        telemarkQuality: 1,
        flight: Array.from({ length: 60 }, () => ({ alphaDeg: 32, wobble: 0.05, vOpen: 1 })),
        avgWindMs: 0.5,
        seed: 5,
      },
    );
    expect(s.windFactor).toBeCloseTo(14.4, 10);
    expect(s.windPoints).toBeCloseTo(-7.2, 10);
  });

  it('a full score composes exactly: distance + style + wind', () => {
    const s = computeJumpScore(
      { kM: 90, hsM: 100 },
      {
        distanceM: 100.2,
        outcome: 'telemark',
        telemarkQuality: 1,
        flight: Array.from({ length: 40 }, () => ({ alphaDeg: 32, wobble: 0.05, vOpen: 1 })),
        avgWindMs: 1,
        seed: 77,
      },
    );
    expect(s.distanceM).toBe(100); // official 0.5 m measurement
    expect(s.distancePoints).toBe(80); // 60 + 10 × 2.0
    expect(s.windPoints).toBeCloseTo(-8, 10);
    expect(s.totalPoints).toBeCloseTo(80 + s.stylePoints - 8, 10);
  });
});

describe('start gate points', () => {
  const hill = { kM: 120, hsM: 136, startGateSlope: 1.5 };
  const jump = (distanceM: number, startGate?: { juryM: number; requestedM: number }) =>
    computeJumpScore(hill, {
      distanceM,
      outcome: 'telemark',
      telemarkQuality: 1,
      flight: [{ alphaDeg: 32, wobble: 0, vOpen: 1 }],
      avgWindMs: 0,
      seed: 5,
      startGate,
    });

  it('counts the gate of the jury at any distance, a requested one from 90 % of HS', () => {
    const plain = jump(130);
    expect(plain.gatePoints).toBe(0);
    const jury = jump(100, { juryM: 2, requestedM: 0 });
    expect(jury.gatePoints).toBe(startGatePoints(2, 120, 1.5));
    expect(jury.gateForfeited).toBe(0);
    // 90 % of 136 m is 122.4 m, measured in half metres.
    const asked = requestedGatePoints(1, 120, 1.5);
    expect(asked).toBeGreaterThan(startGatePoints(1, 120, 1.5));
    const reached = jump(122.5, { juryM: 2, requestedM: 1 });
    expect(reached.gatePoints).toBeCloseTo(jury.gatePoints + asked, 6);
    expect(reached.gateForfeited).toBe(0);
    const short = jump(122, { juryM: 2, requestedM: 1 });
    expect(short.gatePoints).toBe(jury.gatePoints);
    expect(short.gateForfeited).toBe(asked);
    expect(reached.totalPoints - jump(122.5).totalPoints).toBeCloseTo(reached.gatePoints, 6);
  });
});
