import type { BuiltHill } from '@esj/hills';
import type { SimState } from '@esj/sim';
import { onStartBar } from './jumper-pose.ts';
import { terrainFor, venueScale } from './terrain.ts';
import { msg } from '../i18n.ts';

/**
 * Broadcast camera rigs (roadmap M12, docs/game-design.md §10).
 *
 * Pure math, no Three.js: `cameraRig` turns the interpolated sim state plus
 * the built hill into a desired pose (eye, look-at, fov, smoothing rate) that
 * GameScene critically damps toward. Read-only w.r.t. physics — every rig is
 * a viewing choice, never a simulation input.
 */
export type CameraMode = 'side' | 'chase' | 'cockpit' | 'broadcast' | 'low' | 'overview';

/** The two cameras only the broadcast cuts to: beside the takeoff, beside the landing. */
export type AirMode = CameraMode | 'table' | 'finish';

export const CAMERA_MODES: CameraMode[] = [
  'side',
  'chase',
  'cockpit',
  'broadcast',
  'low',
  'overview',
];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  side: msg('Side follow'),
  chase: msg('Chase'),
  cockpit: msg('Cockpit'),
  broadcast: msg('TV broadcast'),
  low: msg('Fan POV'),
  overview: msg('Overview'),
};

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  fov: number;
  /** Exponential follow rate (1/s); high = rigid attach, low = lazy pan. */
  k: number;
  firstPerson: boolean;
}

/** Jumper eye height above the point mass (cockpit seat). */
const EYE_Y = 0.9;

/**
 * Hill-size scale: rigs are authored for a K90 normal hill and stretch with
 * the hill so flying hills (K200+) keep the jumper framed at the same relative
 * distance rather than staring at empty air 100 m away.
 */
export function rigScale(built: BuiltHill): number {
  return venueScale(built);
}

/** Minimum clearance of any third-person rig above the venue terrain (m). */
export const CAMERA_GROUND_CLEARANCE_M = 2.5;

/**
 * Phase 7 (critical review L4): the close rigs ride beside a hill that now has
 * real terrain around it — never let a pose sink into the ground.
 */
function clampToGround(pose: CameraPose, built: BuiltHill): CameraPose {
  const g = terrainFor(built).height(pose.pos.x, pose.pos.z) + CAMERA_GROUND_CLEARANCE_M;
  if (pose.pos.y < g) pose.pos.y = g;
  return pose;
}

/**
 * Waiting on the start bar (Phase 8): from behind and above the athlete, down
 * the whole inrun — the jumper right of centre, clear of the menu drawer on
 * the left and of the start card along the bottom.
 */
function startRig(view: SimState, built: BuiltHill): CameraPose {
  const px = view.x;
  const py = view.y + EYE_Y;
  const dir = travelDir(view, built);
  return {
    pos: { x: px - dir.x * 5.6, y: py - dir.y * 5.6 + 2, z: -1.6 },
    target: { x: px + dir.x * 13, y: py + dir.y * 13 - 4, z: -2.2 },
    fov: 50,
    k: 3.2,
    firstPerson: false,
  };
}

/** Look editor: the whole jumper with skis, right of the menu, the fans behind. */
export function previewRig(at: { x: number; y: number }): CameraPose {
  return {
    pos: { x: at.x - 0.3, y: at.y + 1.45, z: 5.4 },
    target: { x: at.x - 0.75, y: at.y + 0.95, z: 0 },
    fov: 32,
    k: 4,
    firstPerson: false,
  };
}

/** Length of the opening flight over a real venue (s). */
export const INTRO_S = 6;

/**
 * Opening shot of a real venue: from the run-out, looking up at the hill and the
 * landmark over it, past the side of the hill and in behind the start bar. At
 * `t` = 1 it is exactly the pose the jumper is then watched from.
 */
