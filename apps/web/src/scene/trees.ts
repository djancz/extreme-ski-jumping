import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from '@esj/shared';

/**
 * Spruces. A tree near the hill is a stack of drooping whorls with ragged edges,
 * snow lying on the outer branches; far away three plain tiers are enough. The
 * geometry is one unit tall and is scaled to the height of each tree.
 */
const DEEP = new THREE.Color(0x12301f);
const GREEN = new THREE.Color(0x2c5a3a);
const SNOW = new THREE.Color(0xf1f6fb);
const BARK = new THREE.Color(0x4a3a2e);

/**
 * Colour on a branch by how far out it is (0 trunk … 1 tip): dark inside, green
 * in the middle, frosted at the tip where the snow lies (pure).
 */
export function branchColor(t: number, out = new THREE.Color()): THREE.Color {
  const u = Math.min(1, Math.max(0, t));
  out.copy(DEEP).lerp(GREEN, Math.min(1, u / 0.5));
  const frost = u <= 0.45 ? 0 : ((u - 0.45) / 0.55) ** 1.2 * 0.92;
  return out.lerp(SNOW, frost);
}

/** Half-width of a spruce of height 1 at height y: slender, widest near the ground. */
export function spruceRadius(y: number): number {
  return 0.185 * Math.max(0, 1 - y) ** 0.86;
}

export interface SpruceShape {
  tiers: number;
  /** Branch tips around one whorl. */
  points: number;
  seed: number;
}

/** Level of detail → shape; the near trees come in three individuals. */
export const NEAR_SPRUCES: readonly SpruceShape[] = [
  { tiers: 9, points: 8, seed: 11 },
  { tiers: 8, points: 9, seed: 23 },
  { tiers: 10, points: 7, seed: 37 },
];
export const MID_SPRUCE: SpruceShape = { tiers: 5, points: 6, seed: 5 };
export const FAR_SPRUCE: SpruceShape = { tiers: 3, points: 4, seed: 3 };

export function spruceGeometry(shape: SpruceShape): THREE.BufferGeometry {
  const rng = createRng(shape.seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  const vertex = (r: number, y: number, a: number, t: number): void => {
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    // Soft normals as if the crown were one full body: no hard facets.
    n.set(Math.cos(a), 0.55 + 0.5 * t, Math.sin(a)).normalize();
    nor.push(n.x, n.y, n.z);
    branchColor(t, c);
    col.push(c.r, c.g, c.b);
  };
  const { tiers, points } = shape;
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers;
    const y0 = 0.07 + 0.9 * f ** 0.94; // tips of this whorl
    const rise = (0.93 / tiers) * (1.75 - 0.5 * f);
    const top = Math.min(1, y0 + rise);
    const R = spruceRadius(y0) * (0.92 + rng.next() * 0.16);
    const turn = rng.next() * Math.PI * 2;
    // Tips and notches alternate around the whorl; tips droop.
    const rim: { r: number; y: number; a: number; t: number }[] = [];
    for (let j = 0; j < points * 2; j++) {
      const tip = j % 2 === 0;
      const j1 = 0.85 + rng.next() * 0.3;
      rim.push({
        r: R * (tip ? j1 : 0.6 * j1),
        y: y0 + (tip ? -0.012 - rng.next() * 0.02 : rise * 0.24),
        a: turn + (j / (points * 2)) * Math.PI * 2 + (rng.next() - 0.5) * 0.12,
        t: tip ? 0.78 + rng.next() * 0.22 : 0.4 + rng.next() * 0.15,
      });
    }
    for (let j = 0; j < rim.length; j++) {
      const a = rim[j]!;
      const b = rim[(j + 1) % rim.length]!;
      vertex(0, top, (a.a + b.a) / 2, k === tiers - 1 ? 0.9 : 0.12);
      vertex(b.r, b.y, b.a, b.t);
      vertex(a.r, a.y, a.a, a.t);
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  crown.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const trunk = new THREE.CylinderGeometry(0.012, 0.017, 0.14, points > 5 ? 5 : 3, 1, true);
  trunk.translate(0, 0.05, 0);
  const t = trunk.toNonIndexed();
  trunk.dispose();
  t.deleteAttribute('uv');
  const count = t.getAttribute('position').count;
  const bark = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) bark.set([BARK.r, BARK.g, BARK.b], i * 3);
  t.setAttribute('color', new THREE.BufferAttribute(bark, 3));
  const g = mergeGeometries([crown, t], false);
  if (!g) throw new Error('trees: geometry merge failed');
  crown.dispose();
  t.dispose();
  return g;
}

/** Tint of one tree: near-white, so the snow stays snow; varies depth and warmth. */
export function treeTint(tint: number, out = new THREE.Color()): THREE.Color {
  return out.setHSL(0.24 + tint * 0.1, 0.18, 0.8 + tint * 0.2);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

export interface Tree {
  x: number;
  y: number;
  z: number;
  /** Height (m). */
  h: number;
  tint: number;
}

/** Instanced spruces of one shape. */
export function treesMesh(trees: readonly Tree[], shape: SpruceShape): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    spruceGeometry(shape),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    trees.length,
  );
  trees.forEach((t, i) => {
    _p.set(t.x, t.y, t.z);
    // Seeded yaw and girth from the tint: no two neighbours look the same.
    _q.setFromAxisAngle(UP, (t.tint * 37.7) % (Math.PI * 2));
    const girth = t.h * (0.88 + ((t.tint * 7.3) % 1) * 0.34);
    _s.set(girth, t.h, girth);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    mesh.setColorAt(i, treeTint(t.tint, _c));
  });
  mesh.name = 'forest';
  return mesh;
}
