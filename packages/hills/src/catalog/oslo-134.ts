import type { HillDefinition } from '../types.ts';

/**
 * Holmenkollbakken, Oslo (NOR) — the cathedral hill, HS134 / K120 verified
 * (infobox + FIS calendar). Geometry [~] validated headless 2026-12-07
 * (σ1.2 keyboard-human median 118.8 m = K−1.0 %, 100 % clean landings).
 */
export const oslo134: HillDefinition = {
  id: 'oslo-134',
  name: 'Holmenkollen (Oslo) HS134',
  country: 'NOR',
  category: 'large',
  hsM: 134,
  kM: 120,
  geometry: {
    inrunAngleDeg: 25.8,
    inrunLengthM: 81,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 88, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 30.2, // [~]
    landingAngleAtKDeg: 28.5, // [~] validated headless
    outrunArcRadiusM: 341,
    outrunFlatLengthM: 144,
  },
  environment: {
    altitudeM: 240, // [~] Holmenkollen landing area elevation
    temperatureC: -3,
    // [~] coastal fjord venue; sea breezes, moderate crosswind.
    defaultWind: { baseHeadwindMs: 1.5, crosswindMs: 0.6, gustiness: 1.1 },
  },
  scoring: { windFactorHeadMs: 9.9 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS 134 / K 120 verified.',
    'Wind factor 9.90 pts/(m·s) head (tail 1.5× = 14.85) — WC Holmenkollen sheets,',
    'Mar 2024 + Mar 2026 Hill Data blocks.',
    'Exit speed 26.1 m/s.',
  ],
};
