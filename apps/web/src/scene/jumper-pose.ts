import type { SimState } from '@esj/sim';

/**
 * Articulated jumper pose model (Phase 7 WP4, critical review L3) — pure math,
 * no Three.js (same pattern as camera.ts / environment.ts).
 *
 * The M5 jumper was a 0.62 m box floating 0.95 m above 2.68 m skis with no
 * lower legs; poses snapped between phases. This module describes a human
 * (1.78 m athlete, 2.6 m jumping skis, binding at 57 %) as a small set of
 * pose parameters in the SKI frame and solves the skeleton with fixed segment
 * lengths: legs by two-bone IK from each boot to the hip (knees bend
 * forward), torso/neck/arms by forward kinematics. Poses blend critically
 * damped, so takeoff extension, landing preparation and the telemark lunge
 * read as motion, not as snaps.
 *
 * Ski frame: origin at the boots' sole centre (= the sim's point mass; the
 * sim contract is unchanged), +x along the skis toward the tips, +y up from
 * the ski base, +z to the jumper's left. The renderer rotates the whole frame
 * by the ski line (surface angle on track, `chordRad` in flight).
 */

// ── Body dimensions (m) ─────────────────────────────────────────────────────

export const BODY = {
  /** Ankle joint above the ski base (boot sole + binding + ankle). */
  ankleY: 0.11,
  shank: 0.46,
  thigh: 0.46,
  /** Hip joint → shoulder line. */
  torso: 0.55,
  /** Shoulder line → head centre. */
  neck: 0.25,
  upperArm: 0.3,
  /** Elbow → fist. */
  forearm: 0.34,
  hipHalfWidth: 0.11,
  shoulderHalfWidth: 0.2,
  /** Feet stance half-width (boot centres). */
  footHalfWidth: 0.12,
} as const;

export const SKI = {
  length: 2.6,
  /** Binding: boot centre sits 57 % of the length behind the tip. */
  tipAheadM: 2.6 * 0.57,
  tailBehindM: 2.6 * 0.43,
} as const;

// ── Pose parameters ─────────────────────────────────────────────────────────

/** All angles in radians, all relative to the ski frame (+x forward, +y up). */
export interface PoseParams {
  /** Hip joint position (between the hips) in the ski frame. */
  hipX: number;
  hipY: number;
  /** Torso direction (hip → shoulders) from +x, CCW (π/2 = upright). */
  torso: number;
  /** Neck tilt relative to the torso (positive = head lifted). */
  neck: number;
  /** Upper-arm direction in the sagittal plane from +x (−π/2 = hanging).
   *  Kept in (−3π/2, π/2] so every blend swings through "hanging", never
   *  over the head (swept back = −172°, not +188°). */
  armPitch: number;
  /** Arm abduction out of the sagittal plane (0 = along the body, π/2 = out sideways). */
  armSpread: number;
  /** Elbow flexion (0 = straight). */
  elbow: number;
  /** Telemark split: front foot ahead (+) / rear foot behind (−), m. */
  split: number;
  /** V-style opening 0..1 (ski yaw + inside-edge roll). */
  vOpen: number;
  /** Extra whole-body roll for the crash tumble (rad about the ski axis). */
  roll: number;
}

const D = Math.PI / 180;

/** Per-ski yaw at a full V (≈ 15°, a 30° V between the skis). */
export const V_YAW_RAD = 15 * (Math.PI / 180);

