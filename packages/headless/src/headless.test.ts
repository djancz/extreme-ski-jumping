import { describe, expect, it } from 'vitest';
import {
  runJump,
  TELEMETRY_CONTRACT_VERSION,
  toTelemetryStream,
  type JumpResult,
} from './index.ts';

function hkJump(seed: number, windSeed: number): JumpResult {
  return runJump({
    hillId: 'proto-100',
    profileId: 'realistic',
    seed,
    windSeed,
    skill: { timingSigmaM: 2.5, alphaSigmaDeg: 2.5 },
    humanKeyboard: {},
  });
}

function jump(profileId: 'realistic' | 'arcade'): JumpResult {
  return runJump({ hillId: 'proto-100', profileId, seed: 5, windSeed: 11 });
}

describe('headless runner (M4 acceptance)', () => {
  it('arcade profile is ≥ 10 % longer than realistic at equal inputs', () => {
    const real = jump('realistic');
    const arcade = jump('arcade');
    expect(real.distanceM).toBeGreaterThan(50); // sanity: a real jump happened
    expect(arcade.distanceM / real.distanceM).toBeGreaterThanOrEqual(1.1);
  });

  it('keyboard-human model is deterministic for equal seeds', () => {
    const a = hkJump(9001, 7001);
    const b = hkJump(9001, 7001);
    expect(a.distanceM).toBeCloseTo(b.distanceM, 12);
    expect(a.outcome).toBe(b.outcome);
  });

  it('records tick-averaged flight wind for the scoring ruleset', () => {
    const r = hkJump(9101, 7101);
    expect(Number.isFinite(r.flightAvgWindMs)).toBe(true);
    expect(Math.abs(r.flightAvgWindMs)).toBeLessThan(8); // sane regime magnitude
  });

  it('keyboard-human presses register telemark quality (arming/press bug gate)', () => {
    // Regression: presses used to fire during knoll rise (quality 0 forever),
    // so no keyboard player could ever register a telemark.
    let registered = 0;
    for (let i = 0; i < 30; i++) {
      const r = hkJump(9000 + i, 7000 + i);
      const land = r.events.find((e) => e.kind === 'landing');
      if (land && land.kind === 'landing' && land.telemarkQuality > 0.5) registered++;
    }
    expect(registered).toBeGreaterThanOrEqual(25);
  });

  it('telemetry overlay contract carries versioned frames with vectors', () => {
    const stream = toTelemetryStream(jump('realistic'), 'realistic', 8 / 240);
    expect(stream.contractVersion).toBe(TELEMETRY_CONTRACT_VERSION);
    expect(stream.frames.length).toBeGreaterThan(50);
    const flight = stream.frames.filter((f) => f.phase === 'flight');
    expect(flight.length).toBeGreaterThan(10);
    const f = flight[flight.length >> 1]!;
    // Overlay essentials: finite vectors, α/pitch/gap readouts.
    expect(Number.isFinite(f.vx) && Number.isFinite(f.vy)).toBe(true);
    expect(Math.hypot(f.vx, f.vy)).toBeGreaterThan(5);
    expect(Number.isFinite(f.alphaDeg) && Number.isFinite(f.pitchDeg)).toBe(true);
    expect(f.gapM).toBeGreaterThanOrEqual(0);
  });
});

describe('sandbox physics knobs (M27)', () => {
  const earth = { hillId: 'proto-100', profileId: 'realistic', seed: 41, windSeed: 41 } as const;

  it('low gravity flies visibly farther and stays deterministic', () => {
    const moon = runJump({ ...earth, gravityScale: 0.3 });
    const base = runJump({ ...earth });
    expect(moon.distanceM).toBeGreaterThan(base.distanceM);
    // The whole point of seeded determinism: the moon jump replays identical.
    expect(runJump({ ...earth, gravityScale: 0.3 }).distanceM).toBe(moon.distanceM);
    expect(Number.isFinite(moon.distanceM)).toBe(true);
  });
});
