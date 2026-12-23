import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { realGround, venueOf } from './surroundings-store.ts';

/**
 * Venue terrain (Phase 7 WP5, critical review L1) — pure math, no Three.js.
 *
 * Before Phase 7 the hill was a 14 m ribbon extruded with vertical skirts down
 * to a flat floor: a floating white aqueduct, with the inrun a full-screen
 * wall on flying hills and the forest standing far below the slope. Real
 * landing hills are cut into a hillside, and real inruns ride an embankment
 * or a tower above the ground. `terrainHeight` describes that ground for ANY
 * hill purely from its built profile (hard invariant 3 — hills are data):
 *
 *  - Track corridor of the landing hill / outrun: the profile itself, 5 cm
 *    under the snow strip, so terrain can never poke through the track.
 *  - Under the inrun: a natural slope continuing the landing hill upward,
 *    always at least `inrunClearanceM` under the deck (embankment on gentle
 *    inruns, a tower where the inrun is steeper than the ground).
 *  - Beyond the corridor: a smoothstep blend into rolling hillside — a
 *    smoothed ground line, a shallow berm, a valley rise away from the axis
 *    and seeded low-frequency noise (shared RNG; deterministic per hill id).
 *  - Past the outrun: the flat valley floor.
 *  - Real hills: all of it fades into the real terrain a little way out.
 *
 * The camera side (+z) rises later and lower than the far side, so the
 * broadcast lanes stay open; cameras additionally clamp to this height.
 */

/**
 * How much bigger than a K90 normal hill a venue is drawn: camera distances,
 * terrain features, clearances. Capped just above ski flying — on the giant
 * hills the jumper is still 1.8 m tall, and a camera 46× further out than on a
 * normal hill showed a dot over a featureless plane (Phase 8).
 */
export function venueScale(built: BuiltHill): number {
  return Math.min(2.4, Math.max(1, built.def.kM / 90));
}

/** Hills far beyond ski flying: sparser markings, bigger boards, live distance. */
export const GIANT_HS_M = 400;

/** Half-width of the jump track at arc position s (m). */
export function halfWidth(built: BuiltHill, s: number): number {
  const m = built.poly.marks;
  if (s <= m.tableEdgeS) return 1.4; // narrow inrun track
  const toOutrun = Math.min(1, Math.max(0, (s - m.outrunStartS) / 40));
  return 6 + toOutrun * 8; // 6 → 14 m
}

/** Track half-width at horizontal position x (clamped to the profile). */
export function halfWidthAtX(built: BuiltHill, x: number): number {
  const poly = built.poly;
  const cx = Math.min(poly.xs[poly.pointCount - 1]!, Math.max(poly.xs[0]!, x));
  return halfWidth(built, poly.atX(cx).s);
}

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Seeded 2-D value noise in [-1, 1] (presentation only). */
function makeNoise2D(seed: number): (x: number, z: number) => number {
  const N = 256;
  const rng = createRng(seed);
  const lattice = new Float64Array(N * N);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next() * 2 - 1;
  const at = (i: number, j: number): number => lattice[(i & (N - 1)) * N + (j & (N - 1))]!;
  return (x: number, z: number): number => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const tx = x - xi;
    const tz = z - zi;
    const u = tx * tx * (3 - 2 * tx);
    const v = tz * tz * (3 - 2 * tz);
    const a = at(xi, zi) + (at(xi + 1, zi) - at(xi, zi)) * u;
    const b = at(xi, zi + 1) + (at(xi + 1, zi + 1) - at(xi, zi + 1)) * u;
    return a + (b - a) * v;
  };
}

/**
 * Half-width of the flat corridor the track sits in (m): the track plus a
 * shoulder (the fence line on the landing hill, the deck footprint inrun-side).
 */
export function corridorHalf(built: BuiltHill, x: number): number {
  return x < built.tableEdge.x ? halfWidthAtX(built, x) + 3 : halfWidthAtX(built, x) + 2.4;
}

export interface Terrain {
  /** Ground height at world (x, z). */
  height(x: number, z: number): number;
  /** Ground line along the hill axis (what the corridor/inrun sit on). */
  groundLine(x: number): number;
  /** Clearance under the inrun deck at x (m; 0 on the landing hill). */
  inrunClearance(x: number): number;
  /** Horizontal extent the terrain mesh should cover. */
  extent: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Table edge x (ground steps down under the table lip here). */
  edgeX: number;
}

/** Minimum gap between the inrun deck and the ground (m). */
export function inrunClearanceM(built: BuiltHill): number {
  if (venueOf(built)?.inrun === 'slope') return 0.9; // lies on the hillside
  return 2.2 + Math.min(300, built.def.kM) * 0.012; // ~3.3 m at K90, ~4.6 m at K200
}

const cache = new WeakMap<BuiltHill, Terrain>();

