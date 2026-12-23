/**
 * Tuning profiles (ADR-0007): coefficient tables and behavior parameters per mode.
 * All numbers [seed] per docs/physics.md §2 unless noted, calibrated by the
 * Milestone-3 headless sweeps (`pnpm --filter @esj/headless ...` CLI).
 */

export interface AeroTable {
  /** Ascending angles of attack (deg). */
  alphaDeg: number[];
  /** Lift areas S_L (m²) at closed skis. */
  liftArea: number[];
  /** Drag areas S_D (m²) at closed skis. */
  dragArea: number[];
  /** Multipliers at full V-open configuration. */
  vOpenLiftMult: number;
  vOpenDragMult: number;
  /**
   * Ground effect ([~] Seo et al. via Funato 2026 review: maintaining the V
   * close to the hill increases lift): extra lift fraction near the surface,
   * decaying exponentially with the gap.
   */
  groundEffectGain: number;
  groundEffectScaleHeightM: number;
}

export interface StabilityParams {
  /** Comfort band center / half-width for α (deg). `comfortCenterDeg` is the
   * band center once the style has rotated up to its landing attitude. */
  comfortCenterDeg: number;
  comfortHalfWidthDeg: number;
  /**
   * Band center at the takeoff table (deg). Real jumpers start the flight
   * style flatter and rotate the ski line up through the flight (takeoff
   * α ≈ 20–25° rising toward the measured landing α ≈ 40° [~], Funato &
   * Sakurai 2026 review). The band center rises linearly with along-hill
   * progress from the table edge to the hill-size point and holds there, so
   * holding one fixed attitude falls behind it — flying the line means
   * rotating up with the band, on every hill size. Equal to
   * `comfortCenterDeg` for a static (forgiving) band.
   */
  bandStartCenterDeg: number;
  /**
   * Style-corridor efficiency (M16): outside the band the posture stops being
   * aerodynamically productive — too vertical the skis stand up in the wind
   * (extra drag per 10° above the band), too flat the style leaks lift (lift
   * loss per 10° below). Inside the corridor no penalty applies, so the
   * corridor itself is the efficient line and riding the rising band beats
   * both freezing one attitude and grinding against the stall edge.
   * [~→cal M16]; 0/0 keeps the old wobble-only behaviour (arcade).
   */
  bandDragGain: number;
  bandLiftLoss: number;
  /**
   * Ski-line (pitch) rate authority, deg/s. 60 [seed→M3] gave light-switch
   * controls whose binary-key overshoot (rate × reaction delay) is wider than
   * the corridor itself; 45 [→cal M16] keeps style-setting fast (α reaches
   * target ≈ 0.8 s) while making the corridor steerable with keyboard taps.
   */
  pitchRateDegS: number;
  /** Wobble growth per second per unit of α excess outside comfort. */
  growthPerS: number;
  /** Natural wobble decay per second. */
  decayPerS: number;
  /** Extra decay when the player holds α inside comfort (active damping). */
  dampActivePerS: number;
  /** Aero penalties at full wobble: lift ×(1−liftLoss), drag ×(1+dragGain). */
  liftLoss: number;
  dragGain: number;
  /** α (deg) beyond which lift collapses and wobble spikes (tip catch/stall). */
  stallAlphaDeg: number;
}

/**
 * Balance dynamics (ADR-0017, Phase 8). Without this block a profile flies the
 * older kinematic attitude: `pitch` sets a rotation RATE and the style damps
 * itself. With it the body has inertia and the flight position is an unstable
 * equilibrium, as it is for a real jumper:
 *
 *   e″ = λ²(q/q₀)·e − c·e′ + A·pitch + G(q/q₀)·gust
 *
 * where e is the deviation from the trimmed attitude (deg, + = leaning back).
 * The trim itself rotates up from the table into the style band and follows
 * the airflow; the player's job is to keep e near zero.
 */
