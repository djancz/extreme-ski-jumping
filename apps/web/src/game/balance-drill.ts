import type { LandingOutcome } from '@esj/sim';
import { fx, msg, t } from '../i18n.ts';
import type { BalanceReading } from './balance.ts';

/**
 * Balance drill (Phase 10): nothing but keeping the body settled. The approach is
 * skipped to its last seconds, the takeoff presses itself, and only the share of
 * the flight spent in the green of the gauge counts. Five gust strengths; two
 * passes in a row move up. Pure logic — the engine feeds the meter tick by tick.
 *
 * The strengths and the pass mark were measured with the headless pilot models on
 * Planica (balance-drill.test.ts): a casual player clears the first three levels,
 * a sharp one can clear the last, doing nothing does not.
 */
export interface BalanceLevel {
  /** Replaces the hill's own gustiness (1 = a normal competition day). */
  gustiness: number;
  label: string;
}

export const BALANCE_LEVELS: readonly BalanceLevel[] = [
  { gustiness: 0.6, label: msg('Breeze') },
  { gustiness: 1, label: msg('Fresh wind') },
  { gustiness: 1.5, label: msg('Gusty') },
  { gustiness: 2, label: msg('Stormy') },
  { gustiness: 2.6, label: msg('Wild') },
];

/** Share of the flight in the green that passes. */
export const BALANCE_PASS_SHARE = 0.8;
/** Passes in a row that move the wind up one level. */
export const PASSES_TO_ADVANCE = 2;
/** Long enough to balance on, and what the levels were measured on. */
export const BALANCE_DRILL_HILL = 'planica-240';
/** Seconds of inrun left when the run starts. */
export const BALANCE_DRILL_LEAD_S = 2.5;

const LEVEL_KEY = 'esj-balance-level';

export function clampLevel(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(BALANCE_LEVELS.length - 1, Math.max(0, n)) : 0;
}

export function readBalanceLevel(store: Pick<Storage, 'getItem'> | null): number {
  return clampLevel(store?.getItem(LEVEL_KEY) ?? 0);
}

export function writeBalanceLevel(store: Pick<Storage, 'setItem'> | null, level: number): void {
  store?.setItem(LEVEL_KEY, String(level));
}

/** What the meter knows after (or during) a flight. */
export interface BalanceTally {
  flightS: number;
  /** Seconds in the green. */
  calmS: number;
  /** Longest unbroken stretch in the green (s). */
  bestS: number;
  /** Seconds outside the green on each side. */
  backS: number;
  forwardS: number;
  /** Times the body went from one side straight to the other, outside the green. */
  swings: number;
  tumbled: boolean;
}

export class BalanceMeter {
  private m: BalanceTally = BalanceMeter.empty();
  private runS = 0;
  private side = 0;

  private static empty(): BalanceTally {
    return { flightS: 0, calmS: 0, bestS: 0, backS: 0, forwardS: 0, swings: 0, tumbled: false };
  }

  reset(): void {
    this.m = BalanceMeter.empty();
    this.runS = 0;
    this.side = 0;
  }

  add(dtS: number, r: Pick<BalanceReading, 'pos' | 'zone'>): void {
    const m = this.m;
    m.flightS += dtS;
    if (r.zone === 'lost') m.tumbled = true;
    if (r.zone === 'ok') {
      m.calmS += dtS;
      this.runS += dtS;
      m.bestS = Math.max(m.bestS, this.runS);
      return;
    }
    this.runS = 0;
    const side = r.pos >= 0 ? 1 : -1;
    if (side > 0) m.backS += dtS;
    else m.forwardS += dtS;
    if (this.side !== 0 && side !== this.side && !m.tumbled) m.swings++;
    this.side = side;
  }

  tally(): BalanceTally {
    return { ...this.m };
  }
}

export function calmShare(m: Pick<BalanceTally, 'flightS' | 'calmS'>): number {
  return m.flightS > 0 ? m.calmS / m.flightS : 0;
}

/** Percent as shown and as judged: never rounded up past the pass mark. */
export function calmPct(m: Pick<BalanceTally, 'flightS' | 'calmS'>): number {
  return Math.floor(calmShare(m) * 100 + 1e-9);
}

export function balancePassed(m: BalanceTally, outcome: LandingOutcome): boolean {
  const down = outcome === 'fall' || outcome === 'crash';
  return !m.tumbled && !down && calmShare(m) >= BALANCE_PASS_SHARE;
}

export function balanceMetricText(m: BalanceTally): string {
  return t('{pct} % in balance · longest {s} s', { pct: calmPct(m), s: fx(m.bestS, 1) });
}

/** The one thing to change next time; null after a clean flight. */
export function balanceTip(m: BalanceTally): string | null {
  const off = m.backS + m.forwardS;
  if (off < 0.3 || calmShare(m) >= 0.95) return null;
  if (m.swings >= 3)
    return t('You swing from side to side: tap shorter and let the middle settle you.');
  if (m.backS / off >= 0.65)
    return t('Mostly leaning back: lean forward as soon as the dot starts to rise.');
  if (m.forwardS / off >= 0.65)
    return t('Mostly leaning forward: lean back as soon as the dot starts to sink.');
  return t('Watch the gust sign: lean against the push before it arrives.');
}

/** Level and passes in a row after a verdict. */
export function advanceLevel(
  level: number,
  streak: number,
): { level: number; streak: number; up: boolean } {
  if (streak < PASSES_TO_ADVANCE || level >= BALANCE_LEVELS.length - 1)
    return { level, streak, up: false };
  return { level: level + 1, streak: 0, up: true };
}
