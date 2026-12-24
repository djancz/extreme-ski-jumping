/**
 * Start gates and the traffic light (Phase 18, ADR-0021): what the jury sets, what a
 * coach asks for, and when the light turns green. Pure rules; the engine keeps the
 * clock and `@esj/sim` start.ts carries the result into the physics.
 */
import { START_GATE_SLOPE, type HillDefinition } from '@esj/hills';
import {
  headWindFactor,
  meterValue,
  REQUEST_REACH,
  START_GATE_SLOPE_DEFAULT,
  type HillScoreParams,
  type StartGateInput,
} from '@esj/scoring';
import { createNoise1D } from '@esj/shared';
import { START_GATE_M, type StartConditions } from '@esj/sim';

/** Most gates the jury goes down, and most a coach may ask for on top. */
export const JURY_MAX = 7;
export const REQUEST_MAX = 5;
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

/** What the jury has decided for one start number. */
export interface Slot {
  gate: number;
  /** Shift of the mean headwind at this point of the round (m/s). */
  windMs: number;
}

export const PLAIN_SLOT: Slot = { gate: 0, windMs: 0 };

export function conditionsOf(slot: Slot, request: number, waitTicks = 0): StartConditions {
  return { gate: slot.gate + request, waitTicks, windMs: slot.windMs };
}

/** Start gate as the score takes it; absent from the top gate. */
export function gateInput(slot: Slot, request: number): { startGate?: StartGateInput } {
  return slot.gate + request === 0
    ? {}
    : { startGate: { juryM: slot.gate * START_GATE_M, requestedM: request * START_GATE_M } };
}

/** Metres a gate is worth on this hill. */
export const metresPerGate = (hill: HillDefinition): number => slopeOf(hill) * START_GATE_M;

/** Distance a requested gate has to be paid for with, on the official half metres. */
export const requestReachM = (hill: HillDefinition): number =>
  Math.ceil(REQUEST_REACH * hill.hsM * 2) / 2;

/**
 * The jury of one round. The wind turns slowly from one start number to the next; the
 * gate follows a lasting headwind, a step at a time and not at every jumper, and
 * comes down at once when somebody lands at the hill size.
 */
export class Jury {
  private readonly hill: HillDefinition;
  private readonly drift: (n: number) => number;
  private n = 0;
  private gate = 0;
  private sinceChange = 99;

  constructor(hill: HillDefinition, seed: number) {
    this.hill = hill;
    const noise = createNoise1D(seed >>> 0);
    const amp = 0.7 + 0.5 * hill.environment.defaultWind.gustiness;
    this.drift = (n) => Math.round(noise.sample(n * 0.09 + 11.3) * amp * 100) / 100 + 0;
  }

  /** Gates that give back the metres a headwind adds; the jury takes most of them. */
  private wanted(windMs: number): number {
    const head = this.hill.scoring?.windFactorHeadMs ?? headWindFactor(this.hill.kM);
    const metres = (Math.max(0, windMs) * head) / meterValue(this.hill.kM);
    return Math.min(JURY_MAX, Math.round((0.6 * metres) / metresPerGate(this.hill)));
  }

  /** Conditions of the next start number. */
  next(): Slot {
    const windMs = this.drift(this.n++);
    const off = this.wanted(windMs) - this.gate;
    if (this.n === 1) this.gate = this.wanted(windMs);
    else if (this.sinceChange >= 4 && Math.abs(off) >= 2) this.move(Math.sign(off) * 2);
    this.sinceChange++;
    return { gate: this.gate, windMs };
  }

  /** A jump has landed: at the hill size the next one starts lower. */
  saw(distanceM: number): void {
    if (distanceM >= this.hill.hsM && this.gate < JURY_MAX) this.move(2);
  }

  private move(by: number): void {
    this.gate = Math.min(JURY_MAX, Math.max(0, this.gate + by));
    this.sinceChange = 0;
  }
}

/**
 * What a rival's coach asks for after the trial jump: as many gates as still leave the
 * jumper a safe way past the 95 % mark.
 */
export function coachRequest(hill: HillDefinition, trialM: number): number {
  const spare = trialM - requestReachM(hill) - 3;
  return Math.max(0, Math.min(REQUEST_MAX, Math.floor(spare / metresPerGate(hill))));
}

// ── traffic light ──────────────────────────────────────────────────────────

/** Half width of the wind corridor around the wind of the day (m/s). */
export function corridorMs(hill: HillDefinition): number {
  return 0.55 + 0.45 * hill.environment.defaultWind.gustiness;
}

export const LIGHT = {
  /** Shortest yellow; FIS takes 10–15 s, which is a long time in a game. */
  yellowS: 2.5,
  greenS: 10,
  redS: 3,
  /** A gust shorter than this does not close the hill. */
  graceS: 0.8,
} as const;

export interface StartLight {
  color: 'red' | 'yellow' | 'green';
  /** Seconds in this colour. */
  ageS: number;
  /** Seconds the wind has been outside the corridor. */
  outS: number;
  /** The green has run out: the jumper goes now. */
  over: boolean;
}

export const newLight = (): StartLight => ({ color: 'yellow', ageS: 0, outS: 0, over: false });

export function stepLight(l: StartLight, windOk: boolean, dtS: number): StartLight {
  const ageS = l.ageS + dtS;
  const outS = windOk ? 0 : l.outS + dtS;
  const turn = (color: StartLight['color']): StartLight => ({ color, ageS: 0, outS, over: false });
  if (l.over) return l;
  if (l.color === 'red')
    return ageS >= LIGHT.redS && windOk ? turn('yellow') : { ...l, ageS, outS };
  if (outS > LIGHT.graceS) return turn('red');
  if (l.color === 'yellow')
    return ageS >= LIGHT.yellowS && windOk ? turn('green') : { ...l, ageS, outS };
  return { ...l, ageS, outS, over: ageS >= LIGHT.greenS };
}
