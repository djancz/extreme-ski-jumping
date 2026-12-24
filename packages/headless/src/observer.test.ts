import { describe, expect, it } from 'vitest';
import { decodeReplay, encodeReplay, ReplayRecorder } from '@esj/replay';
import { runJump, type RunOptions } from './runner.ts';

const OPTS: RunOptions = {
  hillId: 'proto-100',
  profileId: 'sport',
  windSeed: 11,
  seed: 5,
  skill: { timingSigmaM: 1.5, alphaSigmaDeg: 1.5 },
};

describe('watching a run', () => {
  it('records a playable jump without changing it', () => {
    const plain = runJump(OPTS);
    const rec = new ReplayRecorder({
      hillId: 'proto-100',
      profileId: 'sport',
      tickRateHz: 240,
      snapshotEveryTicks: 60,
      windSeed: 11,
      configHash: 0,
    });
    const seen = runJump({ ...OPTS, observer: rec });
    expect(seen).toEqual(plain);

    const file = rec.finish({ distanceM: seen.distanceM, outcome: seen.outcome });
    expect(file.header.distanceM).toBe(plain.distanceM);
    expect(file.totalTicks).toBe(plain.state.tick);
    expect(file.commands.some((c) => c.command.takeoff)).toBe(true);
    expect(file.events.map((e) => e.kind)).toEqual(plain.events.map((e) => e.kind));
    const phases = new Set(file.snapshots.map((s) => s.phase));
    expect(phases).toContain('inrun');
    expect(phases).toContain('flight');
    expect(phases).toContain('outrun');
    expect(encodeReplay(decodeReplay(encodeReplay(file)))).toBe(encodeReplay(file));
  });
});
