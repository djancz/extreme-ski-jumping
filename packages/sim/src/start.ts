/**
 * How a run begins (Phase 18, ADR-0021): from which start gate, after how long a
 * wait on the bar, and in what wind of the day. All three are part of the physics,
 * so they travel in the replay header and in its config hash. Plain conditions are
 * the game as it was before there were gates, bit for bit.
 */
export interface StartConditions {
  /** Whole start gates below the top one; every gate lower costs speed. */
  gate: number;
  /** Ticks spent on the bar before letting go: the wind has moved on by then. */
  waitTicks: number;
  /** Shift of the hill's mean headwind at this point of the event (m/s). */
  windMs: number;
}

/** Distance between two gates along the track (m). FIS ICR 411.5.1 allows 0.40 m of
 *  height, which is about 0.7 m on a 35° inrun; real hills stay below that. */
export const START_GATE_M = 0.5;
export const START_GATE_MAX = 24;
/** Ten minutes at 240 Hz: nobody waits longer. */
const WAIT_TICKS_MAX = 144_000;
const WIND_SHIFT_MAX_MS = 4;

export const PLAIN_START: StartConditions = { gate: 0, waitTicks: 0, windMs: 0 };

export function isPlainStart(s: StartConditions | undefined): boolean {
  return !s || (s.gate === 0 && s.waitTicks === 0 && s.windMs === 0);
}

/** Conditions within their limits, or null. The wind is kept to 1 cm/s, so that the
 *  text in a hash and the number in the simulation are the same thing. */
export function readStart(v: unknown): StartConditions | null {
  if (typeof v !== 'object' || v === null) return null;
  const { gate, waitTicks, windMs } = v as Record<string, unknown>;
  if (!Number.isInteger(gate) || (gate as number) < 0 || (gate as number) > START_GATE_MAX)
    return null;
  if (
    !Number.isInteger(waitTicks) ||
    (waitTicks as number) < 0 ||
    (waitTicks as number) > WAIT_TICKS_MAX
  )
    return null;
  if (typeof windMs !== 'number' || !(Math.abs(windMs) <= WIND_SHIFT_MAX_MS)) return null;
  return {
    gate: (gate as number) + 0,
    waitTicks: (waitTicks as number) + 0,
    windMs: Math.round(windMs * 100) / 100 + 0,
  };
}

/** Stable text for hashes; empty for plain conditions. */
export function startTag(s: StartConditions | undefined): string {
  return isPlainStart(s) ? '' : `${s!.gate},${s!.waitTicks},${s!.windMs}`;
}
