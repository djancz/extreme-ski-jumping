import type { HillDefinition } from '../types.ts';

/**
 * Paul-Ausserleitner-Schanze, Bischofshofen (AUT) — Four Hills final.
 * HS142 / K125 verified ("It is a large hill K-125" + FIS calendar HS142).
 * Geometry [~] validated headless 2026-12-07 (σ1.2 keyboard-human median
 * 124.2 m = K−0.6 %, 100 % clean landings).
 */
export const bischofshofen142: HillDefinition = {
  id: 'bischofshofen-142',
  name: 'Paul-Ausserleitner-Schanze HS142',
  country: 'AUT',
  category: 'large',
  hsM: 142,
  kM: 125,
  geometry: {
    inrunAngleDeg: 26.0,
    inrunLengthM: 81,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 91, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 30.5, // [~]
    landingAngleAtKDeg: 29.3, // [~] validated headless
    outrunArcRadiusM: 348,
    outrunFlatLengthM: 146,
  },
  environment: {
    altitudeM: 552, // [~] Bischofshofen town
    temperatureC: -3,
    defaultWind: { baseHeadwindMs: 1.4, crosswindMs: 0.3, gustiness: 1.1 }, // [~]
  },
  scoring: { windFactorHeadMs: 10.8 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS 142 / K 125 verified.',
    'Wind factor 10.80 pts/(m·s) head (tail 1.5× = 16.20) — TOC Paul-Ausserleitner',
    'sheets, Jan 2025 + Jan 2026 Hill Data blocks.',
    'Exit speed 26.3 m/s.',
  ],
};
