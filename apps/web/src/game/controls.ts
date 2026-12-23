import { clamp } from '@esj/shared';
import type { PhaseId } from '@esj/sim';

/**
 * Control scheme (Phase 7, critical review P1/P6/P8/P11) — pure logic.
 *
 * The old scheme asked for five actions with three press styles inside a
 * seven-second jump (hold-to-charge-then-release, hold V all flight, timed
 * telemark tap) and started rolling before the player was ready. The default
 * is now ONE button for the whole rhythm — go · jump · land · again — and the
 * automatable chores (inrun crouch, V opening) are sent automatically as
 * ordinary, recorded sim commands. Nothing here touches physics: the sim sees
 * the same command vocabulary it always did, only generated differently.
 *
 * Classic behaviour survives as explicit options (hold-and-release takeoff,
 * manual V) for players who want them.
 */

/** 'press': one press at the gate = takeoff (charge is automatic).
 *  'hold': classic — hold the key, release at the gate. */
export type TakeoffScheme = 'press' | 'hold';
export const TAKEOFF_SCHEMES: readonly TakeoffScheme[] = ['press', 'hold'];

/** 'auto': skis open into the V right after takeoff. 'manual': hold the V key. */
export type VScheme = 'auto' | 'manual';
export const V_SCHEMES: readonly VScheme[] = ['auto', 'manual'];

/**
 * Start bar: the jumper sits on the bar at the very top of the inrun until the
 * player presses go — always. 'off' starts a run by
 * itself a few seconds before the gate; it exists only for the scripted E2E
 * pilots and is not offered in the menu.
 */
export type StartBarMode = 'on' | 'off';

/** Multiplayer: seconds a pilot may sit on the bar on their turn before the
 *  run starts by itself, so nobody can stall the room. */
export const MP_AUTO_GO_S = 20;

export interface ControlPrefs {
  takeoff: TakeoffScheme;
  v: VScheme;
  startBar: StartBarMode;
}

export const DEFAULT_CONTROL_PREFS: ControlPrefs = { takeoff: 'press', v: 'auto', startBar: 'on' };

const KEYS = {
  takeoff: 'esj-takeoff',
  v: 'esj-vstyle',
  startBar: 'esj-startbar',
} as const;

/** Read persisted prefs; junk or unavailable storage degrades to defaults.
 *  A stored `startBar: 'off'` (an option until Phase 8) counts only when
 *  `allowAutoStart` is set — development and E2E builds. */