export interface BalanceParams {
  /** λ: how fast a deviation feeds itself at the reference airspeed (1/s). */
  instabilityPerS: number;
  /** c: rotational damping (1/s). */
  dampingPerS: number;
  /** Settled zone: up to this deviation a balanced body holds itself, beyond
   *  it the air takes over and the deviation grows (deg). */
  settledDeg: number;
  /** A: angular acceleration of a full weight shift (deg/s²). */
  authorityDegS2: number;
  /** G: angular acceleration per m/s of gust (deg/s²); headwind gusts lift the tips. */
  gustTorqueDegS2: number;
  /** Time to rotate from the table into the trimmed flight position (s). */
  riseS: number;
  /** Rotation a mistimed push leaves in the body: deg/s per second of timing
   *  error. Early pushes throw the jumper forward, late ones back. */
  takeoffSpinPerS: number;
  /** Deviation beyond which balance is lost, over the tips / over the back (deg). */
  forwardLimitDeg: number;
  backLimitDeg: number;
  /** Landing steadiness: deviation that still allows a telemark, and the
   *  deviation at which the landing goes down (deg). */
  steadyDeg: number;
  unsteadyFallDeg: number;
  /** Rotation rate counted as that many degrees of unsteadiness per deg/s. */
  rateWeightS: number;
  /** Gust fronts: peak (m/s at gustiness 1), spacing and length (s). */
  frontMs: number;
  frontPeriodS: number;
  frontLengthS: number;
}

/** Airspeed λ and G are quoted at (m/s), and its dynamic pressure in
 *  1.25 kg/m³ air (Pa). */
export const BALANCE_V_REF = 26;
export const BALANCE_Q_REF = 0.5 * 1.25 * BALANCE_V_REF * BALANCE_V_REF;

export interface TakeoffParams {
  /** Ideal press point before the table edge (m). */
  idealLeadM: number;
  /** Gaussian timing tolerance (s). */
  timingTauS: number;
  /**
   * Impulse scale floor for any pressed takeoff, however mistimed (docs/physics.md
   * §"timing error scales 1.0 → 0.4"). Without it the Gaussian tail turned an
   * early release into a 0 m hop-down — a cliff, not a skill gradient.
   */
  minQuality: number;
  /** Max impulse Δv at perfect timing and full charge (m/s). */
  impulseMs: number;
  /** Impulse scale without any press (passive hop). */
  passiveScale: number;
  /** Table-normal fraction of the impulse vector (rest is along-track). */
  normalBlend: number;
}

export interface LandingParams {
  /** Normal impact thresholds (m/s) driving the outcome matrix. Jump-out is
   * positional (distance > HS), never load-based — see landing.ts. */
  fallNormalMs: number;
  telemarkMaxNormalMs: number;
  /** Angle-mismatch threshold (deg) for clean outcomes. */
  maxMismatchDeg: number;
  /** Telemark press must land within this window around contact (s). */
  telemarkWindowS: number;
  /** On-surface friction while sliding out / crashing. */
  slideMu: number;
  brakeMu: number;
  crashMu: number;
  crashDragArea: number;
  stopSpeedMs: number;
}

export interface InrunParams {
  /** Drag areas standing vs crouched (m²). */
  dragAreaStanding: number;
  dragAreaCrouch: number;
  /** Friction multiplier while crouched (multiplied onto the hill's μ). */
  crouchMuMult: number;
  /** Seconds of crouch needed for a full takeoff charge. */
  chargeTimeS: number;
}

export interface WindParams {
  /** Multiplier on the hill's gustiness regime. */
  gustScale: number;
  /** Spatial frequency of the gust field (cycles/m). */
  spatialFreq: number;
  /** Temporal drift of the gust field (cycles/s). */
  timeFreq: number;
  /** Vertical gust amplitude as a fraction of horizontal gusts. */
  verticalFraction: number;
}

