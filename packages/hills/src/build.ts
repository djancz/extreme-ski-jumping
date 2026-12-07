import { assertFinite, degToRad } from '@esj/shared';
import type { Polyline, ProfileMarks } from './polyline.ts';
import { createPolyline } from './polyline.ts';
import type { HillDefinition } from './types.ts';
import { validateHill } from './validate.ts';

/** Short straight continuing the table heading past the edge, then the knoll breakover. */
const KNOLL_BREAKOVER_M = 2.0;

/** Result of turning a HillDefinition into sampled geometry. */
export interface BuiltHill {
  def: HillDefinition;
  poly: Polyline;
  /** Solved landing parabola coefficient k (m⁻¹), concave-up (flattens downward). */
  parabolaK: number;
  /** World position of the takeoff table edge (distance-measurement origin). */
  tableEdge: { x: number; y: number };
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

class PointSink {
  xs: number[] = [];
  ys: number[] = [];
  angles: number[] = [];
  curvs: number[] = [];
  s: number[] = [];

  add(x: number, y: number, angleRad: number, curvature: number): void {
    assertFinite(x, 'profile x');
    assertFinite(y, 'profile y');
    const count = this.xs.length;
    if (count > 0) {
      const prevX = this.xs[count - 1] as number;
      const prevY = this.ys[count - 1] as number;
      if (x <= prevX) {
        throw new Error(
          `Profile x not increasing: prev(${prevX.toFixed(4)}, ${prevY.toFixed(4)}) -> new(${x.toFixed(4)}, ${y.toFixed(4)}, φ=${((angleRad * 180) / Math.PI).toFixed(3)}°)`,
        );
      }
      this.s.push((this.s[count - 1] as number) + Math.hypot(x - prevX, y - prevY));
    } else {
      this.s.push(0);
    }
    this.xs.push(x);
    this.ys.push(y);
    this.angles.push(angleRad);
    this.curvs.push(curvature);
  }

