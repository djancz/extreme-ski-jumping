import { ALPINE, type CrowdKind, type PlantKind } from './themes.ts';
import * as THREE from 'three';
import {
  STAND_ROOF_GAP,
  STAND_ROOF_T,
  TERRACE_STEP_D,
  TERRACE_STEP_RISE,
  standTerraces,
  type EnvironmentPlan,
  type StaffPlacement,
  type StandPlacement,
} from './environment.ts';
import { flagsMesh, newPulse, peopleMesh, type CrowdPulse, type PersonDetail } from './people.ts';
import type { PlacedPerson } from './people-look.ts';
import {
  FAR_SPRUCE,
  MID_SPRUCE,
  NEAR_SPRUCES,
  treesMesh,
  type SpruceShape,
  type Tree,
} from './trees.ts';
import type { QualityTier } from './scene.ts';
import { box, boxSpan, mergeParts, openBox, partsMesh, prism, type Part } from './mesh-kit.ts';

/**
 * Renders an EnvironmentPlan (M19) as instanced meshes so the whole world
 * dressing costs a handful of draw calls: forest (cone + trunk instances),
 * terraced grandstands (one merged mesh), the people (people.ts), floodlight
 * masts with emissive panels, and the fence ad boards along the landing hill.
 */

const MAST = 0x54636f;
/** Stand palette (WP8): pale concrete terraces, painted steel walls, snow roof. */
const PLINTH = 0x8e98a2;
const STEP_A = 0xbcc5ce;
const STEP_B = 0xb0bac4;
const STAND_WALL = 0x56708b;
const STAND_ACCENT = 0x2a5caa;
const ROOF = 0xf0f3f6;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

/**
 * Generic, brand-free ad board: white face with a colour block and two dark
 * "lettering" bars. The instance colour tints the white parts, so one texture
 * gives every sponsor run its own look without any real-world mark.
 */
function fenceBoardTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 104;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 104);
    ctx.fillStyle = '#d8dde3';
    ctx.fillRect(0, 0, 70, 104);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(35, 52, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b2733';
    ctx.fillRect(88, 30, 140, 18);
    ctx.fillRect(88, 58, 96, 12);
    ctx.fillStyle = '#2b3a4a';
    ctx.fillRect(0, 98, 256, 6);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * One stand as coloured parts: plinth into the ground, terrace steps rising
 * away from the track, sloped side walls, back wall with a rail, the sponsor
 * barrier at the front and (main stands) a roof on back columns.
 */
function standParts(st: StandPlacement): Part[] {
  const parts: Part[] = [];
  const { steps, backH } = standTerraces(st);
  const zf = st.z - st.side * (st.d / 2); // track-facing front edge
  const zAt = (depth: number): number => zf + st.side * depth;
  const base = st.y - 5; // footings run into the hillside
  const top0 = st.y + st.height;
  parts.push(boxSpan(st.w, base, top0, st.d, st.x, st.z, PLINTH));
  for (let k = 0; k < steps; k++) {
    const d0 = k * TERRACE_STEP_D;
    const d1 = k === steps - 1 ? st.d : d0 + TERRACE_STEP_D;
    parts.push(
      boxSpan(
        st.w,
        top0 - 0.01,
        top0 + (k + 1) * TERRACE_STEP_RISE,
        d1 - d0,
        st.x,
        zAt((d0 + d1) / 2),
        k % 2 ? STEP_B : STEP_A,
      ),
    );
  }
  const topBack = st.y + backH;
  // Back wall (with the rail above the last row) and sloped side walls.
  parts.push(boxSpan(st.w + 0.8, base, topBack + 1.2, 0.4, st.x, zAt(st.d + 0.2), STAND_WALL));
  for (const sx of [-1, 1]) {
    parts.push(
      prism(
        [
          [zAt(0), base],
          [zAt(0), top0 + 1.1],
          [zAt(st.d + 0.4), topBack + 1.2],
          [zAt(st.d + 0.4), base],
        ],
        0.4,
        'z',
        st.x + sx * (st.w / 2 + 0.2),
        0,
        STAND_WALL,
      ),
    );
  }
  // Sponsor barrier along the front.
  parts.push(boxSpan(st.w + 0.4, top0, top0 + 1.0, 0.3, st.x, zAt(-0.15), STAND_ACCENT));
  if (st.roof) {
    const roofD = st.d * 0.72;
    const y0 = topBack + STAND_ROOF_GAP;
    const zc = zAt(st.d + 0.6 - roofD / 2);
    parts.push(boxSpan(st.w + 2, y0, y0 + STAND_ROOF_T, roofD, st.x, zc, ROOF));
    // Fascia band on the roof's front edge, columns along the back wall.
    parts.push(boxSpan(st.w + 2, y0 - 0.55, y0, 0.15, st.x, zAt(st.d + 0.6 - roofD), STAND_ACCENT));
    const cols = Math.max(2, Math.round(st.w / 9));
    for (let i = 0; i <= cols; i++) {
      const cx = st.x - st.w / 2 + (st.w * i) / cols;
      parts.push(boxSpan(0.35, topBack + 1.2, y0, 0.35, cx, zAt(st.d + 0.2), STAND_WALL));
    }
  }
  return parts;
}

/** Trees up to this far beside the axis (m) get the detailed crown. */
const NEAR_TREE_M: Record<QualityTier, number> = { low: 45, medium: 50, high: 85 };

function buildForest(plan: EnvironmentPlan, tier: QualityTier): THREE.InstancedMesh[] {
  const trees = plan.trees.map((t) => ({ ...t, h: 2 + 5.6 * t.scale }));
  const isNear = (t: { z: number }): boolean => Math.abs(t.z) < NEAR_TREE_M[tier];
  const groups: [Tree[], SpruceShape][] = [];
  if (tier === 'low') {
    groups.push([trees.filter(isNear), MID_SPRUCE], [trees.filter((t) => !isNear(t)), FAR_SPRUCE]);
  } else {
    const near = trees.filter(isNear);
    NEAR_SPRUCES.forEach((shape, k) =>
      groups.push([near.filter((_, i) => i % NEAR_SPRUCES.length === k), shape]),
    );
    const rest = trees.filter((t) => !isNear(t));
    const mid = (t: { z: number }): boolean => Math.abs(t.z) < (tier === 'high' ? 240 : 110);
    groups.push([rest.filter(mid), MID_SPRUCE], [rest.filter((t) => !mid(t)), FAR_SPRUCE]);
  }
  return groups
    .filter(([list]) => list.length > 0)
    .map(([list, shape]) => {
      const mesh = treesMesh(list, shape);
      mesh.castShadow = true;
      return mesh;
    });
}

/** The plant of a place: geometry and instance tint; every
 *  kind stays one instanced draw call. */
function plantFor(kind: PlantKind): {
  crown: THREE.BufferGeometry;
  tint: (t: number) => THREE.Color;
} {
  if (kind === 'charred') {
    // Dead, burnt spruces: a spike and two stubs.
    const parts = mergeParts([
      box(0.34, 6.2, 0.34, 0, 3.1, 0, 0x2b2523),
      box(2.2, 0.2, 0.2, 0.5, 2.4, 0, 0x231e1c, 0.4),
      box(1.7, 0.18, 0.18, -0.3, 3.5, 0, 0x231e1c, 2.2),
    ]);
    return { crown: parts, tint: (t) => _color.setScalar(0.7 + t * 0.6) };
  }
  if (kind === 'cactus') {
    const g = 0x4f8a45;
    const parts = mergeParts([
      box(0.7, 4.4, 0.7, 0, 2.2, 0, g),
      box(1.5, 0.5, 0.5, 0.85, 1.9, 0, g),
      box(0.5, 1.7, 0.5, 1.4, 2.6, 0, g),
      box(1.3, 0.45, 0.45, -0.75, 2.7, 0, g),
      box(0.45, 1.3, 0.45, -1.2, 3.2, 0, g),
    ]);
    return { crown: parts, tint: (t) => _color.setHSL(0.28, 0.15, 0.7 + t * 0.3) };
  }
  const geo = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  geo.deleteAttribute('uv');
  geo.scale(1.5, kind === 'ice' ? 1.9 : 0.95, 1.2);
  geo.translate(0, kind === 'ice' ? 0.9 : 0.35, 0);
  geo.setAttribute(
    'color',
    new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3),
  );
  return {
    crown: geo,
    tint: (t) =>
      kind === 'ice' ? _color.setHSL(0.54, 0.45, 0.78 + t * 0.16) : _color.setScalar(0.3 + t * 0.3),
  };
}

