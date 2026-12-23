import { describe, expect, it } from 'vitest';
import { buildHill, getHill, proto100 } from '@esj/hills';
import { createSimulation } from './sim.ts';
import { PROFILES } from './tuning.ts';
import type { SimConfig, SimEvent } from './types.ts';

/** Minimal "competent jumper" policy for tests (the full one lives in @esj/headless). */
function jump(
  cfg: SimConfig,
  quality = 1,
): { events: SimEvent[]; distanceM: number; exitSpeed: number } {
  return jumpAt(cfg, (1 - quality) * 8); // worse quality presses late
}

/** Same pilot but pressing at a signed offset from the ideal point (m; +=late). */
function jumpAt(
  cfg: SimConfig,
  pressOffsetM: number,
): { events: SimEvent[]; distanceM: number; exitSpeed: number } {
  const edgeS = buildHill(cfg.hill).poly.marks.tableEdgeS;
  const sim = createSimulation(cfg);
  let pressSent = false;
  let teleSent = false;
  let teleArmed = false;
  let takeoffT = -1;
  let exitSpeed = 0;
  const events: SimEvent[] = [];
  for (let i = 0; i < 240 * 60; i++) {
    const s = sim.getState();
    if (s.phase === 'inrun') {
      sim.pushCommand(sim.tick, { crouch: true });
      if (!pressSent && s.trackS > edgeS - 2.4 + pressOffsetM) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressSent = true;
      }
    } else if (s.phase === 'flight') {
      // Late presses land inside the hold-off window, graded like early ones.
      if (!pressSent && s.takeoffPending && s.trackS > edgeS - 2.4 + pressOffsetM) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressSent = true;
      }
    }
    if (s.phase === 'flight') {
      const a = (s.alphaRad * 180) / Math.PI;
      sim.pushCommand(sim.tick, {
        pitch: Math.max(-1, Math.min(1, (s.styleBandDeg + 3 - a) / 10)),
        vOpen: s.timeS > takeoffT + 0.3 ? 1 : 0,
      });
      if (s.heightAboveSurfaceM > 4) teleArmed = true;
      if (!teleSent && teleArmed && s.heightAboveSurfaceM < 0.6 && s.vy < 0) {
        sim.pushCommand(sim.tick, { telemark: true });
        teleSent = true;
      }
    }
    sim.step(1);
    for (const e of sim.drainEvents()) {
      events.push(e);
      if (e.kind === 'takeoff') {
        takeoffT = e.timeS;
        exitSpeed = sim.getState().speed;
      }
    }
    if (sim.getState().phase === 'stopped') break;
  }
  return { events, distanceM: sim.getState().distanceM, exitSpeed };
}

const baseCfg: SimConfig = {
  hill: proto100,
  profileId: 'realistic',
  windSeed: 1234,
};

/** Drive proto-100 with the test jumper; `earlyTele` presses L during knoll rise. */
function jumpWithTelemark(earlyTele: boolean): SimEvent {
  const sim = createSimulation(baseCfg);
  const edgeS = buildHill(proto100).poly.marks.tableEdgeS;
  let pressSent = false;
  let teleSent = false;
  let teleArmed = false;
  let earlySent = false;
  let landing: SimEvent | undefined;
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
        vOpen: s.timeS > 0 ? 1 : 0,
      });
      if (earlyTele && !earlySent && s.heightAboveSurfaceM > 1.5 && s.vy < 0 && !teleArmed) {
        // A bogus press during knoll rise (pre-arming) must not burn the
        // landing press — latest-press-wins only counts armed presses.
        sim.pushCommand(sim.tick, { telemark: true });
        earlySent = true;
      }
      if (s.heightAboveSurfaceM > 4) teleArmed = true;
      if (!teleSent && teleArmed && s.heightAboveSurfaceM < 0.6 && s.vy < 0) {
        sim.pushCommand(sim.tick, { telemark: true });
        teleSent = true;
      }
    }
    sim.step(1);
    for (const e of sim.drainEvents()) if (e.kind === 'landing') landing = e;
    if (sim.getState().phase === 'stopped') break;
  }
  return landing!;
}

describe('telemark press gating', () => {
  it('a valid near-ground press registers with high quality', () => {
    const e = jumpWithTelemark(false);
    expect(e.kind).toBe('landing');
    if (e.kind === 'landing') expect(e.telemarkQuality).toBeGreaterThan(0.5);
  });

  it('an early press cannot burn the telemark window (latest press wins)', () => {
    const e = jumpWithTelemark(true);
    if (e.kind === 'landing') expect(e.telemarkQuality).toBeGreaterThan(0.5);
  });
});

