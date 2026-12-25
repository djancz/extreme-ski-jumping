import { describe, expect, it } from 'vitest';
import { decodeReplay, encodeReplay } from '@esj/replay';
import type { ScoreClaim } from '@esj/net';
import { genuineJump } from '@esj/resim/testjump';
import { verifySubmission } from './matchscore.ts';

const PHYSICS = { assist: 'off' };

describe('submission gate (M30 recompute + M31 authoritative re-sim)', () => {
  it('accepts a genuine jump and scores the re-sim verdict, deterministically', () => {
    const j = genuineJump({ policy: 'sine' });
    const a = verifySubmission(j.json, j.claim, PHYSICS);
    const b = verifySubmission(j.json, j.claim, PHYSICS);
    expect(a.ok, a.ok ? '' : a.detail).toBe(true);
    if (!a.ok || !b.ok) return;
    // Official 0.5 m rounding of the server's own landing.
    expect(a.entry.distanceM % 0.5).toBe(0);
    expect(a.entry.points).toBeGreaterThan(-200);
    expect(b.entry.points).toBeCloseTo(a.entry.points, 10); // same file → same judges
  });

  it('measures the wind itself: a claimed tailwind buys no points', () => {
    const j = genuineJump({ policy: 'sine' });
    const honest = verifySubmission(j.json, j.claim, PHYSICS);
    const greedy = verifySubmission(j.json, { ...j.claim, avgWindMs: -8 }, PHYSICS);
    expect(honest.ok && greedy.ok).toBe(true);
    if (honest.ok && greedy.ok) expect(greedy.entry.points).toBe(honest.entry.points);
  });

  it('takes abilities only in a room that allows them, and only as flown', () => {
    const abilities = { push: 2, glide: 0, balance: -1, landing: -1 };
    const j = genuineJump({ abilities });
    const physics = { assist: 'off', abilities: [2, 0, -1, -1] };
    const open = verifySubmission(j.json, j.claim, physics, true);
    expect(open.ok, open.ok ? '' : open.detail).toBe(true);
    // Equal terms: refused, and saying nothing about them does not help either.
    expect(verifySubmission(j.json, j.claim, physics)).toMatchObject({ error: 'bad-config' });
    expect(verifySubmission(j.json, j.claim, PHYSICS)).toMatchObject({ error: 'bad-config' });
    // Not adding up, or not the ones it was flown with.
    for (const bad of [
      [2, 2, 2, 2],
      [2, 0, 0, -2],
      [3, 0, -1, -2],
    ])
      expect(
        verifySubmission(j.json, j.claim, { assist: 'off', abilities: bad }, true),
      ).toMatchObject({ error: 'bad-config' });
    // A plain jumper is welcome everywhere.
    const plain = genuineJump();
    expect(verifySubmission(plain.json, plain.claim, PHYSICS, true).ok).toBe(true);
  });

  it('a header distance lie dies at the re-sim — the M31 point', () => {
    const j = genuineJump();
    const tampered = {
      ...j.file,
      header: { ...j.file.header, distanceM: j.file.header.distanceM! + 5 },
    };
    const json = encodeReplay(tampered);
    const claim = { ...j.claim, distanceM: tampered.header.distanceM! };
    const v = verifySubmission(json, claim, PHYSICS);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.error).toBe('resim-mismatch');
  });

  it('fabricated documents cannot pass the physics anchor', () => {
    // Structurally valid but never simulated: the config hash gives it away.
    const j = genuineJump();
    const fake = decodeReplay(j.json);
    fake.header.configHash = 1234;
    expect(verifySubmission(encodeReplay(fake), j.claim, PHYSICS)).toEqual({
      ok: false,
      error: 'bad-config',
      detail: expect.any(String),
    });
  });

  it('an assist lie dies at the config hash — assists cannot be hidden', () => {
    const assisted = genuineJump({ assist: 'standard', seed: 3 });
    // Everything inside the document is true — only the declaration lies.
    const v = verifySubmission(assisted.json, assisted.claim, { assist: 'off' });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.error).toBe('bad-config');
    // Declaring the truth passes (assisted jumps remain visible, not banned).
    expect(verifySubmission(assisted.json, assisted.claim, { assist: 'standard' }).ok).toBe(true);
  });

  it('inflated style samples leave the re-simulated corridor and die', () => {
    const j = genuineJump();
    const inflated: ScoreClaim = {
      ...j.claim,
      flight: j.claim.flight.map((f) => ({ ...f, alphaDeg: f.alphaDeg + 40 })),
    };
    const v = verifySubmission(j.json, inflated, PHYSICS);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.error).toBe('resim-mismatch');
    expect(v.detail).toContain('corridor');
  });

  it('M30 consistency checks still stand: claims must match the header', () => {
    const j = genuineJump();
    expect(verifySubmission(j.json, { ...j.claim, distanceM: 130 }, PHYSICS).ok).toBe(false);
    expect(verifySubmission(j.json, { ...j.claim, outcome: 'crash' }, PHYSICS).ok).toBe(false);
    expect(verifySubmission(j.json, { ...j.claim, flight: [] }, PHYSICS).ok).toBe(false);
  });

  it('survives hostile documents without throwing', () => {
    expect(verifySubmission('not json at all', genuineJump().claim, PHYSICS).ok).toBe(false);
    expect(verifySubmission('{"header":null}', genuineJump().claim, PHYSICS).ok).toBe(false);
    const j = genuineJump();
    const alien = { ...j.file, header: { ...j.file.header, hillId: 'moon-crater-424' } };
    expect(verifySubmission(encodeReplay(alien), j.claim, PHYSICS)).toEqual({
      ok: false,
      error: 'unknown-hill',
      detail: expect.any(String),
    });
  });

  it('bounds implausible claims out', () => {
    const j = genuineJump();
    const tampered = {
      ...j.file,
      header: { ...j.file.header, distanceM: 9999 },
    };
    expect(
      verifySubmission(encodeReplay(tampered), { ...j.claim, distanceM: 9999 }, PHYSICS).ok,
    ).toBe(false);
    expect(verifySubmission(j.json, { ...j.claim, avgWindMs: 90 }, PHYSICS).ok).toBe(false);
  });
});
