import { describe, expect, it } from 'vitest';
import type { SimState } from '@esj/sim';
import {
  blendPose,
  BODY,
  dist,
  isTumbling,
  onStartBar,
  poseRate,
  POSES,
  PUSH_OFF_M,
  SKI,
  solveRig,
  START_BAR,
  targetPose,
  type PoseParams,
  type Rig,
  type V3,
} from './jumper-pose.ts';

function state(patch: Partial<SimState>): SimState {
  return {
    tick: 0,
    timeS: 0,
    phase: 'inrun',
    x: 0,
    y: 0,
    speed: 20,
    vx: 20,
    vy: -5,
    alphaRad: 0.5,
    styleBandDeg: 30,
    chordRad: -0.3,
    vOpen: 0,
    wobble: 0,
    charge: 0,
    trackS: 0,
    takeoffPending: false,
    heightAboveSurfaceM: 0,
    telemarkStance: false,
    crashed: false,
    distanceM: 0,
    ...patch,
  };
}

/** Representative sweep over every phase and the inputs that shape poses. */
function sweep(): { name: string; view: SimState; age: number; outcome: string | null }[] {
  const out: { name: string; view: SimState; age: number; outcome: string | null }[] = [];
  for (const charge of [0, 0.4, 1])
    for (const age of [0, 0.3, 2])
      out.push({ name: `inrun c${charge} a${age}`, view: state({ charge }), age, outcome: null });
  for (const age of [0, 0.1, 0.32, 1, 3])
    for (const gap of [0.2, 1.5, 6])
      for (const v of [0, 0.5, 1])
        for (const tele of [false, true])
          for (const wobble of [0, 0.9])
            out.push({
              name: `flight a${age} g${gap} v${v} t${tele} w${wobble}`,
              view: state({
                phase: 'flight',
                heightAboveSurfaceM: gap,
                vOpen: v,
                telemarkStance: tele,
                wobble,
              }),
              age,
              outcome: null,
            });
  for (const outcome of ['telemark', 'landed'])
    for (const age of [0, 0.8, 3])
      out.push({
        name: `outrun ${outcome} a${age}`,
        view: state({ phase: 'outrun' }),
        age,
        outcome,
      });
  for (const age of [0, 1, 4])
    out.push({
      name: `crash a${age}`,
      view: state({ phase: 'outrun', crashed: true }),
      age,
      outcome: 'fall',
    });
  out.push({ name: 'stopped', view: state({ phase: 'stopped' }), age: 5, outcome: 'landed' });
  out.push({
    name: 'stopped crash',
    view: state({ phase: 'stopped', crashed: true }),
    age: 5,
    outcome: 'fall',
  });
  return out;
}

const points = (r: Rig): V3[] => [
  r.ankleL,
  r.ankleR,
  r.kneeL,
  r.kneeR,
  r.hipL,
  r.hipR,
  r.hip,
  r.shoulderL,
  r.shoulderR,
  r.neckBase,
  r.head,
  r.elbowL,
  r.elbowR,
  r.handL,
  r.handR,
];

