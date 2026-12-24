import * as THREE from 'three';
import type { LandmarkKind } from '@esj/hills';
import { ellipsoidRings, loft, type Ring } from './mesh-kit.ts';

/**
 * Landmarks as merged vertex-coloured parts, built around their own foot. Shapes
 * are simplified to what tells them apart from a kilometre away. The extra
 * attribute `aLit` marks windows and lamps that shine at night.
 */
type Part = THREE.BufferGeometry;

function part(geo: THREE.BufferGeometry, color: number, lit = 0): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n).fill(lit), 1));
  return g;
}

const box = (
  w: number,
  h: number,
  d: number,
  x: number,
  y0: number,
  z: number,
  c: number,
  lit = 0,
) => part(new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z), c, lit);

const turned = (rings: [number, number][], seg: number, c: number, lit = 0): Part =>
  part(
    loft(
      rings.map(([y, r]): Ring => ({ y, rx: r, rz: r })),
      seg,
      true,
    ),
    c,
    lit,
  );

/** Pitched roof: ridge along x. */
function gable(w: number, h: number, d: number, x: number, y0: number, z: number, c: number): Part {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0);
  s.lineTo(d / 2, 0);
  s.lineTo(0, h);
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  g.translate(x, y0, z);
  return part(g, c);
}

/**
 * The hotel and transmitter on Ještěd: a hyperboloid of revolution that carries
 * the line of the mountain up into the mast; 33 m across at the foot, 94 m tall.
 */
function jested(h: number): Part[] {
  const k = h / 94;
  const at = (y: number, r: number): [number, number] => [y * k, r * k];
  const grey = 0xb9bfc6;
  return [
    turned([at(-6, 19), at(0, 17.6), at(3.2, 16.8)], 28, 0x8c8f93),
    turned([at(3.2, 16.4), at(6.4, 15)], 28, 0x2f3d4c, 1), // restaurant windows
    turned([at(6.4, 15.4), at(9.4, 13.7)], 28, grey),
    turned([at(9.4, 13.2), at(12, 12)], 28, 0x35434f, 1), // hotel rooms
    turned(
      [at(12, 12.3), at(17, 10), at(22, 8.2), at(28, 6.5), at(35, 5.1), at(42, 4.1)],
      28,
      0xc6ccd3,
    ),
    // Laminate cone of the aerials, then the slim top.
    turned([at(42, 3.9), at(52, 3.0), at(64, 2.35), at(76, 2.0)], 20, 0xe3e6ea),
    turned([at(76, 1.7), at(86, 1.2), at(94, 0.5)], 12, 0xf2f4f6),
    turned([at(93.4, 0.8), at(95, 0.8)], 8, 0xff3b30, 1),
  ];
}

function cross(h: number): Part[] {
  const c = 0x3a3f47;
  return [
    box(1.2, h, 1.2, 0, -1, 0, c),
    box(1, 1, h * 0.42, 0, h * 0.62, 0, c),
    box(3, 2, 3, 0, -1.5, 0, 0x6f7276),
  ];
}

function church(h: number): Part[] {
  const wall = 0xf0ece2;
  const roof = 0x5f4038;
  return [
    box(24, 11, 11, 10, -2, 0, wall),
    gable(24.6, 8, 12.4, 10, 9, 0, roof),
    box(7, h * 0.58, 7, -5, -2, 0, wall),
    box(7.1, 3, 3, -5, h * 0.42, 0, 0x2b323a, 0.7),
    part(
      new THREE.ConeGeometry(5.2, h * 0.44, 4)
        .rotateY(Math.PI / 4)
        .translate(-5, h * 0.56 - 2 + h * 0.22, 0),
      0x4a6a5c,
    ),
  ];
}

/** Baroque front with two towers, for the abbeys and the cathedral. */
function abbey(h: number): Part[] {
  const wall = 0xefe3c6;
  const roof = 0x7c4334;
  const dome = 0x4d7a6b;
  const out = [
    box(46, 15, 16, 16, -2, 0, wall),
    gable(47, 9, 17.5, 16, 13, 0, roof),
    box(16, 13, 60, 34, -2, 30, wall),
    box(16.6, 1, 61, 34, 11, 30, 0xf0f3f7),
    box(46.2, 2.2, 16.2, 16, 5, 0, 0x2f3740, 0.6),
  ];
  for (const z of [-7, 7]) {
    out.push(box(7, h * 0.62, 7, -8, -2, z, wall));
    out.push(
      part(
        loft(ellipsoidRings(h * 0.62, h * 0.12, 4.2, 4.2, 5, 0.35, 1), 10).translate(-8, 0, z),
        dome,
      ),
    );
    out.push(part(new THREE.ConeGeometry(0.9, h * 0.22, 6).translate(-8, h * 0.82, z), dome));
  }
  return out;
}

