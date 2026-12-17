import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { halfWidth } from './hill-mesh.ts';
import type { QualityTier } from './scene.ts';

/**
 * Visual identity (roadmap M19): pure placement math for the world around the
 * jump track — forest, grandstands with crowds, floodlight towers and trackside
 * banners. No Three.js here (same pattern as camera.ts): `planEnvironment`
 * turns hill data + quality tier into deterministic placements that
 * `environment-mesh.ts` renders. Seeded from the hill id via the shared RNG,
 * so a hill always looks like itself; the tier scales density, never layout.
 */

export interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  /** 0..1 → dark/light conifer tint. */
  tint: number;
}

export interface StandPlacement {
  x: number;
  y: number;
  z: number;
  /** Length along the hill (x). */
  w: number;
  /** Depth away from the track (|z|). */
  d: number;
  height: number;
  /** Which side of the track (sign of z). */
  side: 1 | -1;
}

export interface CrowdPlacement {
  x: number;
  y: number;
  z: number;
  color: number;
}

export interface TowerPlacement {
  x: number;
  y: number;
  z: number;
  height: number;
}

export interface FlagPlacement {
  x: number;
  y: number;
  z: number;
  color: number;
}

export interface EnvironmentPlan {
  trees: TreePlacement[];
  stands: StandPlacement[];
  crowd: CrowdPlacement[];
  towers: TowerPlacement[];
  flags: FlagPlacement[];
}

/** Valley floor — mirrors the floor plane in hill-mesh.ts. */
export function floorY(built: BuiltHill): number {
  return built.bounds.minY - 1.5;
}

/** Track half-width at horizontal position x (clamped to the profile). */
export function halfWidthAtX(built: BuiltHill, x: number): number {
  const poly = built.poly;
  const cx = Math.min(poly.xs[poly.pointCount - 1]!, Math.max(poly.xs[0]!, x));
  return halfWidth(built, poly.atX(cx).s);
}

/** Density budgets per quality tier — layout is identical, counts are not.
 * crowdSpacing packs the same decks fuller on stronger machines. */
const DENSITY: Record<
  QualityTier,
  { trees: number; crowd: number; flags: number; crowdSpacing: number }
> = {
  low: { trees: 320, crowd: 600, flags: 28, crowdSpacing: 1.4 },
  medium: { trees: 900, crowd: 1800, flags: 52, crowdSpacing: 1.15 },
  high: { trees: 1600, crowd: 3600, flags: 80, crowdSpacing: 0.92 },
};

/** Muted spectator palette — reads as a crowd, not as crayons. */
export const CROWD_COLORS = [
  0xc94f4f, 0x3f6fb3, 0xe3e7ec, 0x51a05c, 0xe8c04a, 0x8a5fb0, 0x37393d, 0xd98e4a,
];

/** Banner palette cycling along the landing hill (broadcast board feel). */
export const FLAG_COLORS = [0xd0342c, 0x1f6fff, 0xf5a623, 0x2fae66];

/** How far outside the track the stadium sits; keeps the fan-POV lane clear. */
const STADIUM_Z_PAD = 30;
/** Trees keep this much clearance from the track surface edge. */
const TREE_CLEARANCE = 7;

/**
 * Grandstands: two main stands beside the outrun (the fan-POV end) and two
 * flanking stands beside the lower landing hill, all outside the track skirt.
 */
function planStands(built: BuiltHill): StandPlacement[] {
  const poly = built.poly;
  const fy = floorY(built);
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  // Stadium scale follows the hill: Kulm deserves bigger terraces than proto.
  const sc = Math.sqrt(Math.min(2, Math.max(1, built.def.kM / 90)));
  const stands: StandPlacement[] = [];
  for (const side of [1, -1] as const) {
    // Main stand: beyond the outrun end, facing back up the hill. Past the
    // profile so the fan-POV rig's lateral dolly never passes through it.
    stands.push({
      x: endX + 28,
      y: fy,
      z: side * (outrunW + STADIUM_Z_PAD),
      w: Math.round(34 * sc),
      d: 20,
      height: Math.round(10 * sc),
      side,
    });
    // Flanking stand: lower landing hill, base to deck reaches the slope.
    const s = poly.marks.outrunStartS - 45;
    const p = poly.atS(s);
    const h = Math.min(14, Math.max(6, p.y - fy + 4));
    stands.push({
      x: p.x,
      y: fy,
      z: side * (halfWidth(built, s) + STADIUM_Z_PAD),
      w: Math.round(26 * sc),
      d: 18,
      height: h,
      side,
    });
  }
  return stands;
}