export interface TuningProfile {
  id: string;
  aero: AeroTable;
  /** Global aero scales (calibration/sandbox knobs; 1.0 = table as-is). */
  liftScale: number;
  dragScale: number;
  stability: StabilityParams;
  takeoff: TakeoffParams;
  landing: LandingParams;
  inrun: InrunParams;
  wind: WindParams;
  /** Balance dynamics; absent = the kinematic attitude of the older profiles. */
  balance?: BalanceParams;
  /** Global scale switches (extreme/sandbox); 1.0 = honest physics. */
  gravityScale: number;
  airDensityScale: number;
}

const ALPHA = [5, 10, 15, 20, 25, 30, 35, 40, 45];

export const REALISTIC: TuningProfile = {
  id: 'realistic',
  liftScale: 0.96, // [cal→M3] Milestone-3 calibration sweep (see docs/physics.md §7)
  dragScale: 1.1, // [cal→M16] recalibrated with the style corridor (ADR-0011):
  // the corridor removes the old wobble tax from an in-band anchor flight, so
  // baseline drag was retuned to hold every calibration anchor (physics.md §7).
  aero: {
    alphaDeg: ALPHA,
    // [seed→cal] Total lift/drag AREAS for the V-style, fitted to measured
    // force magnitudes for a 134 m jump (Virmavirta 2017, and Gardan et al.,
    // both cited in Funato & Sakurai 2026, CC BY): L ≈ D ≈ 80 N at takeoff,
    // L ≈ 430 N / D ≈ 360 N at landing (α ≈ 40°), effective trajectory
    // L/D ≈ 0.7 → 1.2, tangential speed rising 26→32 m/s over the flight.
    liftArea: [0.25, 0.36, 0.44, 0.53, 0.61, 0.68, 0.75, 0.8, 0.82],
    dragArea: [0.23, 0.29, 0.35, 0.43, 0.5, 0.57, 0.64, 0.8, 0.88],
    vOpenLiftMult: 1.15,
    vOpenDragMult: 0.85,
    groundEffectGain: 0.6, // [seed→cal] enables the final flare at normal-hill speeds
    groundEffectScaleHeightM: 3.2,
  },
  stability: {
    comfortCenterDeg: 36, // [~] measured landing α ≈ 40°; style operates high
    comfortHalfWidthDeg: 7,
    bandStartCenterDeg: 26, // [~→cal M16] flatter early style, rotates up
    bandDragGain: 0.8, // [~→cal M16] standing skis past the top of the corridor
    bandLiftLoss: 0.4, // [~→cal M16] collapsed style under its bottom
    pitchRateDegS: 45, // [~→cal M16] binary keys must fit inside the corridor
    growthPerS: 0.9,
    decayPerS: 0.35,
    dampActivePerS: 1.1,
    liftLoss: 0.25,
    dragGain: 0.5,
    stallAlphaDeg: 46,
  },
  takeoff: {
    idealLeadM: 2.4,
    // τ widened 0.085 → 0.15 s [playtest-calibrated 2026-12-07]: with the old
    // τ the 90 %-quality window was ±25 ms (±0.7 m at 26 m/s) — a precision no
    // keyboard player can perceive, while ±100 ms already cost −20 m. The
    // realism balance is readable-but-honest (±50 ms ≈ 90 %, ±100 ms ≈
    // 64 %, floor below that). The Gaussian shape, impulse and every ideal-
    // timing calibration anchor are unchanged; docs/physics.md ±100 ms
    // sensitivity band (5–20 %) still holds (measured ≈ 10 %).
    timingTauS: 0.15,
    minQuality: 0.4,
    impulseMs: 3.1,
    passiveScale: 0.35,
    normalBlend: 0.8,
  },
  landing: {
    // [seed] Calibrated to measured landings: impact force 1.5–3× body weight
    // absorbed by the telemark (Virmavirta/Komi via Funato 2026 review) at
    // ≈ 5–7 m/s normal velocity; clean telemarks below ~4.5 m/s.
    fallNormalMs: 8.5,
    telemarkMaxNormalMs: 6.0,
    maxMismatchDeg: 12,
    telemarkWindowS: 0.45,
    slideMu: 0.02,
    brakeMu: 0.12,
    crashMu: 0.35,
    crashDragArea: 1.2,
    stopSpeedMs: 0.4,
  },
  inrun: {
    dragAreaStanding: 0.3,
    dragAreaCrouch: 0.16,
    crouchMuMult: 0.85,
    chargeTimeS: 0.9,
  },
  wind: { gustScale: 1, spatialFreq: 0.013, timeFreq: 0.31, verticalFraction: 0.25 },
  gravityScale: 1,
  airDensityScale: 1,
};

