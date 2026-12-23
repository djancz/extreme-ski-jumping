import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { corridorHalf, halfWidth, terrainFor, GIANT_HS_M, venueScale } from './terrain.ts';
import { START_BAR } from './jumper-pose.ts';
import { buildThemeProps, windZoneSigns } from './theme-props.ts';
import { ALPINE, themeOf, type ThemeSpec } from './themes.ts';
import { box, boxSpan, partsMesh, prism, type Part } from './mesh-kit.ts';
import type { QualityTier } from './scene.ts';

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
 *    numbered distance boards on the far fence, K/HS boards, judges' tower.
 *
 * Fence ad boards are planned in environment.ts (grounded, outside the track).
 */

export { halfWidth };

const WALL = 0xe8eef4;
/** WP8 steel/cladding palette: the inrun read as a dark navy pipe. */
const CLAD = 0xd6dee6;
const CLAD_LOW = 0xbac6d1;
const STEEL = 0x8b9aa9;
const STEEL_DARK = 0x6f8091;
const RAIL = 0x9fb1c2;

/** Fill a color attribute range with one rgb. */
function setColor(cols: number[], i: number, c: THREE.Color): void {
  cols[i * 3] = c.r;
  cols[i * 3 + 1] = c.g;
  cols[i * 3 + 2] = c.b;
}

/**
 * Seeded snow grain (WP8): broad soft drifts plus fine speckle, tiling. Used
 * as colour map AND bump map on the terrain, so the snow catches the side
 * light instead of reading as flat white paper.
 */
