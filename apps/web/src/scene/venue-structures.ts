import * as THREE from 'three';
import type { BuiltHill, InrunStyle } from '@esj/hills';
import { landmarkParts } from './landmarks.ts';
import { box, boxSpan, loft, mergeParts, partsMesh, prism, type Part } from './mesh-kit.ts';
import { terrainFor } from './terrain.ts';
import { liftPlan, nearLandmarks, neighbourJumps, type NeighbourJump } from './venue-plan.ts';

/**
 * Buildings of the real venues: how the inrun is carried (a concrete tower, a
 * leaning beam, the tower of Bergisel …), the other jumps beside it, the lift.
 * Shapes follow the real ones in outline and proportion only.
 */
const CONCRETE = 0xb9bfc6;
const CONCRETE_DARK = 0x949ca5;
const STEEL = 0x8b9aa9;
const PANEL = 0xe6ebf0;

/** Parts by material: walls, and glass that lights up after dark. */
export interface Structure {
  solid: Part[];
  glass: Part[];
}

/** Mesh name of everything that shines at night (scene.ts sets its glow). */
export const GLOWING = 'windows';

export function glassMesh(parts: Part[]): THREE.Mesh {
  const mesh = new THREE.Mesh(
    mergeParts(parts),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.1,
      emissive: 0xffc37a,
      emissiveIntensity: 0,
    }),
  );
  mesh.name = GLOWING;
  return mesh;
}

const GLASS = 0x35485c;

interface Inrun {
  /** Deck underside at horizontal position x. */
  under(x: number): number;
  ground(x: number): number;
  /** Start and table edge. */
  x0: number;
  x1: number;
  /** Top of the deck at the start. */
  yTop: number;
  halfW: number;
}

/** Outline helper: points along the deck's underside between two shares of it. */
function alongDeck(d: Inrun, from: number, to: number, drop: (f: number) => number, n = 14) {
  return Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const f = from + ((to - from) * i) / n;
    const x = d.x0 + (d.x1 - d.x0) * f;
    return [x, d.under(x) - drop(f)];
  });
}

function startHouse(d: Inrun, w: number, h: number, len: number, out: Structure): void {
  const x = d.x0 - 8.5 - len / 2;
  const y = d.yTop + 3.4;
  out.solid.push(box(len, h, w, x, y + h / 2 - 1.2, 0, PANEL));
  out.solid.push(box(len + 1, 0.4, w + 1, x, y + h - 1, 0, 0xf4f7fa));
  out.glass.push(box(0.2, h * 0.5, w - 1, x + len / 2 + 0.05, y + h * 0.45, 0, GLASS));
  for (const s of [-1, 1])
    out.glass.push(box(len * 0.8, h * 0.32, 0.2, x, y + h * 0.5, (s * w) / 2, GLASS));
}

/** Slim concrete tower with a second pier (Oberstdorf, Lahti, Ruka, Willingen). */
function tower(d: Inrun): Structure {
  const out: Structure = { solid: [], glass: [] };
  const L = d.x1 - d.x0;
  const xt = d.x0 - 7;
  const g = d.ground(xt);
  out.solid.push(boxSpan(6.4, g - 6, d.yTop + 2.6, 5.4, xt, 0, CONCRETE));
  out.solid.push(boxSpan(3.2, g - 6, d.yTop + 6, 3, xt - 4.4, 0, CONCRETE_DARK));
  const levels = Math.max(2, Math.floor((d.yTop - g) / 7));
  for (let i = 1; i < levels; i++)
    out.glass.push(box(0.2, 1.6, 1.4, xt - 6.05, g + i * 7, 0, GLASS));
  for (const f of [0.34, 0.66]) {
    const x = d.x0 + L * f;
    if (d.under(x) - d.ground(x) < 3) continue;
    out.solid.push(boxSpan(2.2, d.ground(x) - 4, d.under(x), 3.6, x, 0, CONCRETE));
  }
  // Box girder under the deck, deepest over the first pier.
  const depth = (f: number): number => 0.5 + 2.1 * Math.max(0, 1 - Math.abs(f - 0.3) / 0.62);
  out.solid.push(
    prism(
      [...alongDeck(d, 0, 0.94, () => -0.1), ...alongDeck(d, 0, 0.94, depth).reverse()],
      2.6,
      'x',
      0,
      0,
      CONCRETE_DARK,
    ),
  );
  startHouse(d, 7, 5.4, 8, out);
  return out;
}

