/**
 * Hill definition data model. Hills are pure data: the builder turns a definition into
 * sampled geometry; the simulation only consumes geometry + parameters.
 * Provenance flags honor docs/hills/hill-catalog.md.
 */

export type Provenance = 'verified' | 'approximated' | 'seed';

export interface HillProvenance {
  hs: Provenance;
  k: Provenance;
  geometry: Provenance;
  environment: Provenance;
  /** Published scoring data (wind factor); absent = scoring interpolates [~]. */
  scoring?: Provenance;
}

export type HillCategory = 'training' | 'normal' | 'large' | 'flying' | 'fictional' | 'extreme';

/** Wind regime a venue typically exhibits — the sim seeds magnitudes from this. */
export interface WindRegime {
  /** Typical along-track component (m/s). Positive = headwind. */
  baseHeadwindMs: number;
  /** Typical crosswind magnitude (m/s; aesthetic until the 3-D extension). */
  crosswindMs: number;
  /** Gust intensity multiplier (1.0 = typical competition gustiness). */
  gustiness: number;
}

export interface HillEnvironment {
  /** Valley floor elevation (m a.s.l.) — sets air density. */
  altitudeM: number;
  /** Default temperature (°C). */
  temperatureC: number;
  defaultWind: WindRegime;
}

/**
 * Cross-section geometry: SI units, angles in degrees (converted at build time).
 * Profile chain: inrun straight → transition arc (tangent-continuous) → takeoff table
 * → landing parabola (flattening toward landingAngleAtKDeg) → constant-angle straight to
 * exactly HS → outrun arc to flat → flat outrun.
 */
export interface HillGeometry {
  /** Inrun inclination below horizontal (positive = downhill). */
  inrunAngleDeg: number;
  /** Inrun straight length (m), excluding the transition arc. */
  inrunLengthM: number;
  /** Kinetic friction coefficient on the inrun (seed; calibrated in Milestone 3). */
  inrunFrictionMu: number;
  /** Transition arc radius (m). */
  transitionRadiusM: number;
  /** Takeoff table inclination below horizontal (FIS: 9.7–11°). */
  tableAngleDeg: number;
  /** Takeoff table length (m). */
  tableLengthM: number;
  /** Inclination of the landing hill right below the knoll (deg; steep breakover). */
  landingStartAngleDeg: number;
  /** Landing slope angle at the K-point (deg below horizontal). Flattens toward the outrun. */
  landingAngleAtKDeg: number;
  /** Outrun roll-out arc radius (m). */
  outrunArcRadiusM: number;
  /** Flat outrun length beyond the roll-out (m). */
  outrunFlatLengthM: number;
}

/** Optional labeled physics deviations for fictional/extreme hills (ADR-0007). */
export interface HillPhysicsOverrides {
  gravityScale?: number;
  airDensityScale?: number;
}

/**
 * Published competition-calculation data from FIS jury sheets, attached per hill
 * (M22 wind-factor pass). Until a hill carries this, scoring falls back to the
 * interpolated K-ladder in @esj/scoring and stays flagged [~].
 */
export interface HillScoring {
  /** Published head-wind factor [pts per (m/s)] — the sheet's "Wind Factors: head". */
  windFactorHeadMs: number;
}

export interface HillDefinition {
  id: string;
  name: string;
  country?: string;
  category: HillCategory;
  /** Hill size (m, measured along the landing curve from the table edge). */
  hsM: number;
  /** Construction point (m, same measurement). */
  kM: number;
  geometry: HillGeometry;
  environment: HillEnvironment;
  physics?: HillPhysicsOverrides;
  scoring?: HillScoring;
  provenance: HillProvenance;
  /** Human-readable provenance/design notes. */
  notes: string[];
}