export function introRig(
  t: number,
  view: SimState,
  built: BuiltHill,
  focus: Vec3 | null,
): CameraPose {
  const end = startRig(view, built);
  const b = built.bounds;
  const s = rigScale(built);
  const u = Math.min(1, Math.max(0, t));
  const k = u * u * (3 - 2 * u);
  const mid = (b.minX + b.maxX) / 2;
  const from = { x: b.maxX + 30, y: b.minY + 26 * s, z: 62 * s };
  const over = { x: mid - 0.1 * (b.maxX - b.minX), y: b.maxY + 30 * s, z: 120 * s };
  const bend = (a: number, m: number, c: number): number =>
    (1 - k) * (1 - k) * a + 2 * (1 - k) * k * m + k * k * c;
  const look = focus ?? { x: b.minX, y: b.maxY, z: 0 };
  const edge = { x: built.tableEdge.x, y: built.tableEdge.y - 8, z: 0 };
  return clampToGround(
    {
      pos: {
        x: bend(from.x, over.x, end.pos.x),
        y: bend(from.y, over.y, end.pos.y),
        z: bend(from.z, over.z, end.pos.z),
      },
      target: {
        x: bend(look.x, edge.x, end.target.x),
        y: bend(look.y, edge.y, end.target.y),
        z: bend(look.z, edge.z, end.target.z),
      },
      fov: end.fov,
      k: end.k,
      firstPerson: false,
    },
    built,
  );
}

export function cameraRig(mode: AirMode, view: SimState, built: BuiltHill): CameraPose {
  const waiting = mode === 'side' || mode === 'chase' || mode === 'broadcast';
  if (waiting && onStartBar(view)) return startRig(view, built);
  const pose = rawRig(mode, view, built);
  return pose.firstPerson ? pose : clampToGround(pose, built);
}

/**
 * Rigs that ride with the jumper (Phase 7 WP8). The scene carries the smoothed
 * camera by the jumper's frame-to-frame motion BEFORE damping toward the rig,
 * so damping only softens changes of framing — never the follow itself. Plain
 * exponential smoothing of an absolute pose trails a moving target by v/k:
 * ≈ 8 m at 28 m/s for the side rig (k 3.2), which pushed the athlete into the
 * lower third — right under the result band at touchdown. The fan POV and the
 * overview stay absolute: their laziness IS the shot (a pan, a fixed frame).
 */
export function ridesWithJumper(mode: AirMode): boolean {
  return mode === 'side' || mode === 'chase' || mode === 'cockpit' || mode === 'broadcast';
}

/**
 * One damped follow step (pure; GameScene applies it to its pose vectors):
 * carry `cur` by `carry` (the anchor's motion this frame, or null), then ease
 * toward `desired` at rate k. Returns a new vector.
 */
export function followStep(
  cur: Vec3,
  desired: Vec3,
  carry: Vec3 | null,
  k: number,
  dt: number,
): Vec3 {
  const a = Math.min(1, 1 - Math.exp(-k * dt));
  const x = cur.x + (carry ? carry.x : 0);
  const y = cur.y + (carry ? carry.y : 0);
  const z = cur.z + (carry ? carry.z : 0);
  return { x: x + (desired.x - x) * a, y: y + (desired.y - y) * a, z: z + (desired.z - z) * a };
}

/**
 * Where a world point lands on screen for a pose (pure pinhole projection,
 * y-up world, vertical fov): x/y in 0..1 from the top-left, `ahead` false when
 * the point is behind the camera. Used by the framing tests (result band,
 * HUD cue) and kept here so the rig maths and its checks share one model.
 */
export function projectToScreen(
  pose: Pick<CameraPose, 'pos' | 'target' | 'fov'>,
  p: Vec3,
  aspect: number,
): { x: number; y: number; ahead: boolean } {
  let fx = pose.target.x - pose.pos.x;
  let fy = pose.target.y - pose.pos.y;
  let fz = pose.target.z - pose.pos.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // right = forward × up(0,1,0); up' = right × forward.
  let rx = -fz;
  let rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  const dx = p.x - pose.pos.x;
  const dy = p.y - pose.pos.y;
  const dz = p.z - pose.pos.z;
  const depth = dx * fx + dy * fy + dz * fz;
  const t = Math.tan((pose.fov * Math.PI) / 360);
  const sx = (dx * rx + dz * rz) / (Math.max(1e-6, Math.abs(depth)) * t * aspect);
  const sy = (dx * ux + dy * uy + dz * uz) / (Math.max(1e-6, Math.abs(depth)) * t);
  return { x: 0.5 + sx / 2, y: 0.5 - sy / 2, ahead: depth > 0 };
}

