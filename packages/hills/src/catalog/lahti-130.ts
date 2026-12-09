import type { HillDefinition } from '../types.ts';

/**
 * Salpausselkä, Lahti (FIN) — HS130 / K116 verified (published hill list +
 * FIS calendar). Geometry [~] validated headless 2026-12-07 (σ1.2
 * keyboard-human median 114.5 m = K−1.5 %, 100 % clean landings).
 */
export const lahti130: HillDefinition = {
  id: 'lahti-130',
  name: 'Salpausselkä (Lahti) HS130',
  country: 'FIN',
  category: 'large',
  hsM: 130,
  kM: 116,
  geometry: {
    inrunAngleDeg: 25.7,
    inrunLengthM: 81,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 85, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 29.9, // [~]
    landingAngleAtKDeg: 27.8, // [~] validated headless
    outrunArcRadiusM: 335,
    outrunFlatLengthM: 142,
  },
  environment: {
    altitudeM: 130, // [~] Lahti city elevation
    temperatureC: -10, // [~] Finnish March mornings
    defaultWind: { baseHeadwindMs: 1.5, crosswindMs: 0.3, gustiness: 1.0 }, // [~]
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
    'HS 130 / K 116 verified.',
    'Wind factor 9.90 pts/(m·s) head (tail 1.5× = 14.85) — Salpausselkä sheets,',
    'Mar 2025 + Mar 2026 Hill Data blocks.',
    'Cold (−10 °C) near-sea-level air: dense, forgiving.',
  ],
};