/** One leaning beam growing out of the hillside, free at the top (Heini Klopfer). */
function leaning(d: Inrun): Structure {
  const out: Structure = { solid: [], glass: [] };
  const L = d.x1 - d.x0;
  const foot = d.x0 + L * 0.6;
  const g = d.ground(foot);
  out.solid.push(
    prism(
      [
        ...alongDeck(d, -0.03, 0.72, () => -0.1),
        [foot + 9, g - 5],
        [foot - 6, g - 5],
        ...alongDeck(d, -0.03, 0.5, (f) => 1.4 + 10 * Math.max(0, f) ** 1.3).reverse(),
      ],
      3.4,
      'x',
      0,
      0,
      CONCRETE,
    ),
  );
  const x = d.x0 - 7;
  out.solid.push(box(11, 8, 6.4, x - 2, d.yTop + 1.8, 0, CONCRETE_DARK));
  startHouse(d, 7.4, 5, 9, out);
  return out;
}

/** The tower of Bergisel: a square shaft, a glazed head bending over the inrun and
 *  a trussed bridge down to the table. */
function bergisel(d: Inrun): Structure {
  const out: Structure = { solid: [], glass: [] };
  const L = d.x1 - d.x0;
  const xt = d.x0 - 10;
  const g = d.ground(xt);
  out.solid.push(boxSpan(7, g - 6, d.yTop + 5, 7, xt, 0, CONCRETE));
  const ring = (y: number, r: number, x: number) => ({ y, rx: r * 1.15, rz: r, x });
  const y = d.yTop + 4;
  const paint = (rings: Parameters<typeof loft>[0], c: number): Part =>
    tint(loft(rings, 20, true).translate(xt, 0, 0), c);
  out.solid.push(paint([ring(y - 1, 4.6, 0), ring(y + 1.6, 7.2, 0.8)], 0x5f6b78));
  out.glass.push(paint([ring(y + 1.6, 7.3, 0.8), ring(y + 5.2, 7.9, 1.6)], GLASS));
  out.solid.push(paint([ring(y + 5.2, 8.3, 1.6), ring(y + 6.4, 8.1, 2.2)], 0xdfe5ea));
  out.glass.push(paint([ring(y + 6.4, 6.6, 2.2), ring(y + 9.2, 6.9, 3)], GLASS));
  out.solid.push(
    paint([ring(y + 9.2, 7.3, 3), ring(y + 10.6, 5.4, 3.8), ring(y + 11.2, 2, 4.2)], 0x5f6b78),
  );
  // Bridge: lower chord sagging under the deck, verticals between them.
  const sag = (f: number): number => 0.8 + 6.2 * Math.sin(Math.PI * Math.min(1, Math.max(0, f)));
  for (const z of [-1.5, 1.5]) {
    out.solid.push(
      prism(
        [
          ...alongDeck(d, -0.05, 0.97, sag),
          ...alongDeck(d, -0.05, 0.97, (f) => sag(f) - 0.55).reverse(),
        ],
        0.35,
        'x',
        0,
        z,
        STEEL,
      ),
    );
    for (let i = 0; i <= 14; i++) {
      const f = i / 14.5;
      const x = d.x0 + L * f;
      out.solid.push(boxSpan(0.3, d.under(x) - sag(f), d.under(x), 0.3, x, z, STEEL));
    }
  }
  return out;
}

/** Wedge-shaped cantilever clad in pale panels (Garmisch), or in a steel mesh with
 *  a raised far wall and a lounge at the top (Holmenkollen). */
function cantilever(d: Inrun, mesh: boolean): Structure {
  const out: Structure = { solid: [], glass: [] };
  const L = d.x1 - d.x0;
  const skin = mesh ? 0xa3aeb9 : PANEL;
  const depth = (f: number): number =>
    mesh
      ? 2.4 + 5.6 * Math.max(0, Math.min(1, f / 0.75)) ** 1.2
      : 1.2 + 8 * Math.sin(Math.PI * Math.min(1, Math.max(0, f * 0.95 + 0.03))) ** 1.4;
  out.solid.push(
    prism(
      [
        ...alongDeck(d, -0.06, 0.93, () => -0.15),
        ...alongDeck(d, -0.06, 0.93, (f) =>
          Math.min(depth(f), Math.max(0.4, d.under(d.x0 + L * f) - d.ground(d.x0 + L * f) + 2)),
        ).reverse(),
      ],
      3.4,
      'x',
      0,
      0,
      skin,
    ),
  );
  // Struts where the beam touches down.
  for (const [f, lean] of mesh
    ? ([[0.62, 5]] as const)
    : ([
        [0.3, 7],
        [0.58, -4],
      ] as const)) {
    const x = d.x0 + L * f;
    const g = d.ground(x + lean);
    const top = d.under(x) - depth(f) + 0.6;
    if (top - g < 2) continue;
    for (const z of [-1.4, 1.4])
      out.solid.push(
        prism(
          [
            [x - 0.9, top],
            [x + 0.9, top],
            [x + lean + 1.4, g - 3],
            [x + lean - 1.4, g - 3],
          ],
          0.9,
          'x',
          0,
          z * 2.1,
          mesh ? 0x7c8894 : CONCRETE_DARK,
        ),
      );
  }
  if (mesh) {
    // Wind screen on the far side of the inrun; the cameras look in from the near one.
    const up = (f: number): number => -(0.6 + 3.4 * Math.min(1, (1 - f) * 2.5));
    out.solid.push(
      prism(
        [...alongDeck(d, -0.08, 0.99, () => -0.6), ...alongDeck(d, -0.08, 0.99, up).reverse()],
        0.3,
        'x',
        0,
        -1.85,
        0xb7c1cb,
      ),
    );
    const x = d.x0 - 13;
    out.solid.push(box(13, 9, 9, x, d.yTop + 5.4, 0, 0x8995a1));
    out.glass.push(box(13.2, 2.4, 9.2, x, d.yTop + 7.4, 0, GLASS));
    out.solid.push(box(14, 0.4, 10, x, d.yTop + 10.1, 0, 0xdfe5ea));
  } else startHouse(d, 6.6, 4.6, 7, out);
  return out;
}

