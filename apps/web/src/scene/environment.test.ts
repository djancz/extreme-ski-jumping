import { describe, expect, it } from 'vitest';
import { buildHill, proto100, vikersund240, HILL_CATALOG } from '@esj/hills';
import {
  CAMERA_LANE_M,
  CROWD_COLORS,
  FENCE_OFFSET_M,
  FLAG_COLORS,
  floorY,
  halfWidthAtX,
  planEnvironment,
  standTerraces,
  standTopH,
  TERRACE_STEP_D,
  TERRACE_STEP_RISE,
  type EnvironmentPlan,
} from './environment.ts';
import { corridorHalf, terrainFor } from './terrain.ts';

const TIERS = ['low', 'medium', 'high'] as const;

/** End-x of the profile and the outrun half-width, mirrored for the asserts. */
function stadium(built: ReturnType<typeof buildHill>) {
  const poly = built.poly;
  return {
    endX: poly.xs[poly.pointCount - 1]!,
    outrunW: halfWidthAtX(built, poly.atS(poly.marks.outrunStartS).x),
  };
}

describe('visual identity environment plan (M19)', () => {
  const built = buildHill(proto100);

  it('is deterministic per hill and differs between hills', () => {
    const a = planEnvironment(built, 'medium');
    const b = planEnvironment(buildHill(proto100), 'medium');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const v = planEnvironment(buildHill(vikersund240), 'medium');
    expect(JSON.stringify(v.trees)).not.toBe(JSON.stringify(a.trees));
  });

  it('places finite placements on every catalog hill at every tier', () => {
    for (const def of Object.values(HILL_CATALOG)) {
      const plan = planEnvironment(buildHill(def), 'high');
      const nums = [
        ...plan.trees.flatMap((t) => [t.x, t.y, t.z, t.scale, t.tint]),
        ...plan.stands.flatMap((t) => [t.x, t.y, t.z, t.w, t.d, t.height]),
        ...plan.crowd.flatMap((t) => [t.x, t.y, t.z]),
        ...plan.towers.flatMap((t) => [t.x, t.y, t.z, t.height]),
        ...plan.flags.flatMap((t) => [t.x, t.y, t.z, t.rot]),
      ];
      // One assertion per hill: half a million expect() calls took seconds.
      expect(
        nums.filter((n) => !Number.isFinite(n)),
        def.id,
      ).toEqual([]);
    }
  });

  it('keeps every tree clear of the track corridor and rooted on the terrain', () => {
    for (const def of [proto100, vikersund240]) {
      const b = buildHill(def);
      const t = terrainFor(b);
      for (const tr of planEnvironment(b, 'high').trees) {
        expect(tr.y).toBeCloseTo(t.height(tr.x, tr.z) - 0.15, 9);
        expect(Math.abs(tr.z)).toBeGreaterThanOrEqual(corridorHalf(b, tr.x) + 6);
      }
    }
  });

  it('keeps the broadcast camera lane (+z) free of forest along the hill', () => {
    for (const def of [proto100, vikersund240]) {
      const b = buildHill(def);
      const lane = CAMERA_LANE_M * Math.max(1, def.kM / 90);
      const endX = b.poly.xs[b.poly.pointCount - 1]!;
      for (const tr of planEnvironment(b, 'high').trees) {
        if (tr.z > 0 && tr.x > b.bounds.minX - 60 && tr.x < endX + 60)
          expect(tr.z).toBeGreaterThanOrEqual(lane);
      }
    }
  });

  it('keeps trees behind the stadium, not inside the crowd', () => {
    const plan = planEnvironment(built, 'high');
    const { endX, outrunW } = stadium(built);
    for (const t of plan.trees) {
      if (t.x > endX - 120 && t.x < endX + 140) {
        expect(Math.abs(t.z)).toBeGreaterThanOrEqual(outrunW + 70);
      }
    }
  });

  it('scales counts with the quality tier and keeps layouts identical', () => {
    const plans: Record<string, EnvironmentPlan> = {};
    for (const tier of TIERS) plans[tier] = planEnvironment(built, tier);
    for (const tier of TIERS) expect(plans[tier]!.trees.length).toBeGreaterThan(0);
    expect(plans.low!.trees.length).toBeLessThan(plans.medium!.trees.length);
    expect(plans.medium!.trees.length).toBeLessThan(plans.high!.trees.length);
    expect(plans.low!.crowd.length).toBeLessThan(plans.high!.crowd.length);
    expect(plans.low!.flags.length).toBeLessThan(plans.high!.flags.length);
    // Layout (not density) is tier-independent: low is a prefix of high.
    expect(JSON.stringify(plans.low!.stands)).toBe(JSON.stringify(plans.high!.stands));
    expect(JSON.stringify(plans.medium!.stands)).toBe(JSON.stringify(plans.high!.stands));
  });

  it('flanks the track with stands outside the corridor and past the profile end', () => {
    const plan = planEnvironment(built, 'medium');
    // Two main stands + one far-side (−z) flanking stand out of the camera lane.
    expect(plan.stands.length).toBe(3);
    expect(plan.stands.filter((st) => st.side > 0).length).toBe(1);
    const { endX } = stadium(built);
    for (const st of plan.stands) {
      expect(Math.sign(st.z)).toBe(st.side);
      expect(Math.abs(st.z) - st.d / 2).toBeGreaterThan(halfWidthAtX(built, st.x));
      if (st.x > endX) continue; // main stands sit beyond the outrun end
      expect(st.x).toBeLessThan(endX);
    }
    // The two main stands face back up the hill from beyond the profile.
    expect(plan.stands.filter((s) => s.x > endX).length).toBe(2);
  });

  it('puts the crowd on the decks, inside stand footprints', () => {
    const plan = planEnvironment(built, 'high');
    for (const c of plan.crowd) {
      const home = plan.stands.find(
        (st) => Math.abs(c.x - st.x) <= st.w / 2 + 0.5 && Math.abs(c.z - st.z) <= st.d / 2 + 0.5,
      );
      expect(home, `crowd point ${c.x},${c.z} off any deck`).toBeTruthy();
      expect(c.y).toBeGreaterThanOrEqual(home!.y + home!.height);
      expect(CROWD_COLORS).toContain(c.color);
    }
  });

  it('rings the stadium with floodlight towers behind the main decks', () => {
    const plan = planEnvironment(built, 'medium');
    const { endX } = stadium(built);
    const ring = plan.towers.filter((t) => t.x > endX);
    expect(ring.length).toBe(4);
    for (const t of ring) {
      expect(t.height).toBeGreaterThanOrEqual(26);
      const deck = plan.stands.find((s) => s.x > endX && Math.sign(s.z) === Math.sign(t.z));
      expect(Math.abs(t.z)).toBeGreaterThan(Math.abs(deck!.z) + deck!.d / 2);
    }
  });

  it('stands the fence boards on the snow just outside both track edges (Phase 7)', () => {
    const plan = planEnvironment(built, 'medium');
    expect(plan.flags.length).toBeGreaterThan(40);
    const poly = built.poly;
    const fromX = poly.atS(poly.marks.tableEdgeS).x;
    const toX = poly.atS(poly.marks.outrunFlatS + 30).x;
    for (const f of plan.flags) {
      expect(f.x).toBeGreaterThanOrEqual(fromX);
      expect(f.x).toBeLessThanOrEqual(toX);
      const hw = halfWidthAtX(built, f.x);
      expect(Math.abs(f.z)).toBeCloseTo(hw + FENCE_OFFSET_M, 6); // outside, never inside
      const surf = poly.atX(f.x);
      expect(f.y - surf.y).toBeCloseTo(0.48, 6); // grounded: bottom edge on the snow
      expect(f.rot).toBeCloseTo(surf.angleRad, 6); // follows the slope
      expect(FLAG_COLORS).toContain(f.color);
    }
    // Both sides, mirrored.
    expect(plan.flags.filter((f) => f.z > 0).length).toBe(plan.flags.filter((f) => f.z < 0).length);
  });

  it('keeps the fan-POV lane free of crowd and stand boxes', () => {
    // The 'low' rig dollies outward in z while tracking; nothing it passes
    // over at its own x may reach into the crowd band in front of the decks.
    const plan = planEnvironment(built, 'high');
    const fy = floorY(built);
    // Main (outrun-end) stands stay below the rig floor (+16 + shake); the
    // flanking stand lives on the far side, where no rig flies.
    const main = plan.stands.filter((st) => st.side > 0 || st.x > built.bounds.maxX);
    const deckTop = Math.max(...main.map((s) => s.y + s.height));
    expect(deckTop).toBeLessThan(built.bounds.minY + 26);
    expect(fy).toBe(built.bounds.minY);
  });
});

