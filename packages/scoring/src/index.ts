/**
 * @esj/scoring — versioned competition rulesets (FIS-style).
 * Deterministic and pure: same input + seed → same score. Judge "opinions"
 * come from the seeded shared RNG, never from ambient randomness.
 *
 * ruleset-fis-v1 anchors (provenance in docs/scoring.md):
 * - ICR 432 distance points [V]: 60 pts at K; meter value 2.2 (K 75–79),
 *   2.0 (K 80–99), 1.8 (K 100–134); ski flying (K ≥ 185): 120 pts at K,
 *   1.2 pts/m. Distances measured to 0.5 m.
 * - ICR 433 style [V]: five judges, marks 0–20 in 0.5 steps, highest and
 *   lowest dropped, remaining three summed (max 60).
 * - FIS Judging Guidelines 2024 [V]: per-judge deductions — flight up to 5.0,
 *   landing up to 5.0 (missing telemark ≈ 3.0), outrun up to 7.0 (fall 4–6).
 * - Wind compensation (FIS since 2009, current WC sheets [V]): measured mean
 *   wind along the hill × hill factor; headwind subtracts, tailwind adds;
 *   tailwind factor = 1.5 × headwind factor (2026 sheets). Hill factors are
 *   published per hill — ours interpolate real sheets [~] until the Phase-2
 *   measured-profile pass attaches real factors to real hills.
 * - Gate compensation (after ICR 422.1): a lower start gate adds points, in the same
 *   proportion for everybody. A coach may ask for a lower gate than the jury set;
 *   those points count only past a mark: 95 % of the hill size at FIS [V], 90 % here. The points per metre are NOT
 *   the published gate factors but this game's own response to a shorter inrun
 *   (docs/scoring.md): with real factors a lower gate would simply win here.
 */

import { clamp, createRng } from '@esj/shared';

export const RULESET_FIS_V1 = 'ruleset-fis-v1';

export type ScoredOutcome = 'telemark' | 'landed' | 'jump-out' | 'fall' | 'crash';

/** One flight sample for the style model (subset of the telemetry frame). */
export interface StyleSample {
  alphaDeg: number;
  wobble: number; // 0..~1 amplitude
  vOpen: number; // 0..1
}

export interface HillScoreParams {
  kM: number;
  hsM: number;
  /**
   * Published per-hill head-wind factor (FIS jury sheet, via hills `scoring`).
   * Absent → the interpolated K-ladder is used and the factor is [~].
   */
  windFactorHeadMs?: number;
  /** Metres of distance a metre of inrun is worth on this hill (hills
   *  `START_GATE_SLOPE`). Absent → `START_GATE_SLOPE_DEFAULT`. */
  startGateSlope?: number;
}

/** How far below the top gate a run began, along the track (m, ≥ 0). */
export interface StartGateInput {
  /** Set by the jury: counts in any case. */
  juryM: number;
  /** Asked for on top of it: counts from `REQUEST_REACH` of the hill size. */
  requestedM: number;
}

export interface JumpScoreInput {
  distanceM: number; // along landing curve from table edge
  outcome: ScoredOutcome;
  telemarkQuality: number; // 0..1 (from the simulation landing event)
  flight: StyleSample[]; // flight-phase samples
  /** Mean wind along the hill during flight; positive = headwind. */
  avgWindMs: number;
  /** Deterministic seed for the simulated judge panel (replayable). */
  seed: number;
  /** Absent = from the top gate. */
  startGate?: StartGateInput;
}

export interface JumpScore {
  rulesetId: typeof RULESET_FIS_V1;
  /** Officially measured distance (0.5 m steps). */
  distanceM: number;
  distancePoints: number;
  judgeScores: [number, number, number, number, number];
  droppedHigh: number;
  droppedLow: number;
  stylePoints: number; // 0..60
  windMs: number;
  windFactor: number; // pts per m/s of the branch applied
  windPoints: number; // signed: headwind negative, tailwind positive
  /** Points for a lower start gate; 0 from the top one. */
  gatePoints: number;
  /** Points of a requested gate that were lost short of the mark. */
  gateForfeited: number;
  totalPoints: number;
}