/**
 * Travel direction (unit, x/y). The sim's vx/vy are live only in flight: 0 on
 * the inrun (the chase and cockpit rigs collapsed into a straight-down look
 * there) and frozen at the touchdown vector through the outrun (both kept
 * staring down the landing slope while the jumper ran out on the flat) — WP8.
 * On the surface the track tangent under the skis is the travel direction.
 */
export function travelDir(view: SimState, built: BuiltHill): { x: number; y: number } {
  const speedXY = Math.hypot(view.vx, view.vy);
  if (view.phase === 'flight' && speedXY >= 0.5) {
    return { x: view.vx / speedXY, y: view.vy / speedXY };
  }
  const s = Number.isFinite(view.trackS) ? view.trackS : 0;
  const a = built.poly.atS(Math.min(built.poly.marks.endS, Math.max(0, s))).angleRad;
  return { x: Math.cos(a), y: Math.sin(a) };
}

/** A camera on a stand: pans with the jumper and zooms to keep them the same size. */
function operated(pos: Vec3, target: Vec3): CameraPose {
  const d = Math.hypot(target.x - pos.x, target.y - pos.y, target.z - pos.z);
  const fov = (360 / Math.PI) * Math.atan(6.5 / Math.max(1, d));
  return { pos, target, fov: Math.min(40, Math.max(16, fov)), k: 14, firstPerson: false };
}