/** Inrun laid on the hillside: low retaining walls, no steel under it. */
function onSlope(d: Inrun): Structure {
  const out: Structure = { solid: [], glass: [] };
  const n = 26;
  for (const s of [-1, 1]) {
    const top = alongDeck(d, 0, 0.985, () => -0.2, n);
    const low = Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const x = d.x0 + (d.x1 - d.x0) * 0.985 * (i / n);
      return [x, Math.min(d.ground(x), d.under(x)) - 1.6];
    }).reverse();
    out.solid.push(prism([...top, ...low], 0.35, 'x', 0, s * (d.halfW + 0.1), CONCRETE));
  }
  return out;
}

/** What carries the inrun of this hill; null keeps the plain steel truss. */
export function inrunStructure(
  built: BuiltHill,
  style: InrunStyle,
  halfW: number,
  deckT: number,
): Structure | null {
  if (style === 'truss') return null;
  const poly = built.poly;
  const t = terrainFor(built);
  const start = poly.atS(0);
  const d: Inrun = {
    x0: start.x,
    x1: built.tableEdge.x,
    yTop: start.y,
    halfW,
    under: (x) => {
      const k = Math.min(built.tableEdge.x, Math.max(start.x, x));
      // Above the start the structure goes on in a straight line.
      return poly.atX(k).y - deckT + (k - x) * Math.tan(-start.angleRad);
    },
    ground: (x) => t.height(x, 0),
  };
  switch (style) {
    case 'slope':
      return onSlope(d);
    case 'tower':
      return tower(d);
    case 'leaning':
      return leaning(d);
    case 'bergisel':
      return bergisel(d);
    case 'olympia':
      return cantilever(d, false);
    case 'holmenkollen':
      return cantilever(d, true);
  }
}

