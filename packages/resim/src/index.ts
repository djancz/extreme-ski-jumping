/**
 * @esj/resim — re-simulation of recorded jumps (M31, ADR-0014, the trust story's
 * final layer). The multiplayer server validates submissions with it; the game
 * itself checks the results friends send for the daily challenge (ADR-0022).
 *
 * M30 proved the server can recompute the FIS score from the submitted
 * observables without trusting any points claim. M31 answers the harder
 * question: did the submitted replay actually come from standard physics?
 * The server rebuilds the environment the replay declares (hill + profile +
 * tick rate + wind seed + assist), verifies the header's config hash over
 * that exact string — sandbox physics tags can never reproduce it, so mp
 * stays competitive-only — then re-runs the recorded command stream through
 * the production `@esj/sim` and compares every recorded snapshot against
 * what its own physics produces.
 *
 * Verdict authority: landing decisions (distance rounding, telemark/fall
 * boundary) are DISCRETE over continuous timing, so a ULP-level input shift
 * can legitimately flip a borderline call — measured, see docs/roadmap.md
 * M31 note. Therefore the re-sim's own landing verdict is authoritative for
 * the standings; the client claim only has to agree within tolerance and is
 * otherwise just the consistency witness plus the source of flight samples,
 * wind and judge seed. Rejections are reserved for genuine divergence.
 *
 * Tolerances are MEASURED, never invented: `runResim` exposes observed
 * deltas, and the permanent harness (`pnpm --filter @esj/server
 * measure:resim`) drives hundreds of genuine jumps through the production
 * path; the shipped numbers are observed maxima with two-plus orders of
 * margin. Re-sim consumes the replay's quantized command stream (the
 * format's 1e-6 contract), so agreement to ~1e-6 m is the physics floor.
 */
import { getHill } from '@esj/hills';
import { hashString } from '@esj/shared';
import { configHashString, type ReplayFile } from '@esj/replay';
import {
  abilityTag,
  createSimulation,
  PROFILE_IDS,
  readAbilities,
  startTag,
  type PlayerCommand,
  type SimConfig,
  type SimEvent,
  type SimState,
  type StartConditions,
} from '@esj/sim';
import type { MpErrorCode, ScoreClaim, SubmitPhysics } from '@esj/net';

/** Assist levels a submission may declare (mirrors sim AssistLevel). */
export const RESIM_ASSISTS: readonly string[] = ['off', 'standard', 'beginner'];
/** Profiles the standard-config hash can be reconstructed for. */
const RESIM_PROFILES: readonly string[] = PROFILE_IDS;
/** Largest hill whose flights the server can prove by re-simulation (m). */
export const RESIM_MAX_HS_M = 400;

export interface ResimObservation {
  distanceM: number;
  outcome: string;
  telemarkQuality: number;
  /** Tick average of the wind along the flight, as the score needs it. */
  avgWindMs: number;
}

/** Largest per-channel divergences the re-sim observed (harness input). */
export interface ResimDeltas {
  landingDistanceM: number;
  telemarkQuality: number;
  snapshotPosM: number;
  snapshotSpeedMs: number;
  snapshotAlphaRad: number;
  snapshotStyle: number;
  outcomeEqual: boolean;
}

export type ResimResult =
  | { ok: true; measured: ResimObservation; deltas: ResimDeltas }
  | { ok: false; error: MpErrorCode; detail: string };

/** Outcome of the raw re-run (harness view): landing + per-channel deltas. */
export type RunOutcome =
  | {
      ok: true;
      landing: LandingEvent | null;
      deltas: ResimDeltas;
      recorded: LandingEvent | null;
      avgWindMs: number;
      /** Style samples, when they were asked for. */
      flight: { alphaDeg: number; wobble: number; vOpen: number }[];
    }
  | { ok: false; error: MpErrorCode; detail: string };

// ── shipped tolerances: measured maxima with margin ────────────────────────
// Node↔Node harness (measure:resim): positions ~5e-7 m, alpha ~5e-7 rad,
// landing ~5e-8 m → 1e-3 ships three orders of margin. Chromium-recorded
// jumps pass through this same gate in the match E2E (ADR-0014 exit proof).
export const TOL_LANDING_DISTANCE_M = 0.001;
export const TOL_SNAPSHOT_POS_M = 0.001;
export const TOL_SNAPSHOT_SPEED_MS = 0.001;
export const TOL_SNAPSHOT_ALPHA_RAD = 0.001;
export const TOL_SNAPSHOT_STYLE = 0.001;
/** Style CLAIM samples ride tick-rate frames; since flight is documented
 *  every tick (ADR-0006, gate fix) they coincide with snapshots, so this pad
 *  only absorbs wire quantization (1e-6) and display rounding. Inflating
 *  beyond it — or a forged sample stream — remains refused. */
export const TOL_FLIGHT_CORRIDOR_PAD = { alphaDeg: 5, wobble: 0.05, vOpen: 0.05 };

const RAD_TO_DEG = 180 / Math.PI;

