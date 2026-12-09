import { describe, expect, it } from 'vitest';
import { encodeReplay, ReplayRecorder } from '@esj/replay';
import type { SimState } from '@esj/sim';
import type { ScoreClaim } from '@esj/net';
import { scoreSubmission } from './matchscore.ts';

/** A structurally valid, quantization-safe jump document via the real recorder. */
function makeReplayJson(hillId = 'proto-100'): string {
  const rec = new ReplayRecorder(
    {
      hillId,
      profileId: 'realistic',
      tickRateHz: 240,
      snapshotEveryTicks: 60,
      windSeed: 7,
      configHash: 1234,
    },
    60,
  );
  const st = (tick: number, phase: 'inrun' | 'flight'): SimState => ({
    tick,
    timeS: tick / 240,
    phase,
    x: tick,
    y: 100,
    speed: 25,
    vx: 25,
    vy: 0,
    alphaRad: 0.35,
    styleBandDeg: 28,
    chordRad: -0.1,
    vOpen: 0.4,
    wobble: 0.05,
    charge: 0,
    trackS: tick,
    takeoffPending: false,
    heightAboveSurfaceM: 0,
    telemarkStance: false,
    crashed: false,
    distanceM: 0,
  });
  for (let t = 0; t <= 600; t += 60) rec.tick(st(t, t < 240 ? 'inrun' : 'flight'));
  rec.command(240, { takeoff: true, crouch: false });
  rec.event({
    kind: 'landing',
    tick: 540,
    timeS: 2.25,
    distanceM: 105.3,
    normalImpactMs: 3.2,
    tangentialMs: 20,
    angleMismatchRad: 0.05,
    telemarkQuality: 0.8,
    outcome: 'telemark',
    contactS: 105.3,
  });
  rec.tick({ ...st(620, 'flight'), tick: 620 });
  return encodeReplay(rec.finish({ distanceM: 105.3, outcome: 'telemark', telemarkQuality: 0.8 }));
}

const claim = (patch: Partial<ScoreClaim> = {}): ScoreClaim => ({
  distanceM: 105.3,
  outcome: 'telemark',
  telemarkQuality: 0.8,
  flight: [
    { alphaDeg: 24, wobble: 0.05, vOpen: 0.4 },
    { alphaDeg: 27, wobble: 0.08, vOpen: 0.7 },
    { alphaDeg: 31, wobble: 0.03, vOpen: 0.8 },
  ],
  avgWindMs: 1.2,
  seed: 4242,
  ...patch,
});

describe('submission scoring (M30 honesty: server recomputes)', () => {
  it('scores a valid submission through the real ruleset, deterministically', () => {
    const json = makeReplayJson();
    const a = scoreSubmission(json, claim());
    const b = scoreSubmission(json, claim());
    expect(a.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.entry.distanceM).toBeCloseTo(105.5, 6); // official 0.5 m step
    expect(a.entry.points).toBeGreaterThan(0);
    expect(b.entry.points).toBeCloseTo(a.entry.points, 10); // same file → same judges
  });

  it('rejects claims that do not describe the attached replay', () => {
    const json = makeReplayJson();
    expect(scoreSubmission(json, claim({ distanceM: 130 }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
    expect(scoreSubmission(json, claim({ outcome: 'crash' }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
    expect(scoreSubmission(json, claim({ telemarkQuality: 0.3 }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
    // Inflated style input on a claim that otherwise matches is still caught
    // only by re-sim (M31) — but nonsense shapes fail here.
    expect(scoreSubmission(json, claim({ flight: [] }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
  });

  it('survives hostile documents without throwing', () => {
    expect(scoreSubmission('not json at all', claim())).toEqual({ ok: false, error: 'bad-replay' });
    expect(scoreSubmission('{"header":null}', claim())).toEqual({ ok: false, error: 'bad-replay' });
    expect(
      scoreSubmission(makeReplayJson().replace('"proto-100"', '"nonexistent-hill-999"'), claim()),
    ).toEqual({ ok: false, error: 'unknown-hill' });
  });

  it('bounds implausible claims out', () => {
    const json = makeReplayJson();
    expect(scoreSubmission(json, claim({ distanceM: 9999 }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
    expect(scoreSubmission(json, claim({ avgWindMs: 90 }))).toEqual({
      ok: false,
      error: 'bad-replay',
    });
  });
});
