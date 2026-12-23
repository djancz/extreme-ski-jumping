import { describe, expect, it } from 'vitest';
import { buildHill, getHill, proto100 } from '@esj/hills';
import { createSimulation, PROFILES, type SimState } from '@esj/sim';
import { buildAttribution, corridorPaths, predictLandingM, type WindVelocity } from './analysis.ts';

/** Fly proto-100 with the minimal competent policy; capture state at `afterTakeoffS`. */
function flyCapture(afterTakeoffS: number): {
  state: SimState;
  wind: WindVelocity;
  landingM: number;
} {
  const built = buildHill(proto100);
  const edgeS = built.poly.marks.tableEdgeS;
  const sim = createSimulation({ hill: proto100, profileId: 'realistic', windSeed: 1234 });
  let pressSent = false;
  let takeoffT = -1;
  let captured: { state: SimState; wind: WindVelocity } | null = null;
  let landingM = 0;
  for (let i = 0; i < 240 * 60; i++) {
    const s = sim.getState();
    if (s.phase === 'inrun') {
      sim.pushCommand(sim.tick, { crouch: true });
      if (!pressSent && s.trackS > edgeS - 2.4) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressSent = true;
      }
    } else if (s.phase === 'flight') {
      const a = (s.alphaRad * 180) / Math.PI;
      const trim = Math.max(0, s.speed - 25) * 1.2;
      sim.pushCommand(sim.tick, {
        pitch: Math.max(-1, Math.min(1, (26 - trim - a) / 10)),
        vOpen: s.timeS > takeoffT + 0.3 ? 1 : 0,
      });
      if (captured === null && s.timeS > takeoffT + afterTakeoffS) {
        captured = { state: sim.getState(), wind: sim.sampleWind() };
      }
    }
    sim.step(1);
    for (const e of sim.drainEvents()) {
      if (e.kind === 'takeoff') takeoffT = e.timeS;
      if (e.kind === 'landing') landingM = e.distanceM;
    }
  }
  return { ...captured!, landingM };
}

const built = buildHill(proto100);

describe('predictLandingM', () => {
  it('projects the landing within a few meters late in flight', () => {
    const { state, wind, landingM } = flyCapture(2.5);
    const pred = predictLandingM(state, proto100, built, PROFILES.realistic, wind);
    expect(pred).not.toBeNull();
    expect(Math.abs(pred! - landingM)).toBeLessThan(3);
  });

  it('holds within ~8 m even right after the knoll (est., not a promise)', () => {
    const { state, wind, landingM } = flyCapture(1.5);
    const pred = predictLandingM(state, proto100, built, PROFILES.realistic, wind)!;
    expect(pred).toBeGreaterThan(40);
    expect(Math.abs(pred - landingM)).toBeLessThan(8);
  });

  it('responds monotonically to headwind on the same state', () => {
    const { state } = flyCapture(2.0);
    const at = (alongMs: number): number =>
      predictLandingM(state, proto100, built, PROFILES.realistic, {
        alongMs,
        verticalMs: 0,
      })!;
    expect(at(4)).toBeGreaterThan(at(0));
    expect(at(0)).toBeGreaterThan(at(-2));
  });

  it('returns null outside flight', () => {
    const { state } = flyCapture(2.0);
    const grounded = { ...state, phase: 'inrun' as const };
    expect(
      predictLandingM(grounded, proto100, built, PROFILES.realistic, { alongMs: 0, verticalMs: 0 }),
    ).toBeNull();
  });
});

describe('buildAttribution', () => {
  it('timing + control closes exactly to the reference gap', () => {
    const a = buildAttribution(
      { distanceM: 84, outcome: 'landed', telemarkQuality: 0, takeoffQualityPct: 62 },
      91, // ideal control, player timing
      96.4, // full reference
      95.2, // reference in calm air
    );
    expect(a.timingM).toBeCloseTo(5.4, 12);
    expect(a.controlM).toBeCloseTo(7, 12);
    expect(a.closes).toBe(true);
    expect(a.windM).toBeCloseTo(1.2, 12); // wind helped → reference jumps longer
  });

  it('a tailwind day reads as negative windM', () => {
    const a = buildAttribution(
      { distanceM: 90, outcome: 'telemark', telemarkQuality: 0.9, takeoffQualityPct: 100 },
      95,
      96,
      97.5,
    );
    expect(a.windM).toBeLessThan(0);
  });
});

