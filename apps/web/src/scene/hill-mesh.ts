import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';

/**
 * Hill surface mesh: the 2-D profile polyline is extruded laterally into a
 * ribbon (top strip + two side skirts dropping to the valley floor), plus
 * inrun supports and K-/HS-point markers. Everything derives from hill data —
 * no hill-specific geometry here (hard invariant 3).
 */

// Snow albedo sits under blown-out white: with true self-shadowing off,
// tone and the drift banding below are what make the slope read as surface.
const SNOW = 0xeef4fa;
const SKIRT = 0xb6c4d2;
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
function fillColor(colors: number[], from: number, to: number, hex: number, shade = 1): void {
  const c = new THREE.Color(hex).multiplyScalar(shade);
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
  // One seeded stream per hill: snow shading, mountains — the hill always
  // dresses itself the same way (deterministic presentation, shared RNG).
  const rng = createRng(hashString(built.def.id));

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
  // Smooth low-frequency drift banding (a seeded sine along x): the broad
  // white slope reads as snowdrifts instead of a flat plane, without the
  // quilting per-section noise would bake into the triangle strip (M19).
  const phase = rng.next() * Math.PI * 2;
  // Vertices per section: 0 left-top, 1 right-top, 2 left-skirt-bottom, 3 right-skirt-bottom.
  for (let i = 0; i < N; i++) {
    const q = samples[i]!;
    pos.push(q.x, q.y, -q.w, q.x, q.y, q.w, q.x, floorY, -q.w, q.x, floorY, q.w);
  }
  // Top strip + two side skirts. (Vertex order per section: 0 upper-left,
  // 1 upper-right, 2 lower-left, 3 lower-right — the old "skirt" line that
  // crossed b+2→b+3 was a twisted interior quad: the diamond quilting bug.)
  for (let i = 0; i < N - 1; i++) {
    const b = i * 4;
    idx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
    idx.push(b + 1, b + 5, b + 3, b + 3, b + 5, b + 7);
    idx.push(b, b + 2, b + 4, b, b + 4, b + 6);
  }
  for (let i = 0; i < N; i++) {
    const isTrack = samples[i]?.track;
    const shade = 0.9 + 0.1 * Math.sin(samples[i]!.x * 0.02 + phase);
    fillColor(col, i * 12 + 0, i * 12 + 6, isTrack ? 0xd9e7f4 : SNOW, isTrack ? 1 : shade);
    fillColor(
      col,
      i * 12 + 6,
      i * 12 + 12,
      SKIRT,
      0.86 + 0.13 * Math.sin(samples[i]!.x * 0.013 + phase + 2),
    );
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
  // The hill mesh must not self-shadow: its 0.6 m sampling grid interferes
  // with the shadow-map texels and bakes a diamond quilt into the snow.
  // Nothing needs the hill's cast shadow anyway (jumpers/props do the rest).
  surface.castShadow = false;
  group.add(surface);

  // Inrun supports: vertical posts from the track down to the valley floor.
  // M44: ONE InstancedMesh — each post used to be its own draw call. The
  // unit box scaled in y reproduces the per-post height exactly.
  const postMat = new THREE.MeshStandardMaterial({ color: STRUCTURE, roughness: 0.6 });
  const inrunEndS = poly.marks.tableEdgeS - built.def.geometry.tableLengthM;
  const postPoses: { x: number; y: number; h: number }[] = [];
  for (let s = 6; s < inrunEndS; s += 16) {
    const p = poly.atS(s);
    const h = Math.max(0.5, p.y - floorY);
    postPoses.push({ x: p.x, y: floorY + h / 2, h });
  }
  if (postPoses.length > 0) {
    const posts = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.5, 1, 1.5),
      postMat,
      postPoses.length,
    );
    const m = new THREE.Matrix4();
    postPoses.forEach((q, i) => {
      m.makeScale(1, q.h, 1);
      m.setPosition(q.x, q.y, 0);
      posts.setMatrixAt(i, m);
    });
    posts.castShadow = true;
    group.add(posts);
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

  // Valley floor — kept a tone under the fogged sky so the horizon reads as
  // ground, not as endless white the far trees float on (M19).
  const width = Math.max(4000, (built.bounds.maxX - built.bounds.minX) * 3);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width),
    new THREE.MeshStandardMaterial({ color: 0xd8e3ec, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((built.bounds.minX + built.bounds.maxX) / 2, floorY, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Distant mountains — deterministic per hill id via the shared seeded RNG.
  // M44: one InstancedMesh for the range (was 11 draw calls of 11 cone
  // geometries). The unit cone scaled (r,h,r) is the same cone; the RNG is
  // consumed exactly as before, so every hill keeps its own skyline.
  const mountMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 1 });
  const range = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5), mountMat, 11);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < 11; i++) {
    const r1 = rng.next();
    const r2 = rng.next();
    const h = 140 + r1 * 260;
    const r = 180 + r2 * 220;
    const angle = (i / 11) * Math.PI * 2 + r2 * 0.4;
    const rad = 850 + r1 * 450;
    mm.makeScale(r, h, r);
    mm.setPosition(
      Math.cos(angle) * rad + built.bounds.maxX / 2,
      floorY + h / 2 - 8,
      Math.abs(Math.sin(angle)) * rad * 0.8 + 300,
    );
    range.setMatrixAt(i, mm);
  }
  group.add(range);

  return group;
}

/**
 * Dispose every geometry/material/texture under a group (scene swap, hot
 * reload). M44: this used to cover only THREE.Mesh, so the hill's rail/tick
 * line meshes leaked a geometry+material on every hill swap — and canvas
 * label textures leaked because Material.dispose() does not release maps.
 */
function disposeMaterial(m: THREE.Material): void {
  const textured = m as THREE.MeshBasicMaterial;
  if (textured.map) textured.map.dispose(); // K/HS labels, sky dome
  m.dispose();
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    const renderable = o as Partial<THREE.Mesh>;
    if (!renderable.geometry) return; // Mesh, Line, LineSegments, Points…
    renderable.geometry.dispose();
    const m = renderable.material;
    if (Array.isArray(m)) m.forEach(disposeMaterial);
    else if (m) disposeMaterial(m);
  });
}
