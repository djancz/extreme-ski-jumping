import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import type { BuiltHill } from '@esj/hills';
import { box, boxSpan, mergeParts, partsMesh, prism, type Part } from './mesh-kit.ts';
import { halfWidth, terrainFor } from './terrain.ts';

/**
 * Set pieces of the fictional places (Phase 8): the lunar dome and the Earth,
 * lava and vents, canyon walls and windmills, a frozen sea, the high summits
 * with their cable car, camps and prayer flags. Everything is
 * generated, seeded by the hill id and merged into a few draw calls. Nothing
 * stands in the camera lane on the near side (+z) of the landing hill.
 */

/** Parts that turn with the wind; the scene spins them (userData.spin). */
export const SPINNER = 'spinner';

/** Painted solid for geometry that is not a box (kept non-indexed). */
function solid(geo: THREE.BufferGeometry, color: number): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

const glow = (color: number, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    side: THREE.DoubleSide,
  });

/** A strip lying on the ground along the hill, between two distances. */
function groundStrip(
  built: BuiltHill,
  fromM: number,
  toM: number,
  z: (d: number) => number,
  width: number,
  lift: number,
): THREE.BufferGeometry {
  const t = terrainFor(built);
  const s0 = built.poly.marks.tableEdgeS;
  const pos: number[] = [];
  const idx: number[] = [];
  const n = Math.max(2, Math.ceil((toM - fromM) / 3));
  for (let i = 0; i <= n; i++) {
    const d = fromM + ((toM - fromM) * i) / n;
    const x = built.poly.atS(s0 + d).x;
    for (const side of [-1, 1]) {
      const zz = z(d) + (side * width) / 2;
      pos.push(x, t.height(x, zz) + lift, zz);
    }
    if (i > 0) {
      const b = i * 2;
      idx.push(b - 2, b, b - 1, b - 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Chevrons on the far bank naming the wind of every zone: blue against the
 * jumper, red from behind, yellow upward. Drawn from the hill's own data.
 */
export function windZoneSigns(built: BuiltHill): THREE.Mesh | null {
  const zones = built.def.windZones ?? [];
  if (zones.length === 0) return null;
  const t = terrainFor(built);
  const s0 = built.poly.marks.tableEdgeS;
  const parts: Part[] = [];
  const giant = built.def.hsM > 400;
  const k = giant ? 7 : 1.7;
  for (const zone of zones) {
    const len = zone.toM - zone.fromM;
    const count = Math.max(1, Math.round(len / (giant ? 160 : 14)));
    for (let i = 0; i < count; i++) {
      const s = s0 + zone.fromM + (len * (i + 0.5)) / count;
      const p = built.poly.atS(s);
      const z = -(halfWidth(built, s) + (giant ? 26 : 5));
      const y = t.height(p.x, z) + (giant ? 30 : 2.6);
      const up = Math.abs(zone.upMs ?? 0) > Math.abs(zone.alongMs ?? 0);
      const v = up ? (zone.upMs ?? 0) : (zone.alongMs ?? 0);
      const color = zone.periodS ? 0xb06cff : up ? 0xffc531 : v > 0 ? 0x2f7bff : 0xff4a3d;
      const dir = Math.sign(v) || 1;
      // Outline of a chevron pointing where the air goes: headwind → uphill (−x).
      const c: [number, number][] = [
        [0, 0],
        [0.9, 1],
        [1.6, 1],
        [0.7, 0],
        [1.6, -1],
        [0.9, -1],
      ];
      const outline = c.map(([a, b]): [number, number] =>
        up ? [p.x + b * k, y - a * k * dir + k] : [p.x + (a - 0.8) * k * dir, y + b * k],
      );
      parts.push(prism(outline, 0.12 * k, 'x', 0, z, color));
      parts.push(boxSpan(0.1 * k, y - k * 2.6, y - k * 0.6, 0.1 * k, p.x, z - 0.1 * k, 0x33475c));
    }
  }
  return partsMesh(parts, 'wind-signs', 0.7);
}

function moon(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  const b = built.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const span = b.maxX - b.minX;
  // The dome: a geodesic frame of glass over the whole hill.
  const r = span * 0.78 + 60;
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(r, 3), 1),
    new THREE.LineBasicMaterial({ color: 0x9fc2ff, transparent: true, opacity: 0.32 }),
  );
  frame.position.set(cx, b.minY - 10, 0);
  frame.name = 'moon-dome';
  g.add(frame);
  // Stars and the Earth sit far outside the fog.
  const stars: number[] = [];
  for (let i = 0; i < 700; i++) {
    const az = rng() * Math.PI * 2;
    const el = 0.04 + rng() * 1.3;
    const R = 2600;
    stars.push(
      cx + R * Math.cos(el) * Math.cos(az),
      b.minY + R * Math.sin(el),
      R * Math.cos(el) * Math.sin(az),
    );
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  const starMesh = new THREE.Points(
    sg,
    new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }),
  );
  starMesh.name = 'stars';
  g.add(starMesh);
  const earth = new THREE.IcosahedronGeometry(150, 4).toNonIndexed();
  earth.deleteAttribute('uv');
  const p = earth.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i) / 150;
    const y = p.getY(i) / 150;
    const z = p.getZ(i) / 150;
    const land = Math.sin(x * 4.1 + 1.3) + Math.sin(y * 5.3 - z * 3.1) + Math.sin(z * 6.7 + x * 2);
    c.setHex(Math.abs(y) > 0.86 ? 0xf4f8fc : land > 0.75 ? 0x4f9a55 : 0x2a68c8);
    if (rng() > 0.86) c.lerp(new THREE.Color(0xffffff), 0.7); // clouds
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  earth.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const globe = new THREE.Mesh(
    earth,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }),
  );
  globe.position.set(cx + 700, b.maxY + 520, -1750);
  globe.name = 'earth';
  g.add(globe);
  // Habitat modules and craters beside the run-out.
  const t = terrainFor(built);
  const parts: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const x = b.maxX - 95 + i * 24;
    const z = -(44 + (i % 2) * 14);
    const y = t.height(x, z);
    const tube = new THREE.CylinderGeometry(5, 5, 15, 12);
    tube.rotateZ(Math.PI / 2);
    tube.translate(x, y + 3.4, z);
    parts.push(solid(tube, 0xe9ecf1));
    parts.push(box(1.4, 2.2, 0.4, x, y + 3.6, z + 4.9, 0xffc531));
    parts.push(box(16, 0.5, 1, x, y + 8.3, z, 0xd8573f));
  }
  g.add(partsMesh(parts, 'moon-base', 0.6));
  const rims: Part[] = [];
  for (let i = 0; i < 34; i++) {
    const x = b.minX - 60 + rng() * (span + 160);
    const side = rng() < 0.6 ? -1 : 1;
    const z = side * ((side < 0 ? 24 : 92) + rng() * 170);
    const R = 3 + rng() * 11;
    const ring = new THREE.TorusGeometry(R, R * 0.2, 4, 14);
    ring.rotateX(Math.PI / 2);
    ring.scale(1, 0.55, 1);
    ring.translate(x, t.height(x, z) + 0.1, z);
    rims.push(solid(ring, 0x8e9096));
  }
  g.add(partsMesh(rims, 'craters', 1));
}

