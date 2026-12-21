import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { corridorHalf, halfWidth, terrainFor } from './terrain.ts';

/**
 * Venue geometry (Phase 7 WP5, critical review L1/L2). Everything derives from
 * hill data — no hill-specific geometry here (hard invariant 3):
 *
 *  - terrain heightfield around the hill (terrain.ts) — the landing hill is cut
 *    into a hillside instead of standing on vertical skirts like an aqueduct;
 *  - the groomed track strip along the whole profile;
 *  - the inrun as an elevated deck: side walls, two ice-track grooves, truss
 *    supports down to the ground, start hut, a visible table lip;
 *  - landing-hill furniture: dye lines every 10 m, red K line, HS line,
 *    numbered distance boards on both fences, K/HS boards, judges' tower.
 *
 * Fence ad boards are planned in environment.ts (grounded, outside the track).
 */

export { halfWidth };

const TRACK = 0xf3f7fb;
const INRUN_TRACK = 0xdbe8f5;
const STRUCTURE = 0x3c4f63;
const STRUCTURE_LIGHT = 0x8fa3b6;
const WALL = 0xe8eef4;

/** Fill a color attribute range with one rgb. */
function setColor(cols: number[], i: number, c: THREE.Color): void {
  cols[i * 3] = c.r;
  cols[i * 3 + 1] = c.g;
  cols[i * 3 + 2] = c.b;
}

function pickStride(built: BuiltHill): number {
  const n = built.poly.pointCount;
  if (n < 3) return 1;
  const avgDx = (built.poly.xs[n - 1]! - built.poly.xs[0]!) / (n - 1);
  return Math.max(1, Math.round(0.6 / Math.max(avgDx, 0.05)));
}

/** Profile samples along the whole track (≈0.6 m apart). */
function trackSamples(built: BuiltHill): { x: number; y: number; s: number; a: number }[] {
  const poly = built.poly;
  const stride = pickStride(built);
  const out: { x: number; y: number; s: number; a: number }[] = [];
  for (let i = 0; i < poly.pointCount; i += stride) {
    out.push({ x: poly.xs[i]!, y: poly.ys[i]!, s: poly.s[i]!, a: poly.anglesRad[i]! });
  }
  const last = poly.pointCount - 1;
  if (last % stride !== 0)
    out.push({ x: poly.xs[last]!, y: poly.ys[last]!, s: poly.s[last]!, a: poly.anglesRad[last]! });
  return out;
}

// ── Terrain ─────────────────────────────────────────────────────────────────

