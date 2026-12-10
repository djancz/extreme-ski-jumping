import { describe, expect, it } from 'vitest';
import { genuineJump } from './testjump.ts';
import { runResim, resimValidate, TOL_LANDING_DISTANCE_M } from './resim.ts';

const PHYSICS = { assist: 'off' };

describe('re-sim validation (M31)', () => {
  it('genuine jumps re-simulate to the format physics floor (~1e-6 m)', () => {
    for (const policy of ['sine', 'hold'] as const) {
      for (const hillId of ['proto-100', 'willingen-147', 'rookie-valley']) {
        const j = genuineJump({ policy, hillId, seed: hillId.length });
        const r = runResim(j.file, PHYSICS);
        expect(r.ok, `${hillId}/${policy}`).toBe(true);
        if (!r.ok) return;
        // Measured floor is ~5e-7 (the quantization quantum); assert with
        // three orders below the shipped tolerance to catch regressions.
        expect(r.deltas.snapshotPosM).toBeLessThan(1e-4);
        expect(r.deltas.snapshotAlphaRad).toBeLessThan(1e-4);
      }
    }
  });

  it('a tampered command stream cannot reproduce the recorded trajectory', () => {
    const j = genuineJump();
    // Delay the launch by 20 ticks — a physically different jump wearing
    // the recorded document's clothes.
    const takeoffRun = j.file.commands.find((c) => c.command.takeoff);
    expect(takeoffRun).toBeTruthy();
    const tampered = {
      ...j.file,
      commands: j.file.commands.map((c) =>
        c === takeoffRun ? { ...c, startTick: c.startTick + 20 } : c,
      ),
    };
    const v = resimValidate(tampered, j.claim, PHYSICS);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.error).toBe('resim-mismatch');
  });

  it('a claim beyond tolerance from the server landing is refused', () => {
    const j = genuineJump();
    const padded = {
      ...j.file,
      header: { ...j.file.header, distanceM: j.file.header.distanceM! + 0.05 },
    };
    const v = resimValidate(padded, { ...j.claim, distanceM: padded.header.distanceM! }, PHYSICS);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.error).toBe('resim-mismatch');
    expect(v.detail).toContain('landing');
  });

  it('a borderline quality claim that the re-sim decides differently is judged by the server', () => {
    const j = genuineJump({ policy: 'hold' }); // lands on a decision boundary
    const padded = {
      ...j.file,
      header: {
        ...j.file.header,
        telemarkQuality: Math.min(1, j.file.header.telemarkQuality! + 0.2),
      },
    };
    const v = resimValidate(
      padded,
      { ...j.claim, telemarkQuality: padded.header.telemarkQuality! },
      PHYSICS,
    );
    // Verdict authority: accepted — the entry will carry the SERVER's quality,
    // the claim cannot buy points it did not fly.
    expect(v.ok, v.ok ? '' : v.detail).toBe(true);
  });

  it('resimValidate exposes the authoritative verdict on success', () => {
    const j = genuineJump();
    const v = resimValidate(j.file, j.claim, PHYSICS);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(Math.abs(v.measured.distanceM - j.claim.distanceM)).toBeLessThanOrEqual(
      TOL_LANDING_DISTANCE_M,
    );
    expect(['telemark', 'landed', 'jump-out', 'fall', 'crash']).toContain(v.measured.outcome);
  });
});
