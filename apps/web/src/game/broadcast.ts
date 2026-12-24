import { ReplayRecorder, stateAtTick, type ReplayFile } from '@esj/replay';
import { runJumpOnHill } from '@esj/headless';
import { getHill, type HillDefinition } from '@esj/hills';
import {
  distancePoints,
  meterValue,
  requestedGatePoints,
  startGatePoints,
  windPoints,
  type JumpScore,
} from '@esj/scoring';
import { requestReachM, scoreParams, TOP_GATE, type StartGates } from './start-gate.ts';
import { START_GATE_M, type ProfileId, type SimState } from '@esj/sim';
import type { AirMode } from '../scene/camera.ts';
import { scoreJumpResult } from './meet.ts';
import { humanIdx, NOBODY, rivalRun, type TourState } from './tournament.ts';

/**
 * An event as a broadcast (Phase 14). The rivals' jumps are computed with the
 * event and flown again here for the viewer, one after the other in start order;
 * the board only knows what has been on the air. After the player's own jump a
 * slow-motion replay of takeoff and landing runs first. Pure logic: the engine
 * owns the clock, the scene and the keys.
 */
export type ShowLevel = 'all' | 'key' | 'off';
export const SHOW_LEVELS: readonly ShowLevel[] = ['all', 'key', 'off'];
export const SHOW_SPEEDS = [1, 2, 4] as const;
export type ShowSpeed = (typeof SHOW_SPEEDS)[number];

export function isShowLevel(v: unknown): v is ShowLevel {
  return (SHOW_LEVELS as readonly unknown[]).includes(v);
}

/** A stretch of a recorded jump, at a speed and with a camera of its own. */
export interface Segment {
  from: number;
  to: number;
  speed: number;
  /** null = the director cuts as in a live jump. */
  camera: AirMode | null;
}

export interface OnAir {
  kind: 'jump' | 'highlight';
  file: ReplayFile;
  segments: Segment[];
  /** Tour index of the athlete; the player's own for a highlight. */
  idx: number;
  score: JumpScore | null;
}

/** How long the result stays on screen after a landing (s of the jump). */
const AFTER_LANDING_S = 6;

/** Which rivals get airtime. `key`: the best so far and the one before you, or
 *  after your jump those who can still pass you. Start order is kept. */
export function airtime(
  tour: TourState,
  candidates: readonly number[],
  level: ShowLevel,
  afterMe: boolean,
): number[] {
  if (level === 'off') return [];
  const stage = tour.stageIdx;
  const bib = (i: number): number => tour.bibs[stage]![i]!;
  const inOrder = [...candidates].sort((a, b) => bib(a) - bib(b));
  if (level === 'all') return inOrder;
  const points = (i: number): number => tour.cells[stage]![i]?.points ?? -Infinity;
  const best = [...inOrder].sort((a, b) => points(b) - points(a));
  const chosen = new Set<number>();
  if (afterMe) {
    const mine = points(humanIdx(tour));
    for (const i of best) if (points(i) > mine - 5 && chosen.size < 4) chosen.add(i);
    if (best[0] !== undefined) chosen.add(best[0]);
  } else {
    for (const i of best.slice(0, 2)) chosen.add(i);
    const last = inOrder.at(-1);
    if (last !== undefined) chosen.add(last);
  }
  return inOrder.filter((i) => chosen.has(i));
}

/** Rivals starting before (or after) the player in the current stage. */
export function rivalsAround(tour: TourState, afterMe: boolean): number[] {
  const bibs = tour.bibs[tour.stageIdx]!;
  const you = humanIdx(tour);
  const mine = you === NOBODY ? Infinity : bibs[you]!;
  return bibs
    .map((b, i) => ({ b, i }))
    .filter(({ b, i }) => i !== you && b > 0 && (afterMe ? b > mine : b < mine))
    .map(({ i }) => i);
}

/** Fly a rival's jump once more and record it. Same seeds, same jump. */
export function recordRival(tour: TourState, idx: number): OnAir {
  const run = rivalRun(tour, tour.stageIdx, idx);
  const hill = getHill(run.hillId);
  const rec = new ReplayRecorder({
    hillId: hill.id,
    profileId: tour.profileId,
    tickRateHz: 240,
    snapshotEveryTicks: 24,
    windSeed: run.windSeed,
    configHash: 0,
  });
  const a = run.athlete;
  const r = runJumpOnHill(hill, {
    hillId: hill.id,
    profileId: tour.profileId as ProfileId,
    seed: run.seed,
    windSeed: run.windSeed,
    skill: {
      timingSigmaM: a.timingSigmaM,
      alphaSigmaDeg: a.alphaSigmaDeg,
      telemarkSkipChance: a.telemarkSkipChance,
    },
    abilities: a.abilities,
    start: run.start,
    observer: rec,
  });
  const file = rec.finish({ distanceM: r.distanceM, outcome: r.outcome });
  const land = file.events.find((e) => e.kind === 'landing');
  const end = land ? land.tick + AFTER_LANDING_S * 240 : file.totalTicks;
  return {
    kind: 'jump',
    file,
    idx,
    score: scoreJumpResult(hill, r, run.judgeSeed, run.gates),
    segments: [{ from: 0, to: Math.min(file.totalTicks, end), speed: 1, camera: null }],
  };
}