describe('articulated jumper pose (Phase 7 WP4)', () => {
  it('every phase solves to finite joints with constant segment lengths', () => {
    for (const c of sweep()) {
      const r = solveRig(targetPose(c.view, { phaseAgeS: c.age, outcome: c.outcome }));
      for (const p of points(r)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), c.name).toBe(
          true,
        );
      }
      for (const [a, k, h] of [
        [r.ankleL, r.kneeL, r.hipL],
        [r.ankleR, r.kneeR, r.hipR],
      ] as const) {
        expect(dist(a, k), `${c.name} shank`).toBeCloseTo(BODY.shank, 6);
        expect(dist(k, h), `${c.name} thigh`).toBeCloseTo(BODY.thigh, 6);
      }
      expect(dist(r.hip, r.neckBase), `${c.name} torso`).toBeCloseTo(BODY.torso, 9);
      expect(dist(r.neckBase, r.head), `${c.name} neck`).toBeCloseTo(BODY.neck, 9);
      expect(dist(r.shoulderL, r.elbowL), `${c.name} upper arm`).toBeCloseTo(BODY.upperArm, 9);
      expect(dist(r.elbowR, r.handR), `${c.name} forearm`).toBeCloseTo(BODY.forearm, 9);
    }
  });

  it('boots stay on the bindings and knees bend forward', () => {
    for (const name of Object.keys(POSES) as (keyof typeof POSES)[]) {
      const r = solveRig(POSES[name]);
      expect(r.ankleL.x).toBeCloseTo(r.skiL.x, 12);
      expect(r.ankleR.x).toBeCloseTo(r.skiR.x, 12);
      expect(r.ankleL.y).toBeCloseTo(BODY.ankleY, 12);
      // Knee on the toe side of the ankle→hip line: (H−A)×(K−A) points −z.
      const cross =
        (r.hipL.x - r.ankleL.x) * (r.kneeL.y - r.ankleL.y) -
        (r.hipL.y - r.ankleL.y) * (r.kneeL.x - r.ankleL.x);
      expect(cross, name).toBeLessThanOrEqual(1e-9);
    }
  });

  it('stands tall on the track, tucks low in the inrun, lies forward in flight', () => {
    const stand = solveRig(POSES.stand);
    const tuck = solveRig(POSES.tuck);
    const fly = solveRig(POSES.flight);
    expect(stand.head.y).toBeGreaterThan(1.55); // a 1.78 m athlete standing, knees soft
    expect(tuck.head.y).toBeLessThan(1.05);
    expect(tuck.head.y).toBeGreaterThan(tuck.hip.y); // head up, looking down the track
    // Flight: the body lies over the skis — shoulders far ahead, low above them.
    expect(fly.neckBase.x).toBeGreaterThan(1.2);
    const bodyAngle = Math.atan2(fly.neckBase.y - BODY.ankleY, fly.neckBase.x);
    expect(bodyAngle * (180 / Math.PI)).toBeGreaterThan(8);
    expect(bodyAngle * (180 / Math.PI)).toBeLessThan(25);
    // Arms swept back along the body: hands behind the shoulders.
    expect(fly.handL.x).toBeLessThan(fly.shoulderL.x);
  });

  it('telemark splits the feet and spreads the arms; V is symmetric', () => {
    const t = solveRig(POSES.telemark);
    expect(t.skiL.x - t.skiR.x).toBeGreaterThan(0.5);
    expect(t.handL.z).toBeGreaterThan(t.shoulderL.z + 0.3);
    expect(t.handR.z).toBeLessThan(t.shoulderR.z - 0.3);
    // Rear knee lower than the front knee — the lunge.
    expect(t.kneeR.y).toBeLessThan(t.kneeL.y);
    const v = solveRig(POSES.flight);
    expect(v.skiL.yaw).toBeCloseTo(-v.skiR.yaw, 12);
    expect(v.skiL.yaw).toBeGreaterThan(0.2);
    expect(v.skiL.roll).toBeCloseTo(-v.skiR.roll, 12);
    // The V's vertex is at the tails: tails meet, they never cross.
    const tailZ = (ski: { z: number; yaw: number }): number =>
      ski.z - Math.sign(ski.z) * SKI.tailBehindM * Math.sin(Math.abs(ski.yaw));
    expect(tailZ(v.skiL)).toBeGreaterThan(-0.02);
    expect(tailZ(v.skiL)).toBeLessThan(0.05);
    expect(tailZ(v.skiR)).toBeLessThan(0.02);
  });

  it('takeoff extension unfolds from tuck to flight over ~0.3 s', () => {
    const f = (age: number): PoseParams =>
      targetPose(state({ phase: 'flight', vOpen: 1, heightAboveSurfaceM: 5, vy: 2 }), {
        phaseAgeS: age,
        outcome: null,
      });
    expect(f(0).hipX).toBeCloseTo(POSES.tuck.hipX, 9);
    expect(f(0.4).hipX).toBeCloseTo(POSES.flight.hipX, 9);
    expect(f(0.16).hipX).toBeGreaterThan(POSES.tuck.hipX);
    expect(f(0.16).hipX).toBeLessThan(POSES.flight.hipX);
  });

  it('landing preparation opens up as the gap closes', () => {
    const at = (gap: number): PoseParams =>
      targetPose(state({ phase: 'flight', vOpen: 1, heightAboveSurfaceM: gap, vy: -3 }), {
        phaseAgeS: 2,
        outcome: null,
      });
    expect(at(5).torso).toBeCloseTo(POSES.flight.torso, 9);
    expect(at(1).torso).toBeGreaterThan(at(2).torso);
    expect(at(0.1).torso).toBeGreaterThan(POSES.flight.torso + 0.4);
  });

  it('blend converges without overshoot and snaps on demand', () => {
    let p: PoseParams = { ...POSES.tuck };
    const target = POSES.flight;
    let prevGap = Math.abs(p.hipX - target.hipX);
    for (let i = 0; i < 120; i++) {
      p = blendPose(p, target, 1 / 60);
      const gap = Math.abs(p.hipX - target.hipX);
      expect(gap).toBeLessThanOrEqual(prevGap + 1e-12);
      expect(Math.sign(target.hipX - p.hipX)).not.toBe(-Math.sign(target.hipX - POSES.tuck.hipX));
      prevGap = gap;
    }
    expect(prevGap).toBeLessThan(1e-3);
    expect(blendPose(POSES.tuck, target, 0.016, Infinity)).toEqual(target);
    expect(blendPose(POSES.tuck, target, 0)).toEqual(POSES.tuck);
  });
});

