import {
  alongRight,
  Surroundings,
  VENUES,
  type BuiltHill,
  type GeoPoint,
  type HillVenue,
} from '@esj/hills';

/**
 * The real terrain around a hill, fetched once per hill (about 40 kB) and tied to
 * the game's own hill: the run-out of both lies at the same height. No Three.js
 * here; `terrain.ts` blends the near slopes into it, `backdrop.ts` draws the rest.
 */
const loaded = new Map<string, Surroundings>();
const pending = new Map<string, Promise<Surroundings | null>>();

export function venueOf(built: BuiltHill): HillVenue | null {
  return Object.hasOwn(VENUES, built.def.id) ? VENUES[built.def.id]! : null;
}

/** What is known right now; null until the file has arrived, or for made-up hills. */
export function surroundingsOf(hillId: string): Surroundings | null {
  return loaded.get(hillId) ?? null;
}

/** Tests and tools hand the data in directly. */
export function registerSurroundings(hillId: string, data: Surroundings): void {
  loaded.set(hillId, data);
}

/** Fetch the surroundings of a hill; resolves to null when there are none. */
export function loadSurroundings(hillId: string): Promise<Surroundings | null> {
  const known = loaded.get(hillId);
  if (known) return Promise.resolve(known);
  if (!Object.hasOwn(VENUES, hillId)) return Promise.resolve(null);
  let p = pending.get(hillId);
  if (!p) {
    p = fetch(`${import.meta.env?.BASE_URL ?? '/'}terrain/${hillId}.bin`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => {
        const data = b && Surroundings.decode(b);
        if (data) loaded.set(hillId, data);
        return data;
      })
      .catch(() => null) // offline: the hill keeps its generated hillside
      .finally(() => pending.delete(hillId));
    pending.set(hillId, p);
  }
  return p;
}

/** Real terrain in the coordinates of the built hill. */
export interface RealGround {
  data: Surroundings;
  venue: HillVenue;
  /** Real ground height at world (x, z). */
  height(x: number, z: number): number;
  /** Metres above sea level of world height 0. */
  seaLevelY: number;
  /** World x/z of a place on the map. */
  locate(p: GeoPoint): { x: number; z: number };
}

export function realGround(built: BuiltHill): RealGround | null {
  const data = surroundingsOf(built.def.id);
  const venue = venueOf(built);
  if (!data || !venue) return null;
  const poly = built.poly;
  const n = poly.pointCount - 1;
  const ex = built.tableEdge.x;
  // Meet at the run-out: that is where the ground of the game is flat and wide.
  const offset = poly.ys[n]! - data.heightAt(poly.xs[n]! - ex, 0);
  return {
    data,
    venue,
    seaLevelY: offset,
    height: (x, z) => data.heightAt(x - ex, z) + offset,
    locate: (p) => {
      const { along, right } = alongRight(venue, p);
      return { x: ex + along, z: right };
    },
  };
}

/**
 * What the opening shot looks up at from the run-out: the nearest landmark that
 * stands above the hill, or null to look at the hill itself.
 */
export function introFocus(built: BuiltHill): { x: number; y: number; z: number } | null {
  const real = realGround(built);
  if (!real) return null;
  const { minX, maxY } = built.bounds;
  let best: { x: number; y: number; z: number; d: number } | null = null;
  for (const l of real.venue.landmarks) {
    const { x, z } = real.locate(l);
    const y = real.height(x, z) + l.heightM * 0.4;
    const d = Math.hypot(x - built.tableEdge.x, z);
    // Behind the hill as seen from below, and higher than its top.
    if (x > minX + 150 || y < maxY || d > 6000 || (best && best.d < d)) continue;
    best = { x, y, z, d };
  }
  return best && { x: best.x, y: best.y, z: best.z };
}