/** Build (and cache) the terrain description for a built hill. */
export function terrainFor(built: BuiltHill): Terrain {
  const hit = cache.get(built);
  if (hit) return hit;
  const poly = built.poly;
  const n = poly.pointCount;
  const x0 = poly.xs[0]!;
  const xEnd = poly.xs[n - 1]!;
  const yEnd = poly.ys[n - 1]!;
  const edge = built.tableEdge;
  const span = xEnd - x0;
  const scale = venueScale(built);
  const clear = inrunClearanceM(built);
  const landingStart = (built.def.geometry.landingStartAngleDeg * Math.PI) / 180;
  // Natural slope under the inrun: a little gentler than the knoll.
  // Jumps on a tower of their own stand on flatter ground, one laid on the
  // hillside follows it all the way up.
  const style = venueOf(built)?.inrun ?? 'truss';
  const groundTan =
    style === 'slope'
      ? 10
      : style === 'truss'
        ? Math.tan(Math.max(0.35, landingStart - (6 * Math.PI) / 180))
        : 0.13;
  const profileY = (x: number): number => poly.atX(Math.min(xEnd, Math.max(x0, x))).y;

  const groundLine = (x: number): number => {
    if (x >= edge.x) return x > xEnd ? yEnd : profileY(x);
    const natural = edge.y - clear + (edge.x - x) * groundTan;
    const underDeck = profileY(x) - clear - Math.max(0, (edge.x - x) * 0.02);
    let g = Math.min(natural, underDeck);
    if (x < x0) {
      // Behind the start: the mountain keeps rising, gently.
      const g0 = Math.min(edge.y - clear + (edge.x - x0) * groundTan, profileY(x0) - clear);
      g = g0 + (x0 - x) * (style === 'slope' ? 0.4 : style === 'truss' ? 0.25 : 0.05);
    }
    return g;
  };

  // Smoothed ground line for the hillside. The step under the table lip becomes a
  // ramp first: averaged as a step, it left a crease across the whole slope.
  const RAMP: [number, number] = [edge.x - 16, edge.x + 8];
  const rampY: [number, number] = [groundLine(RAMP[0]), groundLine(RAMP[1])];
  const rampedLine = (x: number): number =>
    x <= RAMP[0] || x >= RAMP[1]
      ? groundLine(x)
      : rampY[0] + ((rampY[1] - rampY[0]) * (x - RAMP[0])) / (RAMP[1] - RAMP[0]);
  const SMOOTH_M = 18 * scale;
  const smoothLine = (x: number): number => {
    let sum = 0;
    for (let i = -3; i <= 3; i++) sum += rampedLine(x + (i * SMOOTH_M) / 3);
    return sum / 7;
  };

  const noise = makeNoise2D(hashString('terrain:' + built.def.id));

  const extent = {
    minX: x0 - Math.max(300, span * 0.6),
    maxX: xEnd + Math.max(450, span * 0.8),
    minZ: -Math.max(420, span * 0.7),
    maxZ: Math.max(420, span * 0.7),
  };
  // Real terrain takes over from this far off the track to where it is all real,
  // well inside the edge of the near mesh.
  const real = realGround(built);
  const realFrom = 45 * scale;
  const realTo = Math.min(230 * scale, extent.maxZ * 0.85, 300);

  const height = (x: number, z: number): number => {
    const made = madeHeight(x, z);
    if (!real) return made;
    const dx = Math.max(x0 - x, 0, x - xEnd);
    const dz = Math.max(0, Math.abs(z) - easedHalf(x));
    const k = smoothstep(realFrom, realTo, Math.hypot(dx, dz));
    return k <= 0 ? made : made + (real.height(x, z) - made) * k;
  };

  // The corridor widens in one step at the table edge. Everything beside it uses
  // this eased width instead, or the step would run on across the whole slope.
  const narrow = corridorHalf(built, edge.x - 1);
  const easedHalf = (x: number): number => {
    const w = corridorHalf(built, x);
    if (x >= edge.x || x < edge.x - 30) return w;
    const wide = corridorHalf(built, edge.x + 0.1);
    return w + (wide - narrow) * smoothstep(edge.x - 30, edge.x, x);
  };

  const madeHeight = (x: number, z: number): number => {
    const az = Math.abs(z);
    const core = groundLine(x) - (x >= edge.x && x <= xEnd ? 0.05 : 0);
    if (az <= corridorHalf(built, x)) return core;
    const w = easedHalf(x);
    // Shallow berm beside the landing hill (dug-in slope), then hillside.
    const blend = smoothstep(w, w + 26 * scale, az);
    const berm = 1.6 * smoothstep(edge.x, edge.x + 30, x) * smoothstep(w, w + 10, az);
    const side = z >= 0 ? 1 : -1;
    // Valley walls: the far side (−z) climbs sooner and higher than the camera side.
    const riseStart = (side < 0 ? 40 : 75) * scale;
    const riseK = side < 0 ? 0.22 : 0.12;
    const rise = Math.max(0, az - riseStart) * riseK;
    const amp = (2.5 + Math.min(18, az * 0.06)) * smoothstep(w + 6, w + 60, az);
    const nz =
      noise(x / (70 * scale), z / (70 * scale)) * 0.7 +
      noise(x / (23 * scale) + 17.3, z / (23 * scale) - 4.1) * 0.3;
    const hillside = smoothLine(x) + berm + rise + nz * amp;
    return core + (hillside - core) * blend + berm * (1 - blend);
  };

  const t: Terrain = {
    height,
    groundLine,
    inrunClearance: (x: number): number => (x < edge.x ? profileY(x) - groundLine(x) : 0),
    extent,
    edgeX: edge.x,
  };
  cache.set(built, t);
  return t;
}

/** Drop the cached description, after the real terrain of the hill has arrived. */
export function forgetTerrain(built: BuiltHill): void {
  cache.delete(built);
}

/** Convenience: terrain height for a built hill. */
export function terrainHeight(built: BuiltHill, x: number, z: number): number {
  return terrainFor(built).height(x, z);
}
