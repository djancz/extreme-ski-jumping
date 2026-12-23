import { describe, expect, it } from 'vitest';
import { HILL_CATALOG } from '@esj/hills';
import { CASUAL_BALANCE, HUMAN_BALANCE, runJump, type RunOptions } from '@esj/headless';
import { PROFILES, type LandingOutcome } from '@esj/sim';
import { readBalance } from './balance.ts';
import {
  advanceLevel,
  BALANCE_DRILL_HILL,
  BALANCE_LEVELS,
  BalanceMeter,
  balanceMetricText,
  balancePassed,
  balanceTip,
  calmPct,
  clampLevel,
  PASSES_TO_ADVANCE,
  readBalanceLevel,
  writeBalanceLevel,
  type BalanceTally,
} from './balance-drill.ts';
import { drillsFor, evaluateDrill } from './drills.ts';

const tally = (over: Partial<BalanceTally>): BalanceTally => ({
  flightS: 7,
  calmS: 7,
  bestS: 7,
  backS: 0,
  forwardS: 0,
  swings: 0,
  tumbled: false,
  ...over,
});

describe('the balance meter', () => {
  it('measures the share, the longest calm stretch and the sides', () => {
    const m = new BalanceMeter();
    const add = (n: number, pos: number, zone: 'ok' | 'warn' | 'danger' | 'lost'): void => {
      for (let i = 0; i < n; i++) m.add(0.1, { pos, zone });
    };
    add(20, 0.1, 'ok');
    add(5, 0.6, 'warn');
    add(30, 0, 'ok');
    add(5, -0.7, 'danger');
    const r = m.tally();
    expect(r.flightS).toBeCloseTo(6);
    expect(calmPct(r)).toBe(83);
    expect(r.bestS).toBeCloseTo(3);
    expect(r.backS).toBeCloseTo(0.5);
    expect(r.forwardS).toBeCloseTo(0.5);
    expect(r.swings).toBe(1);
    expect(r.tumbled).toBe(false);
    add(1, 1, 'lost');
    expect(m.tally().tumbled).toBe(true);
    m.reset();
    expect(m.tally().flightS).toBe(0);
  });

  it('never shows the pass mark for a flight that missed it', () => {
    const m = tally({ calmS: 0.7999 * 7 });
    expect(balancePassed(m, 'landed')).toBe(false);
    expect(calmPct(m)).toBe(79);
    expect(calmPct(tally({ flightS: 1, calmS: 0.8 }))).toBe(80);
  });
});

describe('the verdict', () => {
  it('asks for a calm flight and a jumper on their feet, not for a telemark', () => {
    expect(balancePassed(tally({}), 'landed')).toBe(true);
    expect(balancePassed(tally({}), 'jump-out')).toBe(true);
    expect(balancePassed(tally({}), 'fall')).toBe(false);
    expect(balancePassed(tally({ tumbled: true }), 'landed')).toBe(false);
    expect(balancePassed(tally({ calmS: 5 }), 'landed')).toBe(false);
    expect(balanceMetricText(tally({ calmS: 5.6, bestS: 3.21 }))).toBe(
      '80 % in balance · longest 3.2 s',
    );
  });

  it('is what the drill list reports', () => {
    const o = { distanceM: 200, kM: 200, telemarkQuality: 0, meanWobble: 0.5 };
    const landed: LandingOutcome = 'landed';
    expect(evaluateDrill('balance', { ...o, outcome: landed, balance: tally({}) }).pass).toBe(true);
    expect(evaluateDrill('balance', { ...o, outcome: landed }).pass).toBe(false);
  });

  it('gives one piece of advice, and none after a clean flight', () => {
    expect(balanceTip(tally({}))).toBeNull();
    expect(balanceTip(tally({ calmS: 4, backS: 3 }))).toContain('leaning back');
    expect(balanceTip(tally({ calmS: 4, forwardS: 3 }))).toContain('leaning forward');
    expect(balanceTip(tally({ calmS: 4, backS: 1.5, forwardS: 1.5, swings: 4 }))).toContain(
      'swing',
    );
    expect(balanceTip(tally({ calmS: 4, backS: 1.5, forwardS: 1.5 }))).toContain('gust');
  });
});