/** Distance points per ICR 432 (real published meter values). */
export function meterValue(kM: number): number {
  if (kM >= 185) return 1.2; // ski flying
  if (kM >= 100) return 1.8; // large hill
  if (kM >= 80) return 2.0; // normal hill
  return 2.2; // K 75–79
}

export function distancePoints(kM: number, distanceM: number): number {
  const base = kM >= 185 ? 120 : 60;
  const mv = meterValue(kM);
  return round01(base + (distanceM - kM) * mv);
}

/**
 * Fallback head-wind factor [pts/(m/s)] for hills without a published sheet —
 * fictional venues only since M22: every real catalog hill now carries its
 * jury-sheet factor in `HillDefinition.scoring` (8–15 pts per m/s, all [V]).
 * The endpoints are measured anchors [V] (K90→8.00; K200 flying hills→14.40,
 * Vikersund/Planica/Kulm sheets); the mid-hill anchors below are historical
 * [~] rough values that predate the M22 per-hill pass — do not cite them as
 * any venue's published factor.
 */
const WIND_ANCHORS: [number, number][] = [
  [75, 7.0],
  [81, 8.0],
  [90, 8.0],
  [106, 9.3], // Oberstdorf HS137 intermediate [~]
  [120, 11.7],
  [125, 10.8],
  [130, 11.7],
  [200, 14.4], // K200 flying hills, M22 verified sheets [V]
];

export function headWindFactor(kM: number): number {
  const a = WIND_ANCHORS;
  if (kM <= a[0]![0]) return a[0]![1];
  for (let i = 1; i < a.length; i++) {
    const [k0, f0] = a[i - 1]!;
    const [k1, f1] = a[i]!;
    if (kM <= k1) return f0 + ((kM - k0) / (k1 - k0)) * (f1 - f0);
  }
  return a[a.length - 1]![1];
}

/**
 * Wind compensation points: headwind costs, tailwind earns.
 * Tailwind factor = 1.5× headwind (current FIS sheets [V]).
 * A published per-hill factor (jury sheet, M22) wins over the [~] ladder.
 * Pure function of (meanWind, factor) so the real Willingen example is testable:
 * 0.86 m/s headwind × 11.70 → −10.1 pts.
 */
export function windPoints(
  avgWindMs: number,
  kM: number,
  headFactorMs?: number,
): { points: number; factor: number } {
  const head = headFactorMs ?? headWindFactor(kM);
  const factor = avgWindMs >= 0 ? head : head * 1.5;
  return { points: round01(-avgWindMs * factor), factor };
}

/** Between the slopes measured on large hills (1.4–2.3 m per metre) [~]. */
export const START_GATE_SLOPE_DEFAULT = 1.6;
/** A requested gate pays more than it costs, because the points can be lost: with an
 *  even trade nobody would ever ask [game design]. */
export const REQUEST_MARGIN = 1.4;
/** Share of the hill size a requested gate must be paid for with. FIS asks for 95 %;
 *  good jumps of this game average 93 % where real winners reach the hill size, so
 *  the same rule sits a little lower [game design]. */
export const REQUEST_REACH = 0.9;

/** Points that make up for starting `metres` below the top gate. */
export function startGatePoints(metres: number, kM: number, slope?: number): number {
  return round01(metres * (slope ?? START_GATE_SLOPE_DEFAULT) * meterValue(kM));
}

/** Points a gate asked for on top of that is worth, if it is paid for. */
export function requestedGatePoints(metres: number, kM: number, slope?: number): number {
  return round01(startGatePoints(metres, kM, slope) * REQUEST_MARGIN);
}

