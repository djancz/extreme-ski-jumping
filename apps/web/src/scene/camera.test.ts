import { describe, expect, it } from 'vitest';
import { buildHill, HILL_CATALOG, proto100, VENUES } from '@esj/hills';
import { createSimulation, type SimState } from '@esj/sim';
import {
  CAMERA_GROUND_CLEARANCE_M,
  CAMERA_LABELS,
  CAMERA_MODES,
  cameraRig,
  followStep,
  impactDip,
  introRig,
  projectToScreen,
  ridesWithJumper,
  rigScale,
  speedFovK,
  travelDir,
} from './camera.ts';
import { onStartBar } from './jumper-pose.ts';
import { terrainFor } from './terrain.ts';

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

/** Every ~0.25 s of a full jump (press at the ideal point) on any hill. */
function jumpStates(hillId: string): SimState[] {
  const def = HILL_CATALOG[hillId]!;
  const built = buildHill(def);
  const edgeS = built.poly.marks.tableEdgeS;
  const sim = createSimulation({ hill: def, profileId: 'realistic', windSeed: 7 });
  const out: SimState[] = [];
  let sent = false;
  sim.pushCommand(0, { crouch: true });
  for (let i = 0; i < 240 * 120; i++) {
    const s = sim.getState();
    if (!sent && s.phase === 'inrun' && s.trackS > edgeS - 2.4) {
      sim.pushCommand(sim.tick, { takeoff: true, crouch: false });
      sent = true;
    }
    if (s.phase === 'flight') sim.pushCommand(sim.tick, { vOpen: 1 });
    if (i % 60 === 0) out.push({ ...s });
    if (s.phase === 'stopped') break;
    sim.step(1);
  }
  return out;
}

describe('Phase 7 camera framing', () => {
  it('no third-person rig ever sinks into the venue terrain, on any curated hill', () => {
    for (const def of Object.values(HILL_CATALOG)) {
      if (def.category === 'extreme') continue;
      const built = buildHill(def);
      const t = terrainFor(built);
      for (const s of jumpStates(def.id)) {
        for (const mode of [...CAMERA_MODES, 'table', 'finish'] as const) {
          const rig = cameraRig(mode, s, built);
          if (rig.firstPerson) continue;
          expect(
            rig.pos.y - t.height(rig.pos.x, rig.pos.z),
            `${def.id} ${mode} ${s.phase}`,
          ).toBeGreaterThanOrEqual(CAMERA_GROUND_CLEARANCE_M - 1e-9);
        }
      }
    }
  });

  it('side follow and chase keep the jumper big and inside the frame', () => {
    for (const id of ['proto-100', 'oberstdorf-137', 'planica-240']) {
      const built = buildHill(HILL_CATALOG[id]!);
      const sq = Math.sqrt(rigScale(built));
      for (const s of jumpStates(id)) {
        if (onStartBar(s)) continue; // its own framing, tested below (Phase 8)
        for (const mode of ['side', 'chase'] as const) {
          const rig = cameraRig(mode, s, built);
          const jy = s.y + 0.9;
          const d = Math.hypot(rig.pos.x - s.x, rig.pos.y - jy, rig.pos.z);
          // WP8: the side dolly eases out with the gap so the hill below a
          // high flyer stays in shot (≤ 1.1 m per metre of height).
          const ease = mode === 'side' && s.phase === 'flight' ? 1.2 * s.heightAboveSurfaceM : 0;
          expect(d, `${id} ${mode} ${s.phase} distance`).toBeLessThan(30 * sq + ease);
          // Jumper within the vertical half-fov around the look direction.
          const lx = rig.target.x - rig.pos.x;
          const ly = rig.target.y - rig.pos.y;
          const lz = rig.target.z - rig.pos.z;
          const jx = s.x - rig.pos.x;
          const jyy = jy - rig.pos.y;
          const jz = -rig.pos.z;
          const cos =
            (lx * jx + ly * jyy + lz * jz) / (Math.hypot(lx, ly, lz) * Math.hypot(jx, jyy, jz));
          const angle = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
          expect(angle, `${id} ${mode} ${s.phase} off-axis`).toBeLessThan(rig.fov / 2);
        }
      }
    }
  });
});

