import type { HillDefinition } from '../types.ts';

/**
 * Kulm (Tauplitz), Bad Mitterndorf (AUT) — ski flying, K200/HS235 verified from
 * published specifications ("last renovated to current K200/HS235", 2014).
 * Geometry from K-scaled design rules [~], validated headless 2026-12-07
 * (σ1.2 keyboard-human median 204.0 m = K+2.0 %, 100 % clean landings).
 */
export const kulm235: HillDefinition = {
  id: 'kulm-235',
  name: 'Kulm (Tauplitz) HS235',
  country: 'AUT',
  category: 'flying',
  hsM: 235,
  kM: 200,
  geometry: {
    inrunAngleDeg: 28.0,
    inrunLengthM: 78,
    inrunFrictionMu: 0.042, // [seed]
    transitionRadiusM: 146, // ≈0.73·K [~]
    tableAngleDeg: 10.7,
    tableLengthM: 6.8,
    landingStartAngleDeg: 36.0, // [~]
    landingAngleAtKDeg: 30.0, // [~] validated headless
    outrunArcRadiusM: 450,
    outrunFlatLengthM: 180,
  },
  environment: {
    altitudeM: 830, // [~] Bad Mitterndorf valley
    temperatureC: -7,
    // [~] Tauplitz is exposed; notoriously gusty conditions at Kulm.
    defaultWind: { baseHeadwindMs: 1.2, crosswindMs: 0.7, gustiness: 1.3 },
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
    'HS 235 / K 200 verified (2014 renovation specification).',
    'Wind factor 14.40 pts/(m·s) head (tail 1.5× = 21.60) — FIS jury sheets,',
    'WC Kulm Feb 2026 + SFWC 2024 Hill Data blocks.',
    'Exit speed 28.5 m/s (flying anchor band 27.5–29.5).',
  ],
};
