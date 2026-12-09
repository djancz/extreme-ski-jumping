import type { HillDefinition } from '../types.ts';

/**
 * Große Olympiaschanze, Garmisch-Partenkirchen (GER) — Neujahrsspringen.
 * HS142 verified (infobox + FIS calendar), K125 [V, Four Hills specifications].
 * Geometry [~] validated headless 2026-12-07 (σ1.2 keyboard-human median
 * 123.8 m = K−1.0 %, 100 % clean landings).
 */
export const garmisch142: HillDefinition = {
  id: 'garmisch-142',
  name: 'Große Olympiaschanze HS142',
  country: 'GER',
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
    landingAngleAtKDeg: 29.3, // [~] tuned +1.8° above the normal-hill rule
    outrunArcRadiusM: 348,
    outrunFlatLengthM: 146,
  },
  environment: {
    altitudeM: 710, // [~] Garmisch valley
    temperatureC: -4,
    defaultWind: { baseHeadwindMs: 1.6, crosswindMs: 0.3, gustiness: 1.0 }, // [~]
  },
  scoring: { windFactorHeadMs: 10.44 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS 142 / K 125 verified (Four Hills specification).',
    'Wind factor 10.44 pts/(m·s) head (tail 1.5× = 15.66) — Neujahrsskispringen',
    'sheet, Jan 2026 Hill Data block.',
    'Exit speed 26.3 m/s.',
  ],
};