/** Column x positions: dense across the hill, widening toward the horizon. */
function terrainColumns(built: BuiltHill): number[] {
  const t = terrainFor(built);
  const x0 = built.bounds.minX;
  const x1 = built.bounds.maxX;
  const span = x1 - x0;
  const step = Math.min(60, Math.max(3.5, span / 95));
  const cols: number[] = [];
  for (let x = x0 - 40; x <= x1 + 60; x += step) cols.push(x);
  // Make sure the table edge is a column (the ground steps under the lip).
  cols.push(t.edgeX - 0.05, t.edgeX + 0.05);
  let gap = step * 1.6;
  for (let x = x0 - 40 - gap; x > t.extent.minX; x -= gap, gap *= 1.35) cols.push(x);
  cols.push(t.extent.minX);
  gap = step * 1.6;
  for (let x = x1 + 60 + gap; x < t.extent.maxX; x += gap, gap *= 1.35) cols.push(x);
  cols.push(t.extent.maxX);
  return [...new Set(cols.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
}

/** Row offsets beyond the corridor edge (m), mirrored on both sides. */
const ROW_OFFSETS = [0, 2, 5, 10, 17, 26, 38, 55, 80, 115, 160, 220, 300];

function buildTerrain(built: BuiltHill, rng: () => number): THREE.Mesh {
  const t = terrainFor(built);
  const scale = Math.max(1, built.def.kM / 90);
  const cols = terrainColumns(built);
  const zMax = t.extent.maxZ;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const snow = new THREE.Color(0xeaf0f6);
  const shade = new THREE.Color(0xc7d4e2);
  const warm = new THREE.Color(0xf4f2ee);
  const c = new THREE.Color();
  let rowsPer = 0;
  for (const x of cols) {
    const cw = corridorHalf(built, x);
    // Fixed row count per column (indices assume it): half corridor, corridor
    // edge, widening offsets, the extent — kept strictly increasing ≤ zMax.
    const P = [cw * 0.5, ...ROW_OFFSETS.map((o) => cw + o * scale), zMax];
    for (let k = P.length - 2; k >= 0; k--) P[k] = Math.min(P[k]!, P[k + 1]! - 1);
    const rowZ = [...P.map((z) => -z).reverse(), 0, ...P];
    rowsPer = rowZ.length;
    for (const z of rowZ) {
      const y = t.height(x, z);
      pos.push(x, y, z);
      // Snow tone: steeper ground and hollows a touch bluer, gentle seeded mottling.
      const ny = t.height(x + 3, z) - y;
      const nz = t.height(x, z + 3) - y;
      const steep = Math.min(1, Math.hypot(ny, nz) / 3);
      c.copy(snow).lerp(shade, steep * 0.55 + (rng() - 0.5) * 0.12);
      if (Math.abs(z) > cw + 30 && rng() < 0.08) c.lerp(warm, 0.4);
      col.push(c.r, c.g, c.b);
    }
  }
  const nCols = cols.length;
  for (let i = 0; i < nCols - 1; i++) {
    for (let j = 0; j < rowsPer - 1; j++) {
      const a = i * rowsPer + j;
      const b = (i + 1) * rowsPer + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 }),
  );
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  return mesh;
}

// ── Track strip ─────────────────────────────────────────────────────────────

function buildTrack(built: BuiltHill): THREE.Mesh {
  const samples = trackSamples(built);
  const edgeS = built.poly.marks.tableEdgeS;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cTrack = new THREE.Color(TRACK);
  const cInrun = new THREE.Color(INRUN_TRACK);
  samples.forEach((q, i) => {
    const w = halfWidth(built, q.s);
    pos.push(q.x, q.y, -w, q.x, q.y, w);
    const cc = q.s <= edgeS ? cInrun : cTrack;
    setColor(col, i * 2, cc);
    setColor(col, i * 2 + 1, cc);
  });
  for (let i = 0; i < samples.length - 1; i++) {
    const b = i * 2;
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = 'track';
  mesh.receiveShadow = true;
  // The track must not self-shadow (its 0.6 m grid quilts the shadow map).
  mesh.castShadow = false;
  return mesh;
}

// ── Inrun structure ─────────────────────────────────────────────────────────

/** Deck walls + underside as one strip mesh, plus grooves and supports. */
function buildInrun(built: BuiltHill): THREE.Group {
  const g = new THREE.Group();
  g.name = 'inrun';
  const t = terrainFor(built);
  const poly = built.poly;
  const edgeS = poly.marks.tableEdgeS;
  const samples = trackSamples(built).filter((q) => q.s <= edgeS + 0.01);
  const w = 1.4;
  const wallH = 0.75;
  const deckT = 0.9;
  // Cross-section (z, dy) loop, outside-in: outer wall top → outer base →
  // underside → other side; inner wall faces the track.
  const ring: [number, number][] = [
    [w, 0],
    [w, wallH],
    [w + 0.25, wallH],
    [w + 0.25, -deckT],
    [-(w + 0.25), -deckT],
    [-(w + 0.25), wallH],
    [-w, wallH],
    [-w, 0],
  ];
  const ringCol = [WALL, WALL, STRUCTURE_LIGHT, STRUCTURE, STRUCTURE, STRUCTURE_LIGHT, WALL, WALL];
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cols = ringCol.map((h) => new THREE.Color(h));
  const R = ring.length;
  samples.forEach((q) => {
    for (let k = 0; k < R; k++) {
      pos.push(q.x, q.y + ring[k]![1], ring[k]![0]);
      col.push(cols[k]!.r, cols[k]!.g, cols[k]!.b);
    }
  });
  for (let i = 0; i < samples.length - 1; i++) {
    for (let k = 0; k < R - 1; k++) {
      const a = i * R + k;
      const b = (i + 1) * R + k;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Front face of the table (the lip seen from the knoll side / below).
  const last = samples[samples.length - 1]!;
  const base = samples.length * R;
  const groundY = t.groundLine(last.x - 0.1);
  pos.push(
    last.x,
    last.y - deckT,
    -(w + 0.25),
    last.x,
    last.y - deckT,
    w + 0.25,
    last.x,
    groundY,
    -(w + 0.25),
    last.x,
    groundY,
    w + 0.25,
  );
  const cs = new THREE.Color(STRUCTURE);
  for (let k = 0; k < 4; k++) col.push(cs.r, cs.g, cs.b);
  idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const deck = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }),
  );
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Ice-track grooves: two dark lines along the inrun.
  const gpts: number[] = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    for (const z of [-0.26, 0.26]) gpts.push(a.x, a.y + 0.012, z, b.x, b.y + 0.012, z);
  }
  const ggeo = new THREE.BufferGeometry();
  ggeo.setAttribute('position', new THREE.Float32BufferAttribute(gpts, 3));
  g.add(new THREE.LineSegments(ggeo, new THREE.LineBasicMaterial({ color: 0x6d8aa6 })));

  // Truss supports: pairs of legs from the deck underside down to the ground.
  const legs: { x: number; y: number; z: number; h: number }[] = [];
  const stepS = 9;
  for (let s = 4; s < edgeS - 1; s += stepS) {
    const p = poly.atS(s);
    const top = p.y - deckT;
    const ground = t.height(p.x, 0);
    const h = top - ground;
    if (h < 0.4) continue;
    for (const z of [-(w + 0.05), w + 0.05]) legs.push({ x: p.x, y: ground + h / 2, z, h });
  }
  if (legs.length > 0) {
    const inst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.45, 1, 0.45),
      new THREE.MeshStandardMaterial({ color: STRUCTURE, roughness: 0.6 }),
      legs.length,
    );
    const m = new THREE.Matrix4();
    legs.forEach((q, i) => {
      m.makeScale(1, q.h, 1);
      m.setPosition(q.x, q.y, q.z);
      inst.setMatrixAt(i, m);
    });
    inst.castShadow = true;
    g.add(inst);
  }

  // Start hut on the top platform.
  const start = poly.atS(0);
  const hut = new THREE.Mesh(
    new THREE.BoxGeometry(7, 4.2, 6.5),
    new THREE.MeshStandardMaterial({ color: STRUCTURE, roughness: 0.6 }),
  );
  hut.position.set(start.x - 3.2, start.y + 1.6, 0);
  hut.castShadow = true;
  g.add(hut);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.35, 7.1),
    new THREE.MeshStandardMaterial({ color: 0xd0342c, roughness: 0.5 }),
  );
  roof.position.set(start.x - 3.2, start.y + 3.85, 0);
  g.add(roof);
  return g;
}

