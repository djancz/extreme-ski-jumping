import { clamp } from '@esj/shared';
import type { BalanceParams } from '@esj/sim';
import { msg, t } from '../i18n.ts';

/**
 * Balance in the web client (Phase 8, ADR-0017): turning keys or the mouse
 * into a weight shift, reading the deviation for the HUD, warning about gusts
 * and explaining a fall. Pure logic; the simulation owns the physics.
 */

// ── Input ───────────────────────────────────────────────────────────────────

/** Flight controls of a profile with balance dynamics. */
export type BalanceControl = 'keys' | 'mouse';
export const BALANCE_CONTROLS: readonly BalanceControl[] = ['keys', 'mouse'];
export const BALANCE_CONTROL_LABELS: Record<BalanceControl, string> = {
  keys: msg('Keys'),
  mouse: msg('Mouse'),
};

export function isBalanceControl(v: unknown): v is BalanceControl {
  return (BALANCE_CONTROLS as readonly string[]).includes(String(v));
}

/** Two short sentences under the selector; `up`/`down` are live key labels. */
export function balanceControlHint(c: BalanceControl, up: string, down: string): string {
  return c === 'keys'
    ? t(
        'Near the middle you fly by yourself; gusts push you out. {down} leans forward, {up} leans back.',
        { up, down },
      )
    : t(
        'Near the middle you fly by yourself; gusts push you out. Cursor up leans back, down leans forward.',
      );
}

/** A body takes a moment to move its weight; also what makes a tap a small
 *  correction and a held key a big one (time constant, s). */
export const KEY_SHIFT_TAU_S = 0.11;

/** One tick of the keyboard weight shift: ease from `prev` to the held keys. */
export function keyShift(prev: number, up: boolean, down: boolean, dtS: number): number {
  const target = (up ? 1 : 0) - (down ? 1 : 0);
  const next = prev + (target - prev) * (1 - Math.exp(-Math.max(0, dtS) / KEY_SHIFT_TAU_S));
  // Settle exactly, so released keys end in "no command", not in a long tail.
  return Math.abs(next - target) < 0.02 ? target : next;
}

/** Cursor travel from the middle of the screen to a full weight shift. */
export const MOUSE_FULL_NY = 0.3;
const MOUSE_DEAD_NY = 0.015;
/** Reflex damping of the mouse scheme, weight shift per deg/s. A cursor
 *  position is a poor way to steer an acceleration; with the body's own
 *  reflexes slowing the rotation it reads as "lean this fast". */
const MOUSE_REFLEX = 0.018;

/** Cursor height (0 top … 1 bottom) → weight shift, −1..1. */
export function mouseShift(ny: number, rateDegS: number): number {
  const d = 0.5 - clamp(ny, 0, 1);
  const beyond = Math.max(0, Math.abs(d) - MOUSE_DEAD_NY) / (MOUSE_FULL_NY - MOUSE_DEAD_NY);
  const lean = Math.sign(d) * Math.min(1, beyond) ** 1.25;
  return clamp(lean - rateDegS * MOUSE_REFLEX, -1, 1);
}

// ── Reading the balance ─────────────────────────────────────────────────────

export interface BalanceReading {
  /** −1 at the forward limit … 0 settled … +1 at the back limit. */
  pos: number;
  zone: 'ok' | 'warn' | 'danger' | 'lost';
  /** Which way the player should lean now; null while nothing is needed. */
  correct: 'forward' | 'back' | null;
}

export function readBalance(
  devDeg: number,
  rateDegS: number,
  tumble: number,
  b: BalanceParams,
): BalanceReading {
  const limit = devDeg < 0 ? b.forwardLimitDeg : b.backLimitDeg;
  const pos = clamp(devDeg / limit, -1, 1);
  if (tumble !== 0) return { pos: Math.sign(tumble), zone: 'lost', correct: null };
  // Where the body is heading matters more than where it is.
  const soon = devDeg + rateDegS * 0.25;
  const a = Math.max(Math.abs(pos), Math.abs(soon) / limit);
  const zone = a >= 0.7 ? 'danger' : a >= 0.4 ? 'warn' : 'ok';
  const correct = Math.abs(soon) < 0.25 * limit ? null : soon > 0 ? 'forward' : 'back';
  return { pos, zone, correct };
}

// ── Gust warning ────────────────────────────────────────────────────────────

/** How far ahead gusts are announced (s): a reaction plus time to lean. */
export const GUST_WARN_S = 0.8;
/** Gusts weaker than this push too little to be worth a warning (m/s). */
export const GUST_WARN_MIN_MS = 0.9;

export interface GustWarning {
  /** 'back': the gust lifts the tips; 'forward': it drops them. */
  push: 'back' | 'forward';
  /** 0..1 */
  strength: number;
}

export function gustWarning(gustAheadMs: number): GustWarning | null {
  const a = Math.abs(gustAheadMs);
  if (a < GUST_WARN_MIN_MS) return null;
  return { push: gustAheadMs > 0 ? 'back' : 'forward', strength: clamp((a - 0.6) / 1.8, 0.2, 1) };
}

// ── Explaining a fall ───────────────────────────────────────────────────────

export interface TumbleFacts {
  direction: number;
  /** Takeoff timing error (ms, + late); null when no push happened. */
  takeoffErrMs: number | null;
  /** Seconds from takeoff to the loss of balance. */
  ageS: number;
  /** Strongest gust of the last second before it (m/s, + pushes back). */
  gustMs: number;
}

/** One sentence: which way it went and the likeliest reason. */
export function tumbleReason(f: TumbleFacts): string {
  const way = f.direction > 0 ? t('Tipped over backwards') : t('Tipped over the ski tips');
  const err = f.takeoffErrMs ?? 0;
  const say = (why: string): string => `${way}: ${why}`;
  if (f.takeoffErrMs !== null && Math.abs(err) >= 60 && Math.sign(err) === Math.sign(f.direction)) {
    if (f.ageS < 2.5)
      return say(
        err > 0 ? t('the late takeoff threw you back') : t('the early takeoff threw you forward'),
      );
  }
  if (Math.abs(f.gustMs) >= 1.2 && Math.sign(f.gustMs) === Math.sign(f.direction))
    return say(t('a gust caught you, lean against it as soon as it is announced'));
  return say(f.direction > 0 ? t('lean forward earlier') : t('lean back earlier'));
}

/** Why a jump that never tumbled still went down or lost its telemark. */
export function unsettledNote(
  devDeg: number,
  unsteadyDeg: number,
  b: BalanceParams,
): string | null {
  if (unsteadyDeg <= b.steadyDeg) return null;
  const deg = Math.abs(devDeg).toFixed(0);
  const lean =
    devDeg > 0 ? t('leaning back {deg}°', { deg }) : t('leaning forward {deg}°', { deg });
  return unsteadyDeg >= b.unsteadyFallDeg
    ? `${t('Landed out of balance')}, ${lean}`
    : `${t('Too unsettled for a telemark')}, ${lean}`;
}

/** Falls in a row after which the result suggests the Standard assist. */
export const ASSIST_HINT_FALLS = 3;
