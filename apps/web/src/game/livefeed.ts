/**
 * Live spectating feed (ADR-0014, M33): the arriving side of the pose relay.
 * The current jumper streams `pose` frames (~12/s, shape `POSE_FIELDS`)
 * through the server; watchers rebuild `SimState` views from them and render
 * the REMOTE flight through the exact same scene path as a local jump —
 * presentation only, never a simulation input.
 *
 * Frames arrive with network jitter, so playback deliberately lags ~250 ms
 * and interpolates between arrivals (the same `interpSimState` the render
 * loop already trusts). When arrivals stop (jumper dropped), `viewAt` keeps
 * the last known state frozen — the HUD labels the stall honestly instead of
 * inventing motion.
 */
import { POSE_FIELDS, type PhaseWireId } from '@esj/net';
import type { SimState } from '@esj/sim';
import { interpSimState } from './interp.ts';

const IDX = Object.fromEntries(POSE_FIELDS.map((f, i) => [f, i])) as Record<
  (typeof POSE_FIELDS)[number],
  number
>;

/** Round to millimetre/radian-key precision: wire economy, plenty for eyes. */
function wire(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function poseFromState(s: SimState): number[] {
  const out = new Array<number>(POSE_FIELDS.length);
  out[IDX.x!] = wire(s.x);
  out[IDX.y!] = wire(s.y);
  out[IDX.vx!] = wire(s.vx);
  out[IDX.vy!] = wire(s.vy);
  out[IDX.speed!] = wire(s.speed);
  out[IDX.trackS!] = wire(s.trackS);
  out[IDX.alphaRad!] = wire(s.alphaRad);
  out[IDX.chordRad!] = wire(s.chordRad);
  out[IDX.vOpen!] = wire(s.vOpen);
  out[IDX.wobble!] = wire(s.wobble);
  out[IDX.charge!] = wire(s.charge);
  out[IDX.timeS!] = wire(s.timeS);
  out[IDX.telemarkStance!] = s.telemarkStance ? 1 : 0;
  out[IDX.crashed!] = s.crashed ? 1 : 0;
  return out;
}

export function poseToState(phase: PhaseWireId, s: readonly number[]): SimState {
  return {
    tick: 0, // the watcher's clock owns timing; frames are observational
    timeS: s[IDX.timeS!] ?? 0,
    phase,
    x: s[IDX.x!] ?? 0,
    y: s[IDX.y!] ?? 0,
    speed: s[IDX.speed!] ?? 0,
    vx: s[IDX.vx!] ?? 0,
    vy: s[IDX.vy!] ?? 0,
    alphaRad: s[IDX.alphaRad!] ?? 0,
    styleBandDeg: 0,
    chordRad: s[IDX.chordRad!] ?? 0,
    vOpen: s[IDX.vOpen!] ?? 0,
    wobble: s[IDX.wobble!] ?? 0,
    charge: s[IDX.charge!] ?? 0,
    trackS: s[IDX.trackS!] ?? 0,
    takeoffPending: false,
    heightAboveSurfaceM: 0,
    telemarkStance: (s[IDX.telemarkStance!] ?? 0) > 0.5,
    crashed: (s[IDX.crashed!] ?? 0) > 0.5,
    distanceM: 0,
  };
}

export interface PoseSample {
  arrivalMs: number;
  view: SimState;
}

const WINDOW = 8; // only recent arrivals matter

export class LiveFeed {
  private readonly samples: PoseSample[] = [];
  lastAtMs = 0;

  push(arrivalMs: number, view: SimState): void {
    this.samples.push({ arrivalMs, view });
    if (this.samples.length > WINDOW) this.samples.shift();
    this.lastAtMs = arrivalMs;
  }

  /** Jitter-buffered playback state at `nowMs`, or null before anything
   *  arrived. Stalls freeze on the last sample — never extrapolate flight
   *  physics we are not simulating. */
  viewAt(nowMs: number, lagMs = 250): SimState | null {
    const target = nowMs - lagMs;
    if (this.samples.length === 0) return null;
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const a = this.samples[i]!;
      if (a.arrivalMs <= target) {
        const b = this.samples[i + 1];
        if (!b) return a.view;
        const span = b.arrivalMs - a.arrivalMs;
        return interpSimState(a.view, b.view, span > 0 ? (target - a.arrivalMs) / span : 1);
      }
    }
    return this.samples[0]!.view; // everything is in the future: hold the earliest
  }

  stalled(nowMs: number, timeoutMs = 1500): boolean {
    return nowMs - this.lastAtMs > timeoutMs;
  }
}