describe('simulation smoke', () => {
  it('reports the top of the inrun before the first tick, not the table edge', () => {
    const sim = createSimulation({ hill: proto100, windSeed: 1 });
    const a = sim.getState();
    const top = buildHill(proto100).poly.atS(0);
    expect([a.trackS, a.x, a.y]).toEqual([0, top.x, top.y]);
    sim.step(1);
    const b = sim.getState();
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.05);
  });

  it('completes a full jump with all expected events in order', () => {
    const r = jump(baseCfg);
    const kinds = r.events.map((e) => e.kind);
    expect(kinds).toEqual(['takeoff', 'landing', 'finish']);
    expect(r.distanceM).toBeGreaterThan(30);
    expect(r.exitSpeed).toBeGreaterThanOrEqual(23);
    expect(r.exitSpeed).toBeLessThanOrEqual(27);
  });

  it('is deterministic: identical config + policy → identical distance', () => {
    const a = jump(baseCfg);
    const b = jump(baseCfg);
    expect(a.distanceM).toBe(b.distanceM);
    expect(a.events.map((e) => e.kind + e.tick)).toEqual(b.events.map((e) => e.kind + e.tick));
  });

  it('takeoff timing is a skill lever: perfect vs late press changes distance', () => {
    const good = jump(baseCfg, 1);
    const late = jump(baseCfg, 0.8);
    expect(Math.abs(good.distanceM - late.distanceM) / good.distanceM).toBeGreaterThan(0.02);
  });

  it('takeoff window is keyboard-readable: ±50 ms still yields quality ≥ 0.85', () => {
    // proto-100 exit ≈ 25.4 m/s → 50 ms ≈ 1.3 m of press offset.
    for (const offM of [1.3, -1.3]) {
      const tk = jumpAt(baseCfg, offM).events.find((e) => e.kind === 'takeoff');
      expect(tk?.kind === 'takeoff' && tk.quality).toBeGreaterThanOrEqual(0.85);
    }
  });

  it('mistiming degrades gracefully: badly mistimed presses never die', () => {
    const ideal = jump(baseCfg, 1);
    // Early presses stay graded down to the documented impulse floor of 0.4
    // (docs/physics.md "scales 1.0 → 0.4") — no cliff into a 0 m hop-down.
    const early = jumpAt(baseCfg, -6); // ≈ −240 ms
    const tk = early.events.find((e) => e.kind === 'takeoff');
    expect(tk?.kind === 'takeoff' && tk.quality).toBeGreaterThanOrEqual(0.4);
    expect(early.distanceM / ideal.distanceM).toBeGreaterThan(0.5);
    // A press far past the edge is beyond the moment legs can still push off
    // the surface: physically there is no flight, but the jumper hops and
    // lands — never the old silent collapse toward 0 m.
    const late = jumpAt(baseCfg, 6);
    expect(late.distanceM).toBeGreaterThan(5);
    expect(late.distanceM / ideal.distanceM).toBeGreaterThan(0.5);
  });

  it('never produces non-finite state across phases', () => {
    const sim = createSimulation(baseCfg);
    const edgeS = buildHill(baseCfg.hill).poly.marks.tableEdgeS;
    let pressSent = false;
    for (let i = 0; i < 240 * 30; i++) {
      const s = sim.getState();
      if (s.phase === 'inrun') {
        sim.pushCommand(sim.tick, { crouch: true });
        if (!pressSent && s.trackS > edgeS) {
          sim.pushCommand(sim.tick, { takeoff: true });
          pressSent = true;
        }
      }
      if (s.phase === 'flight') sim.pushCommand(sim.tick, { pitch: 1, vOpen: 1 }); // nose-up worst case
      sim.step(1);
      const st = sim.getState();
      expect(Number.isFinite(st.x)).toBe(true);
      expect(Number.isFinite(st.y)).toBe(true);
      expect(Number.isFinite(st.speed)).toBe(true);
      expect(Number.isFinite(st.alphaRad)).toBe(true);
      expect(Number.isFinite(st.wobble)).toBe(true);
      if (st.phase === 'stopped') break;
    }
  });

  it('profiles differ observably (arcade lifts harder)', () => {
    expect(PROFILES.arcade.liftScale).toBeGreaterThan(PROFILES.realistic.liftScale);
    expect(PROFILES.arcade.takeoff.timingTauS).toBeGreaterThan(
      PROFILES.realistic.takeoff.timingTauS,
    );
  });
});

