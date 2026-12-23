import type { HillDefinition } from '../types.ts';

/**
 * Lysgårdsbakken (Lillehammer) HS140 — sizes, inrun, table and wind factor from FIS
 * certificate 303/NOR (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 25.50 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 34.3° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const lillehammer140: HillDefinition = {
  id: 'lillehammer-140',
  name: 'Lysgårdsbakken (Lillehammer) HS140',
  country: 'NOR',
  category: 'large',
  hsM: 140,
  kM: 123,
  geometry: {
    inrunAngleDeg: 34.0, // γ
    inrunLengthM: 46, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 107.0, // r1
    tableAngleDeg: 11.5, // α
    tableLengthM: 6.25, // t
    landingStartAngleDeg: 30.3, // [~] tuned headless, see above
    landingAngleAtKDeg: 28.6, // [~]
    outrunArcRadiusM: 180, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 95,
  },
  environment: {
    altitudeM: 300, // [~]
    temperatureC: -7,
    defaultWind: { baseHeadwindMs: 0.5, crosswindMs: 0.4, gustiness: 0.8 }, // [~]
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
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 303/NOR.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'Olympic hill of 1994.',
  ],
};
