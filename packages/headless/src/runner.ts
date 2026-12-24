import { buildHill, getHill, type HillDefinition, type WindRegime } from '@esj/hills';
import { clamp, createRng, type Rng } from '@esj/shared';
import {
  createSimulation,
  PROFILES,
  type Abilities,
  type PlayerCommand,
  type ProfileId,
  type SimEvent,
  type SimState,
  type StartConditions,
  type TuningProfile,
} from '@esj/sim';

/**
 * Scripted-policy runner: drives the sim with a parametric "ideal-ish" jumper.
 * The same controller shape will grow into the Phase-2 AI bots.
 */
export interface PolicySkill {
  /** Takeoff press position error σ (m). 0 = perfect. */
  timingSigmaM: number;
  /** Angle-of-attack control target (deg); default = profile comfort center. */
  alphaTargetDeg?: number;
  /** Angle-of-attack control noise/target offset σ (deg). */
  alphaSigmaDeg: number;
  /** Line-of-sight lookahead (s) toward the landing zone. */
  lookaheadS: number;
  /** Telemark gap threshold when pressing (m). */
  telemarkGapM: number;
  /** Chance fraction to skip telemark entirely (mistake). */
  telemarkSkipChance: number;
}

export const IDEAL_POLICY: PolicySkill = {
  timingSigmaM: 0,
  alphaSigmaDeg: 0,
  lookaheadS: 2.0,
  telemarkGapM: 1.8,
  telemarkSkipChance: 0,
};

/**
 * Keyboard-human control model: binary pitch keys at a fixed chord rate,
 * a perception→input reaction delay, and no proportional finesse. This is
 * what a real player at 60 FPS actually is — the default proportional
 * controller is an *idealized* pilot and underestimates human control error
 * catastrophically (α noise averages out instantly there), so tuning gates
 * that claim to speak about player experience must use this model.
 */
export interface HumanKeyboard {
  /** Perception→input reaction delay (ms); the player acts on stale state. */
  reactionMs: number;
  /** Binary control deadband around the player's α target (deg). */
  alphaDeadbandDeg: number;
  /** Gap threshold (m) at which the player notices the telemark cue. */
  telemarkCueGapM: number;
}

export const KEYBOARD_HUMAN: HumanKeyboard = {
  reactionMs: 190,
  alphaDeadbandDeg: 1.5,
  telemarkCueGapM: 2.6, // the pre-Phase-7 HUD gap cue (the HUD now cues on time-to-contact)
};

/** Lean the balance pilots aim for (deg over trim) — the measured sweet spot. */
export const BALANCE_LEAN_DEG = 0;

/**
 * How a pilot balances a profile with balance dynamics (ADR-0017). The ideal
 * pilot is a smooth, immediate controller; AI rivals get slower and lean
 * wrongly with their skill σ; a keyboard human is binary, delayed and guesses
 * ahead from what the body was doing.
 */
export interface BalancePilot {
  /** Perception→input delay (ms). */
  reactionMs: number;
  /** How far ahead the pilot extrapolates the rotation they saw (s). */
  leadS: number;
  /** Binary keys: ignore deviations smaller than this (deg); null = smooth. */
  deadbandDeg: number | null;
}

export const IDEAL_BALANCE: BalancePilot = { reactionMs: 0, leadS: 0.3, deadbandDeg: null };
export const HUMAN_BALANCE: BalancePilot = { reactionMs: 210, leadS: 0.32, deadbandDeg: 3 };
/** A casual player: later, less foresight, and only acts on obvious trouble. */
export const CASUAL_BALANCE: BalancePilot = { reactionMs: 260, leadS: 0.25, deadbandDeg: 5 };

/** Receives the whole jump tick by tick; `ReplayRecorder` fits as it is. */
export interface RunObserver {
  command(applyTick: number, cmd: PlayerCommand): void;
  tick(state: SimState): void;
  event(e: SimEvent): void;
}