function volcano(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  const b = built.bounds;
  const cx = (b.minX + b.maxX) / 2;
  // The mountain itself, lava running down its flank.
  const cone = new THREE.CylinderGeometry(70, 620, 560, 18, 5, true);
  cone.translate(cx + 260, b.minY + 250, -1050);
  const pos = cone.getAttribute('position');
  for (let i = 0; i < pos.count; i++)
    pos.setX(i, pos.getX(i) + Math.sin(pos.getY(i) * 0.05 + pos.getZ(i) * 0.02) * 16);
  cone.computeVertexNormals();
  const mountain = new THREE.Mesh(
    cone,
    new THREE.MeshStandardMaterial({ color: 0x5e4c47, roughness: 1, flatShading: true }),
  );
  mountain.name = 'volcano';
  g.add(mountain);
  const hot: Part[] = [];
  const crater = new THREE.CylinderGeometry(66, 66, 6, 18);
  crater.translate(cx + 260, b.minY + 528, -1050);
  hot.push(solid(crater, 0xff7a1f));
  for (let i = 0; i < 6; i++) {
    // Streams on the side that faces the hill.
    const a = -0.9 + i * 0.36 + rng() * 0.1;
    let r = 72;
    let y = b.minY + 526;
    for (let k = 0; k < 7; k++) {
      const len = 40 + rng() * 26;
      const w = 9 - k * 0.8;
      const s = new THREE.BoxGeometry(w, len, 4);
      s.rotateX(0.76);
      s.rotateY(a);
      s.translate(cx + 260 + Math.sin(a) * (r + 14), y - len / 2, -1050 + Math.cos(a) * (r + 14));
      hot.push(solid(s, k < 3 ? 0xffa033 : 0xf0521e));
      y -= len * 0.72;
      r += len * 0.7;
    }
  }
  const hotMesh = new THREE.Mesh(
    mergeParts(hot),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  hotMesh.name = 'lava-flows';
  g.add(hotMesh);
  const smoke: Part[] = [];
  for (let i = 0; i < 9; i++) {
    const puff = new THREE.IcosahedronGeometry(58 + i * 17, 1);
    puff.translate(
      cx + 260 + i * 46 + (rng() - 0.5) * 40,
      b.minY + 590 + i * 66,
      -1050 + (rng() - 0.5) * 60,
    );
    smoke.push(solid(puff, i % 2 ? 0x5b4a48 : 0x6d5753));
  }
  const smokeMesh = partsMesh(smoke, 'smoke', 1);
  g.add(smokeMesh);
  // Lava channels along both banks, clear of the track.
  const lava = glow(0xff6a1a);
  for (const side of [-1, 1]) {
    const strip = groundStrip(
      built,
      4,
      built.def.hsM + 70,
      (d) =>
        side *
        (halfWidth(built, built.poly.marks.tableEdgeS + d) + 13 + 4 * Math.sin(d * 0.07 + side)),
      5.5,
      0.25,
    );
    const m = new THREE.Mesh(strip, lava);
    m.name = 'lava-channel';
    g.add(m);
  }
  // Vents: glowing cracks and rising heat exactly where the air rises.
  const heat: number[] = [];
  const s0 = built.poly.marks.tableEdgeS;
  for (const z of built.def.windZones ?? []) {
    if (!z.upMs) continue;
    const cracks: Part[] = [];
    for (let i = 0; i < 16; i++) {
      const d = z.fromM + ((z.toM - z.fromM) * (i + 0.5)) / 16;
      const q = built.poly.atS(s0 + d);
      const side = i % 2 ? 1 : -1;
      const zz = side * (halfWidth(built, s0 + d) + 1.8 + rng() * 5);
      cracks.push(
        box(3.4, 0.12, 0.7, q.x, terrainFor(built).height(q.x, zz) + 0.12, zz, 0xffb03a, rng() * 3),
      );
    }
    const m = new THREE.Mesh(
      mergeParts(cracks),
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );
    m.name = 'vents';
    g.add(m);
    for (let i = 0; i < 90; i++) {
      const d = z.fromM + rng() * (z.toM - z.fromM);
      const q = built.poly.atS(s0 + d);
      const zz = (rng() - 0.5) * 24;
      const y = q.y + 0.5 + rng() * 17;
      heat.push(q.x, y, zz, q.x + (rng() - 0.5) * 0.8, y + 1.2 + rng() * 2.4, zz);
    }
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(heat, 3));
  const embers = new THREE.LineSegments(
    hg,
    new THREE.LineBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.5 }),
  );
  embers.name = 'embers';
  g.add(embers);
}

