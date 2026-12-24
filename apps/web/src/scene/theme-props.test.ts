import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildHill, HILL_CATALOG } from '@esj/hills';
import { buildThemeProps, SPINNER, windZoneSigns } from './theme-props.ts';
import { ALPINE, themeOf, THEMES } from './themes.ts';

const themed = Object.values(HILL_CATALOG).filter((h) => h.theme);

describe('themes of the fictional places (Phase 8)', () => {
  it('every theme is used, complete and different from the alpine look', () => {
    expect(new Set(themed.map((h) => h.theme)).size).toBe(Object.keys(THEMES).length);
    for (const t of Object.values(THEMES)) {
      expect(t.ground).not.toEqual(ALPINE.ground);
      expect(t.sky, 'a place brings its own light').toBeDefined();
      expect(t.accent).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(themeOf(undefined)).toBe(ALPINE);
  });

  it('set pieces are finite, seeded, and leave the track and the camera lane free', () => {
    for (const def of themed) {
      const built = buildHill(def);
      const g = buildThemeProps(built)!;
      const again = buildThemeProps(built)!;
      expect(g.children.length, def.id).toBeGreaterThan(1);
      expect(again.children.map((c) => c.name)).toEqual(g.children.map((c) => c.name));
      const edge = built.tableEdge.x;
      const hsX = built.poly.atS(built.poly.marks.hsPointS).x;
      const v = new THREE.Vector3();
      // Collected and judged once per hill: a million expect() calls took seconds.
      const wrong: string[] = [];
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!geo) return;
        const p = geo.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
          if (!Number.isFinite(v.x + v.y + v.z)) wrong.push(`${o.name} is not finite`);
          // Heat over the vents crosses the track on purpose; lava stays on the ground.
          if (o.name === 'embers' || o.name === 'lava-channel' || o.name === 'vents') continue;
          if (v.x < edge || v.x > hsX) continue;
          const above = v.y - built.poly.atX(v.x).y;
          if (above > 60 || above < -4) continue; // sky, or underground
          if (!(v.z < -9 || v.z > 60)) wrong.push(`${o.name} at z=${v.z.toFixed(1)}`);
        }
      });
      expect(wrong, def.id).toEqual([]);
    }
  });

  it('only the canyon has something to spin, and alpine hills get no props', () => {
    for (const def of themed) {
      const n = buildThemeProps(buildHill(def))!.getObjectsByProperty('name', SPINNER).length;
      expect(n > 0, def.id).toBe(def.theme === 'canyon');
    }
    expect(buildThemeProps(buildHill(HILL_CATALOG['oslo-134']!))).toBeNull();
  });

  it('wind zones announce themselves wherever a hill has them', () => {
    for (const def of Object.values(HILL_CATALOG))
      expect(windZoneSigns(buildHill(def)) !== null, def.id).toBe(Boolean(def.windZones?.length));
  });
});