describe('arm blends never swing over the head', () => {
  it('every pose-to-pose blend keeps the hands below the shoulders', () => {
    const names = Object.keys(POSES) as (keyof typeof POSES)[];
    for (const a of names) {
      for (const b of names) {
        if (a === 'sprawl' || b === 'sprawl') continue; // the fall tumbles freely
        for (let t = 0; t <= 1; t += 0.1) {
          const p = { ...POSES[a] };
          const q = POSES[b];
          const k = t;
          p.armPitch = POSES[a].armPitch + (q.armPitch - POSES[a].armPitch) * k;
          const up = Math.sin(p.armPitch) * Math.cos(p.armSpread);
          expect(up, `${a}→${b} @${t.toFixed(1)}`).toBeLessThan(0.75);
        }
      }
    }
  });
});

describe('start bar (Phase 8)', () => {
  const ctx = { phaseAgeS: 9, outcome: null };

  it('sits on the bar while parked: hips just above it, knees bent, hands beside the hips', () => {
    const parked = state({ trackS: 0, speed: 0, charge: 0 });
    expect(onStartBar(parked)).toBe(true);
    const r = solveRig(targetPose(parked, ctx));
    expect(Math.abs(r.hip.x - START_BAR.x)).toBeLessThan(0.1);
    const seatGap = r.hip.y - (START_BAR.y + START_BAR.halfM);
    expect(seatGap).toBeGreaterThan(0.05); // half a pelvis
    expect(seatGap).toBeLessThan(0.16);
    expect(r.kneeL.x).toBeGreaterThan(r.hip.x + 0.2);
    expect(r.handL.y).toBeLessThan(r.shoulderL.y - 0.4);
  });

  it('folds from the sit into the tuck over the first metres, without a jump', () => {
    // Metres since the bar, as the speed tells them; the start gate does not matter.
    const at = (m: number) =>
      targetPose(state({ trackS: 40 + m, speed: Math.sqrt(2 * 5.3 * m), charge: 0 }), ctx);
    expect(at(0.03).hipY).toBeCloseTo(POSES.sit.hipY, 2);
    expect(at(PUSH_OFF_M - 0.01).torso).toBeCloseTo(POSES.tuck.torso, 1);
    for (let s = 0.1; s < PUSH_OFF_M; s += 0.1)
      expect(at(s).torso).toBeLessThanOrEqual(at(s - 0.05).torso + 1e-9);
  });
});

describe('balance on the body (Phase 8)', () => {
  const ctx = { phaseAgeS: 2, outcome: null };
  const fly = (balanceDeg: number, tumble = 0) =>
    targetPose(
      state({ phase: 'flight', balanceDeg, tumble, vy: -5, heightAboveSurfaceM: 9, timeS: 0 }),
      ctx,
    );

  it('leans the way it tips and spreads the arms only when in trouble', () => {
    expect(fly(10).torso).toBeGreaterThan(fly(0).torso);
    expect(fly(-10).torso).toBeLessThan(fly(0).torso);
    expect(fly(2).armSpread).toBeCloseTo(fly(0).armSpread, 2);
    expect(fly(14).armSpread).toBeGreaterThan(fly(0).armSpread + 0.4);
    expect(fly(-14).armSpread).toBeGreaterThan(fly(0).armSpread + 0.4);
  });

  it('trouble is a posture, not a tremble: the same flight state always looks the same', () => {
    for (const balanceDeg of [0, 6, 14, -14, undefined]) {
      const at = (timeS: number) =>
        targetPose(
          state({
            phase: 'flight',
            wobble: 0.8,
            vy: -5,
            heightAboveSurfaceM: 9,
            timeS,
            ...(balanceDeg === undefined ? {} : { balanceDeg, tumble: 0 }),
          }),
          { phaseAgeS: 2 + timeS, outcome: null },
        );
      for (const t of [0.05, 0.11, 0.23, 0.4]) expect(at(t)).toEqual(at(0));
    }
  });

  it('follows softly in settled flight, quickly at takeoff, landing and in a tumble', () => {
    const v = { phase: 'flight', heightAboveSurfaceM: 9, tumble: 0 } as const;
    const calm = poseRate(state(v), 2);
    expect(poseRate(state(v), 0.2)).toBeGreaterThan(calm);
    expect(poseRate(state({ ...v, heightAboveSurfaceM: 2 }), 2)).toBeGreaterThan(calm);
    expect(poseRate(state({ ...v, tumble: 1 }), 2)).toBeGreaterThan(calm);
    expect(poseRate(state({ phase: 'outrun' }), 2)).toBeGreaterThan(calm);
  });

  it('a tumble takes over the pose, also for spectators who only see the ski line', () => {
    expect(fly(40, 1).hipY).toBeCloseTo(POSES.tumble.hipY, 6);
    expect(isTumbling(state({ phase: 'flight', chordRad: 2.5 }))).toBe(true);
    expect(isTumbling(state({ phase: 'flight', chordRad: -0.7 }))).toBe(false);
    expect(isTumbling(state({ phase: 'outrun', tumble: 1 }))).toBe(false);
  });
});