function canyon(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  const b = built.bounds;
  const t = terrainFor(built);
  const strata = [0x9c4f2c, 0xb9673c, 0xd08a55, 0xa9582f, 0xc97a48];
  const walls: Part[] = [];
  // Far wall close to the hill, near wall beyond the cameras and lower.
  for (const side of [-1, 1]) {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const w = (b.maxX - b.minX + 260) / n;
      const x = b.minX - 130 + w * (i + 0.5);
      const z = side * (side < 0 ? 46 + rng() * 14 : 118 + rng() * 20);
      const base = t.height(x, z) - 8;
      const high = side < 0 ? 46 + rng() * 30 : 26 + rng() * 16;
      let y = base;
      let k = 0;
      while (y < base + high) {
        const h = 6 + rng() * 9;
        const d = 30 - k * 2.2 + rng() * 5;
        walls.push(
          boxSpan(
            w + 3,
            y,
            y + h,
            d,
            x + (rng() - 0.5) * 3,
            z + side * (d / 2 + k),
            strata[k % 5]!,
          ),
        );
        y += h;
        k++;
      }
    }
  }
  const wallMesh = partsMesh(walls, 'canyon-walls', 1);
  wallMesh.receiveShadow = true;
  g.add(wallMesh);
  // Windmills on the far bank; the rotors turn with the wind they stand in.
  const towers: Part[] = [];
  const s0 = built.poly.marks.tableEdgeS;
  for (let i = 0; i < 6; i++) {
    const p = built.poly.atS(s0 + (built.def.hsM * (i + 0.35)) / 5.6);
    const z = -(24 + (i % 2) * 7);
    const y = t.height(p.x, z);
    const h = 13 + (i % 3) * 2;
    towers.push(boxSpan(0.9, y - 1, y + h, 0.9, p.x, z, 0xe9e3d6));
    towers.push(box(1.5, 1.5, 2.2, p.x, y + h, z, 0x7a4a2e));
    const blades: Part[] = [];
    for (let k = 0; k < 4; k++) {
      const blade = new THREE.BoxGeometry(0.9, 5.4, 0.14);
      blade.translate(0, 3, 0);
      blade.rotateZ((k * Math.PI) / 2);
      blades.push(solid(blade, k % 2 ? 0xf7f1e4 : 0xd8432f));
    }
    const rotor = partsMesh(blades, SPINNER, 0.7);
    rotor.position.set(p.x, y + h, z + 1.4);
    rotor.rotation.z = rng() * 3;
    g.add(rotor);
  }
  g.add(partsMesh(towers, 'windmills', 0.8));
}

