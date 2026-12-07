import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';

/**
 * Hill surface mesh: the 2-D profile polyline is extruded laterally into a
 * ribbon (top strip + two side skirts dropping to the valley floor), plus
 * inrun supports and K-/HS-point markers. Everything derives from hill data —
 * no hill-specific geometry here (hard invariant 3).
 */

const SNOW = 0xf2f6fa;
const SKIRT = 0xc3cfda;
const STRUCTURE = 0x33475c;

/** Half-width of the jump track at arc position s (m). */
export function halfWidth(built: BuiltHill, s: number): number {
  const m = built.poly.marks;
  if (s <= m.tableEdgeS) return 1.4; // narrow inrun track
  const intoLanding = s - m.tableEdgeS;
  const toOutrun = Math.min(1, Math.max(0, (s - m.outrunStartS) / 40));
  return 6 + toOutrun * 8 + Math.min(1, intoLanding / 25) * 0.001; // 6 → 14 m
}

function pickStride(built: BuiltHill): number {
  const n = built.poly.pointCount;
  if (n < 3) return 1;
  const avgDx = (built.poly.xs[n - 1]! - built.poly.xs[0]!) / (n - 1);
  return Math.max(1, Math.round(0.6 / Math.max(avgDx, 0.05)));
}

/** Shared color buffer helpers: fill a range of the color array with one rgb. */
function fillColor(colors: number[], from: number, to: number, hex: number): void {
  const c = new THREE.Color(hex);
  for (let i = from; i < to; i += 3) {
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
}

function labelTexture(text: string, color: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 34);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function pointMarker(built: BuiltHill, s: number, color: number, labelText: string): THREE.Group {
  const g = new THREE.Group();
  const p = built.poly.atS(s);
  const half = halfWidth(built, s);
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.12, 2 * half + 1),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
  );
  bar.position.set(p.x, p.y + 0.07, 0);
  bar.rotation.z = p.angleRad;
  g.add(bar);

  const tex = labelTexture(labelText, color === 0xff3b30 ? '#ff3b30' : '#ffffff');
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 2.25),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  label.position.set(p.x, p.y + 2.8, half + 4);
  g.add(label);
  return g;
}

