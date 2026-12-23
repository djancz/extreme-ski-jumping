import { cloneProfile, type TuningProfile } from './tuning.ts';

/**
 * What a jumper is good at (Phase 13): four traits from −2 to +2 that always add
 * up to zero. A stronger push is paid for in the air or on landing, so jumpers
 * differ without one being simply better. All zeros is the plain profile, bit for
 * bit.
 */
export interface Abilities {
  /** Takeoff impulse. */
  push: number;
  /** Aerodynamics: how far the flight carries. */
  glide: number;
  /** How well gusts and a mistimed push are held. */
  balance: number;
  /** Window and margins of a clean telemark. */
  landing: number;
}

export const ABILITY_KEYS = ['push', 'glide', 'balance', 'landing'] as const;
export const ABILITY_MAX = 2;

export const NO_ABILITIES: Abilities = { push: 0, glide: 0, balance: 0, landing: 0 };

export function isPlain(a: Abilities | undefined): boolean {
  return !a || ABILITY_KEYS.every((k) => a[k] === 0);
}

/** Whole numbers within range that add up to zero, or null. */
export function readAbilities(v: unknown): Abilities | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const out = { ...NO_ABILITIES };
  let sum = 0;
  for (const k of ABILITY_KEYS) {
    const n = o[k];
    if (typeof n !== 'number' || !Number.isInteger(n) || Math.abs(n) > ABILITY_MAX) return null;
    out[k] = n + 0;
    sum += n;
  }
  return sum === 0 ? out : null;
}

/** Stable text of the traits for hashes and storage; empty when all are zero. */
export function abilityTag(a: Abilities | undefined): string {
  return isPlain(a) ? '' : ABILITY_KEYS.map((k) => a![k]).join(',');
}

/**
 * Effect of one point of each trait [~→cal Phase 13]. A steady body and a safe
 * landing pay off mostly when something goes wrong, so both also carry a little:
 * less drag from a quiet flight, a longer float close to the snow.
 */
export const ABILITY_STEP = {
  pushImpulse: 0.03,
  glideDrag: 0.007,
  balanceGust: 0.06,
  balanceSpin: 0.06,
  balanceSettledDeg: 0.2,
  balanceDrag: 0.005,
  landingWindowS: 0.02,
  landingSteadyDeg: 0.5,
  landingNormalMs: 0.12,
  landingFloat: 0.06,
} as const;

/** The profile as this jumper flies it. The input is never changed. */
export function applyAbilities(profile: TuningProfile, a: Abilities | undefined): TuningProfile {
  if (!a || isPlain(a)) return profile;
  const p = cloneProfile(profile);
  const s = ABILITY_STEP;
  p.takeoff.impulseMs *= 1 + s.pushImpulse * a.push;
  p.dragScale *= 1 - s.glideDrag * a.glide - s.balanceDrag * a.balance;
  p.aero.groundEffectGain *= 1 + s.landingFloat * a.landing;
  if (p.balance) {
    p.balance.gustTorqueDegS2 *= 1 - s.balanceGust * a.balance;
    p.balance.takeoffSpinPerS *= 1 - s.balanceSpin * a.balance;
    p.balance.settledDeg += s.balanceSettledDeg * a.balance;
    p.balance.steadyDeg += s.landingSteadyDeg * a.landing;
    p.balance.unsteadyFallDeg += s.landingSteadyDeg * a.landing;
  } else {
    p.stability.growthPerS *= 1 - s.balanceGust * a.balance;
  }
  p.landing.telemarkWindowS += s.landingWindowS * a.landing;
  p.landing.telemarkMaxNormalMs += s.landingNormalMs * a.landing;
  p.landing.fallNormalMs += s.landingNormalMs * a.landing;
  return p;
}