describe('sampleWind (HUD accessor)', () => {
  const cfg: SimConfig = { hill: proto100, windSeed: 3 };

  it('is finite, deterministic and does not perturb the jump', () => {
    const a = createSimulation(cfg);
    const b = createSimulation(cfg);
    for (let i = 0; i < 240 * 10; i++) {
      const wa = a.sampleWind();
      const wb = b.sampleWind();
      expect(Number.isFinite(wa.alongMs) && Number.isFinite(wa.verticalMs)).toBe(true);
      expect(wa.alongMs).toBeCloseTo(wb.alongMs, 12);
      const sa = a.getState();
      const sb = b.getState();
      expect(sa.x).toBe(sb.x); // read-only: sampling changed nothing
      a.step(1);
      b.step(1);
      if (a.getState().phase === 'stopped') break;
    }
  });
});

describe('style corridor (M16)', () => {
  /** Proportional pilot flying a fixed α target or the rising corridor. */
  function flyCorridor(
    cfg: SimConfig,
    mode: 'band' | 'hold',
    holdDeg = 36,
  ): { distanceM: number; bands: number[] } {
    const edgeS = buildHill(cfg.hill).poly.marks.tableEdgeS;
    const sim = createSimulation(cfg);
    let pressSent = false;
    let takeoffT = -1;
    let teleSent = false;
    let teleArmed = false;
    const bands: number[] = [];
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
        bands.push(s.styleBandDeg);
        const target = mode === 'band' ? s.styleBandDeg + 3 : holdDeg;
        sim.pushCommand(sim.tick, {
          pitch: Math.max(-1, Math.min(1, (target - a) / 10)),
          vOpen: s.timeS > takeoffT + 0.3 ? 1 : 0,
        });
        if (s.heightAboveSurfaceM > 4) teleArmed = true;
        if (!teleSent && teleArmed && s.heightAboveSurfaceM < 0.6 && s.vy < 0) {
          sim.pushCommand(sim.tick, { telemark: true });
          teleSent = true;
        }
      }
      sim.step(1);
      for (const e of sim.drainEvents()) if (e.kind === 'takeoff') takeoffT = e.timeS;
      if (sim.getState().phase === 'stopped') break;
    }
    return { distanceM: sim.getState().distanceM, bands };
  }

  it('the comfort band rises through the flight and caps at the landing attitude', () => {
    const { bands } = flyCorridor(baseCfg, 'band');
    const st = PROFILES.realistic.stability;
    expect(bands.length).toBeGreaterThan(100);
    expect(bands[0]).toBeCloseTo(st.bandStartCenterDeg, 1);
    expect(bands[bands.length - 1]!).toBeLessThanOrEqual(st.comfortCenterDeg + 1e-6);
    expect(bands[bands.length - 1]!).toBeGreaterThan(bands[0]!);
    for (let i = 1; i < bands.length; i++) expect(bands[i]).toBeGreaterThanOrEqual(bands[i - 1]!);
  });

  it('riding the rising corridor beats freezing one attitude on big hills', () => {
    const wil: SimConfig = {
      hill: getHill('willingen-147'),
      profileId: 'realistic',
      windSeed: 1234,
    };
    const wilRide = flyCorridor(wil, 'band').distanceM;
    const wilFixed = flyCorridor(wil, 'hold').distanceM;
    expect(wilRide - wilFixed).toBeGreaterThanOrEqual(2.5);
    const kul: SimConfig = {
      hill: getHill('vikersund-240'),
      profileId: 'realistic',
      windSeed: 1234,
    };
    const kulRide = flyCorridor(kul, 'band').distanceM;
    const kulFixed = flyCorridor(kul, 'hold').distanceM;
    expect(kulRide - kulFixed).toBeGreaterThanOrEqual(10);
  });

  it('collapsing below the corridor costs distance (style leaks lift)', () => {
    const ride = flyCorridor(baseCfg, 'band').distanceM;
    const collapsed = flyCorridor(baseCfg, 'hold', 26).distanceM;
    expect(ride - collapsed).toBeGreaterThanOrEqual(3);
  });

  it('arcade keeps the forgiving static band', () => {
    const cfg: SimConfig = { hill: proto100, profileId: 'arcade', windSeed: 1234 };
    const ride = flyCorridor(cfg, 'band');
    const fixed = flyCorridor(cfg, 'hold').distanceM;
    for (const b of ride.bands)
      expect(b).toBeCloseTo(PROFILES.realistic.stability.comfortCenterDeg, 6);
    expect(Math.abs(ride.distanceM - fixed)).toBeLessThanOrEqual(2);
  });
});