/** Seeded crowd on each stand deck: rows rise away from the hill. */
function planCrowd(
  built: BuiltHill,
  stands: StandPlacement[],
  budget: number,
  spacing: number,
): CrowdPlacement[] {
  const rng = createRng(hashString(built.def.id) ^ 0x51ed);
  const per = Math.ceil(budget / stands.length);
  const crowd: CrowdPlacement[] = [];
  for (const st of stands) {
    const cols = Math.floor(st.w / spacing);
    const rows = Math.floor(st.d / spacing);
    let placed = 0;
    for (let r = 0; r < rows && placed < per; r++) {
      for (let c = 0; c < cols && placed < per; c++) {
        const along = (c / Math.max(1, cols - 1) - 0.5) * (st.w - spacing);
        // Depth runs from the track-facing edge outward, row by row.
        const depth = -st.d / 2 + r * spacing + rng.next() * 0.3;
        const jx = (rng.next() - 0.5) * 0.4;
        const jz = (rng.next() - 0.5) * 0.3;
        crowd.push({
          x: st.x + along + jx,
          y: st.y + st.height + 0.45 + r * 0.62,
          z: st.z + st.side * depth + jz,
          color: CROWD_COLORS[Math.floor(rng.next() * CROWD_COLORS.length)]!,
        });
        placed++;
      }
    }
  }
  return crowd;
}

/** Floodlight masts ringing the stadium end, taller on flying hills. */
function planTowers(built: BuiltHill, stands: StandPlacement[]): TowerPlacement[] {
  const fy = floorY(built);
  const endX = built.poly.xs[built.poly.pointCount - 1]!;
  const h = 26 + built.def.kM / 18;
  const towers: TowerPlacement[] = [];
  const main = stands.filter((s) => Math.abs(s.x - (endX + 28)) < 1);
  for (const st of main) {
    for (const dx of [-st.w / 2 - 3, st.w / 2 + 3]) {
      towers.push({ x: st.x + dx, y: fy, z: st.z + st.side * (st.d / 2 + 4), height: h });
    }
  }
  return towers;
}

/**
 * Trackside banners along the landing hill — identity plus a speed cue:
 * the side pan and chase rigs get continuous references rushing past.
 */
function planFlags(built: BuiltHill, budget: number): FlagPlacement[] {
  const poly = built.poly;
  if (budget <= 0) return [];
  const from = poly.marks.tableEdgeS + 12;
  const to = poly.marks.outrunStartS - 4;
  if (to <= from) return [];
  const stations = Math.max(2, Math.round(budget / 2));
  const flags: FlagPlacement[] = [];
  for (let i = 0; i < stations; i++) {
    const s = from + ((to - from) * i) / (stations - 1);
    const p = poly.atS(s);
    const hw = halfWidth(built, s);
    const color = FLAG_COLORS[i % FLAG_COLORS.length]!;
    for (const side of [1, -1] as const) {
      flags.push({ x: p.x, y: p.y + 1.0, z: side * (hw - 0.6), color });
    }
  }
  return flags;
}

/**
 * Forest on the valley floor: x uniform across the hill's span (a little past
 * both ends), z biased toward the track so the slope banks stay wooded from
 * camera. Inside the stadium zone trees are pushed behind the stands instead
 * of removed, keeping the tier budget exact and the layout deterministic.
 */
function planTrees(built: BuiltHill, budget: number): TreePlacement[] {
  const rng = createRng(hashString(built.def.id) ^ 0x7ee5);
  const fy = floorY(built);
  const poly = built.poly;
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  const stadiumFromX = endX - 120;
  const stadiumToX = endX + 140;
  const trees: TreePlacement[] = [];
  // Spread wider than the profile itself: the visible valley floor reaches
  // well past the hill, and trees only in a central strip read as sprinkles.
  const spanX = built.bounds.maxX - built.bounds.minX + 900;
  for (let i = 0; i < budget; i++) {
    const x = built.bounds.minX - 450 + rng.next() * spanX;
    const side = rng.next() < 0.5 ? -1 : 1;
    const near = TREE_CLEARANCE + rng.next() * rng.next() * 260;
    let z = side * (halfWidthAtX(built, x) + near);
    if (x > stadiumFromX && x < stadiumToX) {
      const clear = outrunW + STADIUM_Z_PAD + 20 + 20;
      z = side * Math.max(Math.abs(z), clear);
    }
    trees.push({ x, y: fy, z, scale: 1.0 + rng.next() * 2.0, tint: rng.next() });
  }
  return trees;
}

/** Full world dressing for one hill at one quality tier — pure and seeded.
 *  M41's `dressingScale` thins instance budgets (0.4 = sparse, 0 = none);
 *  layout and seeding stay identical so sparse/full agree tree for tree. */
export function planEnvironment(
  built: BuiltHill,
  tier: QualityTier,
  dressingScale = 1,
): EnvironmentPlan {
  const d = DENSITY[tier];
  const scale = Math.max(0, dressingScale);
  // Wide valleys need more trees than a proto clearing to read as forest;
  // sqrt keeps big hills from exploding the instance count.
  const span = built.bounds.maxX - built.bounds.minX + 900;
  const treeBudget = Math.round(
    d.trees * scale * Math.min(1.8, Math.max(1, Math.sqrt(span / 1000))),
  );
  const stands = planStands(built);
  return {
    trees: planTrees(built, treeBudget),
    stands,
    crowd: planCrowd(built, stands, Math.round(d.crowd * scale), d.crowdSpacing),
    towers: planTowers(built, stands),
    flags: planFlags(built, Math.round(d.flags * scale)),
  };
}
