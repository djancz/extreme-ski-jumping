import type { HillDefinition } from '../types.ts';

/**
 * Schattenbergschanze, Oberstdorf (GER) — Four Hills opener (ORLEN Arena).
 * HS137 verified (infobox + FIS calendar); K120 from the current infobox
 * (the 2003 rebuild; some tournee pages still say K125 — noted [~]).
 * Geometry [~] validated headless 2026-12-07 (σ1.2 keyboard-human median
 * 117.1 m = K−2.4 %, 100 % clean landings).
 */
export const oberstdorf137: HillDefinition = {
  id: 'oberstdorf-137',
  name: 'Schattenberg (Oberstdorf) HS137',
  country: 'GER',
  category: 'large',
  hsM: 137,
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
    altitudeM: 805, // [~] Oberstdorf valley
    temperatureC: -5,
    defaultWind: { baseHeadwindMs: 1.5, crosswindMs: 0.3, gustiness: 1.1 }, // [~]
  },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'HS 137 verified; K 120 per current hill infobox (2003 rebuild).',
    'Night tournament wind was one of our M7 real-sheet studies (mixed tailwind gusts).',
    'Exit speed 26.2 m/s.',
  ],
};