export function buildHillGroup(built: BuiltHill): THREE.Group {
  const group = new THREE.Group();
  group.name = `hill:${built.def.id}`;
  const poly = built.poly;
  const stride = pickStride(built);
  const idx: number[] = [];
  const pos: number[] = [];
  const col: number[] = [];
  const floorY = built.bounds.minY - 1.5;

  // Sampled cross-sections: [x, y, halfWidth, angle].
  const samples: { x: number; y: number; w: number; track: boolean }[] = [];
  for (let i = 0; i < poly.pointCount; i += stride) {
    const s = poly.s[i]!;
    samples.push({
      x: poly.xs[i]!,
      y: poly.ys[i]!,
      w: halfWidth(built, s),
      track: s <= poly.marks.tableEdgeS,
    });
  }
  const lastIdx = poly.pointCount - 1;
  const last = samples[samples.length - 1];
  if (last && lastIdx % stride !== 0) {
    const s = poly.s[lastIdx]!;
    samples.push({
      x: poly.xs[lastIdx]!,
      y: poly.ys[lastIdx]!,
      w: halfWidth(built, s),
      track: s <= poly.marks.tableEdgeS,
    });
  }

  const N = samples.length;
  // Vertices per section: 0 left-top, 1 right-top, 2 left-skirt-bottom, 3 right-skirt-bottom.
  for (let i = 0; i < N; i++) {
    const q = samples[i]!;
    pos.push(q.x, q.y, -q.w, q.x, q.y, q.w, q.x, floorY, -q.w, q.x, floorY, q.w);
  }
  // Top strip + two skirts, vertex colors distinguish snow top from shaded skirts.
  for (let i = 0; i < N - 1; i++) {
    const b = i * 4;
    idx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
    idx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
    idx.push(b + 1, b + 5, b + 3, b + 3, b + 5, b + 7);
    idx.push(b, b + 2, b + 4, b, b + 4, b + 6);
  }
  for (let i = 0; i < N; i++) {
    const isTrack = samples[i]?.track;
    fillColor(col, i * 12 + 0, i * 12 + 6, isTrack ? 0xd9e7f4 : SNOW); // two top verts
    fillColor(col, i * 12 + 6, i * 12 + 12, SKIRT); // two skirt-bottom verts
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(pos), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Float32Array.from(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const surface = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
  );
  surface.receiveShadow = true;
  surface.castShadow = true;
  group.add(surface);

  // Inrun supports: vertical posts from the track down to the valley floor.
  const postMat = new THREE.MeshStandardMaterial({ color: STRUCTURE, roughness: 0.6 });
  const inrunEndS = poly.marks.tableEdgeS - built.def.geometry.tableLengthM;
  for (let s = 6; s < inrunEndS; s += 16) {
    const p = poly.atS(s);
    const h = Math.max(0.5, p.y - floorY);
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), postMat);
    post.position.set(p.x, floorY + h / 2, 0);
    post.castShadow = true;
    group.add(post);
  }
  // Start platform hut at the top of the inrun.
  const start = poly.atS(0);
  const hut = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 11), postMat);
  hut.position.set(start.x - 3, start.y + 2.1, 0);
  hut.castShadow = true;
  group.add(hut);

  group.add(pointMarker(built, poly.marks.kPointS, 0xff3b30, `K ${built.def.kM}`));
  group.add(pointMarker(built, poly.marks.hsPointS, 0xffffff, `HS ${built.def.hsM}`));

  // Scale & speed cues: continuous dark rails at the track edges and distance
  // ticks across the landing hill. Without lateral references a flight over a
  // featureless white slope reads as if nothing happened.
  const railPts: number[] = [];
  for (let i = 0; i < N - 1; i++) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    if (a.track && b.track && a.w < 2) continue; // skip the narrow inrun channel
    railPts.push(a.x, a.y + 0.05, -a.w + 0.25, b.x, b.y + 0.05, -b.w + 0.25);
    railPts.push(a.x, a.y + 0.05, a.w - 0.25, b.x, b.y + 0.05, b.w - 0.25);
  }
  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPts, 3));
  group.add(
    new THREE.LineSegments(
      railGeo,
      new THREE.LineBasicMaterial({ color: 0x5d7a94, transparent: true, opacity: 0.7 }),
    ),
  );

  const tickPts: number[] = [];
  const m = poly.marks;
  for (let d = 20; m.tableEdgeS + d < m.outrunStartS + 20; d += 20) {
    const s = m.tableEdgeS + d;
    if (s > m.endS) break;
    for (let t = 0; t < 4; t++) {
      const p0 = built.poly.atS(s + t * 0.3);
      const p1 = built.poly.atS(Math.min(s + t * 0.3 + 0.3, m.endS));
      const hw = halfWidth(built, s);
      tickPts.push(p0.x, p0.y + 0.04, -hw, p0.x, p0.y + 0.04, hw);
      tickPts.push(p0.x, p0.y + 0.04, -hw, p1.x, p1.y + 0.04, -hw);
      tickPts.push(p0.x, p0.y + 0.04, hw, p1.x, p1.y + 0.04, hw);
    }
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
  group.add(
    new THREE.LineSegments(
      tickGeo,
      new THREE.LineBasicMaterial({ color: 0x8aa6c0, transparent: true, opacity: 0.35 }),
    ),
  );

  // Valley floor.
  const width = Math.max(4000, (built.bounds.maxX - built.bounds.minX) * 3);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width),
    new THREE.MeshStandardMaterial({ color: 0xe9f0f7, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((built.bounds.minX + built.bounds.maxX) / 2, floorY, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Distant mountains — deterministic per hill id via the shared seeded RNG.
  const mountMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 1 });
  const range = new THREE.Group();
  const rng = createRng(hashString(built.def.id));
  for (let i = 0; i < 11; i++) {
    const r1 = rng.next();
    const r2 = rng.next();
    const h = 140 + r1 * 260;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(180 + r2 * 220, h, 5), mountMat);
    const angle = (i / 11) * Math.PI * 2 + r2 * 0.4;
    const rad = 850 + r1 * 450;
    cone.position.set(
      Math.cos(angle) * rad + built.bounds.maxX / 2,
      floorY + h / 2 - 8,
      Math.abs(Math.sin(angle)) * rad * 0.8 + 300,
    );
    range.add(cone);
  }
  group.add(range);

  return group;
}

/** Dispose every geometry/material under a group (scene swap, hot reload). */
export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
      else m.dispose();
    }
  });
}
