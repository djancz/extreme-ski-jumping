import type { HillDefinition } from '../types.ts';

/**
 * Ještěd A (Liberec) HS136 — sizes, inrun, table and wind factor from FIS
 * certificate 44/CZE (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 25.80 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 35.0° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const liberec136: HillDefinition = {
  id: 'liberec-136',
  name: 'Ještěd A (Liberec) HS136',
  country: 'CZE',
  category: 'large',
  hsM: 136,
  kM: 120,
  geometry: {
    inrunAngleDeg: 27.5, // γ
    inrunLengthM: 72, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 110.5, // r1
    tableAngleDeg: 10.8, // α
    tableLengthM: 8.0, // t
    landingStartAngleDeg: 29.8, // [~] tuned headless, see above
    landingAngleAtKDeg: 28.1, // [~]
    outrunArcRadiusM: 180, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 100,
  },
  environment: {
    altitudeM: 650, // [~]
    temperatureC: -4,
    defaultWind: { baseHeadwindMs: 0.4, crosswindMs: 0.8, gustiness: 1.2 }, // [~]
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
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 44/CZE.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'World Championships 2009 hill on the slope of Ještěd; windy ridge [~].',
  ],
};