function tint(geo: THREE.BufferGeometry, color: number): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Another jump of the venue: a groomed strip down its slope, an inrun, a hut. */
function neighbourParts(built: BuiltHill, n: NeighbourJump): Part[] {
  const t = terrainFor(built);
  const parts: Part[] = [];
  const cos = Math.cos(n.turn);
  const sin = Math.sin(n.turn);
  const at = (s: number, side = 0): [number, number] => [
    n.x + cos * s - sin * side,
    n.z + sin * s + cos * side,
  ];
  const strip = (
    from: number,
    to: number,
    step: number,
    half: (s: number) => number,
    y: (s: number, x: number, z: number) => number,
    color: number,
  ): void => {
    const pos: number[] = [];
    const idx: number[] = [];
    const m = Math.max(1, Math.ceil((to - from) / step));
    for (let i = 0; i <= m; i++) {
      const s = from + ((to - from) * i) / m;
      for (const side of [-1, 0, 1]) {
        const [x, z] = at(s, side * half(s));
        pos.push(x, y(s, x, z), z);
      }
      if (i === m) break;
      const b = i * 3;
      for (const k of [0, 1])
        idx.push(b + k, b + k + 1, b + k + 3, b + k + 3, b + k + 1, b + k + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nor = g.getAttribute('normal');
    if (nor.getY(0) < 0) {
      g.setIndex(idx.reverse());
      g.computeVertexNormals();
    }
    parts.push(tint(g, color));
  };
  strip(
    0,
    n.landingM,
    5,
    () => n.halfW,
    (_s, x, z) => t.height(x, z) + 0.35,
    0xf2f6fb,
  );
  const [ex, ez] = at(0);
  const lip = t.height(ex, ez) + 1.6 + n.kM * 0.012;
  // Table, a short curve, then the straight inrun.
  const rise = (s: number): number => {
    const u = -s;
    const bend = n.kM * 0.22;
    return u < bend
      ? 0.17 * u + (0.45 * u * u) / (2 * bend)
      : 0.17 * bend + 0.225 * bend + 0.62 * (u - bend);
  };
  const deck = (s: number): number => lip + rise(s);
  strip(
    -n.inrunM,
    0,
    4,
    () => 1.3,
    (s) => deck(s),
    0xdbe5ee,
  );
  const yaw = -n.turn;
  for (let s = 0; s <= n.inrunM; s += 7) {
    const [x, z] = at(-s);
    const g = t.height(x, z);
    if (deck(-s) - g > 0.5) parts.push(boxSpan(0.5, g - 1, deck(-s) - 0.1, 2.2, x, z, STEEL));
  }
  for (const side of [-1.35, 1.35])
    for (let s = 2; s < n.inrunM; s += 4) {
      const [x, z] = at(-s, side);
      const p = new THREE.BoxGeometry(4.6, 0.7, 0.14);
      p.rotateZ(-Math.atan2(rise(-s - 2) - rise(-s + 2), 4));
      p.rotateY(yaw);
      parts.push(tint(p.translate(x, deck(-s) + 0.15, z), 0xc3ccd6));
    }
  const [hx, hz] = at(-n.inrunM - 3);
  const hy = deck(-n.inrunM);
  parts.push(boxSpan(4, t.height(hx, hz) - 2, hy + 3.2, 3.6, hx, hz, 0xd8dfe6));
  parts.push(box(4.6, 0.3, 4.2, hx, hy + 3.35, hz, 0xc8352d, yaw));
  return parts;
}

function liftParts(built: BuiltHill): { parts: Part[]; ropes: number[] } | null {
  const plan = liftPlan(built);
  if (!plan) return null;
  const parts: Part[] = [];
  const ropes: number[] = [];
  const HALF = 2.1;
  const seat = [0x2f6fd0, 0xd8432f, 0xe0b02c];
  plan.pylons.forEach((p, i) => {
    parts.push(boxSpan(0.55, p.y - 2, p.top, 0.55, p.x, p.z, 0x5f6e7d));
    parts.push(box(0.35, 0.35, 2 * HALF + 1, p.x, p.top, p.z, 0x5f6e7d));
    const next = plan.pylons[i + 1];
    if (!next) return;
    const at = (f: number, side: number): [number, number, number] => [
      p.x + (next.x - p.x) * f,
      p.top + (next.top - p.top) * f - Math.sin(Math.PI * f) * 1.3,
      p.z + side * HALF,
    ];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) ropes.push(...at(k / 6, side), ...at((k + 1) / 6, side));
      for (const f of [0.22, 0.55, 0.88]) {
        const [x, y, z] = at(f, side);
        parts.push(boxSpan(0.07, y - 2.6, y, 0.07, x, z, 0x3b4652));
        parts.push(box(0.5, 0.1, 1.5, x, y - 2.6, z, seat[(i + (side > 0 ? 1 : 0)) % 3]!));
        parts.push(
          box(0.1, 0.8, 1.5, x + side * 0.25, y - 2.2, z, seat[(i + (side > 0 ? 1 : 0)) % 3]!),
        );
      }
    }
  });
  const ends = [plan.pylons[0]!, plan.pylons.at(-1)!];
  for (const e of ends) {
    parts.push(boxSpan(9, e.y - 2, e.y + 3.4, 7, e.x, e.z, 0xcdb79a));
    parts.push(box(10.5, 0.4, 8.4, e.x, e.y + 5.9, e.z, 0xf2f5f8));
  }
  return { parts, ropes };
}

/** Neighbouring jumps, lift and near landmarks as a few meshes. */
export function venueExtras(built: BuiltHill): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const jumps = neighbourJumps(built).flatMap((n) => neighbourParts(built, n));
  if (jumps.length > 0) {
    const m = partsMesh(jumps, 'neighbour-jumps', 0.85);
    (m.material as THREE.Material).side = THREE.DoubleSide;
    m.castShadow = true;
    m.receiveShadow = true;
    out.push(m);
  }
  const lift = liftParts(built);
  if (lift) {
    const m = partsMesh(lift.parts, 'chairlift', 0.7);
    m.castShadow = true;
    out.push(m);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lift.ropes, 3));
    const ropes = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x3b4652 }));
    ropes.name = 'lift-ropes';
    out.push(ropes);
  }
  const marks = nearLandmarks(built).flatMap((l) =>
    landmarkParts(l.kind, l.x, l.y, l.z, l.heightM),
  );
  if (marks.length > 0) {
    const m = partsMesh(marks, 'near-landmarks', 0.8);
    m.castShadow = true;
    out.push(m);
  }
  return out;
}