function rawRig(mode: AirMode, view: SimState, built: BuiltHill): CameraPose {
  const s = rigScale(built);
  // Close rigs scale gently: on a flying hill the jumper is still 1.8 m tall.
  const sq = Math.sqrt(s);
  const px = view.x;
  const py = view.y + EYE_Y;
  const edge = built.tableEdge;
  const b = built.bounds;

  switch (mode) {
    case 'side': {
      // Side follow (Phase 7): the broadcast's trackside dolly pulled in to
      // ~20 m so the athlete reads (≈ 12–15 % of frame height — the old 44 m
      // pan left a 6 % blob), slightly behind and above, aimed a little ahead
      // so the landing hill in front stays in frame.
      // WP8: high above a big hill the slope under the jumper fell out of the
      // bottom of the frame (a small figure against the far hillside). The
      // look now drops toward the ground by a share of the gap and the dolly
      // eases out with it, so the hill under the skis stays in shot; on the
      // surface (h = 0) the framing is exactly the old one.
      // Phase 8: the whole inrun is ridden now — ride it closer, and let the
      // takeoff pull the camera out to the flight framing.
      if (view.phase === 'inrun') {
        return {
          pos: { x: px - 4 * sq, y: py + 5 * sq, z: 13 * sq },
          target: { x: px + 3.5 * sq, y: py - 1, z: 0 },
          fov: 40,
          k: 3.2,
          firstPerson: false,
        };
      }
      const h = view.phase === 'flight' ? Math.min(16, Math.max(0, view.heightAboveSurfaceM)) : 0;
      return {
        pos: { x: px - 2.5 * sq, y: py + 4.2 * sq - 0.2 * h, z: 17 * sq + h },
        target: { x: px + 4.5 * sq, y: py - 1.2 - 0.32 * h, z: 0 },
        fov: 40,
        k: 3.2,
        firstPerson: false,
      };
    }
    case 'chase': {
      // Rear chase riding the velocity vector. Phase 7: pulled in (was 9–10 m
      // × hill scale) so the jumper is big enough to read attitude and V.
      // WP8: the look point sits on the velocity line ahead of the jumper and
      // a little below it, so the athlete rides in the middle band of the
      // frame (≈ 60 % down) — it used to sit at ≈ 75 %, under the HUD cue
      // line and the result band.
      // After touchdown the camera also settles lower and looks further down,
      // lifting the athlete clear of the result band in the lower third.
      const d = (view.phase === 'inrun' ? 7.5 : 7) * sq;
      const lead = (view.phase === 'flight' ? 14 : 12) * sq;
      const landed = view.phase === 'outrun' || view.phase === 'stopped';
      const drop = view.phase === 'flight' ? 2.2 : landed ? 3.4 : 2.1;
      const up = landed ? 1.9 : 2.6;
      const dir = travelDir(view, built);
      return {
        pos: { x: px - dir.x * d, y: py - dir.y * d + up, z: 3.4 * sq },
        target: { x: px + dir.x * lead, y: py + dir.y * lead - drop, z: 0 },
        fov: 55,
        k: 7,
        firstPerson: false,
      };
    }
    case 'cockpit': {
      // First person: skis-only rig, hard-attached to the point mass.
      const dir = travelDir(view, built);
      return {
        pos: { x: px + dir.x * 0.15, y: py - 0.15 + dir.y * 0.15, z: 0.25 },
        target: { x: px + dir.x * 22, y: py + dir.y * 22 - 3, z: 0 },
        fov: 78,
        k: 18,
        firstPerson: true,
      };
    }
    case 'broadcast': {
      // TV crane alongside the landing hill — a broadcast long lens tracking
      // the jumper against the sky; from this height the takeoff tower stays
      // in the upper frame for scale and the hill fills the lower half.
      // Dollies with the jumper (crane rig, not a fixed pillar).
      return {
        pos: { x: px + 6 * s, y: py + 15 * s, z: 34 * s },
        target: { x: px, y: py - 1, z: 0 },
        fov: 26,
        k: 6,
        firstPerson: false,
      };
    }
    case 'low': {
      // Fan POV at the bottom of the landing hill: looking up the slope as
      // the jumper sails overhead. Position sits back along the slope and
      // out to the side, scaled by how far down the hill the jumper is.
      const drop = Math.max(0, edge.y - py);
      const run = Math.max(0, px - edge.x);
      return {
        pos: {
          x: px + (18 + 0.3 * run) * s,
          // Floor just above the stadium deck: the fan POV banks out through
          // the grandstand corridor in z (M19), so it must never sink into
          // crowd level — the deck top sits around minY + 12..14.
          y: Math.max(b.minY + 16, py - 0.85 * drop - 8),
          z: (20 + 0.45 * drop) * s,
        },
        target: { x: px - 6 * s, y: py + 3 * s, z: 0 },
        fov: 50,
        k: 2.6,
        firstPerson: false,
      };
    }
    case 'table':
      // On a stand beside the takeoff, panning: the push from close by.
      return operated({ x: edge.x + 5 * sq, y: edge.y + 1.6, z: 12 * sq }, { x: px, y: py, z: 0 });
    case 'finish': {
      // Beside the slope below the K-point, looking up at the landing.
      const at = built.poly.atS(built.poly.marks.tableEdgeS + built.def.kM + 24 * sq);
      return operated({ x: at.x, y: at.y + 4 * sq, z: 22 * sq }, { x: px, y: py, z: 0 });
    }
    case 'overview':
      // Static establishing shot: the entire hill in one frame; the jumper
      // is a moving spec. Fixed pose — no tracking at all.
      return {
        pos: { x: (b.minX + b.maxX) / 2, y: b.maxY + 90 * s, z: 0.7 * (b.maxX - b.minX) },
        target: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, z: 0 },
        fov: 50,
        k: 1.5,
        firstPerson: false,
      };
  }
}

/**
 * Speed-proportional FOV stretch for the action rigs (chase, cockpit): the
 * wider view at flight speed makes the same motion read as more speed.
 * Bounded so it never distorts into a fisheye; the tuned broadcast/overview
 * lenses stay exactly as framed.
 */
export function speedFovK(speedMs: number): number {
  return Math.min(4, Math.max(0, (speedMs - 24) * 0.35));
}

/**
 * Shape of the camera's give at touchdown, over 0..1 of its duration: down
 * fast, back up slowly, once. No sign change, so it can never read as a shake.
 */
export function impactDip(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  return Math.sin(Math.PI * Math.sqrt(t)) ** 2;
}
