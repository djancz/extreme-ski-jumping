import { describe, expect, it } from 'vitest';
import { catalogHill } from './sport-gates.ts';
import { runJumpOnHill, type RunOptions } from './runner.ts';

/** The giant hills must be flyable to the end — The Abyss used to stop at 227 m. */
describe('giant hills (Phase 8)', () => {
  const fly = (id: string, seed: number, o: Partial<RunOptions> = {}) =>
    runJumpOnHill(catalogHill(id), {
      hillId: id,
      profileId: 'sport',
      windSeed: seed,
      seed,
      telemetryEvery: 1e6,
      ...o,
    });

  it('The Kilometer: ideal flights reach about a kilometre in half a minute', () => {
    const jumps = [1, 2, 3, 4, 5, 6].map((s) => fly('kilometer-1000', s * 41));
    for (const j of jumps) {
      expect(j.distanceM).toBeGreaterThan(850);
      expect(j.distanceM).toBeLessThan(1100);
      expect(j.crashed).toBe(false);
      expect(j.timeOfFlightS!).toBeGreaterThan(24);
      expect(j.timeOfFlightS!).toBeLessThan(40);
    }
  });

  it('The Abyss: the Beginner assist carries a jumper for kilometres', { timeout: 30_000 }, () => {
    const j = fly('abyss-5000', 7, { assist: 'beginner', handsOff: true });
    expect(j.distanceM).toBeGreaterThan(3500);
    expect(j.outcome).not.toBe('no-finish');
    expect(j.crashed).toBe(false);
  });

  it('the summits (Phase 9): an ideal pilot stands far down, in the thin air of the peak', () => {
    for (const [id, minM, minS, maxS] of [
      ['montblanc-2000', 1700, 38, 60],
      ['k2-3200', 2100, 38, 75],
    ] as const) {
      const j = fly(id, 41);
      expect(j.crashed, id).toBe(false);
      expect(j.distanceM, id).toBeGreaterThan(minM);
      expect(j.timeOfFlightS!, id).toBeGreaterThan(minS);
      expect(j.timeOfFlightS!, id).toBeLessThan(maxS);
    }
  });

  it('Mount Everest can be flown to the end', { timeout: 60_000 }, () => {
    const j = fly('everest-8849', 41, { maxTimeS: 500 });
    expect(j.crashed).toBe(false);
    expect(j.distanceM).toBeGreaterThan(6000);
    // Half the air: the fastest hill in the game by far.
    expect(j.maxSpeedMs * 3.6).toBeGreaterThan(190);
  });

  it('and nobody gets there without balancing', () => {
    for (const id of ['kilometer-1000', 'montblanc-2000', 'k2-3200', 'abyss-5000']) {
      const j = fly(id, 3, { handsOff: true });
      expect(j.crashed, id).toBe(true);
      expect(j.distanceM, id).toBeLessThan(catalogHill(id).hsM * 0.6);
    }
  });
});
