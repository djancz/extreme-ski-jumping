import { applyAbilities } from './abilities.ts';
import {
  airDensity,
  assertFinite,
  clamp,
  createNoise1D,
  createRng,
  DEG_TO_RAD,
  fractal,
  GRAVITY,
  hashString,
} from '@esj/shared';
import { buildHill, type BuiltHill } from '@esj/hills';
import { aeroAreas } from './aero.ts';
import { bandCenterDegAt } from './band.ts';
import { classifyLanding, steadyOutcome, unsteadinessDeg } from './landing.ts';
import {
  assistFactors,
  BALANCE_Q_REF,
  BALANCE_V_REF,
  cloneProfile,
  PROFILES,
  type BalanceParams,
  type TuningProfile,
} from './tuning.ts';
import { START_GATE_M } from './start.ts';
import type { LandingOutcome, PlayerCommand, SimConfig, SimEvent, SimState } from './types.ts';

const RAD2DEG = 180 / Math.PI;
const MAX_SUB_DT = 0.004; // s — collision/accuracy substep ceiling (docs/physics.md §4)

/**
 * A takeoff press registers only within this many metres before the table
 * edge; earlier presses are ignored (no leg can launch from mid-inrun).
 * Exported so input layers can tell the player "too early" instead of
 * silently turning the jump into a passive hop (Phase 7 review P5).
 */
export const TAKEOFF_PRESS_WINDOW_M = 12;

interface WindSample {
  x: number; // wind velocity component along track (headwind ⇒ negative vector? see windAt)
  y: number;
  /** Deviation of the along-track wind from the venue's base (m/s, + = headwind). */
  gust: number;
  /** The same wind without its turbulence: what a body can lean into. */
  meanX: number;
  meanY: number;
}

class WindField {
  private readonly space;
  private readonly time;
  private readonly cfg: SimConfig;
  private readonly profile: TuningProfile;
  private readonly gustAmpBase: number;
  private readonly zones: { x0: number; x1: number; along: number; up: number; w: number }[];
  private slot = -1;
  private slotStart = 0;
  private slotPeak = 0;

  constructor(cfg: SimConfig, profile: TuningProfile, gustAmpBase: number, hill: BuiltHill) {
    const { poly } = hill;
    const xAt = (d: number): number =>
      poly.atS(Math.min(poly.marks.tableEdgeS + d, poly.lengthM)).x;
    this.zones = (hill.def.windZones ?? []).map((z) => ({
      x0: xAt(z.fromM),
      x1: xAt(z.toM),
      along: z.alongMs ?? 0,
      up: z.upMs ?? 0,
      w: z.periodS ? (2 * Math.PI) / z.periodS : 0,
    }));
    this.cfg = cfg;
    this.profile = profile;
    this.gustAmpBase = gustAmpBase;
    this.space = createNoise1D(cfg.windSeed);
    this.time = createNoise1D(cfg.windSeed ^ hashString('esj-gust'));
  }

  /** Clock of the wind when the run begins (s). */
  t0 = 0;

  /** Deterministic spatially+temporally varying wind. Positive along → headwind. */
  at(x: number, runS: number): WindSample {
    const t = runS + this.t0;
    const w = this.profile.wind;
    const regime = this.cfg.windOverride
      ? { ...this.cfg.hill.environment.defaultWind, ...this.cfg.windOverride }
      : this.cfg.hill.environment.defaultWind;
    const amp = this.gustAmpBase * regime.gustiness * w.gustScale;
    let gustH =
      fractal(this.space, x * w.spatialFreq + 31.7, 3) * amp +
      this.time.sample(t * w.timeFreq) * amp * 0.6;
    const bal = this.profile.balance;
    if (bal) gustH += this.front(t, bal) * regime.gustiness * w.gustScale;
    let along = regime.baseHeadwindMs + (this.cfg.start?.windMs ?? 0) + gustH;
    const turbUp = gustH * w.verticalFraction * 0.5;
    let up = turbUp;
    let gust = gustH;
    for (const z of this.zones) {
      if (x <= z.x0 || x >= z.x1) continue;
      // Fade over the outer fifths of the zone, on both sides.
      const p = (x - z.x0) / (z.x1 - z.x0);
      const f = Math.min(1, p / 0.2, (1 - p) / 0.2);
      const k = f * f * (3 - 2 * f) * (z.w === 0 ? 1 : Math.sin(z.w * t));
      along += z.along * k;
      up += z.up * k;
      // Zone air pushes the body like a gust: fully when it swings, only a
      // little when it blows steadily (one leans into that) or rises.
      gust += z.along * k * (z.w === 0 ? 0.2 : 1) + 0.25 * z.up * k;
    }
    return { x: -along, y: up, gust, meanX: gustH - along, meanY: up - turbUp };
  }

