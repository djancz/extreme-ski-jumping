/**
 * Arc-length parameterized hill cross-section with O(log n) surface queries.
 * xs are strictly increasing (headings stay between -40° and 0°), so both
 * position-x and arc-length lookups are plain binary searches.
 */

export interface SurfacePoint {
  x: number;
  y: number;
  /** Heading below horizontal, radians (negative = descending). */
  angleRad: number;
  /** Signed curvature (1/m); positive = curving toward horizontal (concave up). */
  curvature: number;
  /** Upward surface normal. */
  nx: number;
  ny: number;
  /** Arc length from profile start (m). */
  s: number;
}

export interface ProfileMarks {
  /** Arc length of the takeoff table edge — origin of distance measurement. */
  tableEdgeS: number;
  /** tableEdgeS + K (m). */
  kPointS: number;
  /** tableEdgeS + HS (m). */
  hsPointS: number;
  /** Start of the outrun roll-out arc. */
  outrunStartS: number;
  /** Start of the flat outrun. */
  outrunFlatS: number;
  /** End of the profile. */
  endS: number;
}

export interface Polyline {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly anglesRad: Float64Array;
  readonly curvatures: Float64Array;
  readonly s: Float64Array;
  readonly marks: ProfileMarks;
  readonly lengthM: number;
  readonly pointCount: number;
  /** Surface at horizontal position x. */
  atX(x: number): SurfacePoint;
  /** Surface at arc length s from profile start. */
  atS(s: number): SurfacePoint;
}

export function createPolyline(
  xs: Float64Array,
  ys: Float64Array,
  anglesRad: Float64Array,
  curvatures: Float64Array,
  s: Float64Array,
  marks: ProfileMarks,
): Polyline {
  const n = xs.length;

  function search(arr: Float64Array, v: number, what: string): number {
    if (n === 0 || v < (arr[0] as number) || v > (arr[n - 1] as number)) {
      throw new Error(
        `Hill profile query out of range: ${what}=${v} (domain ${arr[0]}…${arr[n - 1]})`,
      );
    }
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((arr[mid] as number) <= v) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  function interp(i: number, key: Float64Array, v: number): SurfacePoint {
    const a0 = arr(key, i);
    const a1 = arr(key, i + 1);
    const u = a1 === a0 ? 0 : (v - a0) / (a1 - a0);
    const angleRad = arr(anglesRad, i) + (arr(anglesRad, i + 1) - arr(anglesRad, i)) * u;
    return {
      x: arr(xs, i) + (arr(xs, i + 1) - arr(xs, i)) * u,
      y: arr(ys, i) + (arr(ys, i + 1) - arr(ys, i)) * u,
      angleRad,
      curvature: arr(curvatures, i) + (arr(curvatures, i + 1) - arr(curvatures, i)) * u,
      nx: -Math.sin(angleRad),
      ny: Math.cos(angleRad),
      s: arr(s, i) + (arr(s, i + 1) - arr(s, i)) * u,
    };
  }

  return {
    xs,
    ys,
    anglesRad,
    curvatures,
    s,
    marks,
    get lengthM() {
      return arr(s, n - 1);
    },
    get pointCount() {
      return n;
    },
    atX(x: number) {
      return interp(search(xs, x, 'x'), xs, x);
    },
    atS(sValue: number) {
      return interp(search(s, sValue, 's'), s, sValue);
    },
  };
}

function arr(a: Float64Array, i: number): number {
  const v = a[i];
  if (v === undefined) throw new Error(`Polyline index ${i} out of bounds`);
  return v;
}