/** Arcade: forgiving aero, wider timing, tamer gusts — same code paths (ADR-0007). */
export const ARCADE: TuningProfile = {
  ...REALISTIC,
  id: 'arcade',
  liftScale: REALISTIC.liftScale * 1.08,
  dragScale: REALISTIC.dragScale * 0.9,
  stability: {
    ...REALISTIC.stability,
    bandStartCenterDeg: REALISTIC.stability.comfortCenterDeg, // static band: fly-and-hang stays viable
    bandDragGain: 0, // forgiving profile: wobble-only, no corridor-efficiency bite
    bandLiftLoss: 0,
    pitchRateDegS: 60, // forgiving profile keeps the original authority
    growthPerS: 0.5,
    dampActivePerS: 1.6,
  },
  takeoff: { ...REALISTIC.takeoff, timingTauS: 0.2, impulseMs: 3.6 },
  landing: { ...REALISTIC.landing, fallNormalMs: 10 },
  wind: { ...REALISTIC.wind, gustScale: 0.5 },
};

/**
 * Extreme mode (ADR-0007): honest baseline — identical numbers to `realistic`.
 * Its identity is _permission + honesty_: extreme hills and explicit config
 * switches (gravityScale, airDensityScale) are allowed, and every deviation
 * must surface through `tuningLabels` in UI/telemetry output and be excluded
 * from competitive records. No hidden physics changes.
 */
export const EXTREME: TuningProfile = {
  ...REALISTIC,
  id: 'extreme',
};

/**
 * Sport (Phase 8, ADR-0017) — the default game: between realistic and arcade,
 * plus balance. Realistic aerodynamics with a slightly stronger push and a
 * longer final float, a livelier wind, and a landing that asks for timing AND
 * a settled body. Every number is [~→cal Phase 8], tuned against the Sport
 * gates in `packages/headless/src/sport-gates.ts`.
 */
export const SPORT: TuningProfile = {
  ...REALISTIC,
  id: 'sport',
  takeoff: { ...REALISTIC.takeoff, timingTauS: 0.16, impulseMs: 3.3 },
  landing: { ...REALISTIC.landing, telemarkWindowS: 0.4 },
  wind: { ...REALISTIC.wind, gustScale: 1.2 },
  balance: {
    instabilityPerS: 1.8,
    dampingPerS: 3,
    settledDeg: 4,
    authorityDegS2: 75,
    gustTorqueDegS2: 18,
    riseS: 0.6,
    takeoffSpinPerS: 180,
    forwardLimitDeg: 20,
    backLimitDeg: 17,
    steadyDeg: 7,
    unsteadyFallDeg: 14,
    rateWeightS: 0.15,
    frontMs: 2,
    frontPeriodS: 2.4,
    frontLengthS: 0.9,
  },
};

/** Selectable tuning profile ids (single source of truth for UI + configs). */
export type ProfileId = 'sport' | 'realistic' | 'arcade' | 'extreme';

export const PROFILES: Record<ProfileId, TuningProfile> = {
  sport: SPORT,
  realistic: REALISTIC,
  arcade: ARCADE,
  extreme: EXTREME,
};

export const PROFILE_IDS = Object.keys(PROFILES) as ProfileId[];