  /**
   * Gust fronts (ADR-0017): one smooth puff per period at a seeded moment,
   * strength and direction. A pure function of time, so the HUD can look
   * ahead and warn about the very gust that will arrive.
   */
  private front(t: number, b: BalanceParams): number {
    const slot = Math.floor(t / b.frontPeriodS);
    if (slot !== this.slot) {
      const rng = createRng((this.cfg.windSeed ^ Math.imul(slot + 1, 0x9e3779b1)) >>> 0);
      this.slot = slot;
      this.slotStart = rng.next() * Math.max(0, b.frontPeriodS - b.frontLengthS);
      const u = rng.next() * 2 - 1;
      this.slotPeak = Math.sign(u) * (0.35 + 0.65 * Math.abs(u)) * b.frontMs;
    }
    const p = (t - slot * b.frontPeriodS - this.slotStart) / b.frontLengthS;
    if (p <= 0 || p >= 1) return 0;
    return this.slotPeak * Math.sin(Math.PI * p) ** 2;
  }
}

type Phase = 'inrun' | 'flight' | 'outrun' | 'stopped';

/**
 * The core simulation: deterministic fixed-tick state machine.
 * See docs/architecture.md §4 — never import rendering/UI/network here.
 */
export class Simulation {
  private hill: BuiltHill;
  private profile: TuningProfile;
  private wind: WindField;
  private density: number;
  private gravity: number;
  private mass: number;
  private dt: number;
  private assist: ReturnType<typeof assistFactors>;

  tick = 0;
  timeS = 0;
  private phase: Phase = 'inrun';
  private s = 0; // along-track position (inrun/outrun)
  private v = 0; // along-track speed
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private chordRad = 0;
  private alphaRad = 0;
  // Style-band rotation (M16): center rises with along-hill progress.
  private bandCenterDeg = 22;
  private bandStartX = 0;
  private bandFullX = 1;
  private vOpen = 0;
  private wobble = 0;
  // Balance dynamics (ADR-0017): deviation from trim and its rate, deg.
  private balDeg = 0;
  private balRate = 0;
  private trimFromDeg: number | null = null;
  private rotateAge = 0;
  private tumble = 0;
  private charge = 0;
  private crouching = false;
  private pressS: number | null = null;
  private takeoffDone = false;
  private pendingTakeoff = false;
  private crossTimeS = 0;
  private crossV = 1;
  private crossEdgeS = 0;
  private crossEdgeY = 0;
  private edgeFrame: { tx: number; ty: number; nx: number; ny: number } | null = null;
  private telemarkPressT: number | null = null;
  private telemarkArmed = false;
  private prevGapNow = 0;
  private gapClosingTicks = 0;
  private flightAge = 0;
  private crashed = false;
  private distanceM = 0;
  private landed = false;
  private lastOutcome: LandingOutcome = 'landed';
  private lastLandingT = -1;
  private instabilityNotified = false;

  private pendingCommands = new Map<number, PlayerCommand>();
  private active: PlayerCommand = { pitch: 0, vOpen: 0 };
  private events: SimEvent[] = [];

