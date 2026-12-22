import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Tiny vertex-coloured building kit (Phase 7 WP8). Venue structures — stands,
 * the judges' tower, the start hut — are assembled from coloured boxes and
 * prisms and merged into ONE geometry per structure group, so a detailed
 * building costs one draw call and one material (vertexColors), like the
 * articulated jumper. Every part is converted to non-indexed geometry with
 * position/normal/color only, which keeps mergeGeometries happy whatever the
 * source primitive.
 */

export type Part = THREE.BufferGeometry;

function paint(geo: THREE.BufferGeometry, color: number): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo !== g) geo.dispose();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/** Axis-aligned box centred at (x, y, z), optionally yawed about its centre. */
export function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  yaw = 0,
): Part {
  const g = new THREE.BoxGeometry(w, h, d);
  if (yaw !== 0) g.rotateY(yaw);
  g.translate(x, y, z);
  return paint(g, color);
}

/** Box spanning y0..y1 (bottom/top), centred in x/z — handy for ground-up parts. */
export function boxSpan(
  w: number,
  y0: number,
  y1: number,
  d: number,
  x: number,
  z: number,
  color: number,
): Part {
  return box(w, Math.max(0.01, y1 - y0), d, x, (y0 + y1) / 2, z, color);
}

/**
 * Side-profile prism: a polygon in the (u, y) plane — u runs along the world
 * axis named by `along` — extruded `thickness` across the other horizontal
 * axis, centred on (x, z). Used for sloped stand side walls.
 */
export function prism(
  outline: [number, number][],
  thickness: number,
  along: 'x' | 'z',
  x: number,
  z: number,
  color: number,
): Part {
  const shape = new THREE.Shape(outline.map(([u, y]) => new THREE.Vector2(u, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  if (along === 'z') g.rotateY(-Math.PI / 2);
  g.translate(x, 0, z);
  return paint(g, color);
}

/** Merge parts into one geometry (disposes the parts). */
export function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  for (const p of parts) p.dispose();
  return merged;
}

/** One lit, vertex-coloured mesh from parts. */
export function partsMesh(parts: Part[], name: string, roughness = 0.8): THREE.Mesh {
  const mesh = new THREE.Mesh(
    mergeParts(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness }),
  );
  mesh.name = name;
  return mesh;
}

/**
 * Open-bottom box as raw triangles (5 faces, 10 triangles): instanced crowd
 * figures never show their underside, so the 2 floor triangles are dropped.
 */
export function openBox(w: number, h: number, d: number, y0: number, color: number, dz = 0): Part {
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2 + dz;
  const z1 = d / 2 + dz;
  const y1 = y0 + h;
  const quads: [number, number, number][][] = [
    // top
    [
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
    ],
    // +z
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    // −z
    [
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
    ],
    // +x
    [
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
    ],
    // −x
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
  ];
  const pos: number[] = [];
  for (const [a, b, c, e] of quads) pos.push(...a!, ...b!, ...c!, ...a!, ...c!, ...e!);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, color);
}
