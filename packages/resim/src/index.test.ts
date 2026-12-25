import { describe, expect, it } from 'vitest';
import { genuineJump } from './testjump.ts';
import {
  runResim,
  resimValidate,
  TOL_FLIGHT_CORRIDOR_PAD,
  TOL_LANDING_DISTANCE_M,
} from './index.ts';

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

  it('an honest sawing pilot is never refused — flight is fully documented', () => {
    // Genuine human flights used to be refused: style claims sample at
    // telemetry rate while the old recorder documented every 60th tick, so
    // fast human control legitimately left the sparse corridor ("style
    // samples leave the flight corridor"). A sawing
    // pilot — full pitch reversals ~4×/s — must pass through production
    // recorder + validation, because every flight tick is now documented.
    const j = genuineJump({ policy: 'saw', seed: 3 });
    const v = resimValidate(j.file, j.claim, PHYSICS);
    expect(v.ok, JSON.stringify(v)).toBe(true);
    // The documentation itself: consecutive snapshots across the flight…
    const flight = j.file.snapshots.filter((s) => s.phase === 'flight');
    expect(flight.length).toBeGreaterThan(10);
    for (let i = 1; i < flight.length; i++) expect(flight[i]!.tick - flight[i - 1]!.tick).toBe(1);
    // …and the sawing is real: the claim's alpha range exceeds the corridor
    // pad, i.e. this jump genuinely could not have been proven before.
    const alphas = j.claim.flight.map((f) => f.alphaDeg);
    expect(Math.max(...alphas) - Math.min(...alphas)).toBeGreaterThan(
      TOL_FLIGHT_CORRIDOR_PAD.alphaDeg,
    );
  });

  it('Sport flights re-simulate exactly: analogue balancing on a flying hill, and a tumble (Phase 8)', () => {
    for (const [hillId, policy, down] of [
      ['planica-240', 'balance', false],
      ['proto-100', 'balance', false],
      ['planica-240', 'sine', true],
    ] as const) {
      const j = genuineJump({ hillId, profileId: 'sport', policy, seed: 3 });
      const tumbled = j.file.events.some((e) => e.kind === 'tumble');
      expect(tumbled, `${hillId} ${policy}`).toBe(down);
      const res = resimValidate(j.file, j.claim, { assist: j.assist });
      expect(res.ok, `${hillId} ${policy}: ${res.ok ? '' : res.detail}`).toBe(true);
    }
  });

  it('generated-hill ids are refused — procedural hills cannot compete (M39)', () => {
    // `proc:<seed>` resolves on any client (the seed IS the hill), so the
    // server must structurally reject it: only curated catalog hills exist
    // server-side, and unknown ids die before scoring — never re-simmed as
    // something else.
    const j = genuineJump();
    const forged = { ...j.file, header: { ...j.file.header, hillId: 'proc:42' } };
    const r = runResim(forged, PHYSICS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('unknown-hill');
    const v = resimValidate(forged, j.claim, PHYSICS);
    expect(v.ok).toBe(false);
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