/** Named reference poses (degrees converted once). */
export const POSES = {
  /** Upright ride-out / standing: slight knee bend, arms relaxed. */
  stand: {
    hipX: -0.06,
    hipY: BODY.ankleY + 0.86,
    torso: 82 * D,
    neck: 4 * D,
    armPitch: -100 * D,
    armSpread: 14 * D,
    elbow: 18 * D,
    split: 0,
    vOpen: 0,
    roll: 0,
  },
  /** On the start bar: seated, back near vertical on the sloped track, knees
   *  bent, hands on the bar beside the hips. */
  sit: {
    hipX: -0.42,
    hipY: BODY.ankleY + 0.44,
    torso: 108 * D,
    neck: -6 * D,
    armPitch: -84 * D,
    armSpread: 20 * D,
    elbow: -12 * D,
    split: 0,
    vOpen: 0,
    roll: 0,
  },
  /** Inrun tuck: deep knee bend, chest on the thighs, arms swept back, head up. */
  tuck: {
    hipX: -0.34,
    hipY: BODY.ankleY + 0.4,
    torso: 9 * D,
    neck: 38 * D,
    armPitch: -168 * D,
    armSpread: 7 * D,
    elbow: 8 * D,
    split: 0,
    vOpen: 0,
    roll: 0,
  },
  /** V-style flight: body laid forward over the skis, arms along the sides. */
  flight: {
    hipX: 0.83,
    hipY: BODY.ankleY + 0.3,
    torso: 13 * D,
    neck: 18 * D,
    armPitch: -172 * D,
    armSpread: 13 * D,
    elbow: 4 * D,
    split: 0,
    vOpen: 1,
    roll: 0,
  },
  /** Balance lost: folded and flailing while the body turns over (Phase 8). */
  tumble: {
    hipX: 0.08,
    hipY: BODY.ankleY + 0.52,
    torso: 40 * D,
    neck: 22 * D,
    armPitch: -20 * D,
    armSpread: 62 * D,
    elbow: 45 * D,
    split: 0.22,
    vOpen: 0.7,
    roll: 0,
  },
  /** Landing preparation: body rising out of the flight position, arms opening. */
  prep: {
    hipX: 0.42,
    hipY: BODY.ankleY + 0.7,
    torso: 50 * D,
    neck: 6 * D,
    armPitch: -40 * D,
    armSpread: 55 * D,
    elbow: 12 * D,
    split: 0,
    vOpen: 0.4,
    roll: 0,
  },
  /** Telemark lunge: one foot forward, rear knee low, arms out for balance. */
  telemark: {
    hipX: 0.02,
    hipY: BODY.ankleY + 0.6,
    torso: 72 * D,
    neck: 2 * D,
    armPitch: -18 * D,
    armSpread: 78 * D,
    elbow: 10 * D,
    split: 0.36,
    vOpen: 0,
    roll: 0,
  },
  /** Two-footed landing absorption: knees deep, arms forward-out. */
  absorb: {
    hipX: -0.16,
    hipY: BODY.ankleY + 0.6,
    torso: 52 * D,
    neck: 14 * D,
    armPitch: -35 * D,
    armSpread: 50 * D,
    elbow: 20 * D,
    split: 0,
    vOpen: 0,
    roll: 0,
  },
  /** Fallen: sprawled on the snow. */
  sprawl: {
    hipX: -0.45,
    hipY: BODY.ankleY + 0.18,
    torso: 172 * D,
    neck: -10 * D,
    armPitch: -210 * D,
    armSpread: 70 * D,
    elbow: 30 * D,
    split: -0.2,
    vOpen: 0,
    roll: 0,
  },
} satisfies Record<string, PoseParams>;

export type PoseName = keyof typeof POSES;

const KEYS: (keyof PoseParams)[] = [
  'hipX',
  'hipY',
  'torso',
  'neck',
  'armPitch',
  'armSpread',
  'elbow',
  'split',
  'vOpen',
  'roll',
];