describe('corridor ribbon paths (M17)', () => {
  it('draws forward corridor lines whose ride line reaches the landing zone', () => {
    const { state, wind } = flyCapture(1.0);
    const paths = corridorPaths(state, proto100, built, PROFILES.realistic, wind);
    expect(paths).not.toBeNull();
    const n = Math.min(
      paths!.center.points.length,
      paths!.low.points.length,
      paths!.high.points.length,
    );
    expect(n).toBeGreaterThan(20);
    for (let i = 1; i < paths!.center.points.length; i++)
      expect(paths!.center.points[i]!.x).toBeGreaterThan(paths!.center.points[i - 1]!.x);
    const center = paths!.center.landingM;
    const low = paths!.low.landingM;
    expect(center).not.toBeNull();
    expect(center!).toBeGreaterThan(50);
    expect(center!).toBeLessThan(110);
    // riding the bottom of the corridor (below the rising band) must fall short
    expect(low).not.toBeNull();
    expect(center! - low!).toBeGreaterThan(2);
    // the ribbon widens downstream as the corridor's bite separates the lines
    const mid = n - 5;
    expect(Math.abs(paths!.low.points[mid]!.y - paths!.high.points[mid]!.y)).toBeGreaterThan(1.5);
    // stall-side riding stays within a hair of the ride line (the drag bite
    // caps it) but the low side falls clearly short
    expect(paths!.high.landingM).not.toBeNull();
    expect(paths!.high.landingM!).toBeLessThanOrEqual(center! + 1);
  });
});

describe('projection with balance dynamics (Phase 8)', () => {
  it("knows the hill's own gravity: a Moon Base flight is not projected as an earthly one", () => {
    const def = getHill('moon-60');
    const moon = buildHill(def);
    const sim = createSimulation({
      hill: def,
      profileId: 'sport',
      windSeed: 3,
      assist: 'beginner',
    });
    let pressed = false;
    let mid: { state: SimState; wind: WindVelocity } | null = null;
    let landingM = 0;
    for (let i = 0; i < 240 * 40 && landingM === 0; i++) {
      const s = sim.getState();
      if (s.phase === 'inrun') sim.pushCommand(sim.tick, { crouch: true });
      if (!pressed && s.trackS > moon.poly.marks.tableEdgeS - 2.4) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressed = true;
      }
      if (s.phase === 'flight') {
        sim.pushCommand(sim.tick, { vOpen: 1 });
        if (!mid && s.vOpen === 1 && s.vy < -3) mid = { state: s, wind: sim.sampleWind() };
      }
      sim.step(1);
      for (const e of sim.drainEvents()) if (e.kind === 'landing') landingM = e.distanceM;
    }
    const p = predictLandingM(mid!.state, def, moon, PROFILES.sport, mid!.wind);
    expect(Math.abs(p! - landingM)).toBeLessThan(5);
  });

  it('a settled Sport flight lands near its projection; a tumble has none', () => {
    const edgeS = built.poly.marks.tableEdgeS;
    const sim = createSimulation({ hill: proto100, profileId: 'sport', windSeed: 9 });
    let pressed = false;
    let mid: { state: SimState; wind: WindVelocity } | null = null;
    let landingM = 0;
    for (let i = 0; i < 240 * 40 && landingM === 0; i++) {
      const s = sim.getState();
      if (s.phase === 'inrun') sim.pushCommand(sim.tick, { crouch: true });
      if (!pressed && s.trackS > edgeS - 2.4) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressed = true;
      }
      if (s.phase === 'flight') {
        const p = s.balanceDeg! + 0.3 * s.balanceRateDegS!;
        sim.pushCommand(sim.tick, { pitch: Math.max(-1, Math.min(1, -p / 6)), vOpen: 1 });
        if (!mid && s.vOpen === 1 && s.vy < -8) mid = { state: s, wind: sim.sampleWind() };
      }
      sim.step(1);
      for (const e of sim.drainEvents()) if (e.kind === 'landing') landingM = e.distanceM;
    }
    const p = predictLandingM(mid!.state, proto100, built, PROFILES.sport, mid!.wind);
    expect(Math.abs(p! - landingM)).toBeLessThan(6);
    const lost = { ...mid!.state, tumble: 1 };
    expect(predictLandingM(lost, proto100, built, PROFILES.sport, mid!.wind)).toBeNull();
  });
});
