import type { PlayerCommand, SimState } from '@esj/sim';
import { commandAtTick, stateAtTick, type ReplayFile } from '@esj/replay';
import { msg, t } from '../i18n.ts';

/**
 * Replay Theater playback cursor (M24, ADR-0006). Pure logic over a decoded
 * `esj-replay-v1` file: the engine advances it with wall-clock dt and renders
 * `state()` through the same scene path as live flight. Nothing here touches
 * the simulation — a theater session cannot change any recorded jump.
 */

export const THEATER_SPEEDS = [0.25, 0.5, 1, 2] as const;
export type TheaterSpeed = (typeof THEATER_SPEEDS)[number];

export interface TheaterEventMark {
  tick: number;
  kind: string;
  label: string;
}

const EVENT_LABELS: Record<string, string> = {
  takeoff: msg('Takeoff'),
  landing: msg('Landing'),
  finish: msg('Run out'),
  instability: msg('Wobble'),
  tumble: msg('Balance lost'),
};

export class ReplayTheater {
  private tick = 0;
  private frac = 0;
  playing = true;
  speed: TheaterSpeed = 1;
  readonly file: ReplayFile;

  constructor(file: ReplayFile) {
    this.file = file;
  }

  get totalTicks(): number {
    return this.file.totalTicks;
  }

  get currentTick(): number {
    return this.tick;
  }

  get atEnd(): boolean {
    return this.tick >= this.file.totalTicks;
  }

  events(): TheaterEventMark[] {
    return this.file.events.map((e) => ({
      tick: e.tick,
      kind: e.kind,
      label: t(EVENT_LABELS[e.kind] ?? e.kind),
    }));
  }

  /** Interpolated recorded state at the cursor (never extrapolates). */
  state(): SimState {
    return stateAtTick(this.file, this.tick);
  }

  /** Input in effect at the cursor — for the timeline's input readout. */
  command(): PlayerCommand {
    return commandAtTick(this.file, this.tick);
  }

  /** Advance the cursor by wall-clock seconds × speed; clamps and pauses at end. */
  advance(dtS: number): void {
    if (!this.playing || this.atEnd) return;
    this.frac += dtS * this.file.header.tickRateHz * this.speed;
    const whole = Math.floor(this.frac);
    if (whole === 0) return;
    this.frac -= whole;
    this.tick = Math.min(this.tick + whole, this.file.totalTicks);
    if (this.atEnd) {
      this.playing = false;
      this.frac = 0;
    }
  }

  play(): void {
    if (this.atEnd) this.seek(0); // replay from the top
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  /** Frame-step: stepping always pauses playback (frame-exact inspection). */
  step(ticks: number): void {
    this.playing = false;
    this.seek(this.tick + ticks);
  }

  seek(tick: number): void {
    this.tick = Math.max(0, Math.min(Math.floor(tick), this.file.totalTicks));
    this.frac = 0;
  }

  setSpeed(s: TheaterSpeed): void {
    this.speed = s;
  }
}

/**
 * Flight-path polyline for the trajectory overlay: recorded positions up to
 * `tick`, so the line draws itself along playback. All phases included — the
 * inrun approach frames the whole jump.
 */
/** Most trail points handed to the scene (its buffer holds 4096). */
export const TRAIL_POINTS_MAX = 3600;

export function theaterTrailPoints(file: ReplayFile, tick: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  // Minutes-long flights carry tens of thousands of snapshots; the trail buffer
  // holds about four thousand points. A fixed stride keeps playback appending.
  const stride = Math.max(1, Math.ceil(file.snapshots.length / TRAIL_POINTS_MAX));
  for (let i = 0; i < file.snapshots.length; i += stride) {
    const s = file.snapshots[i]!;
    if (s.tick > tick) break;
    pts.push({ x: s.x, y: s.y });
  }
  const head = stateAtTick(file, tick);
  const last = pts[pts.length - 1];
  if (!last || Math.abs(last.x - head.x) > 1e-9 || Math.abs(last.y - head.y) > 1e-9) {
    pts.push({ x: head.x, y: head.y });
  }
  return pts;
}
