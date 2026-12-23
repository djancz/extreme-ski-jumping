import type { HillDefinition } from '../types.ts';

/**
 * Vikersundbakken HS240 — the world record hill and a calibration anchor.
 * HS/K are real [V]; profile geometry is an approximation [~] pending the Phase-2
 * research pass (inrun drop/length tuned to hit the 27.5–29.5 m/s exit-speed anchor).
 */
export const vikersund240: HillDefinition = {
  id: 'vikersund-240',
  name: 'Vikersundbakken (Vikersund) HS240',
  country: 'NOR',
  category: 'flying',
  hsM: 240,
  kM: 200,
  geometry: {
    inrunAngleDeg: 28,
    inrunLengthM: 76,
    inrunFrictionMu: 0.042, // [seed]
    transitionRadiusM: 150, // ≈0.73·K [~]
    tableAngleDeg: 10.7,
    tableLengthM: 6.8,
    landingStartAngleDeg: 36, // [~] ski-flying knolls are steep; flattens toward HS
    landingAngleAtKDeg: 30, // [~] flying hills are deeper than the 0.50–0.55 normal-hill drop rule
    outrunArcRadiusM: 450,
    outrunFlatLengthM: 180,
  },
  environment: {
    altitudeM: 200,
    temperatureC: -3,
    // [seed] flying hills are also held with light headwind.
    defaultWind: { baseHeadwindMs: 1.2, crosswindMs: 0.6, gustiness: 1.2 },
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
    'HS 240 / K 200 and the wind factor verified against FIS certificate FLY4/NOR (2026-12-23).',
    'Hill record 253.5 m.',
    'Wind factor 14.40 pts/(m·s) head (tail 1.5× = 21.60) — FIS jury sheets,',
    'WC Vikersund Mar 2025 + Mar 2026 Hill Data blocks.',
    'Profile is a game-side approximation: the physics anchors are calibrated on it.',
    'Landing start 35→36° (2026-12-07): elite distance now lands 239.4 m (−0.3 % of HS);',
    'previously −4.2 %. Published hill data unchanged.',
  ],
};