describe('WP8 follow & framing', () => {
  it('the follow carry removes the v/k trailing lag of plain damping', () => {
    const k = 3.2;
    const dt = 1 / 60;
    const v = 28;
    const offset = { x: -2.5, y: 4.2, z: 19 };
    let carried = { x: offset.x, y: offset.y, z: offset.z };
    let plain = { ...carried };
    let jx = 0;
    for (let i = 0; i < 600; i++) {
      jx += v * dt;
      const desired = { x: jx + offset.x, y: offset.y, z: offset.z };
      carried = followStep(carried, desired, { x: v * dt, y: 0, z: 0 }, k, dt);
      plain = followStep(plain, desired, null, k, dt);
    }
    expect(Math.abs(carried.x - (jx + offset.x))).toBeLessThan(1e-6);
    // Plain exponential smoothing trails by ≈ v/k (≈ 8.75 m here).
    expect(jx + offset.x - plain.x).toBeGreaterThan(8);
  });

  it('the carry still eases a change of framing instead of cutting', () => {
    const next = followStep(
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      3,
      1 / 60,
    );
    expect(next.x).toBeGreaterThan(0);
    expect(next.x).toBeLessThan(1);
  });

  it('only the tracking rigs ride with the jumper; pans and the overview stay absolute', () => {
    expect(ridesWithJumper('side')).toBe(true);
    expect(ridesWithJumper('chase')).toBe(true);
    expect(ridesWithJumper('cockpit')).toBe(true);
    expect(ridesWithJumper('broadcast')).toBe(true);
    expect(ridesWithJumper('low')).toBe(false);
    expect(ridesWithJumper('overview')).toBe(false);
  });

  it('projection puts the look target at the frame centre', () => {
    const pose = { pos: { x: 0, y: 5, z: 20 }, target: { x: 3, y: 1, z: 0 }, fov: 40 };
    const c = projectToScreen(pose, pose.target, 16 / 9);
    expect(c.x).toBeCloseTo(0.5, 9);
    expect(c.y).toBeCloseTo(0.5, 9);
    expect(c.ahead).toBe(true);
    const above = projectToScreen(pose, { x: 3, y: 3, z: 0 }, 16 / 9);
    expect(above.y).toBeLessThan(0.5);
  });

  it('travel direction follows the track on the surface (sim vx/vy are flight-only)', () => {
    const states = jumpStates('oberstdorf-137');
    const built = buildHill(HILL_CATALOG['oberstdorf-137']!);
    const inrun = states.find((s) => s.phase === 'inrun' && s.trackS > 20)!;
    expect(Math.hypot(inrun.vx, inrun.vy)).toBe(0); // why the helper exists
    const di = travelDir(inrun, built);
    expect(di.x).toBeGreaterThan(0.5);
    expect(di.y).toBeLessThan(-0.3); // down the inrun
    const late = [...states].reverse().find((s) => s.phase === 'outrun')!;
    const dl = travelDir(late, built);
    expect(Math.abs(dl.y)).toBeLessThan(Math.abs(late.vy / Math.hypot(late.vx, late.vy)));
  });

  it('side and chase keep the athlete above the result band and HUD cue line', () => {
    // Result band top ≈ 62 % of a 720 px frame; the cue pill sits at ≈ 85 %.
    for (const id of ['proto-100', 'oberstdorf-137', 'planica-240']) {
      const built = buildHill(HILL_CATALOG[id]!);
      for (const s of jumpStates(id)) {
        if (s.phase === 'inrun' && s.trackS < 5) continue; // parked on the bar
        for (const mode of ['side', 'chase'] as const) {
          const rig = cameraRig(mode, s, built);
          const j = projectToScreen(rig, { x: s.x, y: s.y + 0.9, z: 0 }, 16 / 9);
          const head = projectToScreen(rig, { x: s.x, y: s.y + 1.7, z: 0 }, 16 / 9);
          const feet = projectToScreen(rig, { x: s.x, y: s.y, z: 0 }, 16 / 9);
          const tag = `${id} ${mode} ${s.phase} h=${s.heightAboveSurfaceM.toFixed(1)}`;
          expect(j.ahead, tag).toBe(true);
          expect(j.y, tag).toBeLessThan(0.6);
          // The band shows once the jumper is down: the skis stay above it.
          if (s.phase === 'outrun' || s.phase === 'stopped') expect(feet.y, tag).toBeLessThan(0.6);
          // Clear of the projection chip under the top edge (≈ 13–23 %).
          expect(head.y, tag).toBeGreaterThan(0.25);
          expect(j.x, `${id} ${mode} ${s.phase}`).toBeGreaterThan(0.2);
          expect(j.x, `${id} ${mode} ${s.phase}`).toBeLessThan(0.8);
        }
      }
    }
  });

  it('side follow keeps the hill under a high flyer in frame', () => {
    for (const id of ['oberstdorf-137', 'planica-240']) {
      const built = buildHill(HILL_CATALOG[id]!);
      const xMax = built.poly.xs[built.poly.pointCount - 1]!;
      for (const s of jumpStates(id)) {
        if (s.phase !== 'flight' || s.heightAboveSurfaceM < 3) continue;
        const rig = cameraRig('side', s, built);
        const under = built.poly.atX(Math.min(xMax, s.x));
        const g = projectToScreen(rig, { x: s.x, y: under.y, z: 0 }, 16 / 9);
        expect(g.y, `${id} h=${s.heightAboveSurfaceM.toFixed(1)}`).toBeLessThan(0.85);
      }
    }
  });
});