/** A figure of the places without people: a space suit or a penguin. */
function creature(kind: Exclude<CrowdKind, 'people'>): THREE.BufferGeometry {
  if (kind === 'penguins')
    return mergeParts([
      openBox(0.5, 0.95, 0.4, 0.06, 0x20262e),
      box(0.36, 0.72, 0.06, 0, 0.5, 0.21, 0xf6fafc), // shirt front
      openBox(0.34, 0.3, 0.32, 1.0, 0x20262e),
      box(0.12, 0.09, 0.2, 0, 1.12, 0.24, 0xffa62b), // beak
    ]);
  return mergeParts([
    openBox(0.56, 1.2, 0.42, 0.15, 0xffffff),
    openBox(0.46, 0.44, 0.44, 1.35, 0xffffff),
    box(0.34, 0.24, 0.06, 0, 1.58, 0.23, 0xe0a93a), // gold visor
  ]);
}

/** How many rows from the front get the close-up and the middle figure. */
const ROW_DETAIL: Record<QualityTier, { near: number; mid: number }> = {
  low: { near: 0, mid: 0 },
  medium: { near: 0, mid: 3 },
  high: { near: 2, mid: 7 },
};

/**
 * Everyone at the venue. Each stand is its own set of meshes, so the renderer
 * drops the stands the camera does not see.
 */
function buildPeople(
  plan: EnvironmentPlan,
  tier: QualityTier,
  pulse: CrowdPulse,
  jackets: readonly number[] | undefined,
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const cut = ROW_DETAIL[tier];
  const dress = <T extends { color: number }>(list: T[]): T[] =>
    jackets ? list.map((c, i) => ({ ...c, color: jackets[i % jackets.length]! })) : list;
  const put = (list: PlacedPerson[], detail: PersonDetail, name: string): void => {
    if (list.length > 0) out.push(peopleMesh(list, detail, pulse, name));
  };
  const crowd = dress(plan.crowd);
  const fence = dress(plan.fence);
  if (tier === 'low') {
    // The cheapest tier: everybody in one figure and one draw call.
    const all = [...crowd, ...fence, ...plan.staff.people];
    put(all, 'far', 'crowd');
    if (all.some((c) => c.flag >= 0)) out.push(flagsMesh(all, pulse));
    return out;
  }
  plan.stands.forEach((_, si) => {
    const here = crowd.filter((c) => c.stand === si);
    put(
      here.filter((c) => c.row < cut.near),
      'near',
      'crowd',
    );
    put(
      here.filter((c) => c.row >= cut.near && c.row < cut.mid),
      'mid',
      'crowd',
    );
    put(
      here.filter((c) => c.row >= cut.mid),
      'far',
      'crowd',
    );
    if (here.some((c) => c.flag >= 0)) out.push(flagsMesh(here, pulse));
  });
  const close: PersonDetail = tier === 'medium' ? 'mid' : 'near';
  put(fence, close, 'crowd');
  if (fence.some((c) => c.flag >= 0)) out.push(flagsMesh(fence, pulse));
  put(plan.staff.people, close, 'staff');
  return out;
}

