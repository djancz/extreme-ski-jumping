import { describe, expect, it } from 'vitest';
import { buildHill, HILL_CATALOG, proto100 } from '@esj/hills';
import { createRng } from '@esj/shared';
import { judgesTower, planEnvironment } from './environment.ts';
import { FLAG_H, FLAG_W, FLAGS, isNation, NATIONS, type FlagShape } from './flags.ts';
import { newPulse, peopleMesh, personGeometry } from './people.ts';
import {
  ACCENT_COLORS,
  CROWD_COLORS,
  crowdCheer,
  drawPerson,
  facing,
  HAIR_FROM,
  MOODS,
  PANTS_COLORS,
  SKIN_COLORS,
} from './people-look.ts';
import { cheerEnvelope } from './scene.ts';
import { halfWidthAtX, terrainFor } from './terrain.ts';

describe('people at the hill', () => {
  it('draws repeatable, varied people with valid palette entries', () => {
    const crowd = (seed: number) => {
      const rng = createRng(seed);
      return Array.from({ length: 4000 }, () => drawPerson(rng, 'CZE'));
    };
    const a = crowd(1);
    expect(crowd(1)).toEqual(a);
    for (const p of a) {
      expect(CROWD_COLORS).toContain(p.color);
      expect(SKIN_COLORS[p.skin]).toBeDefined();
      expect(PANTS_COLORS[p.pants]).toBeDefined();
      expect(ACCENT_COLORS[p.hat]).toBeDefined();
      expect(p.scarf).toBeLessThan(HAIR_FROM); // a scarf is never hair
      expect(p.flag >= 0).toBe(p.mood === MOODS.flag);
    }
    const share = (f: (p: (typeof a)[number]) => boolean): number => a.filter(f).length / a.length;
    expect(share((p) => p.mood === MOODS.idle)).toBeGreaterThan(0.5);
    expect(share((p) => p.hat >= HAIR_FROM)).toBeGreaterThan(0.1);
    expect(share((p) => p.s < 0.85)).toBeGreaterThan(0.03); // children
    // Most flags are the home nation's.
    const flags = a.filter((p) => p.flag >= 0);
    const home = flags.filter((p) => NATIONS[p.flag] === 'CZE');
    expect(home.length).toBeGreaterThan(flags.length * 0.5);
  });

  it('has a body of the right size at every level of detail', () => {
    const tris = (['near', 'mid', 'far'] as const).map((d) => {
      const g = personGeometry(d);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(b.min.y).toBeGreaterThanOrEqual(-0.01);
      expect(b.max.y).toBeGreaterThan(1.7);
      expect(b.max.y).toBeLessThan(1.83);
      expect(b.max.x).toBeLessThan(0.35);
      expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true);
      return g.getAttribute('position').count / 3;
    });
    expect(tris[0]).toBeGreaterThan(tris[1]! * 2);
    expect(tris[1]).toBeGreaterThan(tris[2]! * 2);
    expect(tris[2]).toBeLessThan(100);
  });

  it('turns people toward what they watch', () => {
    expect(facing(0, 0, 0, 5)).toBeCloseTo(0);
    expect(facing(0, 0, 5, 0)).toBeCloseTo(Math.PI / 2);
    const built = buildHill(proto100);
    for (const c of planEnvironment(built, 'medium').crowd) {
      const toTrack = -Math.sign(c.z);
      expect(Math.cos(c.yaw) * toTrack).toBeGreaterThan(0); // never their back to the hill
    }
  });

  it('keeps fans, coaches and crews on the ground of the far side, off the track', () => {
    for (const def of Object.values(HILL_CATALOG).filter((h) => h.category !== 'extreme')) {
      const built = buildHill(def);
      const t = terrainFor(built);
      const plan = planEnvironment(built, 'high');
      expect(plan.fence.length, def.id).toBeGreaterThan(0);
      const off = [...plan.fence, ...plan.staff.people].filter(
        (p) => !(p.z < 0 && -p.z > halfWidthAtX(built, p.x) + 1),
      );
      expect(off, def.id).toEqual([]);
      const floating = plan.fence.filter((p) => Math.abs(p.y - t.height(p.x, p.z)) > 1e-6);
      expect(floating, def.id).toEqual([]);
      const deck = plan.staff.platform!;
      expect(deck.y - t.height(deck.x, deck.z), def.id).toBeGreaterThan(1);
    }
  });

  it('leaves the view from the judges to the hill open', () => {
    for (const def of Object.values(HILL_CATALOG).filter((h) => h.category !== 'extreme')) {
      const built = buildHill(def);
      const booth = judgesTower(built);
      const blocking = planEnvironment(built, 'high').trees.filter(
        (t) => t.z < 0 && t.z > booth.z && Math.abs(t.x - booth.x) < 12,
      );
      expect(blocking, def.id).toEqual([]);
    }
  });

  it('builds one instanced mesh per group, with a clock shared by all', () => {
    const pulse = newPulse();
    const plan = planEnvironment(buildHill(proto100), 'low');
    const mesh = peopleMesh(plan.crowd, 'far', pulse);
    expect(mesh.count).toBe(plan.crowd.length);
    expect(mesh.geometry.getAttribute('aLook').count).toBe(plan.crowd.length);
    expect(mesh.geometry.getAttribute('aMove').count).toBe(plan.crowd.length);
  });

  it('cheers by how good the jump was, and never for a fall', () => {
    const at = (o: string, d: number): number => crowdCheer(o, d, 120, 136);
    expect(at('fall', 140)).toBe(0);
    expect(at('crash', 140)).toBe(0);
    expect(at('landed', 80)).toBeGreaterThan(0);
    expect(at('landed', 130)).toBeGreaterThan(at('landed', 110));
    expect(at('telemark', 130)).toBeGreaterThan(at('landed', 130));
    expect(at('telemark', 150)).toBeLessThanOrEqual(1);
    expect(cheerEnvelope(0)).toBe(0);
    expect(cheerEnvelope(1)).toBe(1);
    expect(cheerEnvelope(7)).toBe(0);
    expect(cheerEnvelope(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('flags', () => {
  it('stay inside their frame and cover it', () => {
    for (const code of NATIONS) {
      const shapes = FLAGS[code] as readonly FlagShape[];
      let covered = 0;
      for (const s of shapes) {
        expect(s.c, code).toMatch(/^#[0-9a-f]{6}$/);
        if (s.k !== 'rect') continue;
        expect(s.x + s.w, code).toBeLessThanOrEqual(FLAG_W + 1e-9);
        expect(s.y + s.h, code).toBeLessThanOrEqual(FLAG_H + 1e-9);
        covered += s.w * s.h;
      }
      expect(covered, code).toBeGreaterThanOrEqual(FLAG_W * FLAG_H - 1e-9);
    }
  });

  it('know every country of the real hills', () => {
    for (const h of Object.values(HILL_CATALOG)) {
      if (['normal', 'large', 'flying'].includes(h.category) && h.country !== 'ESJ')
        expect(isNation(h.country), h.id).toBe(true);
    }
    expect(isNation('toString')).toBe(false);
  });
});