  get lastS(): number {
    return this.s[this.s.length - 1] as number;
  }
}

interface Cursor {
  x: number;
  y: number;
  phi: number; // heading (rad, negative = downhill)
}

const LEFT_NORMAL = (phi: number): [number, number] => [-Math.sin(phi), Math.cos(phi)];

function addLine(sink: PointSink, cur: Cursor, phi: number, length: number, step: number): void {
  const n = Math.max(1, Math.ceil(length / step));
  const dx = (Math.cos(phi) * length) / n;
  const dy = (Math.sin(phi) * length) / n;
  for (let i = 0; i < n; i++) {
    cur.x += dx;
    cur.y += dy;
    sink.add(cur.x, cur.y, phi, 0);
  }
  cur.phi = phi;
}

/** Left-turning (concave-up) circular arc sweeping deltaPhi from cur.phi. */
function addArc(
  sink: PointSink,
  cur: Cursor,
  radius: number,
  deltaPhi: number,
  step: number,
): void {
  const phiFrom = cur.phi; // capture once — cur.phi mutates inside the loop
  const [nx, ny] = LEFT_NORMAL(phiFrom);
  const cx = cur.x + radius * nx;
  const cy = cur.y + radius * ny;
  const n = Math.max(2, Math.ceil((radius * Math.abs(deltaPhi)) / step));
  for (let i = 1; i <= n; i++) {
    const phi = phiFrom + (deltaPhi * i) / n;
    const [mx, my] = LEFT_NORMAL(phi);
    cur.x = cx - radius * mx;
    cur.y = cy - radius * my;
    cur.phi = phi;
    sink.add(cur.x, cur.y, phi, 1 / radius);
  }
}

/**
 * Concave-up landing parabola starting at the knoll: heading w(u) = w0 + 2k·u,
 * w0 = −tan(landingStartAngle) (steep), flattening downward. y(u) = y0 + w0·u + k·u².
 * Arc length via the closed-form ∫√(1+w²)du (substitution w = w0 + 2k·u).
 */
function antiDeriv(w: number): number {
  return 0.5 * (w * Math.hypot(1, w) + Math.asinh(w));
}

const arcLenUp = (w0: number, k: number, u: number): number =>
  (antiDeriv(w0 + 2 * k * u) - antiDeriv(w0)) / (2 * k);

/**
 * Solve k so that arc length from the knoll to angle landingAngleAtK equals
 * (kM − KNOLL_BREAKOVER_M). At that point w = −tanθK exactly, giving closed form.
 */
function solveKConcaveUp(w0: number, tanK: number, targetArc: number): number {
  return (antiDeriv(-tanK) - antiDeriv(w0)) / (2 * targetArc);
}

/** Largest u where arcLenUp(w0,k,u) == targetArc (monotone bisection). */
function solveUForArc(w0: number, k: number, targetArc: number): number {
  let lo = 0;
  let hi = 1e7;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (arcLenUp(w0, k, mid) < targetArc) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function buildHill(def: HillDefinition): BuiltHill {
  validateHill(def);
  const g = def.geometry;
  const step = def.hsM >= 1000 ? 1.0 : 0.25;
  const sink = new PointSink();
  const phiIn = -degToRad(g.inrunAngleDeg);
  const cur: Cursor = { x: 0, y: 0, phi: phiIn };
  sink.add(0, 0, phiIn, 0);

  // 1. Inrun straight.
  addLine(sink, cur, phiIn, g.inrunLengthM, step);

  // 2. Transition arc (tangent-continuous inrun → table).
  const phiTable = -degToRad(g.tableAngleDeg);
  addArc(sink, cur, g.transitionRadiusM, phiTable - phiIn, step);

  // 3. Takeoff table straight, then short knoll breakover continuing its heading.
  addLine(sink, cur, phiTable, g.tableLengthM, step);
  const tableEdgeS = sink.lastS;
  const tableEdge = { x: cur.x, y: cur.y };
  addLine(sink, cur, phiTable, KNOLL_BREAKOVER_M, step);

  // 4. Concave-up landing parabola from the knoll, fitted to the K-point.
  const w0 = -Math.tan(degToRad(g.landingStartAngleDeg));
  const curveArcForK = def.kM - KNOLL_BREAKOVER_M;
  const k = solveKConcaveUp(w0, Math.tan(degToRad(g.landingAngleAtKDeg)), curveArcForK);
  const curveArcTotal = def.hsM - KNOLL_BREAKOVER_M;
  const uMax = solveUForArc(w0, k, curveArcTotal);
  const anchor = { x: cur.x, y: cur.y };
  const parabolaSteps = Math.min(6000, Math.max(400, Math.round(uMax / step)));
  for (let i = 1; i <= parabolaSteps; i++) {
    const u = (uMax * i) / parabolaSteps;
    const w = w0 + 2 * k * u;
    cur.x = anchor.x + u;
    cur.y = anchor.y + w0 * u + k * u * u;
    cur.phi = Math.atan(w);
    const curvature = (2 * k) / Math.pow(1 + w * w, 1.5); // concave-up ⇒ positive
    sink.add(cur.x, cur.y, cur.phi, curvature);
  }
  const hsPointS = tableEdgeS + def.hsM;

  // 5. Outrun roll-out arc to horizontal, then flat outrun.
  const marks: ProfileMarks = {
    tableEdgeS,
    kPointS: tableEdgeS + def.kM,
    hsPointS,
    outrunStartS: hsPointS,
    outrunFlatS: hsPointS,
    endS: 0,
  };
  addArc(sink, cur, g.outrunArcRadiusM, -cur.phi, step);
  marks.outrunFlatS = sink.lastS;
  addLine(sink, cur, 0, g.outrunFlatLengthM, step);
  marks.endS = sink.lastS;

  const poly = createPolyline(
    Float64Array.from(sink.xs),
    Float64Array.from(sink.ys),
    Float64Array.from(sink.angles),
    Float64Array.from(sink.curvs),
    Float64Array.from(sink.s),
    marks,
  );

  // FIS drop-ratio design rule for real hills: vertical drop h over horizontal
  // distance n from the table edge to the K-point ≈ 0.50–0.55 on normal hills.
  if (def.category === 'normal') {
    const kPt = poly.atS(marks.kPointS);
    const ratio = (tableEdge.y - kPt.y) / (kPt.x - tableEdge.x);
    if (ratio < 0.45 || ratio > 0.62) {
      throw new Error(
        `Invalid hill ${def.id}: K-point drop ratio h/n=${ratio.toFixed(3)} outside FIS normal-hill rule (0.45–0.62)`,
      );
    }
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const y of sink.ys) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return {
    def,
    poly,
    parabolaK: k,
    tableEdge,
    bounds: { minX: 0, maxX: cur.x, minY, maxY },
  };
}

/** Jump distance per real rules: arc length along the landing curve from table edge. */
export function distanceFromEdge(hill: BuiltHill, contactS: number): number {
  return Math.max(0, contactS - hill.poly.marks.tableEdgeS);
}
