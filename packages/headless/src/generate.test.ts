import { describe, expect, it } from 'vitest';
import { generateHill } from '@esj/hills';
import { calibrateGeneratedHill, medianLandingM } from './generate.ts';
import { runJumpOnHill } from './runner.ts';

/**
 * M39 playability gates for procedurally generated hills — σ1.2 keyboard
 * humans, realistic profile, the fixed calibration protocol seeds. Thresholds
 * are MEASURED from this exact protocol (worst observed across the pinned
 * seeds: |median dev| 9.9 % untuned / 5.8 % tuned, 0 crashes, exit
 * 25.5–28.5 m/s) plus the 540-jump CLI sweep (cli `gen --count 60`):
 * 0/540 crashes, 0 no-finish, tuned |median dev| p50 1.1 %, p90 2.9 %, max
 * 6.6 %, 49/60 converged to the ±2 % target. Deterministic seeds — a physics
 * change that flips any outcome fails loudly here.
 */
const PINNED_SEEDS = [7, 11, 23, 101, 404, 7919];

function humanJumps(hill: ReturnType<typeof generateHill>) {
  return [0, 1, 2, 3, 4, 5, 6].map((j) =>
    runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: 'realistic',
      seed: 90210000 + j,
      windSeed: 631470 + j,
      skill: { timingSigmaM: 1.2, alphaSigmaDeg: 1.2 },
      humanKeyboard: {},
    }),
  );
}

describe('generated hills are jumpable (M39)', () => {
  it('every pinned seed lands a safe, finite, in-band σ1.2 jump family', () => {
    for (const seed of PINNED_SEEDS) {
      const hill = generateHill(seed);
      const runs = humanJumps(hill);
      for (const r of runs) {
        expect(r.outcome).not.toBe('no-finish');
        expect(r.crashed).toBe(false);
        expect(Number.isFinite(r.state.x) && Number.isFinite(r.state.y)).toBe(true);
        expect(r.exitSpeedMs ?? 0).toBeGreaterThanOrEqual(25);
        expect(r.exitSpeedMs ?? 0).toBeLessThan(29);
      }
      const distances = runs.map((r) => r.distanceM).sort((a, b) => a - b);
      const medDev = Math.abs((((distances[3] ?? NaN) - hill.kM) / hill.kM) * 100);
      expect(medDev).toBeLessThanOrEqual(12); // measured 9.9 across pinned seeds
    }
  });
});

describe('closed-loop K calibration (M39)', () => {
  it(
    'brings every pinned seed inside the measured band, deterministically',
    () => {
      for (const seed of PINNED_SEEDS) {
        const a = calibrateGeneratedHill(seed);
        const b = calibrateGeneratedHill(seed);
        expect(JSON.stringify(a.hill)).toBe(JSON.stringify(b.hill));
        expect(a.medianDevPct).toBe(b.medianDevPct);
        expect(Math.abs(a.medianDevPct)).toBeLessThanOrEqual(6.5); // measured 5.8
        expect(a.converged).toBe(Math.abs(a.medianDevPct) <= 2);
        expect(a.hill.notes.some((n) => n.includes('calibrated (M39 headless)'))).toBe(true);
        // The tuned hill keeps its honest provenance and really reproduces.
        expect(a.hill.provenance.geometry).toBe('seed');
        expect(Math.abs(((medianLandingM(a.hill) - a.hill.kM) / a.hill.kM) * 100)).toBeCloseTo(
          Math.abs(a.medianDevPct),
          9,
        );
      }
    },
    120_000, // honest sim budget: ~21 σ1.2 jumps per seed (two full runs)
  );

  it('never lets the profile invert under tuning', () => {
    for (const seed of [182148, 293014, 356366]) {
      // the hardest short-landing cases found by the M39 sweep
      const { hill } = calibrateGeneratedHill(seed);
      const g = hill.geometry;
      expect(g.landingAngleAtKDeg).toBeLessThan(g.landingStartAngleDeg);
      expect(g.landingAngleAtKDeg).toBeGreaterThan(g.tableAngleDeg);
      expect(g.landingStartAngleDeg - g.landingAngleAtKDeg).toBeGreaterThanOrEqual(1.2 - 1e-9); // 0.1° grid, float-tolerant
    }
  });
});
