import { describe, expect, it } from 'vitest';
import { buildHill, proto100 } from '@esj/hills';
import { createSimulation, type SimState } from '@esj/sim';
import { CAMERA_LABELS, CAMERA_MODES, cameraRig, rigScale, speedFovK } from './camera.ts';

/** Fly proto-100 and capture states at a few moments of the jump. */
function captureStates(): { inrun: SimState; flight: SimState; outrun: SimState } {
  const built = buildHill(proto100);
  const edgeS = built.poly.marks.tableEdgeS;
  const sim = createSimulation({ hill: proto100, profileId: 'realistic', windSeed: 1234 });
  let pressSent = false;
  let inrun: SimState | null = null;
  let flight: SimState | null = null;
  let outrun: SimState | null = null;
  for (let i = 0; i < 240 * 60 && !(inrun && flight && outrun); i++) {
    const s = sim.getState();
    if (s.phase === 'inrun') {
      if (!inrun && s.trackS > edgeS - 60) inrun = { ...s };
      sim.pushCommand(sim.tick, { crouch: true });
      if (!pressSent && s.trackS > edgeS - 2.4) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressSent = true;
      }
    } else if (s.phase === 'flight') {
      if (!flight && s.heightAboveSurfaceM > 4) flight = { ...s };
    } else if (s.phase === 'outrun') {
      if (!outrun) outrun = { ...s };
    }
    sim.step(1);
  }
  if (!inrun || !flight || !outrun) throw new Error('capture sim did not reach all phases');
  return { inrun, flight, outrun };
}

describe('broadcast camera rigs (M12)', () => {
  const built = buildHill(proto100);
  const states = captureStates();

  it('catalogs at least five distinct rigs, all labelled', () => {
    expect(CAMERA_MODES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(CAMERA_MODES).size).toBe(CAMERA_MODES.length);
    for (const m of CAMERA_MODES) expect(CAMERA_LABELS[m]).toBeTruthy();
  });

  it('every rig yields a finite, sane pose across the whole jump', () => {
    for (const mode of CAMERA_MODES) {
      for (const [phase, s] of Object.entries(states)) {
        const rig = cameraRig(mode, s, built);
        for (const v of [rig.pos.x, rig.pos.y, rig.pos.z, rig.target.x, rig.target.y, rig.target.z])
          expect(Number.isFinite(v), `${mode}/${phase} pose`).toBe(true);
        expect(rig.fov, `${mode}/${phase} fov`).toBeGreaterThan(15);
        expect(rig.fov).toBeLessThan(110);
        expect(rig.k, `${mode}/${phase} follow rate`).toBeGreaterThan(0);
        // Never inside the jumper, never below the hill bottom.
        const d = Math.hypot(rig.pos.x - s.x, rig.pos.y - (s.y + 0.9), rig.pos.z);
        expect(d, `${mode}/${phase} standoff`).toBeGreaterThan(0.2);
        expect(rig.pos.y, `${mode}/${phase} height`).toBeGreaterThan(built.bounds.minY - 8);
      }
    }
  });

  it('rigs produce distinct viewpoints', () => {
    const s = states.flight;
    const poses = CAMERA_MODES.map((m) => cameraRig(m, s, built));
    const seen = new Set(
      poses.map((p) => `${p.pos.x.toFixed(1)},${p.pos.y.toFixed(1)},${p.pos.z.toFixed(1)}`),
    );
    expect(seen.size).toBe(CAMERA_MODES.length);
    for (const p of poses) {
      expect(
        Math.hypot(p.pos.x - p.target.x, p.pos.y - p.target.y, p.pos.z - p.target.z),
      ).toBeGreaterThan(1);
    }
  });

  it('cockpit is first-person and hard-attached; everything else is third-person', () => {
    const s = states.flight;
    expect(cameraRig('cockpit', s, built).firstPerson).toBe(true);
    for (const mode of CAMERA_MODES) {
      if (mode === 'cockpit') continue;
      expect(cameraRig(mode, s, built).firstPerson).toBe(false);
    }
  });

  it('overview is a static establishing shot framing the whole hill', () => {
    const a = cameraRig('overview', states.inrun, built);
    const b = cameraRig('overview', states.outrun, built);
    expect(a.pos).toEqual(b.pos);
    expect(a.target).toEqual(b.target);
    expect(a.pos.z).toBeGreaterThanOrEqual(0.6 * (built.bounds.maxX - built.bounds.minX));
  });

  it('TV crane tracks the jumper with a long lens from above and beside', () => {
    const rig = cameraRig('broadcast', states.flight, built);
    expect(rig.pos.y).toBeGreaterThan(states.flight.y + 5);
    expect(rig.pos.z).toBeGreaterThan(20);
    expect(rig.target.x).toBeCloseTo(states.flight.x, 6); // centred tracking
    expect(rig.fov).toBeLessThan(40);
  });

  it('rig scale grows with hill size so big hills stay framed', () => {
    expect(rigScale(buildHill(proto100))).toBe(1); // K90
    const big = { ...built, def: { ...built.def, kM: 200 } };
    expect(rigScale(big)).toBeGreaterThan(2);
  });

  it('speed FOV stretch is bounded and monotonic', () => {
    expect(speedFovK(10)).toBe(0);
    expect(speedFovK(28)).toBeGreaterThan(speedFovK(25));
    expect(speedFovK(40)).toBeLessThanOrEqual(4);
  });
});