describe('levels', () => {
  it('move up after enough passes in a row and stop at the top', () => {
    expect(advanceLevel(0, 1)).toEqual({ level: 0, streak: 1, up: false });
    expect(advanceLevel(0, PASSES_TO_ADVANCE)).toEqual({ level: 1, streak: 0, up: true });
    const top = BALANCE_LEVELS.length - 1;
    expect(advanceLevel(top, 9)).toEqual({ level: top, streak: 9, up: false });
  });

  it('survive a reload, and bad storage means level one', () => {
    const box = new Map<string, string>();
    const store = {
      getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, v),
    };
    expect(readBalanceLevel(store)).toBe(0);
    writeBalanceLevel(store, 3);
    expect(readBalanceLevel(store)).toBe(3);
    expect(readBalanceLevel(null)).toBe(0);
    expect([clampLevel('x'), clampLevel(-4), clampLevel(99)]).toEqual([
      0,
      0,
      BALANCE_LEVELS.length - 1,
    ]);
  });

  it('is only offered on physics that has balance', () => {
    expect(drillsFor(true).map((d) => d.id)).toContain('balance');
    expect(drillsFor(false).map((d) => d.id)).not.toContain('balance');
  });
});

/** Passes out of `n` jumps, the way the engine judges them. */
function passes(level: number, pilot: Partial<RunOptions>, n = 16): number {
  const b = PROFILES.sport.balance!;
  let ok = 0;
  for (let k = 0; k < n; k++) {
    const r = runJump({
      hillId: BALANCE_DRILL_HILL,
      profileId: 'sport',
      windSeed: 1000 + k,
      seed: k + 1,
      windOverride: { gustiness: BALANCE_LEVELS[level]!.gustiness },
      telemetryEvery: 2,
      ...pilot,
    });
    const tumbleS = r.events.find((e) => e.kind === 'tumble')?.timeS ?? Infinity;
    const m = new BalanceMeter();
    let prev: number | null = null;
    for (const row of r.telemetry) {
      if (row.phase !== 'flight' || row.balanceDeg === undefined) continue;
      const rate = prev === null ? 0 : (row.balanceDeg - prev) * 120;
      prev = row.balanceDeg;
      m.add(1 / 120, readBalance(row.balanceDeg, rate, row.timeS >= tumbleS ? 1 : 0, b));
    }
    if (balancePassed(m.tally(), r.outcome as LandingOutcome)) ok++;
  }
  return ok / n;
}

describe('difficulty of the levels (measured with the pilot models)', () => {
  const casual = { balancePilot: CASUAL_BALANCE };
  const sharp = { balancePilot: HUMAN_BALANCE };

  it('runs on a flying hill from the catalog', () => {
    expect(HILL_CATALOG[BALANCE_DRILL_HILL]?.category).toBe('flying');
  });

  it('lets a casual player through the first levels, not through the last', () => {
    expect(passes(0, casual)).toBeGreaterThanOrEqual(0.9);
    expect(passes(1, casual)).toBeGreaterThanOrEqual(0.8);
    expect(passes(4, casual)).toBeLessThanOrEqual(0.4);
  });

  it('keeps the last level possible for a sharp player', () => {
    expect(passes(3, sharp)).toBeGreaterThanOrEqual(0.7);
    expect(passes(4, sharp)).toBeGreaterThanOrEqual(0.3);
  });

  it('does not reward doing nothing', () => {
    expect(passes(0, { handsOff: true })).toBeLessThanOrEqual(0.4);
    expect(passes(2, { handsOff: true })).toBeLessThanOrEqual(0.2);
  });
});
