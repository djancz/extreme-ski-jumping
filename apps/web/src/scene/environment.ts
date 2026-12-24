import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { planFloods } from './floodlights.ts';
import {
  corridorHalf,
  halfWidth,
  halfWidthAtX,
  terrainFor,
  GIANT_HS_M,
  venueScale,
} from './terrain.ts';
import {
  ACCENT_COLORS,
  CROWD_COLORS,
  drawPerson,
  facing,
  MOODS,
  type PersonLook,
  type PlacedPerson,
} from './people-look.ts';
import type { QualityTier } from './scene.ts';
import { laneOverlap, neighbourLanes } from './venue-plan.ts';
import { woodsOf } from './woods.ts';

export { CROWD_COLORS, halfWidthAtX };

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
  /** Front platform height above y; terraces climb from there (WP8). */
  height: number;
  /** Which side of the track (sign of z). */
  side: 1 | -1;
  /** Cantilever roof over the back rows (main stadium stands). */
  roof: boolean;
}

export interface CrowdPlacement extends PlacedPerson {
  /** Row from the front of the stand; the renderer details the front ones. */
  row: number;
  /** Index of the stand they are on. */
  stand: number;
}

/** A working corner of the venue: people plus the thing they work with. */
export interface StaffPlacement {
  people: PlacedPerson[];
  /** TV cameras on tripods. */
  cameras: { x: number; y: number; z: number; yaw: number }[];
  /** Coaches' platform beside the knoll: deck centre, size and legs. */
  platform: { x: number; y: number; z: number; w: number; d: number; ground: number } | null;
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
  /** Fans standing behind the fence of the run-out, far side only. */
  fence: PlacedPerson[];
  staff: StaffPlacement;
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
  { trees: number; crowd: number; fence: number; flags: number; crowdSpacing: number }
> = {
  // flags = fence ad boards per 100 m per side (43 ≈ a continuous 2.3 m fence).
  low: { trees: 700, crowd: 480, fence: 60, flags: 36, crowdSpacing: 1.4 },
  medium: { trees: 1700, crowd: 1800, fence: 260, flags: 42, crowdSpacing: 1.15 },
  high: { trees: 3200, crowd: 3600, fence: 420, flags: 44, crowdSpacing: 0.92 },
};

/**
 * Stand terraces (WP8): fixed step depth/rise from the front platform to the
 * back wall. The crowd stands ON these steps — the old flat deck had the
 * spectators floating up to 10 m above it in invisible rows.
 */
export const TERRACE_STEP_D = 0.85;
export const TERRACE_STEP_RISE = 0.34;

/** Terrace steps of a stand and the height of its back edge above st.y. */
export function standTerraces(st: StandPlacement): { steps: number; backH: number } {
  const steps = Math.max(1, Math.floor(st.d / TERRACE_STEP_D));
  return { steps, backH: st.height + steps * TERRACE_STEP_RISE };
}

/** Roof clearance above the back terrace and slab thickness (m). */
export const STAND_ROOF_GAP = 3.0;
export const STAND_ROOF_T = 0.4;

/** Highest point of a stand's structure above st.y (roof slab top or back wall). */
export function standTopH(st: StandPlacement): number {
  const { backH } = standTerraces(st);
  return st.roof ? backH + STAND_ROOF_GAP + STAND_ROOF_T : backH + 1.2;
}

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
 * Grandstands: two roofed main stands beyond the outrun end (the fan-POV end)
 * and one open flanking stand at the outrun transition, all outside the track
 * corridor. Terraced (WP8): `height` is the front platform, rows climb back.
 */
function planStands(built: BuiltHill): StandPlacement[] {
  const poly = built.poly;
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  // Stadium scale follows the hill: Kulm deserves bigger terraces than proto.
  const sc = Math.sqrt(Math.min(2, Math.max(1, built.def.kM / 90)));
  // …and a junior hill gets shallower terraces (fewer rows, lower roof).
  const small = Math.min(1, Math.max(0.6, built.def.kM / 90));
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
      d: Math.round(20 * small),
      height: 2.2,
      side,
      roof: true,
    });
  }
  // Flanking stand at the outrun transition — far side only (−z), out of
  // every camera lane; its base sits on the hillside. WP8: it used to stand
  // beside the lower landing hill near K, exactly where the side and chase
  // rigs look past a jumper in mid-flight, and the athlete vanished into the
  // crowd behind. Down here it frames the landing and the run-out instead.
  const s = Math.min(poly.marks.outrunStartS + 12, poly.marks.endS - 30);
  const p = poly.atS(s);
  const z = -(halfWidth(built, s) + STADIUM_Z_PAD);
  stands.push({
    x: p.x,
    y: ground(built, p.x, z),
    z,
    w: Math.round(26 * sc),
    d: Math.round(14 * small),
    height: 1.8,
    side: -1,
    roof: false,
  });
  return stands;
}

