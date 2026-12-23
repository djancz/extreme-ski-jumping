import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mountainColor } from './hill-mesh.ts';
import { snowDetailFor, snowMaterial, applySnowDetail } from './snow-material.ts';
import {
  branchColor,
  FAR_SPRUCE,
  MID_SPRUCE,
  NEAR_SPRUCES,
  spruceGeometry,
  spruceRadius,
} from './trees.ts';

const lum = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('WP8 winter look', () => {
  it('spruce branches are green inside and frosted at the tips', () => {
    const inside = branchColor(0);
    const mid = branchColor(0.45);
    const tip = branchColor(1);
    expect(inside.g).toBeGreaterThan(inside.r); // foliage, not grey
    expect(mid.g).toBeGreaterThan(mid.b);
    expect(lum(tip)).toBeGreaterThan(lum(mid) + 0.3); // snow at the tip
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const l = lum(branchColor(t));
      expect(l).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = l;
    }
    expect(lum(branchColor(-3))).toBeCloseTo(lum(inside), 9);
    expect(lum(branchColor(7))).toBeCloseTo(lum(tip), 9);
  });

  it('spruces are slender, one unit tall, and cheaper the further off they stand', () => {
    const tris = (g: THREE.BufferGeometry): number => g.getAttribute('position').count / 3;
    const sizes = [NEAR_SPRUCES[0]!, MID_SPRUCE, FAR_SPRUCE].map((shape) => {
      const g = spruceGeometry(shape);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(b.max.y).toBeGreaterThan(0.95);
      expect(b.max.y).toBeLessThan(1.02);
      expect(b.max.x).toBeLessThan(0.24);
      expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true);
      return tris(g);
    });
    expect(sizes[0]).toBeGreaterThan(sizes[1]! * 2);
    expect(sizes[1]).toBeGreaterThan(sizes[2]!);
    expect(sizes[2]).toBeLessThan(40);
    expect(spruceRadius(0)).toBeGreaterThan(spruceRadius(0.5));
    expect(spruceRadius(1)).toBe(0);
  });

  it('mountains climb from rocky feet to snow caps', () => {
    const foot = new THREE.Color(mountainColor(0.1));
    const rock = new THREE.Color(mountainColor(0.45));
    const cap = new THREE.Color(mountainColor(0.9));
    expect(lum(foot)).toBeLessThan(lum(rock));
    expect(lum(rock)).toBeLessThan(lum(cap));
    expect(lum(cap)).toBeGreaterThan(0.85);
  });

  it('snow detail follows the quality tier; low stays plain', () => {
    expect([snowDetailFor('low'), snowDetailFor('medium'), snowDetailFor('high')]).toEqual([
      0, 1, 2,
    ]);
    const plain = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    const snow = new THREE.Mesh(new THREE.BufferGeometry(), snowMaterial({ groomed: true }));
    group.add(snow, new THREE.Mesh(new THREE.BufferGeometry(), plain));
    const v = snow.material.version;
    applySnowDetail(group, 'medium'); // already there: no recompile
    expect(snow.material.version).toBe(v);
    applySnowDetail(group, 'high');
    expect(snow.material.defines!['SNOW_DETAIL']).toBe(2);
    expect(snow.material.version).toBeGreaterThan(v);
    expect(plain.version).toBe(0);
  });
});