/** Drop one highest and one lowest mark, sum the rest (ICR 433 [V]). */
export function sumAfterDropping(scores: number[]): number {
  const sorted = [...scores].sort((a, b) => a - b);
  const mid = sorted.slice(1, sorted.length - 1);
  return round05(mid.reduce((acc, s) => acc + s, 0));
}

function round05(x: number): number {
  return Math.round(x * 2) / 2;
}

/** Result sheets carry distance/compensation points at 0.1 resolution. */
function round01(x: number): number {
  return Math.round(x * 10) / 10;
}

interface Deductions {
  flight: number;
  landing: number;
  outrun: number;
}

/** Deduction model from observable flight/landing metrics (Guidelines caps). */
function judgeDeductions(input: JumpScoreInput): Deductions {
  const n = Math.max(1, input.flight.length);
  const wobbleRms = Math.sqrt(input.flight.reduce((acc, f) => acc + f.wobble * f.wobble, 0) / n);
  const alphaErr = input.flight.reduce((acc, f) => acc + Math.abs(f.alphaDeg - 32), 0) / n;
  const vOpenAvg = input.flight.reduce((acc, f) => acc + f.vOpen, 0) / n;
  const flight = clamp(2.0 * wobbleRms + 0.12 * alphaErr + 1.2 * (1 - vOpenAvg), 0, 5);

  let landing = 0;
  let outrun = 0;
  switch (input.outcome) {
    case 'telemark':
      landing = (1 - input.telemarkQuality) * 1.5; // stuck but soft = smaller deduction
      break;
    case 'landed':
      landing = 2.5; // no telemark (ICR: missing telemark ≈ 0.5–3.0 [V])
      break;
    case 'jump-out':
      landing = 2.0 + (1 - input.telemarkQuality) * 1.0; // no points for past-HS position
      break;
    case 'fall':
      landing = 4.5; // body/hand contact
      outrun = 3.0; // uncontrolled outrun
      break;
    case 'crash':
      landing = 5.0;
      outrun = 6.0;
      break;
  }
  return { flight: round05(flight), landing: round05(landing), outrun: round05(outrun) };
}

/** Five simulated judges, seeded: shared bias ±0.25, 0.5 mark steps (ICR 433). */
export function computeJumpScore(hill: HillScoreParams, input: JumpScoreInput): JumpScore {
  const ded = judgeDeductions(input);
  const rng = createRng(input.seed);
  const marks: number[] = [];
  for (let i = 0; i < 5; i++) {
    const bias = (rng.next() - 0.5) * 0.5; // ±0.25 pts
    marks.push(clamp(round05(20 - ded.flight - ded.landing - ded.outrun + bias), 0, 20));
  }
  const sorted = [...marks].sort((a, b) => a - b);
  const droppedLow = sorted[0]!;
  const droppedHigh = sorted[sorted.length - 1]!;
  const stylePoints = sumAfterDropping(marks);

  const measured = Math.round(input.distanceM * 2) / 2; // official 0.5 m measurement
  const distPts = distancePoints(hill.kM, measured);
  const wind = windPoints(input.avgWindMs, hill.kM, hill.windFactorHeadMs);
  const gate = input.startGate ?? { juryM: 0, requestedM: 0 };
  const byJury = startGatePoints(gate.juryM, hill.kM, hill.startGateSlope);
  const asked = requestedGatePoints(gate.requestedM, hill.kM, hill.startGateSlope);
  const reached = measured >= REQUEST_REACH * hill.hsM;

  return {
    rulesetId: RULESET_FIS_V1,
    distanceM: measured,
    distancePoints: distPts,
    judgeScores: marks as JumpScore['judgeScores'],
    droppedHigh,
    droppedLow,
    stylePoints,
    windMs: input.avgWindMs,
    windFactor: wind.factor,
    windPoints: wind.points,
    gatePoints: round01(byJury + (reached ? asked : 0)),
    gateForfeited: reached ? 0 : asked,
    totalPoints: round01(distPts + stylePoints + wind.points + byJury + (reached ? asked : 0)),
  };
}