/** Seeded crowd standing on each stand's terraces, front rows first. */
function planCrowd(
  built: BuiltHill,
  stands: StandPlacement[],
  budget: number,
  spacing: number,
): CrowdPlacement[] {
  const rng = createRng(hashString(built.def.id) ^ 0x51ed);
  const per = Math.ceil(budget / stands.length);
  const crowd: CrowdPlacement[] = [];
  const endX = built.poly.xs[built.poly.pointCount - 1]!;
  for (const [si, st] of stands.entries()) {
    const { steps } = standTerraces(st);
    const cols = Math.floor((st.w - 1) / spacing);
    const rows = Math.floor((st.d - 0.6) / spacing);
    let placed = 0;
    for (let r = 0; r < rows && placed < per; r++) {
      // Depth from the track-facing front edge; each row stands on the step
      // under it (fixed terraces, so every tier's rows sit on real steps).
      const depth = 0.4 + r * spacing + rng.next() * 0.15;
      const step = Math.min(steps - 1, Math.floor(depth / TERRACE_STEP_D));
      for (let c = 0; c < cols && placed < per; c++) {
        const along = (c / Math.max(1, cols - 1) - 0.5) * (st.w - 1 - spacing * 0.5);
        const jx = (rng.next() - 0.5) * 0.35;
        const x = st.x + along + jx;
        const z = st.z - st.side * (st.d / 2) + st.side * depth;
        crowd.push({
          ...drawPerson(rng, built.def.country),
          x,
          y: st.y + st.height + (step + 1) * TERRACE_STEP_RISE,
          z,
          // Everybody watches the landing area, each a little their own way.
          yaw: facing(x, z, Math.min(x - 12, endX - 45), 0) + (rng.next() - 0.5) * 0.5,
          row: r,
          stand: si,
        });
        placed++;
      }
    }
  }
  return crowd;
}

/** Three loose rows of fans behind the run-out fence, on the far (−z) side: the
 *  near side belongs to the cameras. */
function planFence(built: BuiltHill, budget: number): PlacedPerson[] {
  const rng = createRng(hashString(built.def.id) ^ 0x2f3c);
  const poly = built.poly;
  const from = poly.marks.outrunStartS + 25;
  const to = poly.marks.endS - 4;
  const out: PlacedPerson[] = [];
  if (to <= from || budget <= 0) return out;
  const perRow = Math.min(Math.ceil(budget / 3), Math.floor((to - from) / 0.7));
  for (let i = 0; i < perRow * 3 && out.length < budget; i++) {
    const s = from + ((to - from) * (i % perRow) + rng.next()) / perRow;
    const row = Math.floor(i / perRow);
    const person = drawPerson(rng, built.def.country);
    // Room for the board in front of them, and gaps in the crowd.
    if (rng.next() < 0.04 + row * 0.16) continue;
    const x = poly.atS(s).x;
    const z = -(halfWidth(built, s) + 1.5 + row * 0.85 + rng.next() * 0.35);
    out.push({
      ...person,
      x,
      y: ground(built, x, z),
      z,
      yaw: facing(x, z, x - 14, 0) + (rng.next() - 0.5) * 0.6,
    });
  }
  return out;
}

/** Where the judges' tower stands: beside the K point, far side, facing the hill. */
export function judgesTower(built: BuiltHill): {
  x: number;
  z: number;
  /** Ground level and height of the cabin's roof above it. */
  ground: number;
  height: number;
  /** Drop from one judge's window to the next. */
  step: number;
} {
  const poly = built.poly;
  const k = poly.atS(poly.marks.kPointS - Math.min(40, built.def.kM * 0.15));
  const z = -(halfWidth(built, poly.marks.kPointS) + 16 * Math.sqrt(venueScale(built)));
  const g = ground(built, k.x, z);
  return {
    x: k.x,
    z,
    ground: g,
    height: Math.max(9, k.y - g + 8),
    step: Math.min(
      0.6,
      Math.max(0.2, Math.tan(Math.abs(k.angleRad)) * (JUDGES_BOOTH_W / JUDGES_COUNT)),
    ),
  };
}
export const JUDGES_BOOTH_W = 10;
export const JUDGES_COUNT = 5;
export const JUDGES_CABIN_H = 3.4;

