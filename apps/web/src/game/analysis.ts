import { airDensity, clamp, DEG_TO_RAD, GRAVITY } from '@esj/shared';
import type { BuiltHill, HillDefinition } from '@esj/hills';
import { aeroAreas, type LandingOutcome, type SimState, type TuningProfile } from '@esj/sim';

/**
 * Pure helpers powering the causal-feedback HUD (Phase 1R): a live landing
 * projection and the post-jump meter attribution card. No UI, no clocks —
 * everything derives from simulation states and headless counterfactual runs.
 */

/** Air-velocity world vector: alongMs > 0 (headwind) blows air toward −x. */
export interface WindVelocity {
  alongMs: number;
  verticalMs: number;
}

/**
 * Where the hill will be hit if the jumper holds the current style (ski line,
 * V-open, wobble amplitude frozen, current wind constant). Forward integration
 * with the sim's own aero tables — an honest short-horizon projection
 * recomputed every frame ("est."), not a trajectory promise.
 */
export function predictLandingM(
  view: SimState,
  hill: HillDefinition,
  built: BuiltHill,
  profile: TuningProfile,
  wind: WindVelocity,
): number | null {
  if (view.phase !== 'flight') return null;
  const env = hill.environment;
  const rho = airDensity(env.altitudeM, env.temperatureC) * profile.airDensityScale;
  const g = GRAVITY * profile.gravityScale;
  const mass = 73; // sim default
  const windX = -wind.alongMs;
  const windY = wind.verticalMs;
  const chord = view.chordRad;
  // Corridor efficiency terms must mirror the sim's flight integration
  // exactly, or the projection lies about what the current style will do.
  const st = profile.stability;
  const bandEdgeX = built.poly.atS(built.poly.marks.tableEdgeS).x;
  const bandFullX = built.poly.atS(built.poly.marks.hsPointS).x;
  let x = view.x;
  let y = view.y;
  let vx = view.vx;
  let vy = view.vy;
  const dt = 0.02;
  const xMax = built.poly.xs[built.poly.pointCount - 1]!;
  let prevGap = y - built.poly.atX(x).y;
  for (let i = 0; i < 12 / dt; i++) {
    const vax = vx - windX;
    const vay = vy - windY;
    const va = Math.max(1e-3, Math.hypot(vax, vay));
    const alpha = clamp(chord - Math.atan2(vay, vax), -15 * DEG_TO_RAD, 55 * DEG_TO_RAD);
    const areas = aeroAreas(profile.aero, alpha, view.vOpen, view.wobble, {
      liftLoss: profile.stability.liftLoss,
      dragGain: profile.stability.dragGain,
      liftScale: profile.liftScale,
      dragScale: profile.dragScale,
    });
    const gapNow = Math.max(0, y - built.poly.atX(x).y);
    const groundMult =
      1 + profile.aero.groundEffectGain * Math.exp(-gapNow / profile.aero.groundEffectScaleHeightM);
    const q = 0.5 * rho * va * va;
    const alphaDeg = alpha / DEG_TO_RAD;
    const bandCenter =
      st.bandStartCenterDeg +
      (st.comfortCenterDeg - st.bandStartCenterDeg) *
        clamp((x - bandEdgeX) / Math.max(1e-6, bandFullX - bandEdgeX), 0, 1);
    const excessHigh = Math.max(0, alphaDeg - (bandCenter + st.comfortHalfWidthDeg)) / 10;
    const excessLow = Math.max(0, bandCenter - st.comfortHalfWidthDeg - alphaDeg) / 10;
    const lift = q * areas.liftArea * groundMult * (1 - st.bandLiftLoss * excessLow);
    const drag = q * areas.dragArea * (1 + st.bandDragGain * excessHigh);
    const fx = lift * (-vay / va) - drag * (vax / va);
    const fy = lift * (vax / va) - drag * (vay / va) - g * mass;
    vx += (fx / mass) * dt;
    vy += (fy / mass) * dt;
    x += vx * dt;
    y += vy * dt;
    if (x >= xMax) return null; // flew past the built profile
    const surf = built.poly.atX(x);
    const gap = y - surf.y;
    if (gap <= 0 && prevGap > 0) {
      const f = prevGap / Math.max(1e-9, prevGap - gap);
      const s = built.poly.atX(x - vx * dt * (1 - f)).s;
      return Math.max(0, s - built.poly.marks.tableEdgeS);
    }
    prevGap = gap;
  }
  return null;
}

/** Own jump facts needed for attribution (from simulation events). */
export interface OwnJumpInfo {
  distanceM: number;
  outcome: LandingOutcome;
  telemarkQuality: number;
  takeoffQualityPct: number;
}

/**
 * Sequential counterfactual attribution against a reference jump (perfect
 * pilot, same hill/profile/wind seed):
 *
 *   own (player timing + player control)
 *   → r1  (player timing + ideal control)   ⇒ controlM recovered by steering
 *   → ref (ideal timing + ideal control)    ⇒ timingM recovered by the release
 *
 * So controlM + timingM = ref − own exactly ("closes"). Wind is contextual:
 * ref vs the same reference in calm air — positive windM means the wind hurt
 * (reference jumps shorter with it). The r1 swap approximates the player's
 * own steering with the ideal policy for *their* timing; the split between
 * timing and control is first-order only — the total is exact.
 */
export interface Attribution {
  own: OwnJumpInfo;
  refDistanceM: number;
  timingM: number;
  controlM: number;
  windM: number;
  closes: boolean;
}

export function buildAttribution(
  own: OwnJumpInfo,
  r1DistanceM: number,
  refDistanceM: number,
  calmDistanceM: number,
): Attribution {
  const timingM = refDistanceM - r1DistanceM;
  const controlM = r1DistanceM - own.distanceM;
  return {
    own,
    refDistanceM,
    timingM,
    controlM,
    windM: refDistanceM - calmDistanceM,
    closes: Math.abs(timingM + controlM - (refDistanceM - own.distanceM)) < 1e-9,
  };
}
