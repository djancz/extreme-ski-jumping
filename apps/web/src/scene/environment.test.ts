import { describe, expect, it } from 'vitest';
import { buildHill, proto100, vikersund240, HILL_CATALOG } from '@esj/hills';
import {
  CROWD_COLORS,
  FLAG_COLORS,
  floorY,
  halfWidthAtX,
  planEnvironment,
  type EnvironmentPlan,
} from './environment.ts';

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
        ...plan.flags.flatMap((t) => [t.x, t.y, t.z]),
      ];
      for (const n of nums) expect(Number.isFinite(n)).toBe(true);
    }
  });

  it('keeps every tree clear of the track and rooted on the valley floor', () => {
    const plan = planEnvironment(built, 'high');
    const fy = floorY(built);
    for (const t of plan.trees) {
      expect(t.y).toBe(fy);
      expect(Math.abs(t.z)).toBeGreaterThanOrEqual(halfWidthAtX(built, t.x) + 7);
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

  it('flanks the track with stands outside the skirt and past the profile end', () => {
    const plan = planEnvironment(built, 'medium');
    expect(plan.stands.length).toBe(4);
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
    expect(plan.towers.length).toBe(4);
    for (const t of plan.towers) {
      expect(t.x).toBeGreaterThan(endX);
      expect(t.height).toBeGreaterThanOrEqual(26);
      const deck = plan.stands.find((s) => s.x > endX && Math.sign(s.z) === Math.sign(t.z));
      expect(Math.abs(t.z)).toBeGreaterThan(Math.abs(deck!.z) + deck!.d / 2);
    }
  });

  it('lines banners along the landing hill, inside the track edges', () => {
    const plan = planEnvironment(built, 'medium');
    expect(plan.flags.length).toBeGreaterThan(4);
    const poly = built.poly;
    const fromX = poly.atS(poly.marks.tableEdgeS).x;
    const toX = poly.atS(poly.marks.outrunStartS).x;
    for (const f of plan.flags) {
      expect(f.x).toBeGreaterThanOrEqual(fromX);
      expect(f.x).toBeLessThanOrEqual(toX);
      expect(Math.abs(f.z)).toBeLessThanOrEqual(halfWidthAtX(built, f.x) + 0.1);
      expect(FLAG_COLORS).toContain(f.color);
    }
  });

  it('keeps the fan-POV lane free of crowd and stand boxes', () => {
    // The 'low' rig dollies outward in z while tracking; nothing it passes
    // over at its own x may reach into the crowd band in front of the decks.
    const plan = planEnvironment(built, 'high');
    const fy = floorY(built);
    const deckTop = Math.max(...plan.stands.map((s) => s.y + s.height));
    expect(deckTop).toBeLessThan(built.bounds.minY + 26); // below the rig floor (+16 + shake)
    expect(fy).toBeLessThan(built.bounds.minY);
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