export interface RunOptions {
  /** Watch the run, e.g. to record it for playback. Never changes the jump. */
  observer?: RunObserver;
  /** Balance profiles: override the pilot model derived from skill/keyboard. */
  balancePilot?: Partial<BalancePilot>;
  /** Balance profiles: no flight input at all after the takeoff press. */
  handsOff?: boolean;
  hillId: string;
  profileId?: ProfileId;
  /** Full profile object for calibration/sandbox runs. */
  profile?: TuningProfile;
  windSeed?: number;
  /** Calm-air or custom-wind counterfactuals (see sim SimConfig.windOverride). */
  windOverride?: Partial<WindRegime>;
  gravityScale?: number;
  assist?: 'off' | 'standard' | 'beginner';
  /** Traits of the jumper (zero-sum, `@esj/sim`). */
  abilities?: Abilities;
  /** Start gate, wait and wind of the day (`@esj/sim` start.ts). */
  start?: StartConditions;
  skill?: Partial<PolicySkill>;
  /** Emulate a binary-keyboard human (reaction delay, deadband) for tuning gates. */
  humanKeyboard?: Partial<HumanKeyboard>;
  /** Never press the takeoff key (passive hop). */
  noPress?: boolean;
  /** Deterministic takeoff press offset (m, + = late); for sensitivity gates. */
  timingOffsetM?: number;
  seed?: number;
  maxTimeS?: number;
  telemetryEvery?: number;
}

