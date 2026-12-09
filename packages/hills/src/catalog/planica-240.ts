import type { HillDefinition } from '../types.ts';

/**
 * Letalnica bratov Gorišek, Planica (SLO) — the flying hill, world-record hill.
 * HS/K verified from published World Cup specifications (FIS 2025-26 calendar,
 * "Letalnica b. Gorišek HS240"); geometry follows the repo's K-scaled design
 * rules [~], validated headless 2026-12-07 (σ1.2 keyboard-human median 202.8 m
 * = K+1.4 % of K, 100 % clean landings, 0 jump-outs).
 */
export const planica240: HillDefinition = {
  id: 'planica-240',
  name: 'Letalnica (Planica) HS240',
  country: 'SLO',
  category: 'flying',
  hsM: 240,
  kM: 200,
  geometry: {
    inrunAngleDeg: 28.0,
    inrunLengthM: 78,
    inrunFrictionMu: 0.042, // [seed] flying-hill wax band, matches Vikersund calibration
    transitionRadiusM: 146, // ≈0.73·K design rule [~]
    tableAngleDeg: 10.7, // ski-flying tables ~10.5–11 [V rule]
    tableLengthM: 6.8,
    landingStartAngleDeg: 36.0, // [~] steep flying knoll (Vikersund rule)
    landingAngleAtKDeg: 30.0, // [~] validated: elite lands ≈HS, humans near K
    outrunArcRadiusM: 450,
    outrunFlatLengthM: 180,
  },
  environment: {
    altitudeM: 900, // [~] Rateče valley floor
    temperatureC: -6,
    // [~] Planica holds are typically calm-to-light headwind in the valley.
    defaultWind: { baseHeadwindMs: 1.2, crosswindMs: 0.5, gustiness: 1.1 },
  },
  scoring: { windFactorHeadMs: 14.4 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS 240 / K 200 verified (FIS 2025-26 calendar references).',
    'Wind factor 14.40 pts/(m·s) head (tail 1.5× = 21.60) — FIS jury sheets,',
    'WC Planica final Mar 2026 Hill Data blocks.',
    'Exit speed 28.5 m/s (flying anchor band 27.5–29.5).',
    'Geometry = K-scaled design rules; landing angle validated headless, not surveyed.',
  ],
};
