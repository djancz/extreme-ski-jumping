import { describe, expect, it } from 'vitest';
import { buildHill, proto100 } from '@esj/hills';
import { createSimulation, type SimState } from '@esj/sim';
import {
  AIM_HALF_SPAN_DEG,
  alphaAimFromPointer,
  dragPitchCmd,
  FLIGHT_MODE_LABELS,
  FLIGHT_MODES,
  flightModeHint,
  followPitchCmd,
  FollowLoop,
  isFlightControlMode,
  pointerForAim,
  PointerVelocityEstimator,
} from './flight-control.ts';

describe('flight control names and explanations', () => {
  it('gives every mode its own name and one short explanation', () => {
    const labels = FLIGHT_MODES.map((m) => FLIGHT_MODE_LABELS[m]);
    const hints = FLIGHT_MODES.map((m) => flightModeHint(m, '↑', '↓'));
    expect(new Set(labels).size).toBe(FLIGHT_MODES.length);
    expect(new Set(hints).size).toBe(FLIGHT_MODES.length);
    for (const h of hints) expect(h.length).toBeLessThanOrEqual(140);
  });

  it('names the live keys in the keyboard modes and none in the mouse modes', () => {
    for (const m of ['hold', 'keyboard'] as const) {
      expect(flightModeHint(m, 'I', 'K')).toMatch(/\bI\b.*\bK\b/);
      expect(FLIGHT_MODE_LABELS[m]).toMatch(/^Keys/);
    }
    for (const m of ['follow', 'drag'] as const) {
      expect(flightModeHint(m, '<up>', '<down>')).not.toMatch(/<up>|<down>/);
      expect(FLIGHT_MODE_LABELS[m]).toMatch(/^Mouse/);
    }
  });
});

describe('pointer aim mapping (M18)', () => {
  it('screen centre means ride the ribbon line; offsets aim ±half span around it', () => {
    expect(alphaAimFromPointer(0.5, 30)).toBeCloseTo(30, 6);
    expect(alphaAimFromPointer(0, 30)).toBeCloseTo(30 + AIM_HALF_SPAN_DEG, 6);
    expect(alphaAimFromPointer(1, 30)).toBeCloseTo(30 - AIM_HALF_SPAN_DEG, 6);
    // off-screen clamps, never leaves the aim authority
    expect(alphaAimFromPointer(-2, 30)).toBe(30 + AIM_HALF_SPAN_DEG);
    expect(alphaAimFromPointer(5, 30)).toBe(30 - AIM_HALF_SPAN_DEG);
    // monotone: higher pointer (smaller ny) means higher attitude
    expect(alphaAimFromPointer(0.2, 30)).toBeGreaterThan(alphaAimFromPointer(0.8, 30));
  });

  it('pointerForAim inverts the mapping', () => {
    for (const ny of [0, 0.13, 0.5, 0.87, 1])
      expect(pointerForAim(alphaAimFromPointer(ny, 28), 28)).toBeCloseTo(ny, 9);
  });
});

describe('follow law (M18)', () => {
  it('commands the rate that closes the error, signed and authority-capped', () => {
    // 6° error over the 0.25 s lead = 24°/s demand at 45°/s authority
    expect(followPitchCmd(36, 30)).toBeCloseTo(24 / 45, 6);
    expect(followPitchCmd(30, 36)).toBeCloseTo(-24 / 45, 6);
    expect(followPitchCmd(33, 33)).toBe(0);
    expect(followPitchCmd(54, 10)).toBe(1); // rate demand clamps, authority caps
    expect(followPitchCmd(10, 54)).toBe(-1);
    // own-rate cancellation and target feed-forward
    expect(followPitchCmd(36, 30, 0, 24)).toBeCloseTo(0, 6); // already moving right
    expect(followPitchCmd(36, 30, 24, 0)).toBeCloseTo(1, 6); // 48°/s demand caps
  });

  it('FollowLoop cancels steady motion and reset clears its state', () => {
    const loop = new FollowLoop();
    // gliding at constant 10°/s toward a target moving with it → near neutral
    let cmd = 0;
    for (let i = 0; i < 30; i++) cmd = loop.update(30 + i * (10 / 60), 29 + i * (10 / 60), 1 / 60);
    expect(Math.abs(cmd)).toBeLessThan(0.6);
    loop.reset();
    // after reset a fresh large error commands full authority again
    expect(loop.update(40, 20, 1 / 60)).toBe(1);
  });

  it('integral trims steady-state error but anti-windup ignores big excursions', () => {
    const loop = new FollowLoop();
    // steady 1.5° error (inside the 2° band): demand grows over time
    let a = 0;
    for (let i = 0; i < 60; i++) a = loop.update(31.5, 30, 1 / 60);
    expect(a).toBeGreaterThan(1 / 45); // beyond the pure-P-at-first-sample share
    const fresh = new FollowLoop();
    let cmd = 0;
    for (let i = 0; i < 60; i++) cmd = fresh.update(40, 30, 1 / 60); // 10° error: never integrated
    expect(cmd).toBeCloseTo(40 / 45, 6); // pure-P demand, zero integral contribution
    // ...and the wound-free state recovers immediately once the error closes
    expect(fresh.update(30.5, 30, 1 / 60)).toBeLessThan(0.5);
  });
});

