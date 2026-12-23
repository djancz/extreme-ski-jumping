/**
 * Ghost opponents (M40): a recorded flight flown ALONGSIDE the live jumper.
 * Pure logic over a decoded `esj-replay-v1` file — presentation only, never
 * a simulation input: the live sim cannot see the ghost, so a ghost cannot
 * change a jump, a record or a score. Playback reuses the exact snapshot
 * interpolation the theater already trusts (`stateAtTick`), synced on the
 * takeoff moment: your takeoff tick maps to the ghost's takeoff tick, so
 * both jumpers leave the table together regardless of how their inruns were
 * ridden. Same-hill + same-tick-rate are structural preconditions (recorded
 * coordinates are hill geometry); where they fail, `ghostRejectReason` says
 * so honestly instead of flying a mismatch. Which MODES may use ghosts is
 * the engine's decision (competition stays clean) — see ADR-0016.
 */
import { stateAtTick, type ReplayFile } from '@esj/replay';
import type { SimEvent, SimState } from '@esj/sim';
import { t } from '../i18n.ts';

/** Everything the ghost UI needs to announce about a source replay. */
export interface GhostInfo {
  /** Recorded pilot name; never invented — unlabeled files say so. */
  player: string;
  hillId: string;
  profileId: string;
  /** Final distance if the recording knows one (header, else landing event). */
  distanceM: number | null;
  outcome: string | null;
  takeoffTick: number;
}

/** Where the ghost's story starts, or null if this file has no flight. */
export function ghostInfo(file: ReplayFile): GhostInfo | null {
  const takeoff = file.events.find((e) => e.kind === 'takeoff');
  if (!takeoff || file.snapshots.length === 0) return null;
  const landing = file.events.find(
    (e): e is Extract<SimEvent, { kind: 'landing' }> => e.kind === 'landing',
  );
  return {
    player: file.header.player ?? t('a ghost pilot'),
    hillId: file.header.hillId,
    profileId: file.header.profileId,
    distanceM: file.header.distanceM ?? landing?.distanceM ?? null,
    outcome: file.header.outcome ?? landing?.outcome ?? null,
    takeoffTick: takeoff.tick,
  };
}

/** Why this file cannot ghost the given hill, or null when it can. */
export function ghostRejectReason(
  file: ReplayFile,
  currentHillId: string,
  liveTickRateHz: number,
): string | null {
  if (!ghostInfo(file)) {
    return t('Replay has no takeoff mark — nothing to fly against.');
  }
  if (file.header.tickRateHz !== liveTickRateHz) {
    return t('Replay ticks at {a} Hz — this game runs {b} Hz, so its timeline cannot sync.', {
      a: file.header.tickRateHz,
      b: liveTickRateHz,
    });
  }
  if (file.header.hillId !== currentHillId) {
    return t("That replay flew '{a}' — you are on '{b}'. Fly the same hill to race it.", {
      a: file.header.hillId,
      b: currentHillId,
    });
  }
  return null;
}

/**
 * Playback cursor for one ghost: armed at the live takeoff tick, it replays
 * the recorded flight from ITS takeoff onward, clamped at the tail (the ghost
 * runs out and holds its final pose — it never extrapolates physics we are
 * not simulating). Reset on every new attempt; it re-arms on the next takeoff.
 */
export class GhostRunner {
  readonly file: ReplayFile;
  readonly info: GhostInfo;
  private armedTick: number | null = null;

  constructor(file: ReplayFile, info: GhostInfo) {
    this.file = file;
    this.info = info;
  }

  get armed(): boolean {
    return this.armedTick !== null;
  }

  arm(liveTakeoffTick: number): void {
    this.armedTick = liveTakeoffTick;
  }

  reset(): void {
    this.armedTick = null;
  }

  /** Recorded tick matching `liveTick` (fractional ticks allowed — replay
   *  interpolates), or null while the ghost waits for your takeoff. */
  tickFor(liveTick: number): number | null {
    if (this.armedTick === null) return null;
    return Math.min(
      this.info.takeoffTick + Math.max(0, liveTick - this.armedTick),
      this.file.totalTicks,
    );
  }

  viewFor(liveTick: number): SimState | null {
    const t = this.tickFor(liveTick);
    return t === null ? null : stateAtTick(this.file, t);
  }

  /** True once the ghost has reached the end of its recording. */
  done(liveTick: number): boolean {
    const t = this.tickFor(liveTick);
    return t !== null && t >= this.file.totalTicks;
  }
}