function arctic(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  const b = built.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const seaY = b.minY - 2.6;
  // Pack ice and bergs around the floe the hill stands on.
  const floes: Part[] = [];
  for (let i = 0; i < 120; i++) {
    const a = rng() * Math.PI * 2;
    const R = 330 + rng() * rng() * 1300;
    const x = cx + Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const r = 12 + rng() * 34;
    const plate = new THREE.CylinderGeometry(r, r * 1.05, 2.4, 5 + Math.floor(rng() * 3));
    plate.rotateY(rng() * 3);
    plate.translate(x, seaY + 1, z);
    floes.push(solid(plate, rng() < 0.5 ? 0xf2fbff : 0xd8eef7));
    if (rng() < 0.3) {
      const h = 16 + rng() * 52;
      const berg = new THREE.ConeGeometry(r * 0.75, h, 5, 1);
      berg.rotateY(rng() * 3);
      berg.translate(x, seaY + h / 2, z);
      floes.push(solid(berg, 0xc3e6f4));
    }
  }
  const ice = new THREE.Mesh(
    mergeParts(floes),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, flatShading: true }),
  );
  ice.name = 'pack-ice';
  g.add(ice);
  // Igloos by the run-out.
  const t = terrainFor(built);
  const parts: Part[] = [];
  for (let i = 0; i < 4; i++) {
    const x = b.maxX - 120 + i * 17;
    const z = -(30 + (i % 2) * 9);
    const y = t.height(x, z);
    const shell = new THREE.SphereGeometry(4.6, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    shell.translate(x, y - 0.3, z);
    parts.push(solid(shell, 0xf4fbff));
    parts.push(box(2.6, 2.4, 3, x, y + 0.9, z + 4.6, 0xd4ebf5));
    parts.push(box(1.5, 1.7, 0.2, x, y + 0.7, z + 6.15, 0x1f4358));
  }
  const igloos = partsMesh(parts, 'igloos', 0.7);
  igloos.castShadow = true;
  g.add(igloos);
  // Aurora: two hanging curtains, brightest at the hem.
  for (let k = 0; k < 2; k++) {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const n = 46;
    for (let i = 0; i <= n; i++) {
      const x = cx - 1500 + (3000 * i) / n;
      const z = -1500 - k * 260 + Math.sin(i * 0.42 + k * 2) * 130;
      const y = b.maxY + 330 + k * 120 + Math.sin(i * 0.23) * 60;
      pos.push(x, y, z, x, y + 340, z);
      const fade = Math.sin((Math.PI * i) / n);
      col.push(0.16 * fade, 0.95 * fade, 0.55 * fade, 0.1 * fade, 0.05 * fade, 0.3 * fade);
      if (i > 0) {
        const q = i * 2;
        idx.push(q - 2, q, q - 1, q - 1, q, q + 1);
      }
    }
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ag.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    ag.setIndex(idx);
    const m = new THREE.Mesh(
      ag,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    m.name = 'aurora';
    g.add(m);
  }
}

/** Row of peaks on the far side, along the whole flight: a camera sees about
 *  3 km, so on a hill of many kilometres the range has to come along. */
function ridge(
  built: BuiltHill,
  rng: () => number,
  o: { every: number; z: [number, number]; h: [number, number]; slim: number; rock: number[] },
): THREE.Mesh {
  const t = terrainFor(built);
  const b = built.bounds;
  const parts: Part[] = [];
  const c = new THREE.Color();
  for (let x = b.minX - 500; x < b.maxX + 900; x += o.every * (0.7 + rng() * 0.6)) {
    const z = -(o.z[0] + rng() * (o.z[1] - o.z[0]));
    const h = o.h[0] + rng() * rng() * (o.h[1] - o.h[0]);
    const r = h * o.slim * (0.8 + rng() * 0.4);
    // The hill falls away under a wide peak: let the foot reach the lowest
    // ground around it, or its underside shows as a black hole.
    const ground = t.height(x, z);
    const foot = Math.min(t.height(x - r, z), t.height(x + r, z), t.height(x, z + r), ground) - 20;
    const tall = ground + h * 0.85 - foot;
    const geo = new THREE.ConeGeometry(r, tall, 7, 6, true);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      // Break the cone up; the summit and the foot stay where they are.
      const k = Math.max(0, 0.5 - Math.abs(p.getY(i) / tall)) * r * 0.4;
      const n = Math.sin(p.getX(i) * 12.9 + p.getY(i) * 7.3 + p.getZ(i) * 3.7 + x) * k;
      p.setX(i, p.getX(i) + n);
      p.setZ(i, p.getZ(i) + Math.cos(n * 5 + x) * k * 0.6);
    }
    geo.rotateY(rng() * 6.28);
    const g = geo.toNonIndexed();
    g.deleteAttribute('uv');
    const q = g.getAttribute('position');
    const cols = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i += 3) {
      const up =
        (q.getY(i) + q.getY(i + 1) + q.getY(i + 2)) / (3 * tall) + 0.5 + (rng() - 0.5) * 0.2;
      c.setHex(up > 0.62 ? 0xf2f7fc : o.rock[Math.min(o.rock.length - 1, Math.floor(up * 5))]!);
      for (let k = 0; k < 3; k++) cols.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    g.translate(x, foot + tall / 2, z);
    parts.push(g);
  }
  return partsMesh(parts, 'ridge', 1);
}

