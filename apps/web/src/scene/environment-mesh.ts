import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EnvironmentPlan } from './environment.ts';

/**
 * Renders an EnvironmentPlan (M19) as instanced meshes so the whole world
 * dressing costs a handful of draw calls: forest (cone + trunk instances),
 * grandstand decks, crowd (one colored box instance per spectator), floodlight
 * masts with emissive panels, and the fence ad boards along the landing hill.
 */

const TRUNK = 0x5b4636;
const DECK = 0x4a5a6a;
const MAST = 0x54636f;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function treeColor(tint: number): THREE.Color {
  // Dark spruce → sun-lit fir, matching the alpine forest read.
  return new THREE.Color().setHSL(0.32 - tint * 0.04, 0.42 + tint * 0.14, 0.22 + tint * 0.14);
}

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

export function buildEnvironmentGroup(plan: EnvironmentPlan): THREE.Group {
  const group = new THREE.Group();
  group.name = 'environment';

  // --- Forest: one InstancedMesh for crowns, one for trunks.
  if (plan.trees.length > 0) {
    // Phase 7: two stacked tiers read as a spruce, not a party hat — still
    // one geometry, one instanced draw call.
    // Open-ended (the bases face the ground, never a camera): the two tiers
    // cost exactly the triangles the old single capped cone did.
    const lower = new THREE.ConeGeometry(1.75, 3.2, 6, 1, true);
    lower.translate(0, 0.9 + 1.6, 0);
    const upper = new THREE.ConeGeometry(1.2, 2.9, 6, 1, true);
    upper.translate(0, 0.9 + 2.6 + 1.45, 0);
    const crown = mergeGeometries([lower, upper], false) ?? lower;
    // M44: openEnded trunk — the caps were eight of the cylinder's sixteen
    // triangles per tree, never visible (the bottom sits flush on the valley
    // floor, the top inside the crown). Halves the trunk triangle budget.
    const trunk = new THREE.CylinderGeometry(0.22, 0.3, 1.1, 4, 1, true);
    trunk.translate(0, 0.55, 0);
    const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    const trunkMat = new THREE.MeshStandardMaterial({ color: TRUNK, roughness: 1 });
    const crowns = new THREE.InstancedMesh(crown, crownMat, plan.trees.length);
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, plan.trees.length);
    plan.trees.forEach((t, i) => {
      _pos.set(t.x, t.y, t.z);
      _scale.setScalar(t.scale);
      _m.compose(_pos, _q, _scale);
      crowns.setMatrixAt(i, _m);
      trunks.setMatrixAt(i, _m);
      crowns.setColorAt(i, treeColor(t.tint));
    });
    crowns.castShadow = true;
    group.add(crowns, trunks);
  }

  // --- Grandstands: deck box + blue sponsor barrier along the track edge.
  const deckMat = new THREE.MeshStandardMaterial({ color: DECK, roughness: 0.85 });
  const barrierMat = new THREE.MeshBasicMaterial({ color: 0x1f6fff });
  for (const st of plan.stands) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(st.w, st.height, st.d), deckMat);
    deck.position.set(st.x, st.y + st.height / 2, st.z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
    const front = new THREE.Mesh(new THREE.BoxGeometry(st.w + 0.6, 1.1, 0.5), barrierMat);
    front.position.set(st.x, st.y + st.height + 0.35, st.z - st.side * (st.d / 2 + 0.3));
    group.add(front);
  }

  // --- Crowd: one instance per spectator, palette-colored, no shadows.
  if (plan.crowd.length > 0) {
    const geo = new THREE.BoxGeometry(0.5, 0.62, 0.34);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
    const people = new THREE.InstancedMesh(geo, mat, plan.crowd.length);
    plan.crowd.forEach((c, i) => {
      _pos.set(c.x, c.y, c.z);
      _scale.setScalar(1);
      _m.compose(_pos, _q, _scale);
      people.setMatrixAt(i, _m);
      people.setColorAt(i, _color.setHex(c.color));
    });
    group.add(people);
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
