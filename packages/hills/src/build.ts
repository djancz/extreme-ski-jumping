import { assertFinite, degToRad } from '@esj/shared';
import type { Polyline, ProfileMarks } from './polyline.ts';
import { createPolyline } from './polyline.ts';
import type { HillDefinition } from './types.ts';
import { validateHill } from './validate.ts';

/** Result of turning a HillDefinition into sampled geometry. */
export interface BuiltHill {
  def: HillDefinition;
  poly: Polyline;
  /** Solved landing parabola coefficient k (m⁻¹): y = y_e + m₀·u − k·u². */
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
      const prevA = this.angles[count - 1] as number;
      if (x <= prevX) {
        throw new Error(
          `Profile x not increasing: prev(${prevX.toFixed(4)}, ${prevY.toFixed(4)}, φ=${((prevA * 180) / Math.PI).toFixed(3)}°) -> new(${x.toFixed(4)}, ${y.toFixed(4)}, φ=${((angleRad * 180) / Math.PI).toFixed(3)}°)`,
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
    return this.s[this.s.length - 1] ?? 0;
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

/** Left-turning (concave-up) circular arc from cur.phi toward cur.phi + deltaPhi. */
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
 * Parabolic landing y(u) = y0 + m0·u − k·u² (u = x − x0), heading angle atan(dy/dx).
 * Arc length uses the closed-form integral ∫√(1+w²)du with w = m0 − 2k·u.
 */
function antiDeriv(w: number): number {
  return 0.5 * (w * Math.hypot(1, w) + Math.asinh(w));
}
function parabolaArcLen(m0: number, k: number, u1: number): number {
  return (antiDeriv(m0) - antiDeriv(m0 - 2 * k * u1)) / (2 * k);
}
/** Horizontal run u at which the landing slope reaches angle theta (rad below horizontal).
 * Heading satisfies atan(m0 − 2k·u) = −θ  ⇒  u = (tanθ + m0) / (2k), with m0 = −tan(table). */
const uAtAngle = (m0: number, k: number, tanTheta: number): number => (tanTheta + m0) / (2 * k); // requires tanθ > |m0| (validated)

/** Solve parabola curvature k so the arc length from the table edge to angle landingK equals kM. */
function solveParabolaK(m0: number, tanK: number, targetArc: number): number {
  let lo = 1e-10;
  let hi = 10;
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2;
    const arc = parabolaArcLen(m0, mid, uAtAngle(m0, mid, tanK));
    if (arc > targetArc) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function buildHill(def: HillDefinition): BuiltHill {
  validateHill(def);
  const g = def.geometry;
  const step = def.hsM >= 1000 ? 1.0 : 0.25;
  const sink = new PointSink();
  const cur: Cursor = { x: 0, y: 0, phi: 0 };
  sink.add(0, 0, 0, 0);

  // 1. Inrun straight.
  const phiIn = -degToRad(g.inrunAngleDeg);
  addLine(sink, cur, phiIn, g.inrunLengthM, step);

  // 2. Transition arc (tangent-continuous inrun → table).
  const phiTable = -degToRad(g.tableAngleDeg);
  addArc(sink, cur, g.transitionRadiusM, phiTable - phiIn, step);

  // 3. Takeoff table straight.
  addLine(sink, cur, phiTable, g.tableLengthM, step);
  const tableEdgeS = sink.lastS;
  const tableEdge = { x: cur.x, y: cur.y };

  // 4. Landing parabola, fitted so slope = landingAngleAtKDeg at arc length kM from the edge.
  const m0 = Math.tan(phiTable);
  const k = solveParabolaK(m0, Math.tan(degToRad(g.landingAngleAtKDeg)), def.kM);
  const uEnd = uAtAngle(m0, k, Math.tan(degToRad(g.landingEndAngleDeg)));
  const arcEnd = parabolaArcLen(m0, k, uEnd);
  if (arcEnd >= def.hsM) {
    throw new Error(
      `Hill '${def.id}': landing end angle ${g.landingEndAngleDeg}° reached only at ` +
        `${arcEnd.toFixed(1)} m — the profile never arrives at HS=${def.hsM} ` +
        `(lower landingEndAngleDeg)`,
    );
  }
  const parabolaSteps = Math.min(4000, Math.max(300, Math.round(uEnd / step)));
  for (let i = 1; i <= parabolaSteps; i++) {
    const u = (uEnd * i) / parabolaSteps;
    const w = m0 - 2 * k * u;
    cur.x = tableEdge.x + u;
    cur.y = tableEdge.y + m0 * u - k * u * u;
    cur.phi = Math.atan(w);
    const curvature = (-2 * k) / Math.pow(1 + w * w, 1.5);
    sink.add(cur.x, cur.y, cur.phi, curvature);
  }

  // 5. Constant-angle landing end straight, arriving exactly at HS.
  const phiEnd = -degToRad(g.landingEndAngleDeg);
  addLine(sink, cur, phiEnd, def.hsM - arcEnd, step);
  const hsPointS = tableEdgeS + def.hsM;

  // 6. Outrun roll-out arc to horizontal, then flat outrun.
  const marks: ProfileMarks = {
    tableEdgeS,
    kPointS: tableEdgeS + def.kM,
    hsPointS,
    outrunStartS: hsPointS,
    outrunFlatS: hsPointS, // updated below
    endS: 0,
  };
  addArc(sink, cur, g.outrunArcRadiusM, -phiEnd, step);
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