/** Point beside the track, on the far bank: `d` m down the hill, `off` m out. */
function farBank(built: BuiltHill, d: number, off: number): { x: number; y: number; z: number } {
  const s = built.poly.marks.tableEdgeS + d;
  const x = built.poly.atS(s).x;
  const z = -(halfWidth(built, s) + off);
  return { x, y: terrainFor(built).height(x, z), z };
}

function lines(points: number[], color: number, name: string): THREE.LineSegments {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color }));
  l.name = name;
  return l;
}

function alps(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  // Granite needles, and the snow domes behind them.
  g.add(
    ridge(built, rng, {
      every: 150,
      z: [420, 900],
      h: [160, 520],
      slim: 0.24,
      rock: [0x6d625d, 0x8a7a70, 0xa08d80],
    }),
  );
  g.add(
    ridge(built, rng, {
      every: 520,
      z: [1500, 2100],
      h: [500, 900],
      slim: 0.6,
      rock: [0x8d97a4, 0xb3bfcc],
    }),
  );
  // The cable car: pylons, two ropes, cabins hanging on the way.
  const parts: Part[] = [];
  const rope: number[] = [];
  const step = 190;
  let prev: { x: number; y: number; z: number } | null = null;
  for (let d = 40; d < built.def.hsM + 60; d += step) {
    const p = farBank(built, d, 34);
    const top = p.y + 34;
    parts.push(boxSpan(1.5, p.y - 3, top, 1.5, p.x, p.z, 0x4a5a6c));
    parts.push(box(1.2, 0.8, 9, p.x, top, p.z, 0x4a5a6c));
    if (prev) {
      for (const dz of [-3.8, 3.8]) rope.push(prev.x, prev.y, prev.z + dz, p.x, top, p.z + dz);
      const k = 0.25 + rng() * 0.5;
      const dz = rng() < 0.5 ? -3.8 : 3.8;
      const cx = prev.x + (p.x - prev.x) * k;
      const cy = prev.y + (top - prev.y) * k;
      parts.push(boxSpan(0.2, cy - 3, cy, 0.2, cx, p.z + dz, 0x2b333d));
      parts.push(box(4.4, 2.8, 2.6, cx, cy - 4.4, p.z + dz, 0xd23b2f));
      parts.push(box(4.46, 1, 2.66, cx, cy - 4, p.z + dz, 0x1f2c3a));
    }
    prev = { x: p.x, y: top, z: p.z };
  }
  g.add(partsMesh(parts, 'cable-car', 0.6));
  g.add(lines(rope, 0x26303b, 'cable-ropes'));
  // Crevasses across the far bank: blue ice showing through the snow.
  const cracks: Part[] = [];
  for (let d = 60; d < built.def.hsM; d += 34 + rng() * 60) {
    const len = 9 + rng() * 9;
    const p = farBank(built, d, 5 + len / 2 + rng() * 12);
    const wide = 0.8 + rng() * 1.4;
    cracks.push(box(wide, 0.16, len, p.x, p.y + 0.1, p.z, 0x3f7fae, rng() * 0.8 - 0.4));
  }
  g.add(partsMesh(cracks, 'crevasses', 0.4));
}