describe('dressing scale (M41 advanced graphics)', () => {
  const built = buildHill(proto100);

  it('zero removes every instanced feature', () => {
    const plan = planEnvironment(built, 'medium', 0);
    expect(plan.trees).toHaveLength(0);
    expect(plan.crowd).toHaveLength(0);
    expect(plan.flags).toHaveLength(0);
  });

  it('sparse thins budgets while trees keep the full plan as their prefix', () => {
    // Trees draw from one seeded stream in order, so a thinner forest is
    // exactly the same forest cut short — the hill stays recognizably itself.
    const full = planEnvironment(built, 'high');
    const sparse = planEnvironment(built, 'high', 0.4);
    expect(sparse.trees.length).toBeGreaterThan(0);
    expect(sparse.trees.length).toBeLessThan(full.trees.length);
    expect(sparse.trees).toEqual(full.trees.slice(0, sparse.trees.length));
    expect(sparse.crowd.length).toBeLessThan(full.crowd.length);
    expect(sparse.flags.length).toBeLessThan(full.flags.length);
  });

  it('scale 1 reproduces the tier preset exactly', () => {
    expect(JSON.stringify(planEnvironment(built, 'medium', 1))).toBe(
      JSON.stringify(planEnvironment(built, 'medium')),
    );
  });

  it('negative scales clamp to nothing, not to nonsense', () => {
    const plan = planEnvironment(built, 'medium', -1);
    expect(plan.trees).toHaveLength(0);
    expect(plan.flags).toHaveLength(0);
  });
});