/** Vest colours of the hill crew, and team jackets of the coaches. */
const CREW = 0xe8742a;
const TEAM_JACKETS = [0xc8102e, 0x1f4fa8, 0x0a7a4b, 0x20262e, 0xd9e0e8, 0x00205b, 0xe0b02c];

/** Coaches, judges, camera crews and the hill crew at work. */
function planStaff(built: BuiltHill): StaffPlacement {
  const rng = createRng(hashString(built.def.id) ^ 0x57aff);
  const poly = built.poly;
  const m = poly.marks;
  const people: PlacedPerson[] = [];
  const cameras: StaffPlacement['cameras'] = [];
  const add = (
    x: number,
    y: number,
    z: number,
    look: [number, number],
    over: Partial<PersonLook>,
  ): void => {
    people.push({
      ...drawPerson(rng, built.def.country),
      flag: -1,
      mood: MOODS.idle,
      s: 0.95 + rng.next() * 0.1,
      yoke: false,
      ...over,
      x,
      y,
      z,
      yaw: facing(x, z, look[0], look[1]),
    });
  };
  const edge = built.tableEdge;

  // Coaches: a platform beside the knoll, everyone looking up at the table.
  const px = edge.x + 13;
  const pz = -(halfWidthAtX(built, px) + 9);
  const deck = Math.max(ground(built, px, pz) + 1.2, edge.y - 5.5);
  const platform = { x: px, y: deck, z: pz, w: 9, d: 4.2, ground: ground(built, px, pz) - 2 };
  for (let i = 0; i < 14; i++) {
    const row = i % 2;
    add(px - 3.9 + Math.floor(i / 2) * 1.3, deck, pz + 1.2 - row * 1.5, [edge.x - 25, 0], {
      color: TEAM_JACKETS[i % TEAM_JACKETS.length]!,
      mood: i % 5 === 2 ? MOODS.wave : MOODS.idle,
    });
  }

  // Judges behind their windows.
  const tower = judgesTower(built);
  const pitch = JUDGES_BOOTH_W / JUDGES_COUNT;
  for (let i = 0; i < JUDGES_COUNT; i++) {
    const x = tower.x - JUDGES_BOOTH_W / 2 + pitch * (i + 0.5);
    const floor = tower.ground + tower.height - JUDGES_CABIN_H - i * tower.step;
    add(x, floor + 0.12, tower.z + 2.35, [x, 0], {
      color: 0x22324a,
      hat: ACCENT_COLORS.length - 4,
    });
  }

  // Camera crews: at the table, at K, where the jumpers stop.
  const spots: [number, number][] = [
    [m.tableEdgeS - 6, 7],
    [m.kPointS, 4.5],
    [m.outrunFlatS + 18, 4],
  ];
  for (const [s, off] of spots) {
    const p = poly.atS(Math.min(m.endS - 2, s));
    const z = -(halfWidth(built, s) + off);
    const y = ground(built, p.x, z);
    const look: [number, number] = [p.x - 8, 0];
    cameras.push({ x: p.x, y, z, yaw: facing(p.x, z, ...look) });
    const back = facing(p.x, z, ...look);
    add(p.x - Math.sin(back) * 0.75, y, z - Math.cos(back) * 0.75, look, { color: 0x20262e });
  }

  // Hill crew in vests along the landing slope, clear of the flight.
  for (let i = 0; i < 6; i++) {
    const s = m.tableEdgeS + built.def.kM * (0.35 + i * 0.16);
    if (s > m.endS - 6) break;
    const x = poly.atS(s).x;
    const z = -(halfWidth(built, s) + 3.4 + (i % 2) * 0.8);
    add(x, ground(built, x, z), z, [x - 12, 0], { color: CREW, hat: 6 });
  }
  return { people, cameras, platform };
}

const NO_STAFF: StaffPlacement = { people: [], cameras: [], platform: null };