/** Coaches' platform and the TV cameras on their tripods. */
function staffProps(staff: StaffPlacement): THREE.Mesh | null {
  const parts: Part[] = [];
  const p = staff.platform;
  if (p) {
    parts.push(boxSpan(p.w, p.y - 0.18, p.y, p.d, p.x, p.z, 0xa9b4bf));
    for (const sx of [-1, 0, 1])
      for (const sz of [-1, 1])
        parts.push(
          boxSpan(
            0.18,
            p.ground,
            p.y,
            0.18,
            p.x + sx * (p.w / 2 - 0.2),
            p.z + sz * (p.d / 2 - 0.2),
            MAST,
          ),
        );
    for (const h of [0.55, 1.05])
      for (const sz of [-1, 1])
        parts.push(
          boxSpan(p.w, p.y + h - 0.03, p.y + h + 0.03, 0.05, p.x, p.z + (sz * p.d) / 2, MAST),
        );
    parts.push(boxSpan(p.w, p.y + 0.1, p.y + 0.95, 0.04, p.x, p.z + p.d / 2 + 0.05, STAND_ACCENT));
  }
  for (const c of staff.cameras) {
    const at = (f: number, r: number): [number, number] => [
      c.x + Math.sin(c.yaw) * f + Math.cos(c.yaw) * r,
      c.z + Math.cos(c.yaw) * f - Math.sin(c.yaw) * r,
    ];
    for (const [f, r] of [
      [0.35, 0],
      [-0.2, 0.32],
      [-0.2, -0.32],
    ] as const) {
      const [x, z] = at(f * 0.6, r * 0.6);
      parts.push(boxSpan(0.05, c.y - 0.1, c.y + 1.35, 0.05, x, z, 0x23282f));
    }
    const [bx, bz] = at(0.05, 0);
    parts.push(box(0.26, 0.3, 0.6, bx, c.y + 1.52, bz, 0x2b3038, c.yaw));
    const [lx, lz] = at(0.5, 0);
    parts.push(box(0.2, 0.2, 0.34, lx, c.y + 1.52, lz, 0x111418, c.yaw));
  }
  if (parts.length === 0) return null;
  const mesh = partsMesh(parts, 'staff-props', 0.7);
  mesh.castShadow = true;
  return mesh;
}

