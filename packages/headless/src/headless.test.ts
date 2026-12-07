import { describe, expect, it } from 'vitest';
import {
  runJump,
  TELEMETRY_CONTRACT_VERSION,
  toTelemetryStream,
  type JumpResult,
} from './index.ts';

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