  constructor(cfg: SimConfig) {
    this.hill = buildHill(cfg.hill);
    this.profile = applyAbilities(
      cloneProfile(cfg.profile ?? PROFILES[cfg.profileId ?? 'realistic']),
      cfg.abilities,
    );
    if (cfg.hill.physics) {
      this.profile.gravityScale *= cfg.hill.physics.gravityScale ?? 1;
      this.profile.airDensityScale *= cfg.hill.physics.airDensityScale ?? 1;
    }
    if (cfg.physicsOverrides) {
      this.profile.gravityScale *= cfg.physicsOverrides.gravityScale ?? 1;
      this.profile.airDensityScale *= cfg.physicsOverrides.airDensityScale ?? 1;
    }
    this.assist = assistFactors(cfg.assist ?? 'off');
    const env = cfg.hill.environment;
    this.density = airDensity(env.altitudeM, env.temperatureC) * this.profile.airDensityScale;
    this.gravity = GRAVITY * this.profile.gravityScale;
    this.mass = cfg.massKg ?? 73;
    this.dt = 1 / (cfg.tickRateHz ?? 240);
    this.wind = new WindField(cfg, this.profile, 1.1, this.hill);
    this.waitOnBar(cfg.start?.waitTicks ?? 0);
    const edge = this.hill.tableEdge;
    // Before the first tick the jumper is where the run starts: on the bar of the gate.
    this.s = (cfg.start?.gate ?? 0) * START_GATE_M;
    const bar = this.hill.poly.atS(this.s);
    this.x = bar.x;
    this.y = bar.y;
    this.bandCenterDeg = this.profile.stability.bandStartCenterDeg;
    this.bandStartX = edge.x;
    this.bandFullX = this.hill.poly.atS(this.hill.poly.marks.hsPointS).x;
  }

  pushCommand(tick: number, cmd: PlayerCommand): void {
    this.pendingCommands.set(tick, { ...this.pendingCommands.get(tick), ...cmd });
  }

  step(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.stepOne();
  }

