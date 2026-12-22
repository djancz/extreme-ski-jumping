import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { snowTierColor } from './environment-mesh.ts';
import { mountainColor, surfaceDetailFor } from './hill-mesh.ts';

const lum = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('WP8 winter look', () => {
  it('spruce tiers are green under the branches and frosted toward the tip', () => {
    const base = snowTierColor(0);
    const mid = snowTierColor(0.45);
    const tip = snowTierColor(1);
    expect(base.g).toBeGreaterThan(base.r); // foliage, not grey
    expect(mid.g).toBeGreaterThan(mid.b);
    expect(lum(tip)).toBeGreaterThan(lum(mid) + 0.3); // snow at the tip
    // Monotonic brightening up the tier; inputs clamp.
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const l = lum(snowTierColor(t));
      expect(l).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = l;
    }
    expect(lum(snowTierColor(-3))).toBeCloseTo(lum(base), 9);
    expect(lum(snowTierColor(7))).toBeCloseTo(lum(tip), 9);
  });

  it('mountains climb from rocky feet to snow caps', () => {
    const foot = new THREE.Color(mountainColor(0.1));
    const rock = new THREE.Color(mountainColor(0.45));
    const cap = new THREE.Color(mountainColor(0.9));
    expect(lum(foot)).toBeLessThan(lum(rock));
    expect(lum(rock)).toBeLessThan(lum(cap));
    expect(lum(cap)).toBeGreaterThan(0.85);
  });

  it('snow detail maps follow the quality tier (low stays texture-free)', () => {
    // Terrain grain is a 'high' feature: full-screen anisotropic lookups cost
    // ~1.5× frame time under software rendering.
    expect(surfaceDetailFor('high', 'low')).toEqual({ map: false, bump: false, anisotropy: 1 });
    expect(surfaceDetailFor('high', 'medium')).toEqual({ map: false, bump: false, anisotropy: 1 });
    expect(surfaceDetailFor('high', 'high')).toEqual({ map: true, bump: true, anisotropy: 4 });
    // Groomed lines on the narrow track strip from 'medium', bump only on 'high'.
    expect(surfaceDetailFor('medium', 'low').map).toBe(false);
    expect(surfaceDetailFor('medium', 'medium')).toEqual({ map: true, bump: false, anisotropy: 1 });
    expect(surfaceDetailFor('medium', 'high')).toEqual({ map: true, bump: true, anisotropy: 4 });
  });
});