describe('Phase 8 start bar view', () => {
  it('frames the waiting jumper clear of the menu drawer and the start card, on every hill', () => {
    for (const [id, def] of Object.entries(HILL_CATALOG)) {
      const built = buildHill(def);
      const s = createSimulation({ hill: def, windSeed: 1 }).getState();
      expect(onStartBar(s), id).toBe(true);
      for (const mode of ['side', 'chase', 'broadcast'] as const) {
        const rig = cameraRig(mode, s, built);
        const head = projectToScreen(rig, { x: s.x, y: s.y + 1.2, z: 0 }, 16 / 9);
        const feet = projectToScreen(rig, { x: s.x, y: s.y, z: 0 }, 16 / 9);
        expect(head.ahead, id).toBe(true);
        // Drawer: 14 + 372 px of 1280. Start card: the lower ~30 % at 720 px.
        expect(Math.min(head.x, feet.x), `${id} ${mode} drawer`).toBeGreaterThan(0.36);
        expect(Math.max(head.x, feet.x), `${id} ${mode} right edge`).toBeLessThan(0.75);
        expect(feet.y, `${id} ${mode} card`).toBeLessThan(0.68);
        expect(head.y, `${id} ${mode} top`).toBeGreaterThan(0.12);
      }
    }
  });

  it('leaves the fixed and first-person views alone, and lets go once the run starts', () => {
    const built = buildHill(proto100);
    const s = createSimulation({ hill: proto100, windSeed: 1 }).getState();
    expect(cameraRig('cockpit', s, built).firstPerson).toBe(true);
    const rolling = { ...s, trackS: 1, speed: 3 };
    expect(onStartBar(rolling)).toBe(false);
    expect(cameraRig('side', rolling, built).pos.z).toBeGreaterThan(10);
  });
});

describe('impact without shaking (Phase 9)', () => {
  it('the camera gives way once and comes back: one hump, no oscillation', () => {
    const v = Array.from({ length: 101 }, (_, i) => impactDip(i / 100));
    expect(v[0]).toBe(0);
    expect(v[100]).toBe(0);
    expect(Math.max(...v)).toBeCloseTo(1, 2);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    const peak = v.indexOf(Math.max(...v));
    for (let i = 1; i <= peak; i++) expect(v[i]!).toBeGreaterThanOrEqual(v[i - 1]!);
    for (let i = peak + 1; i <= 100; i++) expect(v[i]!).toBeLessThanOrEqual(v[i - 1]!);
  });
});

describe('opening flight over a real venue', () => {
  it('stays above the ground, moves smoothly and ends behind the start bar', () => {
    for (const id of Object.keys(VENUES)) {
      const def = HILL_CATALOG[id]!;
      const built = buildHill(def);
      const t = terrainFor(built);
      const view = createSimulation({ hill: def, profileId: 'sport', windSeed: 1 }).getState();
      expect(onStartBar(view), id).toBe(true);
      const end = cameraRig('side', view, built);
      let last = introRig(0, view, built, null);
      const reach = Math.hypot(built.bounds.maxX - built.bounds.minX, 200);
      for (let k = 0; k <= 60; k++) {
        const p = introRig(k / 60, view, built, null);
        expect(Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.target.x + p.target.y), id).toBe(
          true,
        );
        expect(p.pos.y - t.height(p.pos.x, p.pos.z), id).toBeGreaterThan(2);
        const step = Math.hypot(p.pos.x - last.pos.x, p.pos.y - last.pos.y, p.pos.z - last.pos.z);
        expect(step, id).toBeLessThan(reach * 0.06);
        last = p;
      }
      expect(last.target.x, id).toBeCloseTo(end.target.x, 6);
      expect(last.pos.z, id).toBeCloseTo(end.pos.z, 6);
    }
  });
});