/** Floodlight masts: around the stadium end, and along the hill (floodlights.ts). */
function planTowers(built: BuiltHill, stands: StandPlacement[]): TowerPlacement[] {
  const fy = floorY(built);
  const endX = built.poly.xs[built.poly.pointCount - 1]!;
  const h = 26 + Math.min(300, built.def.kM) / 18;
  const towers: TowerPlacement[] = [];
  const main = stands.filter((s) => Math.abs(s.x - (endX + 28)) < 1);
  for (const st of main) {
    for (const dx of [-st.w / 2 - 3, st.w / 2 + 3]) {
      const x = st.x + dx;
      const z = st.z + st.side * (st.d / 2 + 4);
      towers.push({ x, y: Math.min(ground(built, x, z), fy + 40), z, height: h });
    }
  }
  for (const f of planFloods(built, 4)) {
    // Never through a grandstand: the mast moves behind it.
    const st = stands.find(
      (q) => Math.abs(q.x - f.x) < q.w / 2 + 3 && Math.abs(q.z - f.z) < q.d / 2 + 3,
    );
    const z = st ? st.z + Math.sign(f.z) * (st.d / 2 + 4) : f.z;
    towers.push({ x: f.x, y: ground(built, f.x, z), z, height: f.height });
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
function planTrees(built: BuiltHill, budget: number, stands: StandPlacement[]): TreePlacement[] {
  const rng = createRng(hashString(built.def.id) ^ 0x7ee5);
  const poly = built.poly;
  const endX = poly.xs[poly.pointCount - 1]!;
  const outrunW = halfWidth(built, poly.marks.outrunStartS);
  const stadiumFromX = endX - 120;
  const stadiumToX = endX + 140;
  const lane = CAMERA_LANE_M * venueScale(built);
  const giant = built.def.hsM > GIANT_HS_M;
  const trees: TreePlacement[] = [];
  const booth = judgesTower(built);
  const lanes = neighbourLanes(built);
  // Spread wider than the profile itself: the visible hillside reaches well
  // past the hill, and trees only in a central strip read as sprinkles.
  const spanX = built.bounds.maxX - built.bounds.minX + 900;
  // Forest grows in stands with clearings between them, not evenly.
  const phase = rng.next() * 100;
  const real = woodsOf(built);
  const stand = (x: number, z: number): number =>
    real && Math.abs(z) > 90 * Math.min(1.6, venueScale(built))
      ? 0.06 + 0.94 * real(x, z)
      : 0.5 +
        0.28 * Math.sin(x / 47 + phase + 1.7 * Math.sin(z / 61)) +
        0.28 * Math.sin(z / 39 - phase + 1.3 * Math.sin(x / 83));
  for (let i = 0; i < budget; i++) {
    let x = 0;
    let side = 1;
    let near = 0;
    for (let tries = 0; tries < 6; tries++) {
      x = built.bounds.minX - 450 + rng.next() * spanX;
      side = rng.next() < 0.5 ? -1 : 1;
      // Two thirds close to the hill, the rest covers the hillside behind.
      const wide = rng.next() < 0.34;
      // Giant hills: kilometres of slope for the same budget — keep the forest
      // where the flight passes it.
      const u = rng.next();
      near =
        TREE_CLEARANCE +
        (giant ? u * rng.next() * 130 : wide ? 60 + u * 380 : u * rng.next() * 260);
      if (rng.next() < stand(x, side * near)) break;
    }
    let z = side * (corridorHalf(built, x) + near);
    // Camera side within the hill's span: push the forest beyond the lane.
    if (side > 0 && x > built.bounds.minX - 60 && x < endX + 60) z = Math.max(z, lane + near * 0.5);
    if (x > stadiumFromX && x < stadiumToX) {
      const clear = outrunW + STADIUM_Z_PAD + 20 + 20;
      z = side * Math.max(Math.abs(z), clear);
    }
    // Nothing between the judges and the jumpers, nor in front of the coaches.
    if (side < 0) {
      const inView =
        Math.abs(x - booth.x) < JUDGES_BOOTH_W / 2 + 9 ||
        (x > built.tableEdge.x - 6 && x < built.tableEdge.x + 24);
      if (inView) z = Math.min(z, booth.z - 9);
    }
    // Nor on the slope of the jump next door: outward, never back into the view.
    for (const l of lanes) if (laneOverlap(l, x, z) > 0) z += side * 2.2 * l.half;
    // No tree growing through a stand: push it behind the back wall.
    for (const st of stands) {
      if (Math.sign(z) !== st.side || Math.abs(x - st.x) > st.w / 2 + 5) continue;
      const back = Math.abs(st.z) + st.d / 2 + 5;
      if (Math.abs(z) > Math.abs(st.z) - st.d / 2 - 5 && Math.abs(z) < back) z = st.side * back;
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
    trees: planTrees(built, treeBudget, stands),
    stands,
    crowd: planCrowd(built, stands, Math.round(d.crowd * scale), d.crowdSpacing),
    fence: planFence(built, Math.round(d.fence * scale)),
    staff: scale > 0 ? planStaff(built) : NO_STAFF,
    towers: planTowers(built, stands),
    flags: planFlags(built, Math.round(d.flags * scale)),
  };
}