describe('closed-loop responsiveness gate (M18)', () => {
  /** Fly proto-100 with a 60 Hz pilot reacting to α seen 150 ms ago. */
  function delayedPilotJump(stepDeg: number) {
    const built = buildHill(proto100);
    const edgeS = built.poly.marks.tableEdgeS;
    const sim = createSimulation({ hill: proto100, profileId: 'realistic', windSeed: 1234 });
    const hist: { tS: number; alphaDeg: number }[] = [];
    const loop = new FollowLoop();
    let pressSent = false;
    let takeoffT = -1;
    let pilotAcc = 0;
    let landingM = -1;
    let outcome = '?';
    let tStep = -1;
    let lagSum = 0;
    let lagN = 0;
    let lagMax = 0;
    const aimDeg = 3; // pointer held 3° above the racing line
    for (let i = 0; i < 240 * 60; i++) {
      const s = sim.getState();
      if (s.phase === 'inrun') {
        sim.pushCommand(sim.tick, { crouch: true });
        if (!pressSent && s.trackS > edgeS - 2.4) {
          sim.pushCommand(sim.tick, { takeoff: true });
          pressSent = true;
        }
      } else if (s.phase === 'flight') {
        const age = s.timeS - takeoffT;
        const alphaDeg = (s.alphaRad * 180) / Math.PI;
        hist.push({ tS: s.timeS, alphaDeg });
        if (hist.length > 900) hist.shift();
        if (tStep < 0 && age > 1.2) tStep = s.timeS;
        const since = tStep >= 0 ? s.timeS - tStep : -1;
        const extra = since >= 0 ? stepDeg * Math.min(1, since / 1.0) : 0;
        pilotAcc += 1 / 240;
        if (pilotAcc >= 1 / 60) {
          const seen = hist.find((h) => h.tS >= s.timeS - 0.15) ?? hist[hist.length - 1]!;
          const target = s.styleBandDeg + aimDeg + extra;
          sim.pushCommand(sim.tick, {
            pitch: loop.update(target, seen.alphaDeg, pilotAcc),
            vOpen: age > 0.5 ? 1 : 0,
          });
          pilotAcc = 0;
        }
        if (s.heightAboveSurfaceM < 1.6 && s.vy < -2) sim.pushCommand(sim.tick, { telemark: true });
        if (age > 0.8 && !(since >= 0 && since < 1.5)) {
          // reference includes the pilot's own (persistent) aim offset
          const lag = alphaDeg - (s.styleBandDeg + aimDeg + extra);
          lagSum += lag;
          lagN++;
          lagMax = Math.max(lagMax, Math.abs(lag));
        }
      }
      sim.step(1);
      for (const e of sim.drainEvents()) {
        if (e.kind === 'takeoff') takeoffT = e.timeS;
        if (e.kind === 'landing') {
          landingM = e.distanceM;
          outcome = String((e as { outcome?: string }).outcome ?? '?');
        }
      }
      if (sim.getState().phase === 'stopped') break;
    }
    return {
      landingM,
      outcome,
      lagMean: lagN ? lagSum / lagN : Number.NaN,
      lagMax,
      finalState: sim.getState() as SimState,
    };
  }

  const goodOutcomes = ['telemark', 'landed'];
  it('a reaction-delayed pilot rides the corridor and lands (no pilot-induced oscillation)', () => {
    const r = delayedPilotJump(0);
    expect(goodOutcomes, 'delayed pilot crashed — law oscillates with human delay').toContain(
      r.outcome,
    );
    expect(r.landingM).toBeGreaterThan(80);
    expect(Math.abs(r.lagMean)).toBeLessThanOrEqual(2.5);
    expect(r.lagMax).toBeLessThanOrEqual(5);
  });

  it('a realistic 3° steering move is followed without riding out of the corridor', () => {
    const r = delayedPilotJump(3);
    expect(goodOutcomes).toContain(r.outcome);
    expect(r.landingM).toBeGreaterThan(80);
    expect(r.lagMax).toBeLessThanOrEqual(5);
  });
});

describe('drag law', () => {
  it('scales pointer speed and caps at full authority', () => {
    expect(dragPitchCmd(275)).toBeCloseTo(0.5, 6);
    expect(dragPitchCmd(-275)).toBeCloseTo(-0.5, 6);
    expect(dragPitchCmd(5000)).toBe(1);
    expect(dragPitchCmd(-5000)).toBe(-1);
    expect(dragPitchCmd(0)).toBe(0);
  });

  it('velocity estimator smooths moves and decays a still pointer to neutral', () => {
    const est = new PointerVelocityEstimator();
    // 40 px moves every 20 ms ≈ 2000 px/s sustained
    for (let i = 1; i <= 10; i++) est.addMove(40, i * 20);
    expect(est.velocityUpPxS).toBeGreaterThan(1500);
    expect(dragPitchCmd(est.velocityUpPxS)).toBe(1); // fast flick = full authority
    // a still pointer must not keep commanding: fast decay toward neutral
    for (let i = 0; i < 60; i++) est.tick(1 / 60);
    expect(dragPitchCmd(est.velocityUpPxS)).toBeLessThan(0.01);
  });

  it('recognizes valid modes only', () => {
    expect(isFlightControlMode('follow')).toBe(true);
    expect(isFlightControlMode('drag')).toBe(true);
    expect(isFlightControlMode('keyboard')).toBe(true);
    expect(isFlightControlMode('joystick')).toBe(false);
    expect(isFlightControlMode(null)).toBe(false);
  });
});
