import type { HillDefinition } from '../types.ts';

/**
 * Malinka (Wisła) HS134 — sizes, inrun, table and wind factor from FIS
 * certificate 106/POL (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 25.70 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 33.5° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const wisla134: HillDefinition = {
  id: 'wisla-134',
  name: 'Malinka (Wisła) HS134',
  country: 'POL',
  category: 'large',
  hsM: 134,
  kM: 120,
  geometry: {
    inrunAngleDeg: 35.0, // γ
    inrunLengthM: 44, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 105.0, // r1
    tableAngleDeg: 11.0, // α
    tableLengthM: 6.71, // t
    landingStartAngleDeg: 29.8, // [~] tuned headless, see above
    landingAngleAtKDeg: 28.1, // [~]
    outrunArcRadiusM: 170, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 80,
  },
  environment: {
    altitudeM: 570, // [~]
    temperatureC: -3,
    defaultWind: { baseHeadwindMs: 0.4, crosswindMs: 0.7, gustiness: 1.1 }, // [~]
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
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 106/POL.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'Named after Adam Małysz.',
  ],
};
