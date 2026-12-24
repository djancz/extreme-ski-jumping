import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HAIR_COLORS, JUMPER_SKINS, type JumperLook } from '@esj/athletes';
import { drawFlag, isNation } from './flags.ts';
import { BODY, SKI } from './jumper-pose.ts';
import { ellipsoidRings, loft, type Ring } from './mesh-kit.ts';

/**
 * The parts of a jumper, one geometry per bone, painted from a `JumperLook`.
 * Bone frames match jumper.ts: +y along the bone; for the torso and the head +x
 * is the front and +z the side. Limbs hang the other way round (their +x is the
 * back), which only matters to patterns that tell front from back.
 *
 * Colours are chosen per facet, so patterns have clean edges on a smooth body.
 */
type Paint = number | ((x: number, y: number, z: number) => number);

const _c = new THREE.Color();

/**
 * Paint facet by facet, keeping the smooth normals. Every body here is a grid
 * whose cells are two consecutive triangles; both get the colour of the cell's
 * centre, or edges of a pattern would come out as saw teeth.
 */
export function paint(geo: THREE.BufferGeometry, how: Paint): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 6) {
    const n = Math.min(6, p.count - i);
    let hex = typeof how === 'number' ? how : 0;
    if (typeof how !== 'number') {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let k = i; k < i + n; k++) {
        x += p.getX(k) / n;
        y += p.getY(k) / n;
        z += p.getZ(k) / n;
      }
      hex = how(x, y, z);
    }
    _c.setHex(hex);
    for (let k = 0; k < n; k++) cols.set([_c.r, _c.g, _c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('jumper: geometry merge failed');
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Smooth ring stack from a few control sections, `n` spans, for fine patterns. */
function skin(control: readonly Ring[], n: number): Ring[] {
  const out: Ring[] = [];
  const y0 = control[0]!.y;
  const y1 = control[control.length - 1]!.y;
  for (let i = 0; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    let k = 0;
    while (k < control.length - 2 && y > control[k + 1]!.y) k++;
    const a = control[k]!;
    const b = control[k + 1]!;
    const t = Math.min(1, Math.max(0, (y - a.y) / Math.max(1e-6, b.y - a.y)));
    const s = t * t * (3 - 2 * t);
    const mix = (u: number, v: number): number => u + (v - u) * s;
    out.push({
      y,
      rx: mix(a.rx, b.rx),
      rz: mix(a.rz, b.rz),
      x: mix(a.x ?? 0, b.x ?? 0),
      z: mix(a.z ?? 0, b.z ?? 0),
    });
  }
  return out;
}

const ring = (y: number, rx: number, rz: number, x = 0): Ring => ({ y, rx, rz, x });

const SEG = 14;

/** How far to the side of a limb or the body a spot lies: 0 front/back, 1 side. */
const sideways = (x: number, z: number): number => z / Math.max(1e-6, Math.hypot(x, z));

/** Which suit colour a spot gets. `along` runs 0 (far end) to 1 (at the body) on
 *  limbs and 0 (hip) to 1 (neck) on the torso; `side` is the outside share. */
function suitColor(
  l: JumperLook,
  part: 'torso' | 'arm' | 'leg',
  along: number,
  side: number,
): number {
  switch (l.pattern) {
    case 'plain':
      return l.suit;
    case 'sides':
      return side > 0.8 ? l.suit2 : l.suit;
    case 'yoke':
      return part === 'arm' || (part === 'torso' && along > 0.72) ? l.suit2 : l.suit;
    case 'split':
      return part === 'leg' || (part === 'torso' && along < 0.16) ? l.suit2 : l.suit;
    case 'hoops':
      return part !== 'torso' && along > 0.42 && along < 0.68 ? l.suit2 : l.suit;
    case 'slash':
      return part === 'torso' ? l.suit : side > 0.2 ? l.suit2 : l.suit;
  }
}

/** Ankle → knee: ski boot below, suit leg above. Origin at the ankle. */
export function shankGeometry(l: JumperLook, outward: 1 | -1): THREE.BufferGeometry {
  const h = BODY.shank;
  const suit = loft(
    skin(
      [
        ring(0.13, 0.07, 0.07),
        ring(0.27, 0.074, 0.068),
        ring(h, 0.068, 0.066),
        ring(h + 0.05, 0.045, 0.045),
      ],
      14,
    ),
    SEG,
  );
  const boot = loft(
    skin([ring(-0.07, 0.066, 0.056), ring(0.05, 0.058, 0.054), ring(0.17, 0.064, 0.06)], 5),
    SEG,
    true,
  );
  return merge([
    paint(suit, (x, y, z) =>
      y < 0.155 ? l.suit2 : suitColor(l, 'leg', (y / h) * 0.5, sideways(x, z) * outward),
    ),
    paint(boot, (_x, y) => (y > 0.12 ? 0x9aa3ad : l.boots)),
  ]);
}

/** Knee → hip. */
export function thighGeometry(l: JumperLook, outward: 1 | -1): THREE.BufferGeometry {
  const h = BODY.thigh;
  const g = loft(
    skin(
      [
        ring(-0.055, 0.04, 0.04),
        ring(0, 0.07, 0.067),
        ring(0.2, 0.086, 0.081),
        ring(h, 0.105, 0.098),
        ring(h + 0.06, 0.07, 0.07),
      ],
      18,
    ),
    SEG,
    true,
  );
  return paint(g, (x, y, z) => suitColor(l, 'leg', 0.5 + (y / h) * 0.5, sideways(x, z) * outward));
}

export function pelvisGeometry(l: JumperLook): THREE.BufferGeometry {
  const g = loft(ellipsoidRings(0, 0.135, 0.118, 0.168, 10), 18);
  return paint(g, (x, _y, z) => suitColor(l, 'torso', 0.1, Math.abs(sideways(x, z))));
}

/** Hip → shoulder line, with the shoulders and the collar. */
export function torsoGeometry(l: JumperLook): THREE.BufferGeometry {
  const h = BODY.torso;
  const parts = [
    paint(
      loft(
        skin(
          [
            ring(-0.05, 0.1, 0.15),
            ring(0.08, 0.112, 0.158),
            ring(0.24, 0.112, 0.155, 0.006),
            ring(0.4, 0.124, 0.182, 0.01),
            ring(h - 0.05, 0.106, 0.184, 0.004),
            ring(h + 0.01, 0.074, 0.13),
            ring(h + 0.03, 0.062, 0.084),
            ring(h + 0.055, 0.056, 0.06),
          ],
          26,
        ),
        22,
      ),
      (x, y, z) => suitColor(l, 'torso', y / h, Math.abs(sideways(x * 1.4, z))),
    ),
    // Collar.
    paint(loft([ring(h + 0.025, 0.066, 0.07), ring(h + 0.075, 0.06, 0.062)], 16), l.suit2),
  ];
  for (const s of [-1, 1]) {
    const cap = loft(ellipsoidRings(0, 0.066, 0.062, 0.064, 8), 14);
    cap.translate(0, h - 0.042, s * (BODY.shoulderHalfWidth - 0.016));
    parts.push(paint(cap, () => suitColor(l, 'arm', 1, 1)));
  }
  if (l.hair === 'long' || l.hair === 'braid') {
    const hair = HAIR_COLORS[l.hairColor]!;
    if (l.hair === 'braid')
      for (let i = 0; i < 6; i++) {
        const bead = loft(ellipsoidRings(0, 0.034, 0.02 - i * 0.0014, 0.024 - i * 0.002, 4), 8);
        bead.translate(-0.118 + 0.004 * i * (i < 3 ? -1 : 0), h + 0.02 - i * 0.048, 0);
        parts.push(paint(bead, hair));
      }
    else {
      const fall = loft(
        [
          ring(h - 0.14, 0.008, 0.03, -0.128),
          ring(h - 0.04, 0.018, 0.062, -0.12),
          ring(h + 0.08, 0.024, 0.066, -0.07),
        ],
        10,
        true,
      );
      parts.push(paint(fall, hair));
    }
  }
  return merge(parts);
}

export function upperArmGeometry(l: JumperLook): THREE.BufferGeometry {
  const h = BODY.upperArm;
  const g = loft(
    skin(
      [
        ring(-0.062, 0.012, 0.012),
        ring(-0.04, 0.04, 0.04),
        ring(0.02, 0.062, 0.062),
        ring(0.16, 0.056, 0.056),
        ring(h, 0.05, 0.05),
        ring(h + 0.03, 0.032, 0.032),
      ],
      14,
    ),
    12,
    true,
  );
  return paint(g, (x, y, z) => suitColor(l, 'arm', 1 - (y / h) * 0.5, Math.abs(sideways(z, x))));
}

export function forearmGeometry(l: JumperLook): THREE.BufferGeometry {
  const h = BODY.forearm;
  const sleeve = loft(
    skin([ring(-0.03, 0.032, 0.032), ring(0.01, 0.05, 0.05), ring(h - 0.1, 0.04, 0.04)], 10),
    12,
    true,
  );
  const cuff = loft([ring(h - 0.125, 0.045, 0.045), ring(h - 0.075, 0.043, 0.043)], 12);
  const hand = loft(ellipsoidRings(h - 0.03, 0.062, 0.034, 0.048, 7), 12);
  return merge([
    paint(sleeve, (x, y, z) => suitColor(l, 'arm', 0.5 - (y / h) * 0.5, Math.abs(sideways(z, x)))),
    paint(cuff, l.gloves),
    paint(hand, l.gloves),
  ]);
}

const HEAD_Y = BODY.neck - 0.075;

/** Neck, face and the hair below the helmet (matt). */
export function faceGeometry(l: JumperLook): THREE.BufferGeometry {
  const tone = JUMPER_SKINS[l.skin]!;
  const dark = new THREE.Color(tone).multiplyScalar(0.72).getHex();
  const y = HEAD_Y;
  const parts = [
    paint(loft([ring(-0.02, 0.054, 0.056), ring(0.1, 0.05, 0.052)], 12), tone),
    // Skull with a jaw drawn forward and in.
    paint(
      loft(
        skin(
          [
            ring(y - 0.125, 0.028, 0.026, 0.05),
            ring(y - 0.1, 0.062, 0.05, 0.03),
            ring(y - 0.045, 0.092, 0.072, 0.008),
            ring(y + 0.03, 0.1, 0.08),
            ring(y + 0.1, 0.05, 0.045),
          ],
          14,
        ),
        18,
        true,
      ),
      tone,
    ),
  ];
  const mouth = new THREE.BoxGeometry(0.006, 0.007, 0.042);
  mouth.translate(0.0885, y - 0.083, 0);
  parts.push(paint(mouth, dark));
  const nose = new THREE.ConeGeometry(0.016, 0.05, 5);
  nose.rotateZ(-0.5);
  nose.translate(0.106, y - 0.04, 0);
  parts.push(paint(nose, tone));
  if (l.hair !== 'none') {
    const nape = loft(
      [
        ring(y - 0.105, 0.03, 0.05, -0.052),
        ring(y - 0.05, 0.05, 0.076, -0.05),
        ring(y, 0.05, 0.08, -0.05),
      ],
      12,
      true,
    );
    parts.push(paint(nape, HAIR_COLORS[l.hairColor]!));
  }
  return merge(parts);
}

/** Point on the helmet shell: azimuth 0 = front, `t` 0 rim … 1 crown. */
function shell(az: number, t: number, grow = 0): [number, number, number] {
  // Rim: brow in front, down over the ears, lowest at the nape.
  const back = (1 - Math.cos(az)) / 2;
  const rim = 0.034 - 0.108 * back ** 0.62;
  const rx = 0.133 + grow;
  const ry = 0.128 + grow;
  const rz = 0.115 + grow;
  const lat0 = Math.asin(Math.max(-0.95, Math.min(0.95, rim / ry)));
  const lat = lat0 + (Math.PI / 2 - lat0) * t;
  return [
    Math.cos(az) * Math.cos(lat) * rx - 0.012,
    HEAD_Y + 0.006 + Math.sin(lat) * ry,
    Math.sin(az) * Math.cos(lat) * rz,
  ];
}

/** A patch of the shell between two azimuths and two heights. */
function shellPatch(
  az: [number, number],
  t: (a: number) => [number, number],
  nAz: number,
  nT: number,
  grow = 0,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nAz; i++) {
    const a = az[0] + ((az[1] - az[0]) * i) / nAz;
    const [t0, t1] = t(a);
    for (let k = 0; k <= nT; k++) pos.push(...shell(a, t0 + ((t1 - t0) * k) / nT, grow));
    if (i === nAz) break;
    for (let k = 0; k < nT; k++) {
      const p = i * (nT + 1) + k;
      const q = p + nT + 1;
      idx.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Goggle band: a curved strip in front of the eyes. */
function band(
  half: number,
  y0: number,
  y1: number,
  r: number,
  n: number,
  taper = 0,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = -half + (2 * half * i) / n;
    const narrow = 1 - taper * Math.abs(a / half) ** 3;
    const mid = (y0 + y1) / 2;
    const h = ((y1 - y0) / 2) * narrow;
    for (const y of [mid - h, mid + h])
      pos.push(Math.cos(a) * r * 1.12 - 0.01, HEAD_Y + y, Math.sin(a) * r * 0.98);
    if (i === n) break;
    const p = i * 2;
    idx.push(p, p + 1, p + 2, p + 2, p + 1, p + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Helmet and goggles (glossy). */
export function helmetGeometry(l: JumperLook): THREE.BufferGeometry {
  const cover = (x: number, y: number, z: number): number => {
    const up = (y - HEAD_Y) / 0.128;
    switch (l.helmetPattern) {
      case 'plain':
        return l.helmet;
      case 'stripe':
        return Math.abs(z) < 0.024 && up > 0.1 ? l.helmet2 : l.helmet;
      case 'crown':
        return up > 0.62 ? l.helmet2 : l.helmet;
      case 'halves':
        return x < -0.012 ? l.helmet2 : l.helmet;
    }
  };
  const full: [number, number] = [-Math.PI, Math.PI];
  const frame = 0x14181e;
  return merge([
    paint(
      shellPatch(full, () => [0, 1], 40, 14),
      cover,
    ),
    // Rolled rim.
    paint(
      shellPatch(full, () => [-0.015, 0.045], 40, 1, 0.003),
      0x20262e,
    ),
    // Strap around the back of the helmet.
    paint(
      shellPatch([1.15, Math.PI * 2 - 1.15], () => [0.2, 0.42], 26, 1, 0.004),
      frame,
    ),
    paint(band(1.12, -0.042, 0.05, 0.108, 18, 0.25), frame),
    paint(band(0.98, -0.031, 0.04, 0.1195, 18, 0.3), (_x, y) => {
      // A lighter sky reflected in the upper part of the lens.
      const lens = new THREE.Color(l.lens);
      return y > HEAD_Y + 0.016 ? lens.lerp(new THREE.Color(0xffffff), 0.35).getHex() : l.lens;
    }),
  ]);
}

/** Jumping ski: boot centre at the origin, tip toward +x, base at y = 0. */
export function skiGeometry(l: JumperLook): THREE.BufferGeometry {
  const tail = -SKI.tailBehindM;
  const tip = SKI.tipAheadM;
  const half = 0.0565;
  const T = 0.02;
  // Side view: flat base, a long shovel, a slightly lifted tail.
  const n = 40;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = tail + ((tip - tail) * i) / n;
    const front = Math.max(0, (x - (tip - 0.42)) / 0.42);
    const rear = Math.max(0, (tail + 0.12 - x) / 0.12);
    const y = 0.135 * front ** 2.1 + 0.012 * rear ** 2;
    const w =
      half * (front > 0.75 ? Math.sqrt(Math.max(0.04, 1 - ((front - 0.75) / 0.26) ** 2)) : 1);
    const th = T * (1 - 0.55 * front) * (1 - 0.35 * rear);
    pos.push(x, y, -w, x, y, w, x, y + th, w, x, y + th, -w);
    if (i === n) break;
    const p = i * 4;
    for (let k = 0; k < 4; k++) {
      const a = p + k;
      const b = p + ((k + 1) % 4);
      idx.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  const flat = body.toNonIndexed();
  body.dispose();
  flat.computeVertexNormals(); // crisp edges
  const nor = flat.getAttribute('normal');
  const p = flat.getAttribute('position');
  const top = (x: number): number => {
    const u = (x - tail) / (tip - tail);
    switch (l.skiPattern) {
      case 'plain':
        return l.skis;
      case 'tips':
        return u > 0.8 || u < 0.1 ? l.skis2 : l.skis;
      case 'bands':
        return Math.floor(u * 9) % 2 ? l.skis2 : l.skis;
      case 'halves':
        return u > 0.5 ? l.skis2 : l.skis;
    }
  };
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const ny = nor.getY(i);
    _c.setHex(ny < -0.5 ? 0x23272e : top(x));
    if (Math.abs(ny) <= 0.5) _c.multiplyScalar(0.55);
    for (let k = 0; k < 3; k++) col.set([_c.r, _c.g, _c.b], (i + k) * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // Boot shell, sole block, toe piece and heel cord.
  const boot = loft(
    [
      ring(0, 0.145, 0.05, 0.03),
      ring(0.045, 0.14, 0.052, 0.03),
      ring(0.085, 0.1, 0.05, 0.005),
      ring(0.12, 0.07, 0.054, -0.02),
    ],
    14,
    true,
  );
  boot.translate(0, T + 0.018, 0);
  const plate = new THREE.BoxGeometry(0.34, 0.018, 0.07);
  plate.translate(0.02, T + 0.009, 0);
  const toe = new THREE.BoxGeometry(0.05, 0.04, 0.075);
  toe.translate(0.18, T + 0.028, 0);
  return merge([flat, paint(boot, l.boots), paint(plate, 0x8a939d), paint(toe, 0x59626c)]);
}

/** Front and back number panels lying on the chest, as one textured geometry. */
export function bibGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const y0 = 0.17;
  const y1 = 0.47;
  for (const side of [1, -1]) {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const n = 8;
    const rows = 6;
    const half = 1.02;
    const wide = skin(
      [ring(y0, 0.123, 0.166, 0.004), ring(0.4, 0.131, 0.189, 0.01), ring(y1, 0.122, 0.19, 0.006)],
      rows,
    );
    for (let r = 0; r <= rows; r++) {
      const q = wide[r]!;
      for (let i = 0; i <= n; i++) {
        const a = -half + (2 * half * i) / n;
        pos.push((q.x ?? 0) + side * Math.cos(a) * q.rx, q.y, -side * Math.sin(a) * q.rz);
        uv.push(i / n, r / rows);
      }
      if (r === rows) break;
      for (let i = 0; i < n; i++) {
        const p = r * (n + 1) + i;
        idx.push(p, p + 1, p + n + 1, p + n + 1, p + 1, p + n + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  return merge(parts);
}

/** Paint the bib: number, nation and flag on white with a coloured band. */
export function drawBib(cv: HTMLCanvasElement, number: number | null, nation: string): void {
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#f7f9fc';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#17335f';
  ctx.fillRect(0, 0, 256, 44);
  ctx.fillRect(0, 236, 256, 20);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isNation(nation)) {
    drawFlag(ctx, nation, 34, 7, 45, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.fillText(nation, 150, 24);
  }
  if (number !== null) {
    ctx.fillStyle = '#10161d';
    ctx.font = `bold ${number > 99 ? 120 : 160}px system-ui, sans-serif`;
    ctx.fillText(String(number), 128, 146);
  }
}
