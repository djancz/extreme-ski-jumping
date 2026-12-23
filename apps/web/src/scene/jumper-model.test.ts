import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  DEFAULT_LOOK,
  HAIR_STYLES,
  HELMET_PATTERNS,
  SKI_PATTERNS,
  SUIT_PATTERNS,
  type JumperLook,
} from '@esj/athletes';
import { castShadowOpacity, flattenMatrix, GroundShadow, SHADOW_FADE_M } from './ground-shadow.ts';
import {
  bibGeometry,
  faceGeometry,
  forearmGeometry,
  helmetGeometry,
  pelvisGeometry,
  shankGeometry,
  skiGeometry,
  thighGeometry,
  torsoGeometry,
  upperArmGeometry,
} from './jumper-model.ts';
import { BODY, SKI } from './jumper-pose.ts';
import { JumperRig } from './jumper.ts';
import { SkiTracks, SnowSpray, sprayRate } from './snow-effects.ts';

const parts = (l: JumperLook): THREE.BufferGeometry[] => [
  skiGeometry(l),
  shankGeometry(l, 1),
  shankGeometry(l, -1),
  thighGeometry(l, 1),
  thighGeometry(l, -1),
  pelvisGeometry(l),
  torsoGeometry(l),
  faceGeometry(l),
  helmetGeometry(l),
  upperArmGeometry(l),
  forearmGeometry(l),
];

const colorsOf = (g: THREE.BufferGeometry): Set<string> => {
  const c = g.getAttribute('color');
  const out = new Set<string>();
  const q = new THREE.Color();
  for (let i = 0; i < c.count; i++)
    out.add(q.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHexString());
  return out;
};
const css = (hex: number): string => new THREE.Color(hex).getHexString();