export function buildEnvironmentGroup(
  plan: EnvironmentPlan,
  theme = ALPINE,
  tier: QualityTier = 'medium',
  pulse: CrowdPulse = newPulse(),
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'environment';

  // --- Other places grow other things (Phase 8): one instanced call.
  if (plan.trees.length > 0 && theme.plants !== 'spruce') {
    const p = plantFor(theme.plants);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: theme.plants === 'ice' ? 0.4 : 0.95,
      flatShading: true,
    });
    const plants = new THREE.InstancedMesh(p.crown, mat, plan.trees.length);
    const up = new THREE.Vector3(0, 1, 0);
    plan.trees.forEach((t, i) => {
      _pos.set(t.x, t.y, t.z);
      _scale.setScalar(t.scale);
      _q.setFromAxisAngle(up, (t.tint * 37.7) % (Math.PI * 2));
      _m.compose(_pos, _q, _scale);
      plants.setMatrixAt(i, _m);
      plants.setColorAt(i, p.tint(t.tint));
    });
    _q.identity();
    plants.castShadow = true;
    plants.name = `plants:${theme.plants}`;
    group.add(plants);
  }

  // --- Forest: detailed spruces where the cameras pass, plain ones behind.
  if (plan.trees.length > 0 && theme.plants === 'spruce') group.add(...buildForest(plan, tier));

  // --- Grandstands (WP8): terraced concrete stands with steel side and back
  // walls, a sponsor barrier and — on the main stands — a cantilever roof
  // under snow. All stands are one merged vertex-coloured mesh (one call).
  if (plan.stands.length > 0) {
    const parts: Part[] = [];
    for (const st of plan.stands) parts.push(...standParts(st));
    const stands = partsMesh(parts, 'stands', 0.85);
    stands.castShadow = true;
    stands.receiveShadow = true;
    group.add(stands);
  }

  // --- Crowd: people move on the GPU; the other species stand still.
  if (theme.crowd === 'people') {
    group.add(...buildPeople(plan, tier, pulse, theme.crowdColors));
    const props = staffProps(plan.staff);
    if (props) group.add(props);
  } else if (plan.crowd.length > 0) {
    const all = [...plan.crowd, ...plan.fence];
    const jackets = theme.crowdColors ?? [0xffffff];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const figures = new THREE.InstancedMesh(creature(theme.crowd), mat, all.length);
    const up = new THREE.Vector3(0, 1, 0);
    all.forEach((c, i) => {
      _pos.set(c.x, c.y, c.z);
      _scale.setScalar(c.s);
      figures.setMatrixAt(i, _m.compose(_pos, _q.setFromAxisAngle(up, c.yaw), _scale));
      figures.setColorAt(i, _color.setHex(jackets[i % jackets.length]!));
    });
    _q.identity();
    figures.name = 'crowd';
    group.add(figures);
  }

  // --- Floodlight masts with emissive panel heads.
  if (plan.towers.length > 0) {
    const mastGeo = new THREE.CylinderGeometry(0.4, 0.7, 1, 6);
    const mastMat = new THREE.MeshStandardMaterial({ color: MAST, roughness: 0.7 });
    const masts = new THREE.InstancedMesh(mastGeo, mastMat, plan.towers.length);
    const panelGeo = new THREE.BoxGeometry(5, 2.2, 0.4);
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0xf3f7ff,
      emissive: 0xdfe9ff,
      emissiveIntensity: 0.9,
    });
    const panels = new THREE.InstancedMesh(panelGeo, panelMat, plan.towers.length);
    plan.towers.forEach((t, i) => {
      _pos.set(t.x, t.y + t.height / 2, t.z);
      _scale.set(1, t.height, 1);
      _m.compose(_pos, _q, _scale);
      masts.setMatrixAt(i, _m);
      _pos.set(t.x, t.y + t.height + 1.2, t.z);
      _scale.setScalar(1);
      _m.compose(_pos, _q, _scale);
      panels.setMatrixAt(i, _m);
    });
    group.add(masts, panels);
  }

  // --- Fence ad boards (Phase 7): grounded on both fence lines, following the
  // slope; one instanced plane with a brand-free board texture tinted per run.
  if (plan.flags.length > 0) {
    const geo = new THREE.PlaneGeometry(2.25, 0.92);
    const mat = new THREE.MeshBasicMaterial({ map: fenceBoardTexture(), side: THREE.DoubleSide });
    const boards = new THREE.InstancedMesh(geo, mat, plan.flags.length);
    const e = new THREE.Euler();
    plan.flags.forEach((f, i) => {
      _pos.set(f.x, f.y, f.z);
      _scale.setScalar(1);
      _q.setFromEuler(e.set(0, 0, f.rot));
      _m.compose(_pos, _q, _scale);
      boards.setMatrixAt(i, _m);
      boards.setColorAt(i, _color.setHex(f.color));
    });
    _q.identity();
    boards.name = 'fence-boards';
    group.add(boards);
    // Fence base: a dark kick-plate line under the boards (one LineSegments).
    const pts: number[] = [];
    for (const f of plan.flags) {
      const dx = 1.13 * Math.cos(f.rot);
      const dy = 1.13 * Math.sin(f.rot);
      pts.push(f.x - dx, f.y - 0.46 - dy, f.z, f.x + dx, f.y - 0.46 + dy, f.z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2b3a4a })));
  }

  return group;
}