function snowGrainTexture(rng: () => number): THREE.CanvasTexture {
  const n = 128;
  const G = 8;
  const grid = Array.from({ length: G * G }, () => rng());
  const at = (i: number, j: number): number => grid[((j + G) % G) * G + ((i + G) % G)]!;
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const gx = (x / n) * G;
        const gy = (y / n) * G;
        const i = Math.floor(gx);
        const j = Math.floor(gy);
        const fx = gx - i;
        const fy = gy - j;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const v =
          at(i, j) * (1 - sx) * (1 - sy) +
          at(i + 1, j) * sx * (1 - sy) +
          at(i, j + 1) * (1 - sx) * sy +
          at(i + 1, j + 1) * sx * sy;
        const sp = rng();
        const val = Math.min(255, 234 + v * 16 + sp * 6 - (sp > 0.94 ? 14 : 0));
        const k = (y * n + x) * 4;
        img.data[k] = val;
        img.data[k + 1] = val;
        img.data[k + 2] = Math.min(255, val + 2);
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Per-pixel surface detail parked on a mesh (WP8) and switched by quality tier
 * (`applySurfaceDetail`): from `from` upward the texture is the colour map;
 * on 'high' it is also the bump map with anisotropic filtering. Measured
 * under software rendering, the anisotropic texture lookups over the
 * full-screen snow cost ~1.5× frame time, so 'low' stays texture-free,
 * 'medium' only grooms the narrow landing-hill strip, 'high' gets it all.
 */
interface SurfaceDetail {
  map: THREE.Texture;
  from: QualityTier;
}

const TIER_RANK: Record<QualityTier, number> = { low: 0, medium: 1, high: 2 };

/** What a surface with detail from `from` shows at `tier` (pure; tested). */
export function surfaceDetailFor(
  from: QualityTier,
  tier: QualityTier,
): { map: boolean; bump: boolean; anisotropy: number } {
  const on = TIER_RANK[tier] >= TIER_RANK[from];
  const full = on && tier === 'high';
  return { map: on, bump: full, anisotropy: full ? 4 : 1 };
}

/** Switch the terrain/track detail maps of a hill group to a quality tier. */
export function applySurfaceDetail(group: THREE.Object3D, tier: QualityTier): void {
  group.traverse((o) => {
    const d = o.userData['detail'] as SurfaceDetail | undefined;
    if (!d || !(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    const want = surfaceDetailFor(d.from, tier);
    const map = want.map ? d.map : null;
    const bump = want.bump ? d.map : null;
    if (d.map.anisotropy !== want.anisotropy) {
      d.map.anisotropy = want.anisotropy;
      d.map.needsUpdate = true;
    }
    if (m.map !== map || m.bumpMap !== bump) {
      m.map = map;
      m.bumpMap = bump;
      m.needsUpdate = true;
    }
  });
}

/**
 * Groomed landing-hill snow (WP8): faint lines along the fall line from the
 * piste machines, as on any prepared hill. v runs across the track.
 */
function groomedTexture(): THREE.CanvasTexture {
  const n = 64;
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fbfcfd';
    ctx.fillRect(0, 0, n, n);
    for (let r = 0; r < n; r += 8) {
      ctx.fillStyle = '#e9eef3';
      ctx.fillRect(0, r, n, 2);
      ctx.fillStyle = '#f2f5f8';
      ctx.fillRect(0, r + 2, n, 1);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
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

/** Heights above the slope at which the kilometre banners hang (m): the giant
 *  hills are flown 20–130 m above the snow. */
const MAST_BANNER_LIFTS = [8, 45, 95];

/**
 * Striped masts along the far side of a giant hill (Phase 8). A hundred metres
 * above a plain white slope nothing moves past the eye; these do.
 */
function buildMasts(built: BuiltHill): THREE.Mesh | null {
  const { hsM } = built.def;
  if (hsM <= GIANT_HS_M) return null;
  const m = built.poly.marks;
  const t = terrainFor(built);
  const stepM = hsM >= 2000 ? 125 : 62.5;
  const segH = 14;
  const parts: Part[] = [];
  for (let d = stepM; d < hsM; d += stepM) {
    const p = built.poly.atS(m.tableEdgeS + d);
    const z = -(halfWidth(built, m.tableEdgeS + d) + 11);
    const y0 = t.height(p.x, z) - 1;
    // Lower toward both ends, where the flight itself is low.
    const high = 120 * Math.min(1, d / (hsM * 0.12), (hsM - d) / (hsM * 0.12));
    const n = Math.max(1, Math.round(high / segH));
    for (let i = 0; i < n; i++)
      parts.push(
        boxSpan(1.1, y0 + i * segH, y0 + (i + 1) * segH, 1.1, p.x, z, i % 2 ? 0xf4f7fb : 0xe0302a),
      );
  }
  const mesh = partsMesh(parts, 'giant-masts', 0.6);
  return mesh;
}

/** Row offsets beyond the corridor edge (m), mirrored on both sides. */
const ROW_OFFSETS = [0, 2, 5, 10, 17, 26, 38, 55, 80, 115, 160, 220, 300];

function buildTerrain(built: BuiltHill, rng: () => number, grain: THREE.Texture): THREE.Mesh {
  const t = terrainFor(built);
  const scale = venueScale(built);
  const cols = terrainColumns(built);
  const zMax = t.extent.maxZ;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const [lit, hollow, patch] = themeOf(built.def.theme).ground;
  const snow = new THREE.Color(lit);
  const shade = new THREE.Color(hollow);
  const warm = new THREE.Color(patch);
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
      uv.push(x / 9, z / 9);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, bumpScale: 1.6 }),
  );
  mesh.name = 'terrain';
  mesh.userData['detail'] = { map: grain, from: 'high' } satisfies SurfaceDetail;
  mesh.receiveShadow = true;
  return mesh;
}

// ── Track strip ─────────────────────────────────────────────────────────────

function buildTrack(built: BuiltHill): THREE.Mesh {
  const samples = trackSamples(built);
  const edgeS = built.poly.marks.tableEdgeS;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cTrack = new THREE.Color(themeOf(built.def.theme).track);
  const cInrun = new THREE.Color(themeOf(built.def.theme).inrunTrack);
  samples.forEach((q, i) => {
    const w = halfWidth(built, q.s);
    pos.push(q.x, q.y, -w, q.x, q.y, w);
    uv.push(q.s / 6, -w / 4, q.s / 6, w / 4);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      side: THREE.DoubleSide,
      bumpScale: 0.8,
    }),
  );
  mesh.name = 'track';
  mesh.userData['detail'] = { map: groomedTexture(), from: 'medium' } satisfies SurfaceDetail;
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
  // Low side boards: the side camera must see the skis over them for the whole
  // slide, which the player now rides from the very top (Phase 8).
  const wallH = 0.42;
  const deckT = 0.6;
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
  const ringCol = [WALL, WALL, CLAD, CLAD_LOW, CLAD_LOW, CLAD, WALL, WALL];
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
  const cs = new THREE.Color(STEEL);
  for (let k = 0; k < 4; k++) col.push(cs.r, cs.g, cs.b);
  idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Flat shading (WP8): the ring shares its corner vertices, and smooth
  // normals averaged across those 90° corners shaded the deck like a pipe.
  const deck = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      side: THREE.DoubleSide,
      flatShading: true,
    }),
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

  // Handrails along both deck walls: rail + posts as one line set.
  const rpts: number[] = [];
  const railY = wallH + 0.45;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    for (const z of [-(w + 0.12), w + 0.12]) {
      rpts.push(a.x, a.y + railY, z, b.x, b.y + railY, z);
      if (i % 5 === 0) rpts.push(a.x, a.y + wallH, z, a.x, a.y + railY, z);
    }
  }
  const rgeo = new THREE.BufferGeometry();
  rgeo.setAttribute('position', new THREE.Float32BufferAttribute(rpts, 3));
  const rails = new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: RAIL }));
  rails.name = 'inrun-rails';
  g.add(rails);

  // Steel truss (WP8): slim legs in pairs, a cross beam under the deck at
  // every station and X-bracing between stations on both sides — one
  // instanced unit box, scaled and rotated per member.
  const members: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const beam = (x0: number, y0: number, x1: number, y1: number, z: number, t: number): void => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.2) return;
    q.setFromAxisAngle(zAxis, Math.atan2(y1 - y0, x1 - x0));
    members.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, z),
        q,
        new THREE.Vector3(len, t, t),
      ),
    );
  };
  const stations: { x: number; top: number; ground: number }[] = [];
  const stepS = 9;
  for (let s = 4; s < edgeS - 1; s += stepS) {
    const p = poly.atS(s);
    const top = p.y - deckT;
    const ground = t.height(p.x, 0);
    if (top - ground < 0.4) continue;
    stations.push({ x: p.x, top, ground });
  }
  const legZ = w + 0.05;
  stations.forEach((st, i) => {
    for (const z of [-legZ, legZ]) beam(st.x, st.ground - 0.3, st.x, st.top, z, 0.3);
    // Cross beam under the deck (unit box along x, rotated to run along z).
    members.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(st.x, st.top - 0.15, 0),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
        new THREE.Vector3(2 * legZ + 0.3, 0.22, 0.22),
      ),
    );
    const nx = stations[i + 1];
    if (!nx || nx.x - st.x > stepS * 1.8) return;
    for (const z of [-legZ, legZ]) {
      // One diagonal pair per bay, low on one leg to high on the next.
      const lo0 = st.ground + (st.top - st.ground) * 0.15;
      const lo1 = nx.ground + (nx.top - nx.ground) * 0.15;
      beam(st.x, lo0, nx.x, nx.top - 0.2, z, 0.14);
      beam(st.x, st.top - 0.2, nx.x, lo1, z, 0.14);
    }
  });
  if (members.length > 0) {
    const inst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.55, metalness: 0.15 }),
      members.length,
    );
    members.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.name = 'inrun-truss';
    inst.castShadow = true;
    g.add(inst);
  }

  // Start area (Phase 8): the inrun surface carries on uphill behind the bar
  // (the ski tails need the room), then the start hut on its platform — pale
  // walls, a glazed front facing down the inrun, red roof. One merged mesh.
  const start = poly.atS(0);
  const up = { x: -Math.cos(start.angleRad), y: -Math.sin(start.angleRad) };
  const rampL = 7.4;
  const top = { x: start.x + up.x * rampL, y: start.y + up.y * rampL };
  const hx = top.x - 3.5;
  const hut = partsMesh(
    [
      prism(
        [
          [start.x, start.y],
          [top.x, top.y],
          [top.x, top.y - deckT],
          [start.x, start.y - deckT],
        ],
        2 * w,
        'x',
        0,
        0,
        0xe4ebf2,
      ),
      ...[-1, 1].map((side) =>
        prism(
          [
            [start.x, start.y + wallH],
            [top.x, top.y + wallH],
            [top.x, top.y - deckT],
            [start.x, start.y - deckT],
          ],
          0.25,
          'x',
          0,
          side * (w + 0.125),
          CLAD,
        ),
      ),
      box(7, 4.2, 6.5, hx, top.y + 1.9, 0, 0xdce3ea),
      box(0.12, 1.3, 5.2, hx + 3.52, top.y + 2.6, 0, 0x2f4a63),
      box(7.6, 0.35, 7.1, hx, top.y + 4.15, 0, 0xc8352d),
      boxSpan(7.2, start.y - 6, top.y - 0.2, 6.7, hx, 0, STEEL_DARK),
    ],
    'start-hut',
    0.6,
  );
  hut.castShadow = true;
  g.add(hut);

  // The start bar the jumper sits on, across the track between two posts.
  const c = Math.cos(start.angleRad);
  const s = Math.sin(start.angleRad);
  const bar = {
    x: start.x + START_BAR.x * c - START_BAR.y * s,
    y: start.y + START_BAR.x * s + START_BAR.y * c,
  };
  const barMesh = partsMesh(
    [
      box(2 * START_BAR.halfM, 2 * START_BAR.halfM, 2 * w, bar.x, bar.y, 0, 0xd9a441),
      ...[-1, 1].map((side) =>
        boxSpan(0.16, start.y - 0.2, bar.y + 0.16, 0.16, bar.x, side * (w - 0.1), 0xc8352d),
      ),
    ],
    'start-bar',
    0.55,
  );
  barMesh.castShadow = true;
  g.add(barMesh);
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
  const giant = def.hsM > GIANT_HS_M;
  const stepM = giant ? 100 : 10;
  const fromM = giant ? stepM : Math.ceil((def.kM * 0.5) / stepM) * stepM;
  for (let d = fromM; d < def.hsM; d += stepM) {
    if (Math.abs(d - def.kM) < 1) continue;
    addLine(d, blue, giant ? 1.2 : 0.18);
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

  // Distance boards + K/HS boards on the far fence: one atlas, one merged
  // mesh. WP8: the near-side copies stood 3–5 m in front of the side rig and
  // covered the athlete at touchdown; across the track they read as the
  // backdrop the jumper lands against (the broadcast view).
  const labelStep = Math.max(10, Math.ceil(def.hsM / 26 / 10) * 10);
  const labels: {
    text: string;
    fg: string;
    bg: string;
    d: number;
    size?: number;
    lift?: number;
  }[] = [];
  const labelFrom = giant ? labelStep : Math.ceil((def.kM * 0.5) / labelStep) * labelStep;
  // Giant hills: a billboard every kilometre (every quarter on the 1 km hill).
  const mileM = def.hsM >= 2000 ? 1000 : 250;
  for (let d = labelFrom; d < def.hsM - 2; d += labelStep) {
    if (Math.abs(d - def.kM) < labelStep * 0.4) continue;
    if (giant && d % mileM < labelStep * 0.4) continue;
    labels.push({ text: String(d), fg: '#16324f', bg: '#f4f7fb', d, size: giant ? 2.6 : 1 });
  }
  if (giant)
    for (let d = mileM; d < def.hsM; d += mileM)
      for (const lift of MAST_BANNER_LIFTS)
        labels.push({
          text: mileM === 1000 ? `${d / 1000} km` : `${d} m`,
          fg: '#0d1822',
          bg: '#ffd23c',
          d,
          size: 9,
          lift,
        });
  labels.push({ text: `K ${def.kM}`, fg: '#ffffff', bg: '#e0302a', d: def.kM });
  labels.push({ text: `HS ${def.hsM}`, fg: '#e0302a', bg: '#ffffff', d: def.hsM });
  // The atlas holds 32 different texts; a banner may hang at several heights.
  const texts = [...new Map(labels.map((l) => [l.text, l])).values()].slice(-32);
  const used = labels.filter((l) => texts.some((t) => t.text === l.text));
  const atlas = labelAtlas(texts);
  const bpos: number[] = [];
  const buv: number[] = [];
  const bidx: number[] = [];
  used.forEach((l) => {
    const i = texts.findIndex((t) => t.text === l.text);
    const boardW = 2.6 * (l.size ?? 1);
    const boardH = 1.3 * (l.size ?? 1);
    const s = m.tableEdgeS + l.d;
    const p = poly.atS(s);
    const hw = halfWidth(built, s);
    const u0 = ((i % 4) * 256 + 4) / 1024;
    const u1 = ((i % 4) * 256 + 252) / 1024;
    const v1 = 1 - (Math.floor(i / 4) * 128 + 4) / 1024;
    const v0 = 1 - (Math.floor(i / 4) * 128 + 124) / 1024;
    for (const side of [-1]) {
      const z = side * (hw + 1.6 + (l.size ?? 1) - 1);
      const ground = Math.max(t.height(p.x, z), p.y - 0.4);
      const y0 = ground + 0.9 + (l.lift ?? 0);
      const dx = (boardW / 2) * Math.cos(p.angleRad);
      const dy = (boardW / 2) * Math.sin(p.angleRad);
      const b = bpos.length / 3;
      // Boards face +z, where the broadcast rigs stand, reading across the track.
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
  const k = poly.atS(m.kPointS - Math.min(40, def.kM * 0.15));
  const zT = -(halfWidth(built, m.kPointS) + 16 * Math.sqrt(venueScale(built)));
  const gT = t.height(k.x, zT);
  const hT = Math.max(9, k.y - gT + 8);
  const tower = partsMesh(judgesTowerParts(k.x, gT, hT, zT, k.angleRad), 'judges-tower', 0.65);
  tower.castShadow = true;
  g.add(tower);
  return g;
}

/**
 * Judges' tower (WP8; was a plain dark slab): a slim concrete shaft with a
 * stair core, a wider booth on top whose stepped glazing follows the slope
 * (five judges' windows, one step each), mullions, and a snow-covered roof
 * with an overhang. Built at (x, ground gY), cabin top at gY + hT, track on +z.
 */
function judgesTowerParts(x: number, gY: number, hT: number, z: number, slopeRad: number): Part[] {
  const parts: Part[] = [];
  const cabinH = 3.4;
  const shaftTop = gY + hT - cabinH;
  const CONCRETE = 0xc5cdd5;
  const CABIN = 0xe9edf1;
  const GLASS = 0x3d5d7c;
  parts.push(boxSpan(5, gY - 4, shaftTop, 4.2, x, z, CONCRETE));
  parts.push(boxSpan(2.2, gY - 4, shaftTop + cabinH * 0.6, 2.2, x - 3.8, z - 0.8, 0x9aa7b4));
  // Booth: five windows stepping down the hill (−x … +x) like the real ones.
  const bw = 10;
  const step = Math.min(0.6, Math.max(0.2, Math.tan(Math.abs(slopeRad)) * (bw / 5)));
  const bwi = bw / 5;
  for (let i = 0; i < 5; i++) {
    const cx = x - bw / 2 + bwi * (i + 0.5);
    const y0 = shaftTop - i * step;
    const y1 = y0 + cabinH;
    parts.push(boxSpan(bwi, y0, y1, 6, cx, z, CABIN));
    parts.push(boxSpan(bwi - 0.24, y0 + 1.0, y0 + 2.7, 0.12, cx, z + 3.04, GLASS));
    // Each booth carries its own roof step (snow on top) and fascia band.
    const ext = i === 0 || i === 4 ? 0.6 : 0;
    const rx = cx + (i === 0 ? -ext / 2 : i === 4 ? ext / 2 : 0);
    parts.push(boxSpan(bwi + 0.02 + ext, y1, y1 + 0.35, 7.2, rx, z + 0.3, 0xf3f5f8));
    parts.push(box(bwi + 0.02 + ext, 0.4, 0.12, rx, y1 - 0.15, z + 3.9, 0x2a5caa));
  }
  return parts;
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
  const theme = themeOf(built.def.theme);

  // Texture noise has its own seeded stream, so it never shifts the layout.
  const texRng = createRng(hashString(built.def.id) ^ 0x5e0);
  const texNext = (): number => texRng.next();
  group.add(buildTerrain(built, next, snowGrainTexture(texNext)));
  group.add(buildTrack(built));
  group.add(buildInrun(built));
  group.add(buildMarkings(built));
  for (const extra of [buildMasts(built), windZoneSigns(built), buildThemeProps(built)])
    if (extra) group.add(extra);

  // Far valley floor below the terrain skirt, so the horizon never shows a hole.
  const yEnd = built.poly.ys[built.poly.pointCount - 1]!;
  const width = Math.max(6000, (t.extent.maxX - t.extent.minX) * 4);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width),
    new THREE.MeshStandardMaterial({
      color: theme.floor.color,
      roughness: theme.floor.roughness,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((t.extent.minX + t.extent.maxX) / 2, yEnd - 3, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Distant mountains — deterministic per hill id via the shared seeded RNG.
  // WP8: rocky flanks, a ragged snowline and snow caps (vertex colours, flat
  // shaded) instead of pale paper cones; each peak gets its own yaw.
  const mountMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    flatShading: true,
  });
  const range = new THREE.InstancedMesh(mountainGeometry(texNext, theme.peaks), mountMat, 11);
  const mm = new THREE.Matrix4();
  const yawQ = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const far = Math.max(900, t.extent.maxZ * 1.6);
  for (let i = 0; i < 11; i++) {
    const r1 = next();
    const r2 = next();
    const h = 180 + r1 * 320;
    const r = 220 + r2 * 260;
    const angle = (i / 11) * Math.PI * 2 + r2 * 0.4;
    const rad = far + r1 * 450;
    yawQ.setFromAxisAngle(yAxis, r1 * 6.28);
    mm.compose(
      new THREE.Vector3(
        Math.cos(angle) * rad + built.bounds.maxX / 2,
        yEnd + h / 2 - 12,
        -Math.abs(Math.sin(angle)) * rad * 0.9 - 200,
      ),
      yawQ,
      new THREE.Vector3(r, h, r),
    );
    range.setMatrixAt(i, mm);
  }
  group.add(range);

  return group;
}

/** Snow-capped peak: unit cone (y −0.5…0.5) coloured by height with a jittered snowline. */
export function mountainColor(t: number, peaks: ThemeSpec['peaks'] = ALPINE.peaks): number {
  if (t < 0.3) return peaks[0]; // forested/rocky foot, blue in the haze
  if (t < 0.55) return peaks[1]; // bare rock
  return peaks[2]; // snow
}

function mountainGeometry(rng: () => number, peaks: ThemeSpec['peaks']): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1, 1, 7, 4).toNonIndexed();
  const p = g.getAttribute('position');
  const cols = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  // Colour per triangle (flat shading): jitter its mean height a little.
  for (let i = 0; i < p.count; i += 3) {
    const ty = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 + 0.5;
    c.setHex(mountainColor(ty + (rng() - 0.5) * 0.14, peaks));
    for (let k = 0; k < 3; k++) {
      cols[(i + k) * 3] = c.r;
      cols[(i + k) * 3 + 1] = c.g;
      cols[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/**
 * Dispose every geometry/material/texture under a group (scene swap, hot
 * reload). M44: this used to cover only THREE.Mesh, so the hill's rail/tick
 * line meshes leaked a geometry+material on every hill swap — and canvas
 * label textures leaked because Material.dispose() does not release maps.
 */
function disposeMaterial(m: THREE.Material): void {
  const textured = m as THREE.MeshStandardMaterial;
  if (textured.map) textured.map.dispose(); // labels, sky dome, fence boards, snow
  if (textured.bumpMap && textured.bumpMap !== textured.map) textured.bumpMap.dispose();
  m.dispose();
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    // Parked surface detail (WP8) is disposed even while a tier has it off.
    (o.userData['detail'] as SurfaceDetail | undefined)?.map.dispose();
    const renderable = o as Partial<THREE.Mesh>;
    if (!renderable.geometry) return; // Mesh, Line, LineSegments, Points…
    renderable.geometry.dispose();
    const m = renderable.material;
    if (Array.isArray(m)) m.forEach(disposeMaterial);
    else if (m) disposeMaterial(m);
  });
}
