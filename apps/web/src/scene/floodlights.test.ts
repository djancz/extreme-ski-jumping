import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildHill, HILL_CATALOG } from '@esj/hills';
import { planEnvironment } from './environment.ts';
import { floodCount, Floodlights, planFloods } from './floodlights.ts';
import { halfWidth } from './terrain.ts';

/** Illuminance on the track at arc position s, in units of one lamp. */
function light(floods: ReturnType<typeof planFloods>, x: number, y: number): number {
  let sum = 0;
  for (const f of floods) {
    const to = new THREE.Vector3(x - f.x, y - f.lamp.y, -f.lamp.z).normalize();
    const axis = new THREE.Vector3(f.aim.x - f.x, f.aim.y - f.lamp.y, -f.lamp.z).normalize();
    // three's cone with penumbra 1: from the rim to the axis.
    sum += THREE.MathUtils.smoothstep(to.dot(axis), Math.cos(f.angle), 1);
  }
  return sum;
}

describe('floodlights', () => {
  it('leave no dark stretch between the bar and the run-out, on any hill and quality', () => {
    for (const def of Object.values(HILL_CATALOG)) {
      const built = buildHill(def);
      const { poly } = built;
      for (const tier of ['low', 'medium', 'high'] as const) {
        const floods = planFloods(built, floodCount(tier));
        const values: number[] = [];
        for (let k = 0; k <= 40; k++) {
          const p = poly.atS((poly.marks.outrunFlatS * k) / 40);
          values.push(light(floods, p.x, p.y));
        }
        expect(Math.min(...values), `${def.id} ${tier}`).toBeGreaterThan(0.45);
        expect(Math.max(...values), `${def.id} ${tier}`).toBeLessThan(2.2);
      }
    }
  });

  it('come from the cameras’ side, on masts that stand clear of the track and the stands', () => {
    for (const def of Object.values(HILL_CATALOG)) {
      if (def.hsM > 400) continue;
      const built = buildHill(def);
      for (const f of planFloods(built, 4)) expect(f.lamp.z).toBeGreaterThan(0);
      const plan = planEnvironment(built, 'low');
      for (const t of plan.towers) {
        const s = Math.min(built.poly.marks.endS, Math.max(0, t.x));
        expect(Math.abs(t.z), def.id).toBeGreaterThan(halfWidth(built, s) + 10);
        const inside = plan.stands.some(
          (q) => Math.abs(q.x - t.x) < q.w / 2 && Math.abs(q.z - t.z) < q.d / 2,
        );
        expect(inside, `${def.id} mast in a stand`).toBe(false);
      }
    }
  });

  it('are out of the picture by day', () => {
    const lamps = new Floodlights();
    lamps.place(buildHill(HILL_CATALOG['oberstdorf-137']!), 'low', [{ x: 0, y: 30, z: 60 }]);
    expect(lamps.on).toBe(false);
    lamps.set(2.7);
    expect(lamps.on).toBe(true);
    const down = lamps.direction(150, -60, new THREE.Vector3());
    expect(down.length()).toBeCloseTo(1);
    expect(down.y).toBeLessThan(-0.3);
    expect(down.z).toBeLessThan(0); // the shadow falls away from the cameras
    lamps.set(0);
    expect(lamps.on).toBe(false);
  });
});
