import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { corridorHalf, halfWidth, halfWidthAtX, terrainFor } from './terrain.ts';
import type { QualityTier } from './scene.ts';

export { halfWidthAtX };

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

/** Fence ad board (Phase 7: grounded on the fence line, following the slope). */
export interface FlagPlacement {
  x: number;
  y: number;
  z: number;
  color: number;
  /** Slope angle the board follows (rad about z). */
  rot: number;
}

export interface EnvironmentPlan {
  trees: TreePlacement[];
  stands: StandPlacement[];
  crowd: CrowdPlacement[];
  towers: TowerPlacement[];
  flags: FlagPlacement[];
}

/** Lowest ground of the venue (the outrun's valley floor). */
export function floorY(built: BuiltHill): number {
  return built.bounds.minY;
}

/** Ground height under a placement (terrain.ts). */
const ground = (built: BuiltHill, x: number, z: number): number => terrainFor(built).height(x, z);

/** Density budgets per quality tier — layout is identical, counts are not.
 * crowdSpacing packs the same decks fuller on stronger machines. */
const DENSITY: Record<
  QualityTier,
  { trees: number; crowd: number; flags: number; crowdSpacing: number }
> = {
  // flags = fence ad boards per 100 m per side (43 ≈ a continuous 2.3 m fence).
  low: { trees: 320, crowd: 600, flags: 36, crowdSpacing: 1.4 },
  medium: { trees: 900, crowd: 1800, flags: 42, crowdSpacing: 1.15 },
  high: { trees: 1600, crowd: 3600, flags: 44, crowdSpacing: 0.92 },
};

/** Muted spectator palette — reads as a crowd, not as crayons. */
export const CROWD_COLORS = [
  0xc94f4f, 0x3f6fb3, 0xe3e7ec, 0x51a05c, 0xe8c04a, 0x8a5fb0, 0x37393d, 0xd98e4a,
];

/** Fence-board palette in sponsor runs: deep brand-like tones plus white and
 *  navy boards, so the fence reads as a broadcast fence, not a crayon box. */
export const FLAG_COLORS = [0x1d4fb8, 0xe9edf2, 0xc4302b, 0x22324a, 0xe9edf2, 0xe0892a];

/** How far outside the track the stadium sits; keeps the fan-POV lane clear. */
const STADIUM_Z_PAD = 30;
/** Trees keep this much clearance beyond the track corridor (fence line). */
const TREE_CLEARANCE = 6;
/** Camera side (+z): the broadcast rigs fly here — no forest inside this lane
 *  (scaled by hill size like the rigs themselves, camera.ts rigScale). */
export const CAMERA_LANE_M = 80;

/**
 * Grandstands: two main stands beside the outrun (the fan-POV end) and two
 * flanking stands beside the lower landing hill, all outside the track skirt.
 */
function planStands(built: BuiltHill): StandPlacement[] {
  const poly = built.poly;
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  // Stadium scale follows the hill: Kulm deserves bigger terraces than proto.
  const sc = Math.sqrt(Math.min(2, Math.max(1, built.def.kM / 90)));
  const stands: StandPlacement[] = [];
  for (const side of [1, -1] as const) {
    // Main stand: beyond the outrun end, facing back up the hill. Past the
    // profile so the fan-POV rig's lateral dolly never passes through it.
    const x = endX + 28;
    const z = side * (outrunW + STADIUM_Z_PAD);
    stands.push({
      x,
      y: ground(built, x, z),
      z,
      w: Math.round(34 * sc),
      d: 20,
      height: Math.round(10 * sc),
      side,
    });
  }
  // Flanking stand beside the lower landing hill — far side only (−z), out
  // of every camera lane; its base sits on the hillside.
  const s = poly.marks.outrunStartS - 45;
  const p = poly.atS(s);
  const z = -(halfWidth(built, s) + STADIUM_Z_PAD);
  stands.push({
    x: p.x,
    y: ground(built, p.x, z),
    z,
    w: Math.round(26 * sc),
    d: 18,
    height: 7,
    side: -1,
  });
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
      const x = st.x + dx;
      const z = st.z + st.side * (st.d / 2 + 4);
      towers.push({ x, y: Math.min(ground(built, x, z), fy + 40), z, height: h });
    }
  }
  return towers;
}

/**
 * Fence ad boards (Phase 7, critical review L2): standing on the snow just
 * outside both track edges, following the slope, from the knoll to the flat
 * outrun — a grounded broadcast fence and a continuous speed cue. They used
 * to float 1 m above the slope INSIDE the track like loose confetti.
 * Budget = boards per 100 m per side; the tier thins the fence, not its line.
 */
export const FENCE_OFFSET_M = 0.35;

function planFlags(built: BuiltHill, perHundred: number): FlagPlacement[] {
  const poly = built.poly;
  if (perHundred <= 0) return [];
  const from = poly.marks.tableEdgeS + 6;
  const to = poly.marks.outrunFlatS + 25;
  if (to <= from) return [];
  const len = to - from;
  // Long hills (the Abyss) cap the instance count instead of growing forever.
  const count = Math.min(420, Math.max(2, Math.round((len / 100) * perHundred)));
  const flags: FlagPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const s = from + (len * (i + 0.5)) / count;
    const p = poly.atS(s);
    const hw = halfWidth(built, s);
    // Runs of a sponsor colour, like real fences (blocks of 3 boards).
    const color = FLAG_COLORS[Math.floor(i / 3) % FLAG_COLORS.length]!;
    for (const side of [1, -1] as const) {
      flags.push({
        x: p.x,
        y: p.y + 0.48,
        z: side * (hw + FENCE_OFFSET_M),
        color,
        rot: p.angleRad,
      });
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
  const poly = built.poly;
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  const stadiumFromX = endX - 120;
  const stadiumToX = endX + 140;
  const lane = CAMERA_LANE_M * Math.max(1, built.def.kM / 90);
  const trees: TreePlacement[] = [];
  // Spread wider than the profile itself: the visible hillside reaches well
  // past the hill, and trees only in a central strip read as sprinkles.
  const spanX = built.bounds.maxX - built.bounds.minX + 900;
  for (let i = 0; i < budget; i++) {
    const x = built.bounds.minX - 450 + rng.next() * spanX;
    const side = rng.next() < 0.5 ? -1 : 1;
    const near = TREE_CLEARANCE + rng.next() * rng.next() * 260;
    let z = side * (corridorHalf(built, x) + near);
    // Camera side within the hill's span: push the forest beyond the lane.
    if (side > 0 && x > built.bounds.minX - 60 && x < endX + 60) z = Math.max(z, lane + near * 0.5);
    if (x > stadiumFromX && x < stadiumToX) {
      const clear = outrunW + STADIUM_Z_PAD + 20 + 20;
      z = side * Math.max(Math.abs(z), clear);
    }
    trees.push({
      x,
      y: ground(built, x, z) - 0.15,
      z,
      scale: 1.0 + rng.next() * 2.0,
      tint: rng.next(),
    });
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