// ── Landing-hill markings & boards ──────────────────────────────────────────

/** One canvas atlas for every label on this hill (distance numbers, K, HS). */
function labelAtlas(labels: { text: string; fg: string; bg: string }[]): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 1024;
  const ctx = cv.getContext('2d');
  if (ctx) {
    labels.forEach((l, i) => {
      const cx = (i % 4) * 256;
      const cy = Math.floor(i / 4) * 128;
      ctx.fillStyle = l.bg;
      ctx.fillRect(cx + 4, cy + 4, 248, 120);
      ctx.fillStyle = l.fg;
      ctx.font = 'bold 84px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(l.text, cx + 128, cy + 68);
    });
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildMarkings(built: BuiltHill): THREE.Group {
  const g = new THREE.Group();
  g.name = 'markings';
  const poly = built.poly;
  const m = poly.marks;
  const def = built.def;
  const t = terrainFor(built);

  // Dye lines across the landing hill (every 10 m from half K), K red, HS white-red.
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const blue = new THREE.Color(0x6f9fd8);
  const red = new THREE.Color(0xe0302a);
  const white = new THREE.Color(0xffffff);
  const addLine = (d: number, c: THREE.Color, width: number): void => {
    const s = m.tableEdgeS + d;
    if (s > m.endS) return;
    const p0 = poly.atS(s - width / 2);
    const p1 = poly.atS(s + width / 2);
    const hw = halfWidth(built, s);
    const b = pos.length / 3;
    pos.push(p0.x, p0.y + 0.02, -hw, p0.x, p0.y + 0.02, hw, p1.x, p1.y + 0.02, -hw);
    pos.push(p1.x, p1.y + 0.02, hw);
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  };
  const stepM = def.hsM > 400 ? 100 : 10;
  for (let d = Math.ceil((def.kM * 0.5) / stepM) * stepM; d < def.hsM; d += stepM) {
    if (Math.abs(d - def.kM) < 1) continue;
    addLine(d, blue, 0.18);
  }
  addLine(def.kM, red, 0.4);
  addLine(def.hsM, white, 0.3);
  addLine(def.hsM + 0.35, red, 0.12);
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lgeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  lgeo.setIndex(idx);
  lgeo.computeVertexNormals();
  const lines = new THREE.Mesh(
    lgeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  lines.name = 'dye-lines';
  g.add(lines);

  // Distance boards on both fences + K/HS boards: one atlas, one merged mesh.
  const labelStep = Math.max(10, Math.ceil(def.hsM / 26 / 10) * 10);
  const labels: { text: string; fg: string; bg: string; d: number }[] = [];
  for (let d = Math.ceil((def.kM * 0.5) / labelStep) * labelStep; d < def.hsM - 2; d += labelStep) {
    if (Math.abs(d - def.kM) < labelStep * 0.4) continue;
    labels.push({ text: String(d), fg: '#16324f', bg: '#f4f7fb', d });
  }
  labels.push({ text: `K ${def.kM}`, fg: '#ffffff', bg: '#e0302a', d: def.kM });
  labels.push({ text: `HS ${def.hsM}`, fg: '#e0302a', bg: '#ffffff', d: def.hsM });
  const used = labels.slice(-32);
  const atlas = labelAtlas(used);
  const bpos: number[] = [];
  const buv: number[] = [];
  const bidx: number[] = [];
  const boardW = 2.2;
  const boardH = 1.1;
  used.forEach((l, i) => {
    const s = m.tableEdgeS + l.d;
    const p = poly.atS(s);
    const hw = halfWidth(built, s);
    const u0 = ((i % 4) * 256 + 4) / 1024;
    const u1 = ((i % 4) * 256 + 252) / 1024;
    const v1 = 1 - (Math.floor(i / 4) * 128 + 4) / 1024;
    const v0 = 1 - (Math.floor(i / 4) * 128 + 124) / 1024;
    for (const side of [1, -1]) {
      const z = side * (hw + 1.6);
      const ground = Math.max(t.height(p.x, z), p.y - 0.4);
      const y0 = ground + 0.9;
      const dx = (boardW / 2) * Math.cos(p.angleRad);
      const dy = (boardW / 2) * Math.sin(p.angleRad);
      const b = bpos.length / 3;
      // Every board faces +z, where the broadcast rigs stand: far-side boards
      // read across the track, near-side boards read from the camera lane.
      const xa = p.x - dx;
      const ya = p.y - dy;
      const xb = p.x + dx;
      const yb = p.y + dy;
      const lift = y0 - p.y;
      bpos.push(xa, ya + lift, z, xb, yb + lift, z, xa, ya + lift + boardH, z);
      bpos.push(xb, yb + lift + boardH, z);
      buv.push(u0, v0, u1, v0, u0, v1, u1, v1);
      bidx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
  });
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3));
  bgeo.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
  bgeo.setIndex(bidx);
  const boards = new THREE.Mesh(
    bgeo,
    new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide }),
  );
  boards.name = 'distance-boards';
  g.add(boards);

  // Judges' tower beside the K point, on the far (−z) side, facing the hill.
  const k = poly.atS(m.kPointS - def.kM * 0.15);
  const zT = -(halfWidth(built, m.kPointS) + 16 * Math.sqrt(Math.max(1, def.kM / 90)));
  const gT = t.height(k.x, zT);
  const hT = Math.max(9, k.y - gT + 8);
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(9, hT, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a6f84, roughness: 0.7 }),
  );
  tower.position.set(k.x, gT + hT / 2, zT);
  tower.castShadow = true;
  g.add(tower);
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(8.4, 2.2, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x1c2b3b, roughness: 0.2, metalness: 0.3 }),
  );
  glass.position.set(k.x, gT + hT - 2.2, zT + 3.05);
  g.add(glass);
  return g;
}

