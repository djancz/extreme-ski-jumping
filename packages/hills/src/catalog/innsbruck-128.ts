import type { HillDefinition } from '../types.ts';

/**
 * Bergiselschanze, Innsbruck (AUT) — Four Hills third stop, Zaha Hadid tower.
 * HS128 verified (infobox + FIS calendar); K120 from the current infobox
 * (old K130 data struck out). Geometry [~] validated headless 2026-12-07
 * (σ1.2 keyboard-human median 117.4 m = K−2.1 %, 100 % clean landings).
 */
export const innsbruck128: HillDefinition = {
  id: 'innsbruck-128',
  name: 'Bergisel (Innsbruck) HS128',
  country: 'AUT',
  category: 'large',
  hsM: 128,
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
    altitudeM: 574, // [~] Inn valley floor
    temperatureC: -2,
    // [~] city wind down the Inn valley; Bergisel sessions are often tailwind-gusty.
    defaultWind: { baseHeadwindMs: 1.3, crosswindMs: 0.4, gustiness: 1.2 },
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
    'HS 128 / K 120 verified (current configuration).',
    'Wind factor 9.90 pts/(m·s) head (tail 1.5× = 14.85) — Bergisel sheets,',
    'Jan 2025 + Jan 2026 Hill Data blocks.',
    'Exit speed 26.2 m/s.',
  ],
};
