/**
 * Sandbox mode (M27): the free-parameter playground. Pure module — clamps,
 * persistence and sim-config mapping only; the engine decides when sandbox
 * parameters are in force, and everything a sandbox jump produces is
 * quarantined from the record boards (records.isQuarantined).
 *
 * The knobs deliberately stop where honesty demands: they are labeled physics
 * deviations fed through SimConfig (gravity/density/mass/wind bias), never
 * silent edits of calibrated constants.
 */

import type { SimTuningOverrides } from '@esj/sim';
import { msg } from '../i18n.ts';

export interface SandboxParams {
  /** Gravity multiplier on the calibrated g. Earth 1, Moon 0.16, Jupiter ~2.5. */
  gravityScale: number;
  /** Air density multiplier. Thin high-mountain air .. thick soup. */
  airDensityScale: number;
  /** Athlete mass in kg (FIS suit-weight class sits near 73 incl. gear). */
  massKg: number;
  /** Headwind bias in m/s (positive = headwind, negative = tailwind). */
  headwindMs: number;
}

export const SANDBOX_DEFAULTS: SandboxParams = {
  gravityScale: 1,
  airDensityScale: 1,
  massKg: 73,
  headwindMs: 0,
};

/** Inclusive [min, max] per knob — NaN and wild input is clamped, never obeyed. */
export const SANDBOX_LIMITS: Record<keyof SandboxParams, readonly [number, number]> = {
  gravityScale: [0.16, 2.5],
  airDensityScale: [0.2, 2.5],
  massKg: [40, 150],
  headwindMs: [-15, 15],
};

export type SandboxKey = keyof SandboxParams;

export function clampSandboxParam(key: SandboxKey, value: number): number {
  const [lo, hi] = SANDBOX_LIMITS[key];
  if (!Number.isFinite(value)) return SANDBOX_DEFAULTS[key];
  return Math.min(hi, Math.max(lo, value));
}

/** Merge a partial patch into the current params, clamping every knob. */
export function mergeSandbox(
  current: SandboxParams,
  patch: Partial<Record<SandboxKey, number>>,
): SandboxParams {
  const out = { ...current };
  for (const key of Object.keys(patch) as SandboxKey[]) {
    const v = patch[key];
    if (typeof v === 'number') out[key] = clampSandboxParam(key, v);
  }
  return out;
}

/** Labeled presets so the playground teaches the physics instead of hiding it. */
export const SANDBOX_PRESETS: { label: string; patch: Partial<SandboxParams> }[] = [
  { label: msg('Moon g'), patch: { gravityScale: 0.16 } },
  { label: msg('Mars g'), patch: { gravityScale: 0.38 } },
  { label: msg('Jupiter g'), patch: { gravityScale: 2.5 } },
  { label: msg('Thin air'), patch: { airDensityScale: 0.35 } },
  { label: msg('Thick air'), patch: { airDensityScale: 2.2 } },
  { label: msg('Featherweight'), patch: { massKg: 45 } },
  { label: msg('Sumo suit'), patch: { massKg: 150 } },
  { label: msg('Headwind 12'), patch: { headwindMs: 12 } },
  { label: msg('Tailwind 12'), patch: { headwindMs: -12 } },
  { label: msg('Earth (reset)'), patch: { ...SANDBOX_DEFAULTS } },
];

const KEY = 'esj-sandbox.v1';

/** localStorage-backed; degrades to defaults/memory when storage is unavailable. */
let memory: SandboxParams = { ...SANDBOX_DEFAULTS };

export function loadSandboxParams(): SandboxParams {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...memory };
    const parsed = JSON.parse(raw) as Partial<Record<SandboxKey, number>>;
    memory = mergeSandbox({ ...SANDBOX_DEFAULTS }, parsed);
    return { ...memory };
  } catch {
    return { ...memory }; // node tests / private mode: memory-only
  }
}

export function saveSandboxParams(p: SandboxParams): void {
  memory = { ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode: memory-only is honest enough for a prototype */
  }
}

/** SimConfig pieces the sandbox knobs feed into (engine spreads them per run). */
export function sandboxSimConfig(p: SandboxParams): {
  physicsOverrides: SimTuningOverrides;
  massKg: number;
  headwindMs: number;
} {
  return {
    physicsOverrides: { gravityScale: p.gravityScale, airDensityScale: p.airDensityScale },
    massKg: p.massKg,
    headwindMs: p.headwindMs,
  };
}

/** Compact canonical tag — embedded in the replay config hash so a sandbox
 *  jump's file can never be mistaken for a standard-config jump's. */
export function sandboxTag(p: SandboxParams): string {
  return `sb:g${p.gravityScale.toFixed(3)}:a${p.airDensityScale.toFixed(3)}:m${p.massKg.toFixed(
    1,
  )}:w${p.headwindMs.toFixed(1)}`;
}