type LandingEvent = Extract<SimEvent, { kind: 'landing' }>;

function refused(
  error: MpErrorCode,
  detail: string,
): { ok: false; error: MpErrorCode; detail: string } {
  return { ok: false, error, detail };
}

/** Conditions of a run. A room submission says nothing about the start, so that a run
 *  from a lower gate or after a wait cannot be handed in there. */
export interface RunPhysics extends SubmitPhysics {
  start?: StartConditions;
}

/** What a caller may want from the run besides the verdict. */
export interface RunWatch {
  /** Sees every tick, for example to record the jump anew. */
  observer?: {
    command(applyTick: number, cmd: PlayerCommand): void;
    tick(state: SimState): void;
    event(e: SimEvent): void;
  };
  /** Go on after the landing until the skis stand still. */
  toStop?: boolean;
  /** Style samples of the flight at this cadence (ticks). */
  sampleEvery?: number;
}

/**
 * Rebuild the claimed physics environment, verify the config anchor, and
 * re-run the replay's command stream. Shared by the validator and the
 * measurement harness so measured deltas always come from the production
 * path.
 */
export function runResim(
  file: Pick<ReplayFile, 'header' | 'commands' | 'totalTicks'> & Partial<ReplayFile>,
  physics: RunPhysics,
  watch: RunWatch = {},
): RunOutcome {
  if (!RESIM_PROFILES.includes(file.header.profileId))
    return refused('bad-config', `profile ${file.header.profileId} is not replayable`);
  if (!RESIM_ASSISTS.includes(physics.assist)) return refused('bad-config', 'unknown assist level');
  const [push, glide, balance, land] = physics.abilities ?? [0, 0, 0, 0];
  const abilities = readAbilities({ push, glide, balance, landing: land });
  if (!abilities) return refused('bad-config', 'abilities do not add up');
  let hill;
  try {
    hill = getHill(file.header.hillId);
  } catch {
    return refused('unknown-hill', `no hill ${file.header.hillId}`);
  }
  // Minutes in unstable flight cannot be reproduced on another engine
  // (ADR-0017); the client does not offer these hills in a room.
  if (hill.hsM > RESIM_MAX_HS_M)
    return refused('bad-config', `${hill.name} is too long to verify — not a room hill`);
  // Physics anchor: rebuild the canonical config string the client hashed.
  // Sandbox physics tags are absent here by design — non-standard physics
  // cannot reproduce the hash, which is the honest competitive-only rule.
  const expectedHash = hashString(
    configHashString({
      hillId: file.header.hillId,
      profileId: file.header.profileId,
      tickRateHz: file.header.tickRateHz,
      windSeed: file.header.windSeed,
      assist: physics.assist,
      abilities: abilityTag(abilities),
      start: startTag(physics.start),
    }),
  );
  if (expectedHash !== file.header.configHash)
    return refused('bad-config', 'config hash does not reproduce standard physics');

  const sim = createSimulation({
    hill,
    profileId: file.header.profileId as SimConfig['profileId'],
    windSeed: file.header.windSeed,
    tickRateHz: file.header.tickRateHz,
    assist: physics.assist as SimConfig['assist'],
    abilities,
    start: physics.start,
  });
  for (const run of file.commands) {
    sim.pushCommand(run.startTick, run.command);
    watch.observer?.command(run.startTick, run.command);
  }

  const snapshotByTick = new Map((file.snapshots ?? []).map((s) => [s.tick, s]));
  // The document's own landing mark (recorder captured it live). Trajectory
  // comparison covers only the pre-landing window: after the verdict the
  // branch state (landed vs crashed speed) legitimately diverges even
  // though both sims agree on WHERE contact happened — comparing post-judgment
  // frames would flag legal discrete-call differences as tampering.
  const recorded = (file.events ?? []).find((e): e is LandingEvent => e.kind === 'landing') ?? null;
  const verdictTick = recorded ? recorded.tick : Infinity;
  const deltas: ResimDeltas = {
    landingDistanceM: 0,
    telemarkQuality: 0,
    snapshotPosM: 0,
    snapshotSpeedMs: 0,
    snapshotAlphaRad: 0,
    snapshotStyle: 0,
    outcomeEqual: true,
  };
  let landing: LandingEvent | null = null;
  let windSum = 0;
  let windTicks = 0;
  const flight: { alphaDeg: number; wobble: number; vOpen: number }[] = [];
  const limitTicks = file.totalTicks + 30 * file.header.tickRateHz;
  while (sim.getState().tick < limitTicks) {
    sim.step(1);
    const st = sim.getState();
    watch.observer?.tick(st);
    if (st.phase === 'flight') {
      windSum += sim.sampleWind().alongMs;
      windTicks++;
      if (watch.sampleEvery && st.tick % watch.sampleEvery === 0)
        flight.push({ alphaDeg: st.alphaRad * RAD_TO_DEG, wobble: st.wobble, vOpen: st.vOpen });
    }
    const snap = snapshotByTick.get(st.tick);
    if (snap && st.tick < verdictTick && snap.phase !== 'stopped')
      accumulateSnapshotDeltas(st, snap, deltas);
    for (const e of sim.drainEvents()) {
      watch.observer?.event(e);
      if (e.kind === 'landing' && !landing) landing = e;
    }
    if (watch.toStop ? st.phase === 'stopped' : landing) break;
  }
  if (landing && recorded) {
    deltas.landingDistanceM = Math.abs(landing.distanceM - recorded.distanceM);
    deltas.telemarkQuality = Math.abs(landing.telemarkQuality - recorded.telemarkQuality);
    deltas.outcomeEqual = landing.outcome === recorded.outcome;
  }
  const avgWindMs = windSum / Math.max(1, windTicks);
  return { ok: true, landing, deltas, recorded, avgWindMs, flight };
}