/** Guyed lattice mast in red and white bands. */
function mast(h: number): Part[] {
  const out: Part[] = [];
  out.push(box(5, 4, 5, 0, -3, 0, 0x8c8f93));
  const n = 9;
  for (let i = 0; i < n; i++)
    out.push(box(2.4, h / n, 2.4, 0, (h * i) / n, 0, i % 2 ? 0xf2f4f6 : 0xc8322b));
  out.push(box(1.6, 1.6, 1.6, 0, h, 0, 0xff3b30, 1));
  return out;
}

function lookout(h: number): Part[] {
  return [
    turned(
      [
        [-2, 6],
        [2, 5.2],
        [h * 0.76, 4.2],
      ],
      12,
      0xb7bcc2,
    ),
    turned(
      [
        [h * 0.76, 6.4],
        [h * 0.83, 6.4],
      ],
      12,
      0x2f3d4c,
      1,
    ),
    turned(
      [
        [h * 0.83, 6.8],
        [h * 0.86, 6.8],
      ],
      12,
      0x8a5a3a,
    ),
    turned(
      [
        [h * 0.86, 5],
        [h, 0.6],
      ],
      12,
      0x59636e,
    ),
  ];
}

/** Steel tower with a clock, tapering in four legs to a mast. */
function tvTower(h: number): Part[] {
  const red = 0xc5402e;
  const out: Part[] = [];
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    for (let i = 0; i < 6; i++) {
      const r = (f: number): number => 15 * (1 - f) ** 1.5 + 2.2;
      const m = (r(i / 6) + r((i + 1) / 6)) / 2;
      out.push(box(2.6, (h * 0.62) / 6 + 1, 2.6, sx * m, (h * 0.62 * i) / 6, sz * m, red));
    }
  out.push(box(34, 3, 34, 0, -2, 0, 0x8c8f93));
  out.push(box(17, 6, 17, 0, h * 0.58, 0, 0x33404c, 1));
  out.push(box(9, 9, 9, 0, h * 0.44, 0, 0x20262c, 1));
  out.push(box(6, h * 0.12, 6, 0, h * 0.62, 0, red), box(2, h * 0.3, 2, 0, h * 0.72, 0, 0xf0f2f4));
  return out;
}

/** Norwegian stave church style: dark timber, steep stacked roofs. */
function staveChurch(h: number): Part[] {
  const wood = 0x3b2a20;
  const roof = 0x2c2622;
  return [
    box(18, 5, 12, 0, -2, 0, wood),
    gable(19, 5, 14, 0, 3, 0, roof),
    box(12, 4, 6, 0, 6, 0, wood),
    gable(13, 5, 8, 0, 10, 0, roof),
    box(3.4, 4, 3.4, 0, 14, 0, wood),
    part(
      new THREE.ConeGeometry(3, h - 18, 4).rotateY(Math.PI / 4).translate(0, 18 + (h - 18) / 2, 0),
      roof,
    ),
    box(18.1, 1.2, 0.3, 0, 1, 6, 0xffd9a0, 1),
  ];
}

/** Town hall with one tall tower between two small ones. */
function hall(h: number): Part[] {
  const wall = 0xd8c7a6;
  const roof = 0x8a4a36;
  const out = [
    box(18, 20, 34, 0, -2, 0, wall),
    gable(18, 9, 35, 0, 18, 0, roof),
    box(18.1, 1.6, 30, 0, 9, 0, 0x2f3740, 0.7),
    box(8, h * 0.66, 8, -6, -2, 0, wall),
    part(
      new THREE.ConeGeometry(6, h * 0.36, 4).rotateY(Math.PI / 4).translate(-6, h * 0.82, 0),
      0x4d6f62,
    ),
  ];
  for (const z of [-14, 14]) {
    out.push(box(5, 26, 5, -7, -2, z, wall));
    out.push(
      part(new THREE.ConeGeometry(3.8, 10, 4).rotateY(Math.PI / 4).translate(-7, 29, z), 0x4d6f62),
    );
  }
  return out;
}

const BUILD: Record<LandmarkKind, (h: number) => Part[]> = {
  jested,
  cross,
  church,
  abbey,
  mast,
  lookout,
  'tv-tower': tvTower,
  'stave-church': staveChurch,
  hall,
};

/** A landmark standing on the ground at (x, y, z). */
export function landmarkParts(
  kind: LandmarkKind,
  x: number,
  y: number,
  z: number,
  heightM: number,
): Part[] {
  const parts = BUILD[kind](heightM);
  for (const p of parts) p.translate(x, y, z);
  return parts;
}