/** Prayer flags come in a fixed order: sky, air, fire, water, earth. */
const PRAYER_FLAGS = [0x2f6fd0, 0xf7f7f2, 0xd23b2f, 0x2f9e57, 0xf4c430];

function himalaya(built: BuiltHill, g: THREE.Group, rng: () => number): void {
  // Eight-thousanders: broad, banded with yellow limestone under the snow.
  g.add(
    ridge(built, rng, {
      every: 430,
      z: [1500, 2300],
      h: [700, 1500],
      slim: 0.5,
      rock: [0x5a5963, 0x6f6866, 0x8a7c72, 0xb89a66],
    }),
  );
  const poles: Part[] = [];
  const flags: Part[] = [];
  const cord: number[] = [];
  const every = Math.max(90, built.def.hsM / 40);
  for (let d = 25; d < built.def.hsM + 40; d += every) {
    const a = farBank(built, d, 5);
    const b = farBank(built, d + 34, 9);
    const ya = a.y + 6.5;
    const yb = b.y + 6.5;
    poles.push(boxSpan(0.22, a.y - 1, ya, 0.22, a.x, a.z, 0x6b4a32));
    poles.push(boxSpan(0.22, b.y - 1, yb, 0.22, b.x, b.z, 0x6b4a32));
    const n = 20;
    const at = (k: number): [number, number, number] => [
      a.x + (b.x - a.x) * k,
      ya + (yb - ya) * k - Math.sin(Math.PI * k) * 2.2,
      a.z + (b.z - a.z) * k,
    ];
    for (let i = 0; i < n; i++) {
      cord.push(...at(i / n), ...at((i + 1) / n));
      const [x, y, z] = at((i + 0.5) / n);
      flags.push(box(1.15, 1.2, 0.05, x, y - 0.66, z, PRAYER_FLAGS[i % 5]!, 0.2));
    }
  }
  g.add(partsMesh(poles, 'flag-poles', 0.9));
  g.add(partsMesh(flags, 'prayer-flags', 0.9));
  g.add(lines(cord, 0x4a3b2e, 'flag-cords'));
  // High camps: a handful of dome tents at every quarter of the way.
  const tents: Part[] = [];
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < 6; i++) {
      const p = farBank(built, (built.def.hsM * (c + 0.55)) / 4 + i * 9, 16 + (i % 2) * 8);
      const dome = new THREE.SphereGeometry(2.7, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.scale(1, 0.8, 1);
      dome.translate(p.x, p.y - 0.2, p.z);
      tents.push(solid(dome, i % 3 === 0 ? 0xe2571e : 0xf4b61e));
      tents.push(box(1.3, 1.3, 0.3, p.x, p.y + 0.5, p.z + 2.5, 0x3a2f2a));
    }
  }
  g.add(partsMesh(tents, 'high-camps', 0.8));
  // Clouds hang against the ridge, below the summits.
  const clouds: Part[] = [];
  const bd = built.bounds;
  for (let x = bd.minX; x < bd.maxX + 600; x += 210 + rng() * 260) {
    const z = -(520 + rng() * 380);
    const y = terrainFor(built).height(x, z) + 60 + rng() * 120;
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.IcosahedronGeometry(38 + rng() * 46, 1);
      puff.scale(1.7, 0.42, 1);
      puff.translate(x + (i - 1.5) * 62, y + rng() * 18, z + (rng() - 0.5) * 60);
      clouds.push(solid(puff, 0xf6faff));
    }
  }
  const cloud = new THREE.Mesh(
    mergeParts(clouds),
    new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.86 }),
  );
  cloud.name = 'clouds';
  g.add(cloud);
}

/** Set pieces for a themed hill; null on the alpine ones. */
export function buildThemeProps(built: BuiltHill): THREE.Group | null {
  const theme = built.def.theme;
  if (!theme) return null;
  const g = new THREE.Group();
  g.name = `theme:${theme}`;
  const stream = createRng(hashString('theme:' + built.def.id));
  const rng = (): number => stream.next();
  if (theme === 'moon') moon(built, g, rng);
  else if (theme === 'volcano') volcano(built, g, rng);
  else if (theme === 'canyon') canyon(built, g, rng);
  else if (theme === 'alps') alps(built, g, rng);
  else if (theme === 'himalaya') himalaya(built, g, rng);
  else arctic(built, g, rng);
  return g;
}