/** Takeoff and landing of the player's jump, slowed down. */
export function highlight(file: ReplayFile, idx: number, score: JumpScore | null): OnAir | null {
  const off = file.events.find((e) => e.kind === 'takeoff');
  const land = file.events.find((e) => e.kind === 'landing');
  if (!off || !land) return null;
  const at = (tick: number, fromS: number, toS: number, camera: AirMode): Segment => ({
    from: Math.max(0, tick + Math.round(fromS * 240)),
    to: Math.min(file.totalTicks, tick + Math.round(toS * 240)),
    speed: 0.3,
    camera,
  });
  return {
    kind: 'highlight',
    file,
    idx,
    score,
    segments: [at(off.tick, -0.6, 0.7, 'table'), at(land.tick, -0.9, 0.9, 'finish')],
  };
}

/**
 * Camera of a jump on television. The jump is a recording, so the cut to the
 * landing comes in time. Seconds count from the event, negative before it.
 */
export function directorCut(
  view: SimState,
  fromTakeoffS: number | null,
  fromLandingS: number | null,
  /** Picks the camera of the flight, so that not all jumps look the same. */
  variant: number,
): AirMode {
  if (fromLandingS !== null && fromLandingS > 1.4) return 'chase';
  if (fromLandingS !== null && fromLandingS > -0.9) return 'finish';
  if (fromTakeoffS !== null && fromTakeoffS > -0.9 && fromTakeoffS < 0.6) return 'table';
  return view.phase === 'flight' && variant % 3 === 2 ? 'chase' : 'side';
}

/** Cursor over one item on the air. */
export class AirPlayer {
  readonly item: OnAir;
  private seg = 0;
  private tick: number;
  private frac = 0;

  constructor(item: OnAir) {
    this.item = item;
    this.tick = item.segments[0]!.from;
  }

  get done(): boolean {
    return this.seg >= this.item.segments.length;
  }

  get segment(): Segment {
    return this.item.segments[Math.min(this.seg, this.item.segments.length - 1)]!;
  }

  get currentTick(): number {
    return this.tick;
  }

  view(): SimState {
    return stateAtTick(this.item.file, this.tick);
  }

  /** Move on by real seconds; true when a new segment has begun (a cut). */
  advance(dtS: number, speed: number): boolean {
    if (this.done) return false;
    const s = this.segment;
    this.frac += dtS * 240 * s.speed * (this.item.kind === 'jump' ? speed : 1);
    const whole = Math.floor(this.frac);
    this.frac -= whole;
    this.tick = Math.min(s.to, this.tick + whole);
    if (this.tick < s.to) return false;
    this.seg++;
    const next = this.item.segments[this.seg];
    if (next) this.tick = next.from;
    return next !== undefined;
  }

  /** Seconds from an event of the jump: negative before it, null without one. */
  from(kind: 'takeoff' | 'landing'): number | null {
    const e = this.item.file.events.find((q) => q.kind === kind);
    return e ? (this.tick - e.tick) / 240 : null;
  }
}

/** Style of a clean jump the "to beat" line is drawn for: three marks of 18. */
const LINE_STYLE = 54;

/**
 * Distance that takes the lead: the leader's total against what the jumper brings
 * along, a clean style and the wind of the moment. Null when no jump on this hill
 * could be marked by a sensible line.
 */
export function leadDistance(
  hill: HillDefinition,
  leaderTotal: number,
  broughtAlong: number,
  windMs: number,
  gates: StartGates = TOP_GATE,
): number | null {
  const wind = windPoints(windMs, hill.kM, hill.scoring?.windFactorHeadMs).points;
  const { startGateSlope } = scoreParams(hill);
  const byJury = startGatePoints(gates.jury * START_GATE_M, hill.kM, startGateSlope);
  const asked = requestedGatePoints(gates.request * START_GATE_M, hill.kM, startGateSlope);
  const metres = (extra: number): number => {
    const need = leaderTotal - broughtAlong - LINE_STYLE - wind - byJury - extra;
    const d = hill.kM + (need - distancePoints(hill.kM, hill.kM)) / meterValue(hill.kM);
    return Math.ceil(d * 2) / 2;
  };
  // A requested gate pays only past its mark; whichever way is shorter leads.
  const half = gates.request
    ? Math.min(metres(0), Math.max(requestReachM(hill), metres(asked)))
    : metres(0);
  return half < hill.kM * 0.55 || half > hill.hsM * 1.08 ? null : half;
}