function accumulateSnapshotDeltas(st: SimState, snap: SimState, d: ResimDeltas): void {
  d.snapshotPosM = Math.max(d.snapshotPosM, Math.abs(st.x - snap.x), Math.abs(st.y - snap.y));
  d.snapshotSpeedMs = Math.max(d.snapshotSpeedMs, Math.abs(st.speed - snap.speed));
  d.snapshotAlphaRad = Math.max(d.snapshotAlphaRad, Math.abs(st.alphaRad - snap.alphaRad));
  d.snapshotStyle = Math.max(
    d.snapshotStyle,
    Math.abs(st.wobble - snap.wobble),
    Math.abs(st.vOpen - snap.vOpen),
  );
}

/** Style samples ride render-rate frames between snapshots: bound them to
 *  the flight corridor the re-simulated snapshots document, plus padding. */
function flightCorridor(file: ReplayFile): {
  alphaMinDeg: number;
  alphaMaxDeg: number;
  wobbleMax: number;
  vOpenMax: number;
} | null {
  let alphaMin = Infinity;
  let alphaMax = -Infinity;
  let wobbleMax = -Infinity;
  let vOpenMax = -Infinity;
  let seen = 0;
  for (const s of file.snapshots) {
    if (s.phase !== 'flight') continue;
    seen++;
    alphaMin = Math.min(alphaMin, s.alphaRad);
    alphaMax = Math.max(alphaMax, s.alphaRad);
    wobbleMax = Math.max(wobbleMax, s.wobble);
    vOpenMax = Math.max(vOpenMax, s.vOpen);
  }
  if (seen === 0) return null;
  return {
    alphaMinDeg: alphaMin * RAD_TO_DEG,
    alphaMaxDeg: alphaMax * RAD_TO_DEG,
    wobbleMax,
    vOpenMax,
  };
}

/**
 * The full M31 gate for one submission. `physics.assist` is a reconstruction
 * hint anchored by the config hash — a lie about it cannot reproduce the
 * header hash, so it cannot pass. On success, `measured` is the AUTHORITATIVE
 * landing verdict (the server's own physics), not the client's claim.
 */
export function resimValidate(
  file: ReplayFile,
  score: ScoreClaim,
  physics: SubmitPhysics,
): ResimResult {
  const run = runResim(file, physics);
  if (!run.ok) return run;
  const { landing, deltas } = run;

  if (
    deltas.snapshotPosM > TOL_SNAPSHOT_POS_M ||
    deltas.snapshotSpeedMs > TOL_SNAPSHOT_SPEED_MS ||
    deltas.snapshotAlphaRad > TOL_SNAPSHOT_ALPHA_RAD ||
    deltas.snapshotStyle > TOL_SNAPSHOT_STYLE
  )
    return refused('resim-mismatch', 'recorded trajectory does not reproduce');
  if (!landing) return refused('resim-mismatch', 're-sim never landed');
  if (Math.abs(landing.distanceM - score.distanceM) > TOL_LANDING_DISTANCE_M)
    return refused(
      'resim-mismatch',
      `landing ${landing.distanceM.toFixed(2)} m ≠ claimed ${score.distanceM.toFixed(2)} m`,
    );

  const corridor = flightCorridor(file);
  if (corridor) {
    for (const f of score.flight) {
      if (
        f.alphaDeg < corridor.alphaMinDeg - TOL_FLIGHT_CORRIDOR_PAD.alphaDeg ||
        f.alphaDeg > corridor.alphaMaxDeg + TOL_FLIGHT_CORRIDOR_PAD.alphaDeg
      )
        return refused('resim-mismatch', 'style samples leave the flight corridor');
      if (f.wobble > corridor.wobbleMax + TOL_FLIGHT_CORRIDOR_PAD.wobble)
        return refused('resim-mismatch', 'style wobble samples inflated');
      if (f.vOpen > corridor.vOpenMax + TOL_FLIGHT_CORRIDOR_PAD.vOpen)
        return refused('resim-mismatch', 'style vOpen samples inflated');
    }
  }

  return {
    ok: true,
    measured: {
      distanceM: landing.distanceM,
      outcome: landing.outcome as string,
      telemarkQuality: landing.telemarkQuality,
      avgWindMs: run.avgWindMs,
    },
    deltas,
  };
}
