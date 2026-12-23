/**
 * Terrain around a real hill, as the client gets it: heights above sea level on a
 * fan of rays around the table edge. Ray 0 points down the jump, rays turn toward
 * its right side; rings grow with distance, so near slopes and far summits take
 * about the same room in the picture.
 *
 * File: 'ESTJ', rays and rings (uint16), heights in quarter metres (int16), one
 * water bit per point. All little-endian.
 */
export const SURROUND = { rays: 256, rings: 72, minM: 140, maxM: 22_000 } as const;

export function surroundRadius(ring: number): number {
  const { rings, minM, maxM } = SURROUND;
  return minM * (maxM / minM) ** (ring / (rings - 1));
}

const MAGIC = 0x4a54_5345; // 'ESTJ' read as a little-endian uint32
const HEAD = 8;

export function encodeSurroundings(heights: Float32Array, water: Uint8Array): Uint8Array {
  const { rays, rings } = SURROUND;
  const n = rays * rings;
  if (heights.length !== n || water.length !== n) throw new Error('surroundings: wrong size');
  const out = new Uint8Array(HEAD + n * 2 + Math.ceil(n / 8));
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint16(4, rays, true);
  view.setUint16(6, rings, true);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(heights[i]!)) throw new Error('surroundings: height is not finite');
    view.setInt16(HEAD + i * 2, Math.round(heights[i]! * 4), true);
    if (water[i]) out[HEAD + n * 2 + (i >> 3)]! |= 1 << (i & 7);
  }
  return out;
}

export class Surroundings {
  /** Metres above sea level, ray by ray. */
  readonly heights: Float32Array;
  readonly water: Uint8Array;

  private constructor(heights: Float32Array, water: Uint8Array) {
    this.heights = heights;
    this.water = water;
  }

  /** Null for anything that is not such a file. */
  static decode(data: ArrayBuffer): Surroundings | null {
    const { rays, rings } = SURROUND;
    const n = rays * rings;
    if (data.byteLength !== HEAD + n * 2 + Math.ceil(n / 8)) return null;
    const view = new DataView(data);
    if (
      view.getUint32(0, true) !== MAGIC ||
      view.getUint16(4, true) !== rays ||
      view.getUint16(6, true) !== rings
    )
      return null;
    const heights = new Float32Array(n);
    const water = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      heights[i] = view.getInt16(HEAD + i * 2, true) / 4;
      water[i] = (view.getUint8(HEAD + n * 2 + (i >> 3)) >> (i & 7)) & 1;
    }
    return new Surroundings(heights, water);
  }

  /** Height above sea level `along` metres down the jump and `right` of it. */
  heightAt(along: number, right: number): number {
    const { rays, rings, minM, maxM } = SURROUND;
    const r = Math.min(maxM, Math.max(minM, Math.hypot(along, right)));
    const j = Math.min(rings - 1.0001, (Math.log(r / minM) / Math.log(maxM / minM)) * (rings - 1));
    const turn = Math.atan2(right, along) / (Math.PI * 2);
    const i = ((turn + 1) % 1) * rays;
    const i0 = Math.floor(i) % rays;
    const i1 = (i0 + 1) % rays;
    const j0 = Math.floor(j);
    const at = (a: number, b: number): number => this.heights[a * rings + b]!;
    const fi = i - Math.floor(i);
    const fj = j - j0;
    return (
      (at(i0, j0) * (1 - fj) + at(i0, j0 + 1) * fj) * (1 - fi) +
      (at(i1, j0) * (1 - fj) + at(i1, j0 + 1) * fj) * fi
    );
  }
}
