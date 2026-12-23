import { airDensity, clamp, DEG_TO_RAD, GRAVITY } from '@esj/shared';
import type { BuiltHill, HillDefinition } from '@esj/hills';
import {
  aeroAreas,
  bandCenterDegAt,
  type LandingOutcome,
  type SimState,
  type TuningProfile,
} from '@esj/sim';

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

/** A sampled flight trajectory in world coordinates, plus where it lands. */
export interface FlightPath {
  points: { x: number; y: number }[];
  landingM: number | null;
}

/** What the rollout's phantom pilot does with the ski line. */
export type RolloutStyle =
  | { kind: 'hold' } // freeze the current attitude (projection semantics)
  | { kind: 'band'; offsetDeg: number }; // servo toward band center + offset

/**
 * Forward integration with the sim's own aero tables — an honest short-horizon
 * projection recomputed every frame ("est."), not a trajectory promise.
 * `hold` freezes attitude/wobble/V exactly as the jumper has them now;
 * `band` flies the corridor line (ideal clean flight) for the ribbon guide.
 */
export function rolloutFlight(
  view: SimState,
  hill: HillDefinition,
  built: BuiltHill,
  profile: TuningProfile,
  wind: WindVelocity,
  style: RolloutStyle = { kind: 'hold' },
): FlightPath | null {
  if (view.phase !== 'flight' || (view.tumble ?? 0) !== 0) return null;
  const env = hill.environment;
  // Like the simulation: the hill's own labeled physics multiply the profile's.
  const rho =
    airDensity(env.altitudeM, env.temperatureC) *
    profile.airDensityScale *
    (hill.physics?.airDensityScale ?? 1);
  const g = GRAVITY * profile.gravityScale * (hill.physics?.gravityScale ?? 1);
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
  const points: { x: number; y: number }[] = [{ x, y }];
  const bandAt = (bx: number): number => bandCenterDegAt(st, bx, bandEdgeX, bandFullX, hill.glide);
  for (let i = 0; i < 12 / dt; i++) {
    const vax = vx - windX;
    const vay = vy - windY;
    const va = Math.max(1e-3, Math.hypot(vax, vay));
    let alpha: number;
    let vOpen = view.vOpen;
    let wobble = view.wobble;
    if (style.kind === 'band') {
      // Idealized corridor servo: the guide assumes a quiet, fully open style
      // riding band center + offset — a racing line, not a forecast.
      alpha = clamp((bandAt(x) + style.offsetDeg) * DEG_TO_RAD, -15 * DEG_TO_RAD, 55 * DEG_TO_RAD);
      vOpen = 1;
      wobble = 0;
    } else if (view.balanceDeg !== undefined) {
      // Balance profiles (ADR-0017): the trim follows the airflow and the band,
      // so "as it is now" means the same lean, not the same ski line.
      alpha = clamp((bandAt(x) + view.balanceDeg) * DEG_TO_RAD, -15 * DEG_TO_RAD, 55 * DEG_TO_RAD);
    } else {
      alpha = clamp(chord - Math.atan2(vay, vax), -15 * DEG_TO_RAD, 55 * DEG_TO_RAD);
    }
    const areas = aeroAreas(profile.aero, alpha, vOpen, wobble, {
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
    const bandCenter = bandAt(x);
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
    if (i % 5 === 0) points.push({ x, y });
    if (x >= xMax) return { points, landingM: null };
    const surf = built.poly.atX(x);
    const gap = y - surf.y;
    if (gap <= 0 && prevGap > 0) {
      const f = prevGap / Math.max(1e-9, prevGap - gap);
      const s = built.poly.atX(x - vx * dt * (1 - f)).s;
      return { points, landingM: Math.max(0, s - built.poly.marks.tableEdgeS) };
    }
    prevGap = gap;
  }
  return { points, landingM: null };
}

/** Landing distance under the current held style — the HUD projection. */
export function predictLandingM(
  view: SimState,
  hill: HillDefinition,
  built: BuiltHill,
  profile: TuningProfile,
  wind: WindVelocity,
): number | null {
  return rolloutFlight(view, hill, built, profile, wind, { kind: 'hold' })?.landingM ?? null;
}

/** The three corridor lines drawn as the in-world ribbon guide (M17). */
export interface CorridorPaths {
  /** Rider's line: band center + 3 (the measured sweet spot). */
  center: FlightPath;
  /** Bottom of the corridor flown (lift-side edge). */
  low: FlightPath;
  /** Top of the corridor flown (stall-side edge). */
  high: FlightPath;
}

export function corridorPaths(
  view: SimState,
  hill: HillDefinition,
  built: BuiltHill,
  profile: TuningProfile,
  wind: WindVelocity,
): CorridorPaths | null {
  const half = profile.stability.comfortHalfWidthDeg;
  // Balance profiles ride the trim itself; the older ones a little above it.
  const offsetDeg = profile.balance ? 0 : 3;
  const center = rolloutFlight(view, hill, built, profile, wind, { kind: 'band', offsetDeg });
  const low = rolloutFlight(view, hill, built, profile, wind, { kind: 'band', offsetDeg: -half });
  const high = rolloutFlight(view, hill, built, profile, wind, { kind: 'band', offsetDeg: half });
  if (!center || !low || !high) return null;
  return { center, low, high };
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