export interface TelemetryRow {
  tick: number;
  timeS: number;
  phase: SimState['phase'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  alphaDeg: number;
  /** Ski/body line angle (deg, negative = tips down). */
  pitchDeg: number;
  wobble: number;
  vOpen: number;
  gap: number;
  /** Balance profiles only: deviation from trim (deg). */
  balanceDeg?: number;
}

export interface JumpResult {
  hillId: string;
  distanceM: number;
  outcome: string;
  crashed: boolean;
  timeOfFlightS: number | null;
  exitSpeedMs: number | null;
  maxSpeedMs: number;
  events: SimEvent[];
  telemetry: TelemetryRow[];
  state: SimState;
  /** Tick-averaged headwind along the hill during flight (ruleset scoring input). */
  flightAvgWindMs: number;
}

export function runJump(opts: RunOptions): JumpResult {
  const hill = getHill(opts.hillId);
  return runJumpOnHill(hill, opts);
}

// Hill geometry is immutable per definition object — build once per hill and
// reuse. Keeps fuzz/sweep throughput high without touching determinism.
const buildCache = new WeakMap<HillDefinition, ReturnType<typeof buildHill>>();
function getBuilt(hill: HillDefinition) {
  let b = buildCache.get(hill);
  if (!b) {
    b = buildHill(hill);
    buildCache.set(hill, b);
  }
  return b;
}

export function runJumpOnHill(hill: HillDefinition, opts: RunOptions): JumpResult {
  const built = getBuilt(hill);
  const edgeS = built.poly.marks.tableEdgeS;
  // Steering target: 30 m into the flat outrun, so the line of sight flattens
  // naturally during the final flare instead of degenerating at the HS point.
  const landingZoneX = built.poly.atS(built.poly.marks.outrunFlatS + 30).x;
  const skill: PolicySkill = { ...IDEAL_POLICY, ...opts.skill };
  const profile = opts.profile ?? PROFILES[opts.profileId ?? 'realistic'];
  const rng: Rng = createRng(opts.seed ?? 1);
  const timingErrM = rng.next() * 2 - 1; // ±1σ band sample
  const pressTargetS =
    edgeS -
    profile.takeoff.idealLeadM +
    (opts.timingOffsetM ?? 0) +
    skill.timingSigmaM * timingErrM;
  const skipTele = rng.next() < skill.telemarkSkipChance;

  // Giant hills: the band itself is the target, not the landing attitude.
  const alphaTargetFor = (bandDeg: number): number =>
    skill.alphaTargetDeg ?? (hill.glide ? bandDeg : profile.stability.comfortCenterDeg);

  const sim = createSimulation({
    hill,
    profileId: opts.profileId ?? 'realistic',
    profile: opts.profile,
    windSeed: opts.windSeed ?? 42,
    windOverride: opts.windOverride,
    physicsOverrides: opts.gravityScale ? { gravityScale: opts.gravityScale } : undefined,
    assist: opts.assist,
    abilities: opts.abilities,
    start: opts.start,
  });

  const events: SimEvent[] = [];
  let windSum = 0;
  let windTicks = 0;
  const telemetry: TelemetryRow[] = [];
  const telEvery = opts.telemetryEvery ?? 8;
  // The giant hills take minutes; everything else is down within two.
  const maxTicks = Math.round((opts.maxTimeS ?? (hill.hsM > 400 ? 400 : 120)) * 240);

  let pressSent = opts.noPress === true;
  let teleSent = false;
  let teleArmed = false; // telemark may only be pressed after the gap has opened
  const hk = opts.humanKeyboard ? { ...KEYBOARD_HUMAN, ...opts.humanKeyboard } : null;
  const delayTicks = hk ? Math.round((hk.reactionMs * 240) / 1000) : 0;
  // Per-tick flight history; the human player acts on entries delayTicks old.
  const alphaHist: number[] = [];
  const desHist: number[] = [];
  const gapHist: number[] = [];
  const vyHist: number[] = [];
  // Balance pilot (ADR-0017). Rivals: reaction and a slowly wandering lean
  // error grow with their skill sigma.
  const bp: BalancePilot = {
    ...(hk
      ? HUMAN_BALANCE
      : { ...IDEAL_BALANCE, reactionMs: Math.min(150, skill.alphaSigmaDeg * 32) }),
    ...opts.balancePilot,
  };
  const bpDelay = Math.round((bp.reactionMs * 240) / 1000);
  const leanSeed = createRng((opts.seed ?? 1) ^ 0x6ba1);
  const leanPhase = leanSeed.next() * 6.28;
  const leanRate = 1.1 + leanSeed.next() * 0.9;
  const balHist: { e: number; w: number }[] = [];
  let takeoffT: number | null = null;
  let landingT: number | null = null;
  let exitSpeed: number | null = null;
  let maxSpeed = 0;
  let finish: Extract<SimEvent, { kind: 'finish' }> | null = null;

  // A tick can carry several inputs; the observer gets them as the one command
  // that a recording stores.
  let issued: PlayerCommand | null = null;
  const push = (cmd: PlayerCommand): void => {
    sim.pushCommand(sim.tick, cmd);
    issued = { ...issued, ...cmd };
  };
  for (let i = 0; i < maxTicks; i++) {
    const s = sim.getState();
    maxSpeed = Math.max(maxSpeed, s.speed);
    if (s.phase === 'inrun') {
      push({ crouch: true });
      if (!pressSent && s.trackS >= pressTargetS) {
        push({ takeoff: true });
        pressSent = true;
      }
    } else if (s.phase === 'flight') {
      // A press placed past the table edge fires inside the hold-off window
      // and is graded as a late takeoff — sensitivity gates must measure the
      // graded curve, not the old post-edge passive collapse.
      if (!pressSent && s.takeoffPending && s.trackS >= pressTargetS) {
        push({ takeoff: true });
        pressSent = true;
      }
      const alphaDeg = (s.alphaRad * 180) / Math.PI;
      // Style control: fly the line of sight toward the landing zone. Early on
      // this aims below the knoll (steep dive that matches real trajectories);
      // near the hill it flattens naturally as the target angle converges.
      const xT = Math.min(s.x + s.speed * skill.lookaheadS, landingZoneX);
      const tp = built.poly.atX(xT);
      const gammaDes = clamp(
        (Math.atan2(tp.y - s.y, Math.max(1e-6, xT - s.x)) * 180) / Math.PI,
        -40,
        5,
      );
      const pathDeg = (Math.atan2(s.vy, s.vx) * 180) / Math.PI;
      // Limited style authority: a real jumper cannot add lift beyond style.
      const alphaBias = clamp((gammaDes - pathDeg) * 1.0, -10, 4);
      const alphaDes = clamp(
        alphaTargetFor(s.styleBandDeg) + alphaBias + skill.alphaSigmaDeg * (rng.next() * 2 - 1),
        6,
        44,
      );
      alphaHist.push(alphaDeg);
      desHist.push(alphaDes);
      gapHist.push(s.heightAboveSurfaceM);
      vyHist.push(s.vy);
      let pitch: number;
      if (hk) {
        // Binary keys on stale state: act only on what the player has
        // actually perceived yet — no full delay window means no input.
        const j = alphaHist.length - 1 - delayTicks;
        if (j < 0) {
          pitch = 0;
        } else {
          const err = desHist[j]! - alphaHist[j]!;
          pitch = err > hk.alphaDeadbandDeg ? 1 : err < -hk.alphaDeadbandDeg ? -1 : 0;
          const seenGap = gapHist[j]!;
          const seenVy = vyHist[j]!;
          // Knoll clearance must be *perceived* before the cue makes sense —
          // arming off true state lets stale takeoff-phase gaps fire the press.
          if (seenGap > hk.telemarkCueGapM * 2) teleArmed = true;
          if (!skipTele && !teleSent && teleArmed && seenGap < hk.telemarkCueGapM && seenVy < 0) {
            push({ telemark: true });
            teleSent = true;
          }
        }
      } else {
        if (s.heightAboveSurfaceM > 4) teleArmed = true;
        if (
          !skipTele &&
          !teleSent &&
          teleArmed &&
          s.heightAboveSurfaceM < skill.telemarkGapM &&
          s.vy < 0
        ) {
          push({ telemark: true });
          teleSent = true;
        }
        pitch = clamp((alphaDes - alphaDeg) / 8, -1, 1);
      }
      if (s.balanceDeg !== undefined) {
        // Hold the lean, not an angle of attack: the trim follows the band.
        const wander = 1.3 * skill.alphaSigmaDeg * Math.sin(leanPhase + leanRate * s.timeS);
        balHist.push({ e: s.balanceDeg - BALANCE_LEAN_DEG - wander, w: s.balanceRateDegS ?? 0 });
        const seen = balHist[balHist.length - 1 - bpDelay];
        if (opts.handsOff || !seen) pitch = 0;
        else {
          const p = seen.e + seen.w * bp.leadS;
          pitch =
            bp.deadbandDeg === null
              ? clamp(-p / 6, -1, 1)
              : p > bp.deadbandDeg
                ? -1
                : p < -bp.deadbandDeg
                  ? 1
                  : 0;
        }
      }
      push({
        pitch,
        vOpen: s.timeS > (takeoffT ?? 0) + 0.3 ? 1 : 0,
      });
    }
    if (issued) opts.observer?.command(sim.tick, issued);
    issued = null;
    sim.step(1);
    opts.observer?.tick(sim.getState());
    if (sim.getState().phase === 'flight') {
      windSum += sim.sampleWind().alongMs;
      windTicks++;
    }
    for (const e of sim.drainEvents()) {
      events.push(e);
      opts.observer?.event(e);
      if (e.kind === 'takeoff') {
        takeoffT = e.timeS;
        exitSpeed = sim.getState().speed;
      }
      if (e.kind === 'landing') landingT = e.timeS;
      if (e.kind === 'finish') finish = e;
    }
    if (i % telEvery === 0) {
      const st = sim.getState();
      telemetry.push({
        tick: st.tick,
        timeS: st.timeS,
        phase: st.phase,
        x: st.x,
        y: st.y,
        vx: st.vx,
        vy: st.vy,
        speed: st.speed,
        alphaDeg: (st.alphaRad * 180) / Math.PI,
        pitchDeg: (st.chordRad * 180) / Math.PI,
        wobble: st.wobble,
        vOpen: st.vOpen,
        gap: st.heightAboveSurfaceM,
        ...(st.balanceDeg !== undefined ? { balanceDeg: st.balanceDeg } : {}),
      });
    }
    if (finish) break;
  }

  const st = sim.getState();
  return {
    hillId: hill.id,
    distanceM: st.distanceM,
    outcome: finish?.outcome ?? 'no-finish',
    crashed: st.crashed,
    timeOfFlightS: takeoffT !== null && landingT !== null ? landingT - takeoffT : null,
    exitSpeedMs: exitSpeed,
    maxSpeedMs: maxSpeed,
    events,
    telemetry,
    state: st,
    flightAvgWindMs: windTicks > 0 ? windSum / windTicks : 0,
  };
}

export function telemetryToCsv(rows: TelemetryRow[]): string {
  const head =
    'tick,time_s,phase,x,y,vx_mps,vy_mps,speed_mps,alpha_deg,pitch_deg,wobble,v_open,gap_m';
  const body = rows
    .map(
      (r) =>
        `${r.tick},${r.timeS.toFixed(3)},${r.phase},${r.x.toFixed(2)},${r.y.toFixed(2)},` +
        `${r.vx.toFixed(2)},${r.vy.toFixed(2)},${r.speed.toFixed(2)},${r.alphaDeg.toFixed(1)},` +
        `${r.pitchDeg.toFixed(1)},${r.wobble.toFixed(3)},${r.vOpen.toFixed(2)},${r.gap.toFixed(2)}`,
    )
    .join('\n');
  return `${head}\n${body}\n`;
}