// ── Assembly ────────────────────────────────────────────────────────────────

export function buildHillGroup(built: BuiltHill): THREE.Group {
  const group = new THREE.Group();
  group.name = `hill:${built.def.id}`;
  // One seeded stream per hill: snow mottling, mountains — the hill always
  // dresses itself the same way (deterministic presentation, shared RNG).
  const rng = createRng(hashString(built.def.id));
  const next = (): number => rng.next();
  const t = terrainFor(built);

  group.add(buildTerrain(built, next));
  group.add(buildTrack(built));
  group.add(buildInrun(built));
  group.add(buildMarkings(built));

  // Far valley floor below the terrain skirt, so the horizon never shows a hole.
  const yEnd = built.poly.ys[built.poly.pointCount - 1]!;
  const width = Math.max(6000, (t.extent.maxX - t.extent.minX) * 4);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width),
    new THREE.MeshStandardMaterial({ color: 0xdfe7ef, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((t.extent.minX + t.extent.maxX) / 2, yEnd - 3, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Distant mountains — deterministic per hill id via the shared seeded RNG.
  const mountMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 1 });
  const range = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5), mountMat, 11);
  const mm = new THREE.Matrix4();
  const far = Math.max(900, t.extent.maxZ * 1.6);
  for (let i = 0; i < 11; i++) {
    const r1 = next();
    const r2 = next();
    const h = 180 + r1 * 320;
    const r = 220 + r2 * 260;
    const angle = (i / 11) * Math.PI * 2 + r2 * 0.4;
    const rad = far + r1 * 450;
    mm.makeScale(r, h, r);
    mm.setPosition(
      Math.cos(angle) * rad + built.bounds.maxX / 2,
      yEnd + h / 2 - 12,
      -Math.abs(Math.sin(angle)) * rad * 0.9 - 200,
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
  if (textured.map) textured.map.dispose(); // labels, sky dome, fence boards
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
