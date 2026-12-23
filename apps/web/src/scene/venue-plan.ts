import { alongRight, type BuiltHill, type LandmarkKind } from '@esj/hills';
import { corridorHalf, terrainFor, venueScale } from './terrain.ts';
import { realGround, venueOf } from './surroundings-store.ts';

/**
 * What else stands at a real venue: the other jumps, a chairlift, landmarks close
 * by. Pure placement math in the coordinates of the built hill, from the data in
 * `@esj/hills`. The other jumps keep their real place unless it would put them
 * under the judges' tower or into the view of the cameras; then they move out.
 */
export interface NeighbourJump {
  kM: number;
  /** Table edge. */
  x: number;
  z: number;
  /** Direction of the jump against ours (rad, + turns to the right). */
  turn: number;
  /** Horizontal lengths of inrun and landing slope. */
  inrunM: number;
  landingM: number;
  halfW: number;
}

export interface Lane {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
}

/** Closest a neighbour may come on the far (−z) and on the camera side. */
function sideGap(built: BuiltHill, side: -1 | 1): number {
  return side < 0 ? 47 : 34 * venueScale(built) + 28;
}

export function neighbourJumps(built: BuiltHill): NeighbourJump[] {
  const v = venueOf(built);
  if (!v) return [];
  const last: Record<string, number> = {};
  return v.neighbours.map((n) => {
    const { along, right } = alongRight(v, n);
    const side = right < 0 ? -1 : 1;
    const halfW = 4 + n.kM * 0.02;
    // Several to one side: each keeps clear of the one before it.
    const gap = Math.max(sideGap(built, side), (last[side] ?? 0) + halfW + 4);
    const z = side * Math.max(Math.abs(right), gap);
    last[side] = Math.abs(z) + halfW;
    return {
      kM: n.kM,
      x: built.tableEdge.x + along,
      z,
      turn: ((n.headingDeg - v.headingDeg) * Math.PI) / 180,
      inrunM: 18 + n.kM * 0.55,
      landingM: 12 + n.kM * 1.05,
      halfW,
    };
  });
}

/** Ground strips the neighbours need free of trees. */
export function neighbourLanes(built: BuiltHill): Lane[] {
  return neighbourJumps(built).map((n) => ({
    ax: n.x - Math.cos(n.turn) * (n.inrunM + 8),
    az: n.z - Math.sin(n.turn) * (n.inrunM + 8),
    bx: n.x + Math.cos(n.turn) * (n.landingM + 12),
    bz: n.z + Math.sin(n.turn) * (n.landingM + 12),
    half: n.halfW + 4,
  }));
}

/** How far (x, z) has to move sideways to leave a lane; 0 outside it. */
export function laneOverlap(l: Lane, x: number, z: number): number {
  const dx = l.bx - l.ax;
  const dz = l.bz - l.az;
  const t = Math.min(1, Math.max(0, ((x - l.ax) * dx + (z - l.az) * dz) / (dx * dx + dz * dz)));
  const d = Math.hypot(x - l.ax - dx * t, z - l.az - dz * t);
  return Math.max(0, l.half - d);
}

export interface LiftPlan {
  pylons: { x: number; y: number; z: number; top: number }[];
}

/** Chairlift up the hill on its real side, outside everything else. */
export function liftPlan(built: BuiltHill): LiftPlan | null {
  const side = venueOf(built)?.lift;
  if (!side) return null;
  const s = side === 'left' ? -1 : 1;
  let z = s < 0 ? 66 : 34 * venueScale(built) + 50;
  for (const n of neighbourJumps(built))
    if (Math.sign(n.z) === s) z = Math.max(z, Math.abs(n.z) + n.halfW + 14);
  const t = terrainFor(built);
  const from = built.poly.atS(built.poly.marks.outrunStartS).x + 10;
  const to = built.bounds.minX - 45;
  const n = Math.max(4, Math.round((from - to) / 48));
  const pylons = Array.from({ length: n + 1 }, (_, i) => {
    const x = from + ((to - from) * i) / n;
    const y = t.height(x, s * z);
    return { x, y, z: s * z, top: y + (i === 0 || i === n ? 5.5 : 10.5) };
  });
  return { pylons };
}

/** Landmarks that stand on the near slopes, drawn with the venue. */
export function nearLandmarks(
  built: BuiltHill,
): { kind: LandmarkKind; x: number; y: number; z: number; heightM: number }[] {
  const real = realGround(built);
  if (!real) return [];
  const t = terrainFor(built);
  const e = t.extent;
  return real.venue.landmarks.flatMap((l) => {
    const { x, z } = real.locate(l);
    if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) return [];
    // Never on the track or in the cameras' lane.
    const keep = corridorHalf(built, x) + 40;
    const zz = Math.abs(z) < keep ? Math.sign(z || -1) * keep : z;
    return [{ kind: l.kind, x, y: t.height(x, zz), z: zz, heightM: l.heightM }];
  });
}