describe('WP8 terraced stands', () => {
  const curated = Object.values(HILL_CATALOG).filter((d) => d.category !== 'extreme');

  it('stands every spectator on the terrace step under them', () => {
    for (const def of curated) {
      const built = buildHill(def);
      const plan = planEnvironment(built, 'high');
      expect(plan.crowd.length).toBeGreaterThan(0);
      // Every misplaced spectator, judged at once (thousands per hill).
      const wrong = plan.crowd.filter((c) => {
        const st = plan.stands.find(
          (q) => Math.abs(c.x - q.x) <= q.w / 2 + 0.5 && Math.abs(c.z - q.z) <= q.d / 2 + 0.01,
        );
        if (!st) return true;
        const depth = (c.z - (st.z - st.side * (st.d / 2))) * st.side;
        const { steps } = standTerraces(st);
        const step = Math.min(steps - 1, Math.floor(depth / TERRACE_STEP_D));
        const y = st.y + st.height + (step + 1) * TERRACE_STEP_RISE;
        return !(
          depth > 0 &&
          depth < st.d &&
          Math.abs(c.y - y) < 1e-6 &&
          c.s >= 0.64 && // children
          c.s <= 1.07
        );
      });
      expect(wrong, def.id).toEqual([]);
    }
  });

  it('keeps the main stands (roof included) under the fan-POV rig floor', () => {
    for (const def of curated) {
      const built = buildHill(def);
      const plan = planEnvironment(built, 'medium');
      for (const st of plan.stands.filter((q) => q.roof)) {
        expect(st.y + standTopH(st), def.id).toBeLessThan(built.bounds.minY + 16 - 0.5);
      }
    }
  });

  it('moves the flanking stand off the flight background, past the landing zone', () => {
    for (const def of curated) {
      const built = buildHill(def);
      const poly = built.poly;
      const plan = planEnvironment(built, 'medium');
      const flank = plan.stands.find((q) => !q.roof)!;
      expect(flank.side).toBe(-1);
      // Its uphill end sits below the HS point: no crowd behind a flying jumper.
      const hsX = poly.atS(poly.marks.tableEdgeS + def.hsM).x;
      expect(flank.x - flank.w / 2, def.id).toBeGreaterThan(hsX - def.hsM * 0.1);
    }
  });

  it('never grows a tree through a stand', () => {
    for (const def of curated) {
      const built = buildHill(def);
      const plan = planEnvironment(built, 'high');
      for (const t of plan.trees) {
        for (const st of plan.stands) {
          if (Math.sign(t.z) !== st.side || Math.abs(t.x - st.x) > st.w / 2 + 2) continue;
          const inside = Math.abs(Math.abs(t.z) - Math.abs(st.z)) < st.d / 2 + 2;
          expect(inside, `${def.id} tree ${t.x.toFixed(0)},${t.z.toFixed(0)}`).toBe(false);
        }
      }
    }
  });
});