export function lerpPose(a: PoseParams, b: PoseParams, t: number): PoseParams {
  const k = Math.min(1, Math.max(0, t));
  const out = { ...a };
  for (const key of KEYS) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

// ── Phase → target pose ─────────────────────────────────────────────────────

/** Start bar cross-section centre in the seated jumper's ski frame (m): just
 *  under the hips of `POSES.sit`. The hill mesh builds the bar there. */
export const START_BAR = { x: -0.44, y: BODY.ankleY + 0.27, halfM: 0.07 } as const;

/** Metres of track over which the push-off folds the sit into the tuck. */
export const PUSH_OFF_M = 5;
/** What the top of an inrun does to a jumper at rest: about 35° of slope (m/s²). */
const PUSH_OFF_MS2 = 5.3;

/**
 * The jumper sits on the start bar: the run has not begun. Read off the sim
 * state alone, so ghosts, replays and spectated pilots sit down too.
 */
export function onStartBar(view: Pick<SimState, 'phase' | 'speed'>): boolean {
  // At rest on the inrun means the bar, whichever start gate it is at.
  return view.phase === 'inrun' && view.speed < 0.05;
}

/** Out of control in the air. The flag travels in local states and replays; a
 *  spectated pose has only the ski line, which no controlled flight turns this
 *  far. */
export function isTumbling(view: Pick<SimState, 'tumble' | 'chordRad' | 'phase'>): boolean {
  return view.phase === 'flight' && ((view.tumble ?? 0) !== 0 || Math.abs(view.chordRad) > 1.2);
}

export interface PoseContext {
  /** Seconds since the current phase began (renderer-tracked). */
  phaseAgeS: number;
  /** Outcome of the landing this attempt (null before touchdown). */
  outcome: string | null;
}

/**
 * The pose the jumper is moving toward right now. Pure function of the sim
 * view plus the renderer's phase clock — no hidden state.
 */
export function targetPose(view: SimState, ctx: PoseContext): PoseParams {
  switch (view.phase) {
    case 'inrun': {
      if (onStartBar(view)) return { ...POSES.sit };
      // Metres since the bar, read off the speed: runs begin at different gates.
      const ridden = view.speed ** 2 / (2 * PUSH_OFF_MS2);
      if (ridden < PUSH_OFF_M) return lerpPose(POSES.sit, POSES.tuck, smooth(ridden / PUSH_OFF_M));
      // Auto-crouch rides the tuck from the start; a classic-scheme pilot who
      // releases early rises toward the stand (charge decays visibly).
      const tuck = smooth(Math.min(1, ctx.phaseAgeS / 0.6 + view.charge));
      return lerpPose(POSES.stand, POSES.tuck, tuck);
    }
    case 'flight': {
      if (isTumbling(view)) {
        const p = { ...POSES.tumble };
        const flail = Math.sin(view.timeS * 9);
        p.armPitch += flail * 0.7;
        p.armSpread += Math.cos(view.timeS * 7) * 0.35;
        p.split += flail * 0.12;
        return p;
      }
      // Takeoff extension: the first ~0.3 s unfold the tuck into the flight
      // position; V follows the sim's own opening.
      const ext = smooth(ctx.phaseAgeS / 0.32);
      let p = lerpPose(POSES.tuck, POSES.flight, ext);
      p.vOpen = view.vOpen;
      // Trouble reads as a posture, never as a tremble: the
      // arms go out and stay out for as long as the flight is unsettled.
      if (view.balanceDeg === undefined) {
        p.armSpread += view.wobble * 0.3;
      } else {
        // Balancing (Phase 8): the body leans the way it is tipping and the
        // arms come out to catch it — the trouble is readable on the jumper.
        const e = Math.max(-1, Math.min(1, view.balanceDeg / 18));
        const strain = smooth((Math.abs(e) - 0.15) / 0.7);
        p.torso += e * 0.35 * ext;
        p.hipY += strain * 0.12;
        p.armSpread += strain * 0.8;
        p.armPitch += strain * 0.9;
      }
      if (view.telemarkStance) {
        p = lerpPose(p, POSES.telemark, 0.85);
      } else if (view.vy < 0 && ctx.phaseAgeS > 0.6) {
        // Landing preparation: open up over the last ~3 m of gap.
        const prep = smooth(1 - view.heightAboveSurfaceM / 3);
        p = lerpPose(p, POSES.prep, prep);
      }
      return p;
    }
    case 'outrun': {
      if (view.crashed) {
        const p = { ...POSES.sprawl };
        p.roll = Math.min(ctx.phaseAgeS * (2 + view.speed * 0.4), 9 * Math.PI);
        return p;
      }
      // Hold the landing shape, then rise to the ride-out stance.
      const landShape = ctx.outcome === 'telemark' ? POSES.telemark : POSES.absorb;
      return lerpPose(landShape, POSES.stand, smooth((ctx.phaseAgeS - 0.7) / 0.9));
    }
    case 'stopped':
      return view.crashed ? { ...POSES.sprawl, roll: Math.PI / 2 } : { ...POSES.stand };
  }
}

/**
 * Critically-damped-ish exponential blend toward the target (per parameter);
 * rate in 1/s. `rate = Infinity` snaps (restart). Never overshoots.
 */
export function blendPose(cur: PoseParams, target: PoseParams, dtS: number, rate = 14): PoseParams {
  if (!Number.isFinite(rate)) return { ...target };
  const k = 1 - Math.exp(-rate * Math.max(0, dtS));
  return lerpPose(cur, target, k);
}

/**
 * How fast the body follows its target pose (1/s). A settled flight follows
 * softly, so key taps read as leaning rather than twitching; the takeoff, a
 * tumble and the landing preparation stay quick.
 */
export function poseRate(
  view: Pick<SimState, 'phase' | 'tumble' | 'chordRad' | 'telemarkStance' | 'heightAboveSurfaceM'>,
  phaseAgeS: number,
): number {
  const calm =
    view.phase === 'flight' &&
    phaseAgeS > 0.5 &&
    !isTumbling(view) &&
    !view.telemarkStance &&
    view.heightAboveSurfaceM > 3;
  return calm ? 6 : 14;
}

// ── Skeleton solve ──────────────────────────────────────────────────────────

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export interface SkiPose {
  /** Boot centre along the ski frame x (telemark split moves it). */
  x: number;
  z: number;
  /** Yaw (tips out, rad) and roll (onto the inside edge, rad). */
  yaw: number;
  roll: number;
}

export interface Rig {
  ankleL: V3;
  ankleR: V3;
  kneeL: V3;
  kneeR: V3;
  hipL: V3;
  hipR: V3;
  hip: V3;
  shoulderL: V3;
  shoulderR: V3;
  neckBase: V3;
  head: V3;
  elbowL: V3;
  elbowR: V3;
  handL: V3;
  handR: V3;
  skiL: SkiPose;
  skiR: SkiPose;
  roll: number;
}

const v3 = (x: number, y: number, z: number): V3 => ({ x, y, z });

/**
 * Two-bone IK from the ankle to the hip with the knee bending FORWARD (+x
 * pole). 3-D, because the boots sit slightly wider than the hip joints.
 * Distance clamps keep it solvable for any pose input (the leg straightens
 * instead of stretching).
 */
function solveKnee(ankle: V3, hip: V3): V3 {
  const a = BODY.shank;
  const b = BODY.thigh;
  const dx = hip.x - ankle.x;
  const dy = hip.y - ankle.y;
  const dz = hip.z - ankle.z;
  const len = Math.hypot(dx, dy, dz) || 1e-9;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  const d = Math.min(a + b - 1e-6, Math.max(Math.abs(a - b) + 0.05, len));
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  // Pole: +x (toes) made perpendicular to the leg axis.
  let px = 1 - ux * ux;
  let py = -ux * uy;
  let pz = -ux * uz;
  const pl = Math.hypot(px, py, pz);
  if (pl < 1e-6) {
    px = -uy;
    py = ux;
    pz = 0;
  } else {
    px /= pl;
    py /= pl;
    pz /= pl;
  }
  return v3(
    ankle.x + a * (ux * cosA + px * sinA),
    ankle.y + a * (uy * cosA + py * sinA),
    ankle.z + a * (uz * cosA + pz * sinA),
  );
}

export function solveRig(p: PoseParams): Rig {
  // V-style: the legs follow the skis — feet spread so the ski TAILS meet
  // behind the jumper (the V's vertex), instead of the tails crossing.
  const yaw = p.vOpen * V_YAW_RAD;
  const fw = Math.max(BODY.footHalfWidth, SKI.tailBehindM * Math.sin(yaw) - 0.01);
  // Telemark: left foot leads (convention), right foot trails.
  const skiL: SkiPose = { x: p.split, z: fw, yaw, roll: -p.vOpen * 0.3 };
  const skiR: SkiPose = { x: -p.split, z: -fw, yaw: -yaw, roll: p.vOpen * 0.3 };
  // Boots stay on the skis: as the V opens the feet keep their stance.
  const ankleL = v3(skiL.x, BODY.ankleY, skiL.z);
  const ankleR = v3(skiR.x, BODY.ankleY, skiR.z);
  const hip = v3(p.hipX, p.hipY, 0);
  const hipL = v3(hip.x, hip.y, BODY.hipHalfWidth);
  const hipR = v3(hip.x, hip.y, -BODY.hipHalfWidth);
  const kneeL = solveKnee(ankleL, hipL);
  const kneeR = solveKnee(ankleR, hipR);

  const tdx = Math.cos(p.torso);
  const tdy = Math.sin(p.torso);
  const neckBase = v3(hip.x + tdx * BODY.torso, hip.y + tdy * BODY.torso, 0);
  const shoulderL = v3(neckBase.x, neckBase.y, BODY.shoulderHalfWidth);
  const shoulderR = v3(neckBase.x, neckBase.y, -BODY.shoulderHalfWidth);
  const na = p.torso + p.neck;
  const head = v3(neckBase.x + Math.cos(na) * BODY.neck, neckBase.y + Math.sin(na) * BODY.neck, 0);

  const arm = (sh: V3, side: 1 | -1): { elbow: V3; hand: V3 } => {
    const cs = Math.cos(p.armSpread);
    const ux = Math.cos(p.armPitch) * cs;
    const uy = Math.sin(p.armPitch) * cs;
    const uz = side * Math.sin(p.armSpread);
    const elbow = v3(
      sh.x + ux * BODY.upperArm,
      sh.y + uy * BODY.upperArm,
      sh.z + uz * BODY.upperArm,
    );
    // Forearm: flex the elbow forward/up in the arm's sagittal sense.
    const fa = p.armPitch + p.elbow;
    const fx = Math.cos(fa) * cs;
    const fy = Math.sin(fa) * cs;
    const hand = v3(
      elbow.x + fx * BODY.forearm,
      elbow.y + fy * BODY.forearm,
      elbow.z + uz * BODY.forearm,
    );
    return { elbow, hand };
  };
  const aL = arm(shoulderL, 1);
  const aR = arm(shoulderR, -1);

  return {
    ankleL,
    ankleR,
    kneeL,
    kneeR,
    hipL,
    hipR,
    hip,
    shoulderL,
    shoulderR,
    neckBase,
    head,
    elbowL: aL.elbow,
    elbowR: aR.elbow,
    handL: aL.hand,
    handR: aR.hand,
    skiL,
    skiR,
    roll: p.roll,
  };
}

export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
