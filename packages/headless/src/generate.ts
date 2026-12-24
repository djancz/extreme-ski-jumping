/**
 * Closed-loop K-placement calibration for procedurally generated hills (M39).
 *
 * The pure generator (@esj/hills/generate.ts) keeps generated hills physically
 * safe and catalog-shaped, but the M39 sweep measured its σ1.2 landing-median
 * scatter at up to ±15 % of K: the required K-point-angle offset is hill-
 * specific (0…+3° at equal wind), exactly why the hand-authored catalog hills
 * were each tuned "±2° until the σ1.2 keyboard-human median lands within
 * ±3 % of K" (docs/hills/hill-catalog.md). That loop needs the simulator, so
 * it lives here — above @esj/hills, never below it.
 *
 * Deterministic: fixed pilot/wind seed protocol + the sim's fixed-step
 * determinism make the tuned definition reproducible bit-for-bit on one
 * platform. Near-boundary ulp drift could flip one correction step between
 * JS engines, so the TUNED DEFINITION (or its hash) — not the bare seed —
 * is what a calibration run should hand out.
 */

import { generateHill, type HillDefinition } from '@esj/hills';
import { runJumpOnHill } from './runner.ts';

/** Evaluation protocol seeds — fixed so calibration is reproducible. */
const CALIB_BASE_SEED = 90210;
/** Jumps per measurement (odd → true median element). */
const CALIB_JUMPS = 7;
/** Measured landing sensitivity: ~4–5 % of K per degree of K-point angle —
 *  used only for the FIRST guess; afterwards the hill's own response between
 *  the two measured points drives the step (like the manual fit does). */
const PCT_PER_DEG = 4.5;
/** M11 method: the first correction is limited to ±2°. */
const MAX_STEP_DEG = 2;

export interface CalibrateResult {
  /** Tuned definition (validated, buildable, provenance still 'seed'). */
  hill: HillDefinition;
  /** σ1.2 median landing deviation from K after tuning (% of K). */
  medianDevPct: number;
  /** Correction passes actually run. */
  passes: number;
  /** True when |medianDevPct| reached the ±2 % target. */
  converged: boolean;
}

/** Median σ1.2 keyboard-human landing distance over the fixed protocol. */
export function medianLandingM(hill: HillDefinition, jumps = CALIB_JUMPS): number {
  const distances: number[] = [];
  // The runner keeps one built geometry per definition object, and calibration changes
  // its definition in place: measure a copy, or the pilot aims at the hill before last.
  const now = structuredClone(hill);
  for (let j = 0; j < jumps; j++) {
    const r = runJumpOnHill(now, {
      hillId: hill.id,
      profileId: 'realistic',
      seed: CALIB_BASE_SEED * 1000 + j,
      windSeed: CALIB_BASE_SEED * 7 + j,
      skill: { timingSigmaM: 1.2, alphaSigmaDeg: 1.2 },
      humanKeyboard: {},
    });
    if (r.exitSpeedMs !== null) distances.push(r.distanceM);
  }
  distances.sort((a, b) => a - b);
  return distances[Math.floor(distances.length / 2)] ?? NaN;
}

function devPct(hill: HillDefinition): number {
  return ((medianLandingM(hill) - hill.kM) / hill.kM) * 100;
}

/**
 * Tune one generated hill — the documented catalog methodology applied by
 * machine: the K-point angle carries the fine placement (±2° first pass, then
 * the hill's own secant response), and when the angle hits its breakover or
 * table bounds without reaching ±2 %, the INRUN ANGLE takes over — the M39
 * probe measured +1° of inrun as ≈ +4.5 % of distance; bounded to ±2° so
 * exit speeds stay inside the catalog bands. Inrun length would work as well
 * (1.0–3.0 m of distance per metre, start-gates.ts); M39 missed that, because
 * its probe changed a hill the runner had already built.
 * Coordinates are bounded so the profile can never invert; the best-measured
 * (K-angle, inrun-angle) pair is always the answer, honest metadata either way.
 */
export function calibrateGeneratedHill(seed: number, maxPasses = 6): CalibrateResult {
  const hill = structuredClone(generateHill(seed));
  const g = hill.geometry;

  interface Knob {
    key: 'landingAngleAtKDeg' | 'inrunAngleDeg';
    lo: number;
    hi: number;
    /** % of K per unit of this knob (initial-guess heuristic only). */
    pctPerUnit: number;
    /** M11 first-pass limit for this knob. */
    firstStep: number;
    tries: number;
    hist: { v: number; dev: number }[];
  }
  const knobs: Knob[] = [
    {
      key: 'landingAngleAtKDeg',
      lo: g.tableAngleDeg + 6, // keep a real flying slope at K
      hi: g.landingStartAngleDeg - 1.2, // keep a real breakover (catalog min 1.2°)
      pctPerUnit: PCT_PER_DEG,
      firstStep: MAX_STEP_DEG,
      tries: 3,
      hist: [],
    },
    {
      key: 'inrunAngleDeg',
      lo: g.inrunAngleDeg - 2,
      hi: g.inrunAngleDeg + 2,
      // Measured (M39, failing-hill probes): +1° of inrun ≈ +4.5 % distance
      // and +0.55 m/s exit speed.
      pctPerUnit: 4.5,
      firstStep: 1.5, // bounds exit drift to ≈ ±0.8 m/s — stays inside catalog bands
      tries: 2,
      hist: [],
    },
  ];

  let dev = devPct(hill);
  let best = { dev, g: { ...g } };
  let passes = 0;
  while (Math.abs(dev) > 2 && passes < maxPasses) {
    const knob = knobs.find(
      (k) => k.tries > 0 && Math.abs(g[k.key] - k.lo) > 0.05 && Math.abs(g[k.key] - k.hi) > 0.05,
    );
    if (!knob) break; // both knobs exhausted or pinned at bounds
    const hist = knob.hist;
    const cur = g[knob.key];
    let next: number;
    if (hist.length === 0) {
      next = cur + Math.max(-knob.firstStep, Math.min(knob.firstStep, -dev / knob.pctPerUnit));
    } else {
      const prev = hist[hist.length - 1]!;
      const slope = (dev - prev.dev) / (cur - prev.v);
      next = Number.isFinite(slope) && Math.abs(slope) > 0.2 ? cur - dev / slope : cur + 1;
    }
    const precision = 10; // 0.1° steps on both angle knobs
    const target = Math.round(Math.min(knob.hi, Math.max(knob.lo, next)) * precision) / precision;
    knob.hist.push({ v: cur, dev });
    knob.tries--;
    if (target === cur) continue; // pinned on this knob — move to the other
    passes++;
    g[knob.key] = target;
    dev = devPct(hill);
    if (Math.abs(dev) < Math.abs(best.dev)) best = { dev, g: { ...g } };
  }
  Object.assign(g, best.g);
  const finalDev = best.dev;
  hill.notes.push(
    `K placement calibrated (M39 headless): σ1.2 median ${
      finalDev >= 0 ? '+' : ''
    }${finalDev.toFixed(1)} % of K after ${passes} pass(es); methodology: hill-catalog.md fit rule (K-point angle first, inrun angle second).`,
  );
  return { hill, medianDevPct: finalDev, passes, converged: Math.abs(finalDev) <= 2 };
}