export function isProfileId(v: unknown): v is ProfileId {
  return (PROFILE_IDS as readonly string[]).includes(String(v));
}

/**
 * Profiles whose clean jumps count for records headlines and the career: the
 * default game and the calibrated reference. Each keeps its own boards.
 */
export const RANKED_PROFILES: readonly ProfileId[] = ['sport', 'realistic'];

export function isRankedProfile(v: unknown): boolean {
  return (RANKED_PROFILES as readonly string[]).includes(String(v));
}

/**
 * Deep copy of a profile (profiles are plain JSON data). Used instead of
 * `structuredClone` so `@esj/sim` stays free of environment-specific APIs
 * (hard invariant 1: deterministic, platform-neutral simulation).
 */
export function cloneProfile(p: TuningProfile): TuningProfile {
  return JSON.parse(JSON.stringify(p)) as TuningProfile;
}

/** Explicit non-real physics switches (mirrors `SimTuningOverrides`). */
export interface PhysicsDeviationConfig {
  gravityScale?: number;
  airDensityScale?: number;
}

/** Named differences of a profile from the calibrated `realistic` baseline. */
function profileLabels(profile: TuningProfile): string[] {
  const out: string[] = [];
  if (profile.liftScale !== REALISTIC.liftScale)
    out.push(`lift ×${(profile.liftScale / REALISTIC.liftScale).toFixed(2)} vs realistic`);
  if (profile.dragScale !== REALISTIC.dragScale)
    out.push(`drag ×${(profile.dragScale / REALISTIC.dragScale).toFixed(2)} vs realistic`);
  if (profile.wind.gustScale !== REALISTIC.wind.gustScale)
    out.push(
      `gusts ×${(profile.wind.gustScale / REALISTIC.wind.gustScale).toFixed(2)} vs realistic`,
    );
  if (profile.takeoff.timingTauS !== REALISTIC.takeoff.timingTauS)
    out.push(`wider takeoff window (τ ${profile.takeoff.timingTauS} s vs realistic)`);
  if (profile.landing.fallNormalMs !== REALISTIC.landing.fallNormalMs)
    out.push(`landing forgiveness ↑ (fall at ${profile.landing.fallNormalMs} m/s normal)`);
  return out;
}

/**
 * Human-readable tuning labels for config/UI output (ADR-0007 honesty rule):
 * every deviation from the calibrated `realistic` baseline — profile knobs
 * and explicit per-run/per-hill physics switches — must be named. An empty
 * list means honest physics, record-legal.
 */
export function tuningLabels(profile: TuningProfile, dev: PhysicsDeviationConfig = {}): string[] {
  const out: string[] = [];
  // Sport is a reference of its own (ADR-0017), not a deviation to warn about.
  if (profile.id !== 'sport') out.push(...profileLabels(profile));
  const label = (what: string, v: number) =>
    `${what} ×${v.toFixed(2)} — LABELED deviation, not record-legal`;
  if (dev.gravityScale !== undefined && dev.gravityScale !== 1)
    out.push(label('gravity', dev.gravityScale));
  if (dev.airDensityScale !== undefined && dev.airDensityScale !== 1)
    out.push(label('air density', dev.airDensityScale));
  return out;
}

/** Assist scaling — affects disturbances/damping only, never hidden physics. */
export function assistFactors(assist: 'off' | 'standard' | 'beginner'): {
  gustScale: number;
  dampingBonusPerS: number;
  /** Share of the balancing done for the player (balance profiles only). */
  balanceHelp: number;
} {
  switch (assist) {
    case 'beginner':
      return { gustScale: 0.5, dampingBonusPerS: 0.8, balanceHelp: 1 };
    case 'standard':
      return { gustScale: 0.8, dampingBonusPerS: 0.25, balanceHelp: 0.5 };
    case 'off':
      return { gustScale: 1, dampingBonusPerS: 0, balanceHelp: 0 };
  }
}