describe('jumper model', () => {
  it('is sound for every cut, pattern and hair', () => {
    const looks: JumperLook[] = [
      ...SUIT_PATTERNS.map((pattern) => ({ ...DEFAULT_LOOK, pattern })),
      ...HELMET_PATTERNS.map((helmetPattern) => ({ ...DEFAULT_LOOK, helmetPattern })),
      ...SKI_PATTERNS.map((skiPattern) => ({ ...DEFAULT_LOOK, skiPattern })),
      ...HAIR_STYLES.map((hair) => ({ ...DEFAULT_LOOK, hair })),
    ];
    for (const l of looks) {
      let tris = 0;
      for (const g of parts(l)) {
        const p = g.getAttribute('position');
        expect([...p.array].every(Number.isFinite)).toBe(true);
        expect([...g.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
        expect(g.getAttribute('color').count).toBe(p.count);
        tris += p.count / 3;
      }
      expect(tris).toBeLessThan(9000);
    }
  });

  it('wears the chosen colours', () => {
    const l = { ...DEFAULT_LOOK, suit: 0x123456, suit2: 0xabcdef, helmet: 0x00ff00 };
    expect(colorsOf(torsoGeometry(l))).toContain(css(l.suit));
    expect(colorsOf(torsoGeometry(l))).toContain(css(l.suit2));
    expect(colorsOf(helmetGeometry(l))).toContain(css(l.helmet));
    // Trousers in the second colour, the jacket in the first.
    const split = { ...l, pattern: 'split' as const };
    expect(colorsOf(thighGeometry(split, 1))).toEqual(new Set([css(l.suit2)]));
    expect(colorsOf(upperArmGeometry(split))).toEqual(new Set([css(l.suit)]));
  });

  it('puts side stripes on the outside of both legs', () => {
    for (const out of [1, -1] as const) {
      const g = thighGeometry({ ...DEFAULT_LOOK, pattern: 'sides' }, out);
      const p = g.getAttribute('position');
      const c = g.getAttribute('color');
      const stripe = new THREE.Color(DEFAULT_LOOK.suit2);
      let z = 0;
      let n = 0;
      for (let i = 0; i < p.count; i++)
        if (Math.abs(c.getX(i) - stripe.r) < 1e-6 && Math.abs(c.getZ(i) - stripe.b) < 1e-6) {
          z += p.getZ(i);
          n++;
        }
      expect(n).toBeGreaterThan(0);
      expect((z / n) * out).toBeGreaterThan(0.03);
    }
  });

  it('keeps the proportions the poses are solved for', () => {
    const box = (g: THREE.BufferGeometry): THREE.Box3 => {
      g.computeBoundingBox();
      return g.boundingBox!;
    };
    const ski = box(skiGeometry(DEFAULT_LOOK));
    expect(ski.max.x).toBeCloseTo(SKI.tipAheadM, 2);
    expect(ski.min.x).toBeCloseTo(-SKI.tailBehindM, 2);
    expect(ski.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(box(torsoGeometry(DEFAULT_LOOK)).max.y).toBeGreaterThan(BODY.torso);
    expect(box(helmetGeometry(DEFAULT_LOOK)).max.y).toBeGreaterThan(BODY.neck);
    expect(bibGeometry().getAttribute('uv').count).toBeGreaterThan(0);
  });

  it('redresses without leaking the old parts', () => {
    const rig = new JumperRig();
    const all = (): THREE.BufferGeometry[] => {
      const out: THREE.BufferGeometry[] = [];
      rig.group.traverse((o) => {
        if (o instanceof THREE.Mesh) out.push(o.geometry as THREE.BufferGeometry);
      });
      return out;
    };
    const before = all();
    let disposed = 0;
    for (const g of new Set(before)) g.addEventListener('dispose', () => disposed++);
    rig.setLook({ ...DEFAULT_LOOK }); // the same look: nothing happens
    expect(all()).toEqual(before);
    rig.setLook({ ...DEFAULT_LOOK, suit: 1 });
    expect(all().some((g) => before.includes(g))).toBe(false);
    expect(disposed).toBe(new Set(before).size);
  });
});

describe('shadow on the slope', () => {
  it('lands every point on the plane, straight along the light', () => {
    const light = new THREE.Vector3(0.5, -0.8, 0.3).normalize();
    const n = new THREE.Vector3(0.5, 0.866, 0).normalize();
    const p = new THREE.Vector3(10, -4, 0);
    const m = flattenMatrix(light, n, p);
    for (const [x, y, z] of [
      [11, -2, 0.4],
      [9, 0, -1],
    ] as const) {
      const from = new THREE.Vector3(x, y, z);
      const to = from.clone().applyMatrix4(m);
      expect(to.clone().sub(p).dot(n)).toBeCloseTo(0, 9);
      expect(to.clone().sub(from).normalize().dot(light)).toBeCloseTo(1, 9);
    }
  });

  it('fades with height and disappears in flat light', () => {
    expect(castShadowOpacity(0, 4)).toBeGreaterThan(castShadowOpacity(4, 4));
    expect(castShadowOpacity(SHADOW_FADE_M, 4)).toBe(0);
    expect(castShadowOpacity(0, 1)).toBe(0);
    const s = new GroundShadow(new JumperRig().group);
    s.update({ x: 0, y: 0, angleRad: -0.5 }, 0, new THREE.Vector3(0, -1, 0), 4);
    expect(s.group.visible).toBe(true);
    s.update({ x: 0, y: 0, angleRad: 0 }, 0, new THREE.Vector3(1, 0, 0), 4); // light along the ground
    expect(s.group.visible).toBe(false);
  });
});

describe('snow under the skis', () => {
  it('draws grooves that only grow forward and start over with a new run', () => {
    const t = new SkiTracks();
    for (let x = 0; x < 20; x += 0.1) t.extend({ x, y: -x, angleRad: -0.7 }, 0.12);
    const n = t.length;
    expect(n).toBeGreaterThan(35);
    expect(n).toBeLessThan(50);
    t.extend({ x: 3, y: -3, angleRad: 0 }, 0.12); // backwards: nothing
    expect(t.length).toBe(n);
    t.clear();
    expect(t.length).toBe(0);
    for (let x = 0; x < 2000; x += 0.5) t.extend({ x, y: 0, angleRad: 0 }, 0.12);
    expect(t.length).toBeLessThanOrEqual(900); // the buffer never overflows
  });

  it('throws snow on the ground only, more of it in a fall', () => {
    expect(sprayRate('flight', 25, false)).toBe(0);
    expect(sprayRate('stopped', 0, false)).toBe(0);
    expect(sprayRate('outrun', 20, false)).toBeGreaterThan(sprayRate('outrun', 5, false));
    expect(sprayRate('outrun', 20, true)).toBeGreaterThan(sprayRate('outrun', 20, false));
    const s = new SnowSpray();
    const at = { x: 0, y: 0, angleRad: 0 };
    s.burst(at, 10_000, 20, 4);
    s.update(at, 0, 0, 0.02);
    expect(s.mesh.count).toBeGreaterThan(50);
    expect(s.mesh.count).toBeLessThanOrEqual(220);
    for (let i = 0; i < 100; i++) s.update(at, 0, 0, 0.02);
    expect(s.mesh.count).toBe(0); // everything settles
  });
});
