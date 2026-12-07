import type { SimState } from '@esj/sim';
import type { JumpResult, TelemetryRow } from './runner.ts';

/**
 * Telemetry overlay contract (Milestone 4) — the versioned data shape the
 * browser debug overlay (M5) consumes: recorded jump frames the renderer turns
 * into position trails, velocity/aero vectors and α/gap readouts. Bump the
 * version on any field change; renderers must refuse unknown versions loudly.
 */
export const TELEMETRY_CONTRACT_VERSION = 1;

export interface TelemetryFrame {
  tS: number;
  phase: SimState['phase'];
  /** World position (m, x downhill, y up). */
  x: number;
  y: number;
  /** Velocity (m/s) — overlay draws the velocity vector arrow. */
  vx: number;
  vy: number;
  speedMs: number;
  /** Angle of attack (deg) and ski/body line (deg, negative = tips down). */
  alphaDeg: number;
  pitchDeg: number;
  vOpen: number;
  wobble: number;
  /** Gap to hill surface (m) — overlay draws the gap line at landing hill. */
  gapM: number;
}

export interface TelemetryStream {
  contractVersion: number;
  hillId: string;
  profileId: string;
  /** Seconds between frames (telemetryEvery × sim tick). */
  dtS: number;
  distanceM: number;
  outcome: string;
  frames: TelemetryFrame[];
}

export function frameFromRow(r: TelemetryRow): TelemetryFrame {
  return {
    tS: r.timeS,
    phase: r.phase,
    x: r.x,
    y: r.y,
    vx: r.vx,
    vy: r.vy,
    speedMs: r.speed,
    alphaDeg: r.alphaDeg,
    pitchDeg: r.pitchDeg,
    vOpen: r.vOpen,
    wobble: r.wobble,
    gapM: r.gap,
  };
}

export function toTelemetryStream(
  result: JumpResult,
  profileId: string,
  dtS: number,
): TelemetryStream {
  return {
    contractVersion: TELEMETRY_CONTRACT_VERSION,
    hillId: result.hillId,
    profileId,
    dtS,
    distanceM: result.distanceM,
    outcome: result.outcome,
    frames: result.telemetry.map(frameFromRow),
  };
}