export function readControlPrefs(
  storage: Pick<Storage, 'getItem'> | null,
  allowAutoStart = false,
): ControlPrefs {
  const get = (k: string): string | null => {
    try {
      return storage?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };
  const t = get(KEYS.takeoff);
  const v = get(KEYS.v);
  const sb = get(KEYS.startBar);
  return {
    takeoff: (TAKEOFF_SCHEMES as readonly string[]).includes(t ?? '')
      ? (t as TakeoffScheme)
      : DEFAULT_CONTROL_PREFS.takeoff,
    v: (V_SCHEMES as readonly string[]).includes(v ?? '')
      ? (v as VScheme)
      : DEFAULT_CONTROL_PREFS.v,
    startBar: allowAutoStart && sb === 'off' ? 'off' : 'on',
  };
}

export function writeControlPrefs(storage: Pick<Storage, 'setItem'> | null, p: ControlPrefs): void {
  try {
    storage?.setItem(KEYS.takeoff, p.takeoff);
    storage?.setItem(KEYS.v, p.v);
    storage?.setItem(KEYS.startBar, p.startBar);
  } catch {
    /* private mode: the choice lasts for the session */
  }
}

/** What the primary key (Space by default) means right now. */
export type PrimaryAction = 'go' | 'takeoff' | 'telemark' | 'again' | 'none';

export interface PrimaryContext {
  phase: PhaseId;
  /** The jumper is parked on the start bar. */
  atStart: boolean;
  /** Sim's graded late-takeoff window is still open past the edge. */
  takeoffPending: boolean;
  /** Seconds since landing (null = not landed this attempt). */
  landedAgeS: number | null;
  takeoff: TakeoffScheme;
}

/** Dead time after touchdown before the primary key can restart — long enough
 *  that a late telemark press can never become an accidental restart. */
export const AGAIN_AFTER_LANDING_S = 1.0;

/**
 * The one-button rhythm. In 'hold' scheme the inrun press is the crouch hold
 * (its RELEASE is the takeoff), so the press itself means nothing there.
 */
export function primaryAction(c: PrimaryContext): PrimaryAction {
  if (c.atStart) return 'go';
  switch (c.phase) {
    case 'inrun':
      return c.takeoff === 'press' ? 'takeoff' : 'none';
    case 'flight':
      if (c.takeoffPending) return c.takeoff === 'press' ? 'takeoff' : 'none';
      return 'telemark';
    case 'outrun':
      return c.landedAgeS !== null && c.landedAgeS >= AGAIN_AFTER_LANDING_S ? 'again' : 'none';
    case 'stopped':
      return 'again';
  }
}

/** V opening command for the current flight age (auto scheme). Mirrors the
 *  headless runner's policy (open 0.3 s after takeoff), so the human flies the
 *  same V timing the bots and the calibration gates do. */
export const AUTO_V_DELAY_S = 0.3;
export function autoV(flightAgeS: number | null): number {
  return flightAgeS !== null && flightAgeS > AUTO_V_DELAY_S ? 1 : 0;
}

// ── Takeoff timing bar ──────────────────────────────────────────────────────

/** How long before the ideal release point the timing bar appears (s): a
 *  human needs ~1 s to read a converging marker and anticipate the press. */
export const TIMING_BAR_LEAD_S = 1.4;

export interface TimingBar {
  /** 0 → marker at the bar start, 1 → marker on the ideal release point. */
  progress: number;
  /** Seconds until the ideal release point (negative = past it). */
  toIdealS: number;
  /** Half-width of the "good" zone in seconds (quality ≥ ~0.6). */
  zoneHalfS: number;
}

/**
 * Timing-bar geometry for the inrun: null when the bar should not show (too
 * far from the gate, or not in the inrun). Pure; the HUD draws it per frame.
 */
export function timingBar(
  trackS: number,
  speedMs: number,
  tableEdgeS: number,
  idealLeadM: number,
  timingTauS: number,
): TimingBar | null {
  const v = Math.max(1, speedMs);
  const toIdealS = (tableEdgeS - idealLeadM - trackS) / v;
  if (toIdealS > TIMING_BAR_LEAD_S || toIdealS < -0.35) return null;
  return {
    progress: clamp(1 - toIdealS / TIMING_BAR_LEAD_S, 0, 1.25),
    toIdealS,
    // exp(-(t/τ)²) ≥ 0.6 ⇔ |t| ≤ τ·sqrt(-ln 0.6)
    zoneHalfS: timingTauS * Math.sqrt(-Math.log(0.6)),
  };
}

// ── Telemark cue ────────────────────────────────────────────────────────────

/** Cue the telemark when contact is this close (s). With ~0.2–0.25 s human
 *  reaction the press then lands ≈0.15–0.2 s before contact — the sim's
 *  quality peak (press 0.15 s before touchdown, window 0.45 s). */
export const TELEMARK_CUE_TTC_S = 0.42;

/**
 * Time to contact from the gap above the slope and its closing rate (m/s,
 * positive = closing). Null when the gap is not closing.
 */
export function timeToContactS(gapM: number, closingMs: number): number | null {
  if (!(closingMs > 0.05) || !(gapM >= 0)) return null;
  return gapM / closingMs;
}

// ── Attitude-hold keyboard flight ───────────────────────────────────────────

/** How fast ↑/↓ move the held attitude target (deg/s). Slow enough to trim
 *  by taps, fast enough to chase the corridor's ~10° rise over a flight. */
export const ATTITUDE_TRIM_RATE_DEG_S = 20;

/**
 * Attitude hold (Phase 7, review P8): the keyboard no longer drives pitch
 * RATE bang-bang (45°/s; holding ↑ 0.47 s pinned the chord clamp and
 * stalled). Keys trim an attitude TARGET; the existing delay-safe follow loop
 * (flight-control.ts) flies the skis there — the jumper's own body holding a
 * position, which is what a real athlete does between corrections. The target
 * starts at the corridor centre at takeoff (real jumpers rotate into the
 * flight position on their own); the band then RISES through the flight, so
 * riding it still takes active trimming — a gradient, not an autopilot.
 */
export class AttitudeHold {
  private targetDeg: number | null = null;

  get target(): number | null {
    return this.targetDeg;
  }

  reset(): void {
    this.targetDeg = null;
  }

  /** Arm at takeoff with the corridor centre the jumper rotates into. */
  begin(bandDeg: number): void {
    this.targetDeg = bandDeg;
  }

  /** Advance the target by the held trim keys; clamped below the stall edge. */
  update(up: boolean, down: boolean, dtS: number, stallDeg: number): number | null {
    if (this.targetDeg === null) return null;
    const dir = (up ? 1 : 0) - (down ? 1 : 0);
    this.targetDeg = clamp(
      this.targetDeg + dir * ATTITUDE_TRIM_RATE_DEG_S * Math.max(0, dtS),
      0,
      stallDeg - 1.5,
    );
    return this.targetDeg;
  }
}
