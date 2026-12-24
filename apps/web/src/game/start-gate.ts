/**
 * Start gates and the traffic light (Phase 18, ADR-0021): what the jury sets, what a
 * coach asks for, and when the light turns green. Pure rules; the engine keeps the
 * clock and `@esj/sim` start.ts carries the result into the physics.
 */
import { START_GATE_SLOPE, type HillDefinition } from '@esj/hills';
import {
  REQUEST_REACH,
  START_GATE_SLOPE_DEFAULT,
  type HillScoreParams,
  type StartGateInput,
} from '@esj/scoring';
import { runJumpOnHill } from '@esj/headless';
import { START_GATE_M, type ProfileId, type StartConditions } from '@esj/sim';

/** Most gates the jury goes down, and most a coach may ask for on top. */
export const JURY_MAX = 7;
export const REQUEST_MAX = 5;
const COACH_MAX = 3;
/** Gates of the free choice outside competitions. */
export const FREE_MAX = 12;
/** Hills beyond every real one have no gates: their runs are not about metres. */
const GATES_MAX_HS_M = 300;

export const hasStartGates = (hill: HillDefinition): boolean => hill.hsM <= GATES_MAX_HS_M;

const slopeOf = (hill: HillDefinition): number =>
  START_GATE_SLOPE[hill.id] ?? START_GATE_SLOPE_DEFAULT;

/** Hill as the scoring rules need it. */
export function scoreParams(hill: HillDefinition): HillScoreParams {
  return {
    kM: hill.kM,
    hsM: hill.hsM,
    windFactorHeadMs: hill.scoring?.windFactorHeadMs,
    startGateSlope: slopeOf(hill),
  };
}

/** Gates below the top one: set by the jury, and asked for on top. */
export interface StartGates {
  jury: number;
  request: number;
}
export const TOP_GATE: StartGates = { jury: 0, request: 0 };

export const conditionsOf = (s: StartGates, waitTicks = 0): StartConditions => ({
  gate: s.jury + s.request,
  waitTicks,
});

/** Start gate as the score takes it; absent from the top gate. */
export function gateInput(s: StartGates): { startGate?: StartGateInput } {
  return s.jury + s.request === 0
    ? {}
    : { startGate: { juryM: s.jury * START_GATE_M, requestedM: s.request * START_GATE_M } };
}

/** Metres a gate is worth on this hill. */
export const metresPerGate = (hill: HillDefinition): number => slopeOf(hill) * START_GATE_M;

/** Distance a requested gate has to be paid for with, on the official half metres. */
export const requestReachM = (hill: HillDefinition): number =>
  Math.ceil(REQUEST_REACH * hill.hsM * 2) / 2;

/** Three good jumpers try the hill before the round: their mean distance (m). */
export function forejumpersM(hill: HillDefinition, profileId: ProfileId, seed: number): number {
  const n = 3;
  let sum = 0;
  for (let i = 0; i < n; i++)
    sum += runJumpOnHill(hill, {
      hillId: hill.id,
      profileId,
      telemetryEvery: 100_000,
      seed: (seed + i * 7919) >>> 0,
      windSeed: (seed + i * 104_729 + 1) >>> 0,
      skill: { timingSigmaM: 0.9, alphaSigmaDeg: 1.2, telemarkSkipChance: 0 },
    }).distanceM;
  return sum / n;
}

/** Share of the hill size the forejumpers should reach from the gate of the jury. */
const FORE_REACH = 0.97;
/** A jump this long makes the jury think again, one at the hill size act at once. */
const LONG_REACH = 0.985;

/**
 * The jury of one round. It opens with the gate the forejumpers' distances call for and
 * goes down when the field gets too long; it goes back up only after a run of short
 * jumps. The mean wind plays no part: in this physics it hardly moves the distances.
 */
export class Jury {
  private readonly hsM: number;
  private gate: number;
  private long = 0;
  private short = 0;

  /** `foreM`: mean distance of the forejumpers from the top gate. */
  constructor(hill: HillDefinition, foreM: number) {
    this.hsM = hill.hsM;
    this.gate = clampGate(Math.round((foreM - FORE_REACH * hill.hsM) / metresPerGate(hill)));
  }

  /** Gate for the next start number. */
  get now(): number {
    return this.gate;
  }

  /** A jump has landed. */
  saw(distanceM: number): void {
    if (distanceM >= this.hsM) return this.move(2);
    if (distanceM >= LONG_REACH * this.hsM && ++this.long >= 3) return this.move(1);
    this.short = distanceM < 0.86 * this.hsM ? this.short + 1 : 0;
    if (this.short >= 6 && this.gate > 0) this.move(-1);
  }

  private move(by: number): void {
    this.gate = clampGate(this.gate + by);
    this.long = this.short = 0;
  }
}

const clampGate = (g: number): number => Math.min(JURY_MAX, Math.max(0, g));

/**
 * What a rival's coach asks for after the trial jump: as many gates as still leave the
 * jumper a safe way past the mark. Nobody asks for much: the risk grows faster than the
 * points.
 */
export function coachRequest(hill: HillDefinition, trialM: number): number {
  const spare = trialM - requestReachM(hill) - 0.025 * hill.hsM;
  return Math.max(0, Math.min(COACH_MAX, Math.floor(spare / metresPerGate(hill))));
}

// ── traffic light ──────────────────────────────────────────────────────────

/** Half width of the wind corridor around the prevailing wind of the moment (m/s). */
export function corridorMs(hill: HillDefinition): number {
  return 0.45 + 0.35 * hill.environment.defaultWind.gustiness;
}

export const LIGHT = {
  /** Shortest yellow; FIS takes 10–15 s, which is a long time in a game. */
  yellowS: 2.5,
  greenS: 10,
  redS: 3,
  /** A gust shorter than this does not close the hill. */
  graceS: 0.8,
  /** Whatever the wind does, nobody waits longer than this for a green. */
  patienceS: 30,
} as const;

export interface StartLight {
  color: 'red' | 'yellow' | 'green';
  /** Seconds in this colour. */
  ageS: number;
  /** Seconds the wind has been outside the corridor. */
  outS: number;
  /** The green has run out: the jumper goes now. */
  over: boolean;
  /** Seconds on the bar altogether. */
  waitedS: number;
}

export const newLight = (): StartLight => ({
  color: 'yellow',
  ageS: 0,
  outS: 0,
  over: false,
  waitedS: 0,
});

export function stepLight(l: StartLight, inCorridor: boolean, dtS: number): StartLight {
  const waitedS = l.waitedS + dtS;
  const windOk = inCorridor || waitedS > LIGHT.patienceS;
  const ageS = l.ageS + dtS;
  const outS = windOk ? 0 : l.outS + dtS;
  const turn = (color: StartLight['color']): StartLight => ({
    color,
    ageS: 0,
    outS,
    over: false,
    waitedS,
  });
  const stay = { ...l, ageS, outS, waitedS };
  if (l.over) return l;
  if (l.color === 'red') return ageS >= LIGHT.redS && windOk ? turn('yellow') : stay;
  if (outS > LIGHT.graceS) return turn('red');
  if (l.color === 'yellow') return ageS >= LIGHT.yellowS && windOk ? turn('green') : stay;
  return { ...stay, over: ageS >= LIGHT.greenS };
}