  getState(): SimState {
    const speed = this.phase === 'flight' ? Math.hypot(this.vx, this.vy) : this.v;
    let trackS = this.s;
    let gap = 0;
    if (this.phase === 'flight') {
      const xMax = this.hill.poly.xs[this.hill.poly.pointCount - 1]!;
      const p = this.hill.poly.atX(clamp(this.x, 0, xMax));
      trackS = p.s;
      gap = Math.max(0, this.y - p.y);
    }
    return {
      tick: this.tick,
      timeS: this.timeS,
      phase: this.phase,
      x: this.x,
      y: this.y,
      speed,
      vx: this.vx,
      vy: this.vy,
      alphaRad: this.alphaRad,
      styleBandDeg: this.bandCenterDeg,
      chordRad: this.chordRad,
      vOpen: this.vOpen,
      wobble: this.wobble,
      charge: this.charge,
      trackS,
      takeoffPending: this.pendingTakeoff,
      heightAboveSurfaceM: gap,
      telemarkStance:
        this.telemarkPressT !== null &&
        this.timeS - this.telemarkPressT <= this.profile.landing.telemarkWindowS,
      crashed: this.crashed,
      distanceM: this.distanceM,
      ...(this.profile.balance
        ? { balanceDeg: this.balDeg, balanceRateDegS: this.balRate, tumble: this.tumble }
        : {}),
    };
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /**
   * Time spent on the bar: the wind lives on while the run has not begun. Only
   * before the first tick; what was waited belongs into the config of the run.
   */
  waitOnBar(ticks: number): void {
    if (this.tick === 0) this.wind.t0 = ticks * this.dt;
  }

  /** Mean headwind along the flight right now, from the table to `toX`, sampled at
   *  even distances; what the anemometers of a hill show the jury. */
  sampleHillWind(toX: number, points: number): number[] {
    const from = this.hill.tableEdge.x;
    return Array.from({ length: points }, (_, i) => {
      const w = this.wind.at(from + ((toX - from) * (i + 1)) / points, this.timeS);
      return -w.x;
    });
  }

  /**
   * Deterministic read-only wind sample at the jumper's current position/time
   * (HUD + debug overlay). Does not advance or perturb the simulation.
   */
  sampleWind(): { alongMs: number; verticalMs: number } {
    const w = this.wind.at(this.x, this.timeS);
    return { alongMs: -w.x, verticalMs: w.y };
  }

  /**
   * The wind the jumper is about to meet `aheadS` seconds from now on the
   * current course — the field is a pure function of place and time. Feeds the
   * gust warning; never perturbs the simulation.
   */
  sampleGustAhead(aheadS: number): number {
    const w = this.wind.at(this.x + this.vx * aheadS, this.timeS + aheadS);
    return w.gust;
  }

  private stepOne(): void {
    const cmd = this.pendingCommands.get(this.tick);
    if (cmd) {
      this.active = { ...this.active, ...cmd };
      this.pendingCommands.delete(this.tick);
    }
    switch (this.phase) {
      case 'inrun':
        this.stepInrun();
        break;
      case 'flight':
        this.stepFlight();
        break;
      case 'outrun':
        this.stepOutrun();
        break;
      case 'stopped':
        break;
    }
    // Momentary signals (edge-triggered actions) are consumed by one tick —
    // they must not latch in `active` and re-fire or block a retry press.
    if (this.active.telemark === true || this.active.takeoff === true) {
      this.active = { ...this.active, telemark: false, takeoff: false };
    }
    this.tick++;
    this.timeS += this.dt;
    assertFinite(this.x, 'x');
    assertFinite(this.y, 'y');
    assertFinite(this.vx, 'vx');
    assertFinite(this.vy, 'vy');
  }

  // ── Inrun ────────────────────────────────────────────────────────────────

  private stepInrun(): void {
    const inrun = this.profile.inrun;
    const marks = this.hill.poly.marks;
    if (this.active.crouch && this.s > 4) {
      this.charge = Math.min(1, this.charge + this.dt / inrun.chargeTimeS);
      this.crouching = true;
    } else if (this.active.crouch === false) {
      this.crouching = false;
    }
    if (
      this.active.takeoff &&
      this.pressS === null &&
      this.s > marks.tableEdgeS - TAKEOFF_PRESS_WINDOW_M
    ) {
      this.pressS = this.s;
    }

    const surf = this.hill.poly.atS(this.s);
    const speed = Math.max(this.v, 0.01);
    const normalAcc = this.gravity * Math.cos(surf.angleRad) + speed * speed * surf.curvature;
    // Hill data is the source of truth for inrun friction (per-hill seed value).
    const mu = this.hill.def.geometry.inrunFrictionMu * (this.crouching ? inrun.crouchMuMult : 1);
    const dragArea = this.crouching ? inrun.dragAreaCrouch : inrun.dragAreaStanding;
    const q = 0.5 * this.density * speed * speed;
    const acc =
      -this.gravity * Math.sin(surf.angleRad) -
      Math.max(0, mu * normalAcc) -
      (q * dragArea) / this.mass;
    this.v = Math.max(0, this.v + acc * this.dt);
    this.s += this.v * this.dt;

    if (this.s >= marks.tableEdgeS) {
      this.crossTable(marks.tableEdgeS);
    } else {
      const p = this.hill.poly.atS(this.s);
      this.x = p.x;
      this.y = p.y;
    }
  }

  /**
   * Leaving the table edge. A press that arrived on-track resolves the impulse
   * here — identical to the pre-hold-off model. With no press yet the jumper
   * flies ballistic through a short hold-off window in which the legs can
   * still push: late releases are graded like early ones instead of collapsing
   * into the passive hop (playtest 2026-12-07 — every release even 10 ms after
   * the edge silently became a −20 m hop, an invisible cliff).
   */
  private crossTable(edgeS: number): void {
    if (this.takeoffDone) return;
    const surf = this.hill.poly.atS(edgeS);
    this.edgeFrame = {
      tx: Math.cos(surf.angleRad),
      ty: Math.sin(surf.angleRad),
      nx: surf.nx,
      ny: surf.ny,
    };
    this.vx = this.edgeFrame.tx * this.v;
    this.vy = this.edgeFrame.ty * this.v;
    this.x = surf.x;
    this.y = surf.y;
    this.chordRad = surf.angleRad + 2 * DEG_TO_RAD; // slight nose-up attitude at the edge
    this.phase = 'flight';
    this.flightAge = 0;
    this.crossTimeS = this.timeS;
    this.crossV = Math.max(this.v, 1);
    this.crossEdgeS = edgeS;
    this.crossEdgeY = surf.y;
    if (this.pressS !== null) {
      this.resolveTakeoff('on-track');
    } else {
      this.pendingTakeoff = true;
    }
  }

  /**
   * Apply the takeoff impulse once its timing is known: on-track press
   * (graded by press position, the original model), late press (graded by
   * time past the edge), or none at all (passive hop). Late/passive pushes
   * come off the table-tip/knoll surface the skis are still touching.
   */
  private resolveTakeoff(kind: 'on-track' | 'late' | 'passive'): void {
    if (this.takeoffDone || !this.edgeFrame) return;
    this.takeoffDone = true;
    this.pendingTakeoff = false;
    const tk = this.profile.takeoff;
    let { tx, ty, nx, ny } = this.edgeFrame;
    if (kind !== 'on-track') {
      const surf = this.hill.poly.atS(clamp(this.s, 0, this.hill.poly.marks.endS));
      tx = Math.cos(surf.angleRad);
      ty = Math.sin(surf.angleRad);
      nx = surf.nx;
      ny = surf.ny;
    }
    let timingErrorS: number;
    let scale: number;
    if (kind === 'passive') {
      timingErrorS = tk.timingTauS * 1.5; // no press: passive hop
      scale = tk.passiveScale * (0.35 + 0.65 * this.charge);
    } else {
      timingErrorS =
        kind === 'late'
          ? this.timeS - this.crossTimeS + tk.idealLeadM / this.crossV
          : ((this.pressS ?? this.crossEdgeS) - (this.crossEdgeS - tk.idealLeadM)) / this.crossV;
      const quality = Math.max(tk.minQuality, Math.exp(-((timingErrorS / tk.timingTauS) ** 2)));
      scale = quality * (0.35 + 0.65 * this.charge);
    }
    const quality = clamp(scale, 0, 1);
    const impulse = tk.impulseMs * scale;
    this.vx += (tx * (1 - tk.normalBlend) + nx * tk.normalBlend) * impulse;
    this.vy += (ty * (1 - tk.normalBlend) + ny * tk.normalBlend) * impulse;
    const bal = this.profile.balance;
    if (bal && kind !== 'passive') {
      // A mistimed push leaves rotation in the body: early over the tips, late
      // onto the back. Without a push there is nothing to turn the jumper.
      this.balRate = clamp(timingErrorS, -0.25, 0.25) * bal.takeoffSpinPerS;
    }
    this.wobble = clamp(
      Math.abs(timingErrorS) * 2.2 + (kind === 'passive' ? 0.4 : 0) + 0.02,
      0,
      0.9,
    );
    this.events.push({
      kind: 'takeoff',
      tick: this.tick,
      timeS: this.timeS,
      timingErrorS,
      quality,
      impulseMs: impulse,
    });
  }

  // ── Flight ───────────────────────────────────────────────────────────────

  /** Push-off stays possible this long after the edge — legs keep working. */
  private static readonly LATE_TAKEOFF_WINDOW_S = 0.2;
  /** ...and only while the surface has not dropped further than this below
   * the edge (deep in the knoll no leg can launch a flight — honest hop). */
  private static readonly LATE_TAKEOFF_DROP_TOL_M = 0.3;

  private stepFlight(): void {
    if (this.pendingTakeoff) {
      if (this.active.takeoff === true) this.resolveTakeoff('late');
      else if (this.flightAge >= Simulation.LATE_TAKEOFF_WINDOW_S) this.resolveTakeoff('passive');
    }
    const speed = Math.hypot(this.vx, this.vy);
    // Substeps: ≤ 0.2 m of travel each (collision resolution) and ≤ 4 ms (accuracy).
    const substeps = Math.max(
      2,
      Math.ceil((speed * this.dt) / 0.2),
      Math.ceil(this.dt / MAX_SUB_DT),
    );
    const h = this.dt / substeps;
    for (let i = 0; i < substeps; i++) {
      if (this.pendingTakeoff) {
        this.pendingSubstep(h);
      } else {
        this.flightSubstep(h);
      }
      if (this.phase !== 'flight') break; // landed mid-substep
    }
    this.flightAge += this.dt;
  }

  /**
   * Hold-off flight: the skis stay on the table-tip/knoll surface (a ballistic
   * parabola sinks under the convex tip within ~40 ms — legs push *from* it),
   * sliding on-surface until the push resolves or the window closes.
   */
  private pendingSubstep(h: number): void {
    const endS = this.hill.poly.marks.endS;
    this.s = Math.min(this.s + this.v * h, endS);
    const surf = this.hill.poly.atS(this.s);
    this.x = surf.x;
    this.y = surf.y;
    const tx = Math.cos(surf.angleRad);
    const ty = Math.sin(surf.angleRad);
    this.vx = tx * this.v;
    this.vy = ty * this.v;
    this.chordRad = surf.angleRad + 2 * DEG_TO_RAD;
    // The knoll has dropped out from under the skis — no push can launch a
    // flight from here; resolve the honest hop now (a press arriving later is
    // physically too late and is ignored, exactly like reality after takeoff).
    if (this.crossEdgeY - surf.y > Simulation.LATE_TAKEOFF_DROP_TOL_M) {
      this.resolveTakeoff('passive');
    }
  }

  /**
   * Attitude with inertia (ADR-0017). Returns the chord angle for this
   * substep; the deviation from trim is an unstable equilibrium the player
   * holds with `pitch` (a weight shift, not a rotation rate).
   */
  private balanceSubstep(
    h: number,
    b: BalanceParams,
    airAngle: number,
    va: number,
    gust: number,
  ): void {
    if (this.tumble !== 0) {
      this.balDeg += this.balRate * h;
      this.chordRad += this.balRate * DEG_TO_RAD * h;
      return;
    }
    if (this.trimFromDeg === null)
      this.trimFromDeg = clamp((this.chordRad - airAngle) * RAD2DEG, -5, this.bandCenterDeg);
    const help = this.assist.balanceHelp;
    const qk = (0.5 * this.density * va * va) / BALANCE_Q_REF;
    // Settled near the trim, unstable outside: −e at the centre, 0 at the edge
    // of the settled zone, +e far out. Help mixes in a body that always
    // rights itself (full help = beginner).
    const r2 = (this.balDeg / b.settledDeg) ** 2;
    const own = (this.balDeg * (r2 - 1)) / (r2 + 1);
    const feed = b.instabilityPerS ** 2 * qk * (own * (1 - help) - this.balDeg * help);
    const damping = b.dampingPerS + 2.5 * help;
    const push = clamp(this.active.pitch ?? 0, -1, 1) * b.authorityDegS2;
    // A gust turns the airflow by Δv/v, so its torque grows with v, not v².
    const gk = va > 1 ? (qk * BALANCE_V_REF) / va : 0;
    const torque = b.gustTorqueDegS2 * gk * gust * this.assist.gustScale;
    this.balRate += (feed - damping * this.balRate + push + torque) * h;
    this.balDeg += this.balRate * h;
    this.rotateAge += h;
    const r = clamp(this.rotateAge / b.riseS, 0, 1);
    const rise = r * r * (3 - 2 * r);
    const trimDeg = this.trimFromDeg + (this.bandCenterDeg - this.trimFromDeg) * rise;
    this.chordRad = airAngle + (trimDeg + this.balDeg) * DEG_TO_RAD;

    // Wobble shows (and costs) how far the body is from settled.
    const limit = this.balDeg < 0 ? b.forwardLimitDeg : b.backLimitDeg;
    const strain = clamp((Math.abs(this.balDeg) - 2) / (limit - 2), 0, 1);
    this.wobble += (strain - this.wobble) * Math.min(1, 6 * h);

    if (Math.abs(this.balDeg) >= limit) {
      this.tumble = this.balDeg < 0 ? -1 : 1;
      // The airflow takes over: keep turning the way the body was going.
      this.balRate = this.tumble * Math.max(170, Math.abs(this.balRate) * 1.5);
      this.wobble = 1;
      this.events.push({
        kind: 'tumble',
        tick: this.tick,
        timeS: this.timeS,
        direction: this.tumble,
        gapM: Math.max(0, this.y - this.hill.poly.atX(this.x).y),
      });
    }
  }

  private flightSubstep(h: number): void {
    const st = this.profile.stability;
    const bal = this.profile.balance;
    const wind = this.wind.at(this.x, this.timeS);
    const vax = this.vx - wind.x;
    const vay = this.vy - wind.y;
    const va = Math.hypot(vax, vay);
    const airAngle = Math.atan2(vay, vax);
    if (bal) {
      // A body turns into the wind, not into every flutter of it: the trim
      // follows the steady air, turbulence only changes the angle of attack.
      const steady = Math.atan2(this.vy - wind.meanY, this.vx - wind.meanX);
      this.balanceSubstep(h, bal, steady, va, wind.gust);
    }
    // Angle of attack = body line above the relative wind (nose-up positive).
    this.alphaRad = clamp(this.chordRad - airAngle, -15 * DEG_TO_RAD, 55 * DEG_TO_RAD);
    const alphaDeg = this.alphaRad * RAD2DEG;

    // Stability dynamics (simplified short/long oscillation coupling).
    // Risk is asymmetric: α above the style band (ski too vertical → stall-side)
    // destabilises strongly; below the band (collapsed/flat) is milder.
    // The band itself rotates upward with along-hill progress (M16): flying
    // the line means continuously raising the ski line, not setting α once.
    this.bandCenterDeg = bandCenterDegAt(
      st,
      this.x,
      this.bandStartX,
      this.bandFullX,
      this.hill.def.glide,
    );
    const bandMax = this.bandCenterDeg + st.comfortHalfWidthDeg;
    const bandMin = this.bandCenterDeg - st.comfortHalfWidthDeg;
    const excessHigh = Math.max(0, alphaDeg - bandMax) / 10;
    const excessLow = Math.max(0, bandMin - alphaDeg) / 10;
    if (!bal) {
      let dw = st.growthPerS * (excessHigh + 0.35 * excessLow) - st.decayPerS * this.wobble;
      if (excessHigh === 0 && excessLow === 0)
        dw -= (st.dampActivePerS + this.assist.dampingBonusPerS) * this.wobble;
      if (alphaDeg > st.stallAlphaDeg) dw += 0.8;
      if (this.flightAge < 0.25 && this.vOpen > 0.6) dw += (this.vOpen - 0.6) * 0.8;
      this.wobble = clamp(this.wobble + dw * h, 0, 1.2);
    }
    if (!this.instabilityNotified && this.wobble > 0.7) {
      this.instabilityNotified = true;
      this.events.push({
        kind: 'instability',
        tick: this.tick,
        timeS: this.timeS,
        severity: this.wobble,
      });
    }

    // V-style rate control and pitch (chord angle) rate control.
    const vCmd = clamp(this.active.vOpen ?? 0, 0, 1);
    this.vOpen = clamp(this.vOpen + clamp(vCmd - this.vOpen, -1.5 * h, 1.5 * h), 0, 1);
    const pitchCmd = clamp(this.active.pitch ?? 0, -1, 1);
    // +pitch raises the ski line against the airflow (increases α). Rate
    // authority is profile tuning (stability.pitchRateDegS): fast enough to
    // set style within ~1 s, slow enough that binary-key overshoot stays
    // inside the style corridor (M16). Real landings fly tips above
    // horizontal, hence the wide top clamp.
    if (!bal) {
      this.chordRad = clamp(
        this.chordRad + pitchCmd * st.pitchRateDegS * DEG_TO_RAD * h,
        -45 * DEG_TO_RAD,
        12 * DEG_TO_RAD,
      );
    }

    const areas = aeroAreas(this.profile.aero, this.alphaRad, this.vOpen, this.wobble, {
      liftLoss: st.liftLoss,
      dragGain: st.dragGain,
      liftScale: this.profile.liftScale,
      dragScale: this.profile.dragScale,
    });
    const q = 0.5 * this.density * va * va;
    // Ground effect boosts lift as the gap to the surface closes (final flare).
    const gapNow = Math.max(0, this.y - this.hill.poly.atX(this.x).y);
    // Telemark arming: a press only counts after the gap has been closing
    // since knoll clearance — nothing can be "telemarked" during takeoff.
    this.gapClosingTicks = gapNow < this.prevGapNow - 1e-9 ? this.gapClosingTicks + 1 : 0;
    this.prevGapNow = gapNow;
    if (this.gapClosingTicks > 72) this.telemarkArmed = true;
    const groundMult =
      1 +
      this.profile.aero.groundEffectGain *
        Math.exp(-gapNow / this.profile.aero.groundEffectScaleHeightM);
    let lift = q * areas.liftArea * groundMult * (1 - st.bandLiftLoss * excessLow);
    let drag = q * areas.dragArea * (1 + st.bandDragGain * excessHigh);
    if (this.tumble !== 0) {
      // A tumbling body flies like a dummy: next to no lift, a lot of drag.
      lift = q * 0.06;
      drag = q * 0.85;
    }
    // Lift ⟂ relative wind, rotated "up"; drag opposes relative wind.
    const lx = -vay / va;
    const ly = vax / va;
    const fx = lift * lx - drag * (vax / va);
    const fy = lift * ly - drag * (vay / va) - this.gravity * this.mass;
    this.vx += (fx / this.mass) * h;
    this.vy += (fy / this.mass) * h;
    this.x += this.vx * h;
    this.y += this.vy * h;

    // Telemark press capture: armed-only (no pressing during knoll rise) and
    // latest-press-wins, so a mistimed press can be recovered by pressing again.
    if (this.active.telemark === true && this.telemarkArmed) {
      this.telemarkPressT = this.timeS;
    }

    // Swept landing detection: sign change of height above surface within substep.
    const xMax = this.hill.poly.xs[this.hill.poly.pointCount - 1]!;
    if (this.x >= xMax) {
      this.landing(true);
      return;
    }
    const surf = this.hill.poly.atX(this.x);
    if (this.y <= surf.y) {
      this.landing(false);
    }
  }

  private landing(flewOffEnd = false): void {
    if (this.phase !== 'flight') return;
    const surf = this.hill.poly.atX(
      clamp(this.x, this.hill.poly.xs[0]!, this.hill.poly.xs[this.hill.poly.pointCount - 1]!),
    );
    const l = this.profile.landing;
    const tx = Math.cos(surf.angleRad);
    const ty = Math.sin(surf.angleRad);
    const vn = Math.max(0, -(this.vx * surf.nx + this.vy * surf.ny)); // normal impact speed
    const vt = this.vx * tx + this.vy * ty;
    const mismatch = Math.abs(Math.atan2(this.vy, this.vx) - surf.angleRad);

    const pressDelta = this.telemarkPressT === null ? Infinity : this.timeS - this.telemarkPressT;
    const teleOk = pressDelta >= -0.05 && pressDelta <= l.telemarkWindowS;
    const teleQuality = teleOk ? 1 - Math.abs(pressDelta - 0.15) / l.telemarkWindowS : 0;

    this.distanceM = Math.max(0, surf.s - this.hill.poly.marks.tableEdgeS);
    let outcome = classifyLanding(
      vn,
      mismatch,
      teleOk,
      l,
      flewOffEnd,
      this.distanceM > this.hill.def.hsM,
      Math.hypot(this.vx, this.vy),
    );
    const bal = this.profile.balance;
    let settled = 1;
    if (bal) {
      const unsteady = unsteadinessDeg(this.balDeg, this.balRate, bal);
      settled = clamp(1 - (0.6 * unsteady) / bal.steadyDeg, 0.4, 1);
      outcome =
        this.tumble !== 0 && outcome !== 'crash' ? 'fall' : steadyOutcome(outcome, unsteady, bal);
    }

    const clean = outcome === 'telemark' || outcome === 'landed' || outcome === 'jump-out';
    this.crashed = !clean;
    this.phase = 'outrun';
    this.s = surf.s;
    this.x = surf.x;
    this.y = surf.y;
    this.v = Math.max(0.5, vt - (clean ? 0 : vn * 0.25));
    this.landed = true;
    this.lastOutcome = outcome;
    this.lastLandingT = this.timeS;
    this.events.push({
      kind: 'landing',
      tick: this.tick,
      timeS: this.timeS,
      distanceM: this.distanceM,
      normalImpactMs: vn,
      tangentialMs: vt,
      angleMismatchRad: mismatch,
      telemarkQuality: clamp(teleQuality, 0, 1) * settled,
      outcome,
      contactS: surf.s,
    });
  }

  // ── Outrun ───────────────────────────────────────────────────────────────

  private stepOutrun(): void {
    const l = this.profile.landing;
    const surf = this.hill.poly.atS(this.s);
    const speed = Math.max(this.v, 0.01);
    const mu = this.crashed
      ? l.crashMu
      : this.s > this.hill.poly.marks.outrunFlatS + 30
        ? l.brakeMu
        : l.slideMu;
    const dragArea = this.crashed ? l.crashDragArea : 0.35;
    const q = 0.5 * this.density * speed * speed;
    const acc =
      -this.gravity * Math.sin(surf.angleRad) -
      mu * (this.gravity * Math.cos(surf.angleRad) + speed * speed * surf.curvature) -
      (q * dragArea) / this.mass;
    this.v = Math.max(0, this.v + acc * this.dt);
    this.s += this.v * this.dt;
    const p = this.hill.poly.atS(Math.min(this.s, this.hill.poly.lengthM - 0.01));
    this.x = p.x;
    this.y = p.y;
    if (this.v < l.stopSpeedMs || this.s >= this.hill.poly.lengthM - 0.05) {
      this.phase = 'stopped';
      this.events.push({
        kind: 'finish',
        tick: this.tick,
        timeS: this.timeS,
        distanceM: this.distanceM,
        outcome: this.lastOutcome,
      });
    }
  }
}

export function createSimulation(cfg: SimConfig): Simulation {
  return new Simulation(cfg);
}
