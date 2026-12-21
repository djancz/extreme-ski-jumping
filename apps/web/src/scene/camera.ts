import type { BuiltHill } from '@esj/hills';
import type { SimState } from '@esj/sim';
import { terrainFor } from './terrain.ts';

/**
 * Broadcast camera rigs (roadmap M12, docs/game-design.md §10).
 *
 * Pure math, no Three.js: `cameraRig` turns the interpolated sim state plus
 * the built hill into a desired pose (eye, look-at, fov, smoothing rate) that
 * GameScene critically damps toward. Read-only w.r.t. physics — every rig is
 * a viewing choice, never a simulation input.
 */
export type CameraMode = 'side' | 'chase' | 'cockpit' | 'broadcast' | 'low' | 'overview';

export const CAMERA_MODES: CameraMode[] = [
  'side',
  'chase',
  'cockpit',
  'broadcast',
  'low',
  'overview',
];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  side: 'Side follow',
  chase: 'Chase',
  cockpit: 'Cockpit',
  broadcast: 'TV broadcast',
  low: 'Fan POV',
  overview: 'Overview',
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
  return Math.max(1, built.def.kM / 90);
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

export function cameraRig(mode: CameraMode, view: SimState, built: BuiltHill): CameraPose {
  const pose = rawRig(mode, view, built);
  return pose.firstPerson ? pose : clampToGround(pose, built);
}

function rawRig(mode: CameraMode, view: SimState, built: BuiltHill): CameraPose {
  const s = rigScale(built);
  // Close rigs scale gently: on a flying hill the jumper is still 1.8 m tall.
  const sq = Math.sqrt(s);
  const vel = Math.max(1e-3, Math.hypot(view.vx, view.vy));
  const dirX = view.vx / vel;
  const dirY = view.vy / vel;
  const px = view.x;
  const py = view.y + EYE_Y;
  const edge = built.tableEdge;
  const b = built.bounds;

  switch (mode) {
    case 'side':
      // Side follow (Phase 7): the broadcast's trackside dolly pulled in to
      // ~20 m so the athlete reads (≈ 12–15 % of frame height — the old 44 m
      // pan left a 6 % blob), slightly behind and above, aimed a little ahead
      // so the landing hill in front stays in frame.
      return {
        pos: { x: px - 2.5 * sq, y: py + 4.2 * sq, z: 19 * sq },
        target: { x: px + 4.5 * sq, y: py - 1.2, z: 0 },
        fov: 40,
        k: 3.2,
        firstPerson: false,
      };
    case 'chase': {
      // Rear chase riding the velocity vector; during flight the look is
      // biased up so the landing hill stays framed, not the drop.
      // Phase 7: pulled in (was 9–10 m × hill scale) so the jumper is big
      // enough to read attitude and V from behind.
      const d = (view.phase === 'inrun' ? 7.5 : 7) * sq;
      const target =
        view.phase === 'flight'
          ? { x: px + dirX * 14 * sq, y: py + dirY * 7 + 0.6, z: 0 }
          : { x: px + dirX * 12 * sq, y: py + dirY * 12 - 1.2, z: 0 };
      return {
        pos: { x: px - dirX * d, y: py - dirY * d + 2.9, z: 3.4 * sq },
        target,
        fov: 55,
        k: 7,
        firstPerson: false,
      };
    }
    case 'cockpit':
      // First person: skis-only rig, hard-attached to the point mass.
      return {
        pos: { x: px + dirX * 0.15, y: py - 0.15 + dirY * 0.15, z: 0.25 },
        target: { x: px + dirX * 22, y: py + dirY * 22 - 3, z: 0 },
        fov: 78,
        k: 18,
        firstPerson: true,
      };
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
