import type { HillDefinition, WindRegime } from '@esj/hills';
import type { Abilities } from './abilities.ts';
import type { StartConditions } from './start.ts';
import type { ProfileId, TuningProfile } from './tuning.ts';

export type PhaseId = 'inrun' | 'flight' | 'outrun' | 'stopped';

export type LandingOutcome = 'telemark' | 'landed' | 'jump-out' | 'fall' | 'crash';

/** Per-tick player intent. All axes optional: absent = unchanged. */
export interface PlayerCommand {
  /** Hold to crouch on the inrun (charges takeoff, lowers friction/drag). */
  crouch?: boolean;
  /** Edge-triggered takeoff press (window evaluated against the table edge). */
  takeoff?: boolean;
  /** -1 (lower ski line, reduce α) .. 1 (raise ski line, increase α). */
  pitch?: number;
  /** 0..1 V-style opening target. */
  vOpen?: number;
  /** Telemark stance preparation for landing. */
  telemark?: boolean;
}

export interface SimTuningOverrides {
  gravityScale?: number;
  airDensityScale?: number;
}

export type AssistLevel = 'off' | 'standard' | 'beginner';

export interface SimConfig {
  hill: HillDefinition;
  profileId?: ProfileId;
  /** Full profile object (calibration/sandbox); overrides profileId when present. */
  profile?: TuningProfile;
  /** Extra labeled physics deviations (extreme hills / sandbox). */
  physicsOverrides?: SimTuningOverrides;
  /** Seed for the wind field and deterministic disturbances. */
  windSeed: number;
  windOverride?: Partial<WindRegime>;
  massKg?: number; // default 73
  assist?: AssistLevel;
  /** Traits of the jumper; absent or all zero = the plain profile. */
  abilities?: Abilities;
  /** Start gate, wait on the bar and wind of the day; absent = the top gate at once. */
  start?: StartConditions;
  tickRateHz?: number; // default 240
}

/** Plain-data snapshot, structured-cloneable (worker boundary in later phases). */
export interface SimState {
  tick: number;
  timeS: number;
  phase: PhaseId;
  x: number;
  y: number;
  /** Along-track speed while on-surface; velocity magnitude in flight. */
  speed: number;
  vx: number;
  vy: number;
  /** Angle of attack (rad) — telemetry/analysis. */
  alphaRad: number;
  /** Comfort-band center for the current flight progress (deg, rises with style rotation). */
  styleBandDeg: number;
  /** Effective ski/body line angle (rad, negative = nose down). */
  chordRad: number;
  vOpen: number;
  wobble: number; // 0..1 instability amplitude
  charge: number; // takeoff charge 0..1
  /** Along-track position (inrun/outrun) or arc-length under the jumper (flight). */
  trackS: number;
  /**
   * True during the short hold-off window after the table edge while the
   * takeoff impulse is still unresolved (release late up to the window limit
   * and the push still lands, graded like an early press).
   */
  takeoffPending: boolean;
  /** Vertical gap above the hill surface (m); 0 while on-surface. */
  heightAboveSurfaceM: number;
  telemarkStance: boolean;
  crashed: boolean;
  distanceM: number; // meaningful after landing
  /**
   * Balance (ADR-0017) — present only when the profile has balance dynamics,
   * so states, replays and hashes of the other profiles stay byte-identical.
   * Deviation from the trimmed flight attitude in degrees: + leans back (tips
   * up), − pitches forward.
   */
  balanceDeg?: number;
  /** Rotation rate of that deviation (deg/s). */
  balanceRateDegS?: number;
  /** 0 = in control, −1 = tumbling forward, +1 = tumbling backward. */
  tumble?: number;
}

export type SimEvent =
  | {
      kind: 'takeoff';
      tick: number;
      timeS: number;
      /** Seconds between press and the ideal press point (+ = late). */
      timingErrorS: number;
      quality: number; // 0..1
      impulseMs: number;
    }
  | {
      kind: 'landing';
      tick: number;
      timeS: number;
      distanceM: number;
      /** Slope-normal impact speed (m/s). */
      normalImpactMs: number;
      tangentialMs: number;
      /** |trajectory − slope| angle at contact (rad). */
      angleMismatchRad: number;
      telemarkQuality: number; // 0..1
      outcome: LandingOutcome;
      contactS: number;
    }
  | { kind: 'finish'; tick: number; timeS: number; distanceM: number; outcome: LandingOutcome }
  | { kind: 'instability'; tick: number; timeS: number; severity: number }
  | {
      /** Balance lost in the air (ADR-0017): no control from here to the snow. */
      kind: 'tumble';
      tick: number;
      timeS: number;
      /** −1 over the tips, +1 over the back. */
      direction: number;
      gapM: number;
    };
