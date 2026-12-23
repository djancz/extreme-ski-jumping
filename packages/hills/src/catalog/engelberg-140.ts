import type { HillDefinition } from '../types.ts';

/**
 * Gross-Titlis (Engelberg) HS140 — sizes, inrun, table and wind factor from FIS
 * certificate 117/SUI (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 26.43 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 34.8° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const engelberg140: HillDefinition = {
  id: 'engelberg-140',
  name: 'Gross-Titlis (Engelberg) HS140',
  country: 'SUI',
  category: 'large',
  hsM: 140,
  kM: 125,
  geometry: {
    inrunAngleDeg: 36.0, // γ
    inrunLengthM: 46, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 101.0, // r1
    tableAngleDeg: 11.0, // α
    tableLengthM: 7.0, // t
    landingStartAngleDeg: 29.8, // [~] tuned headless, see above
    landingAngleAtKDeg: 28.1, // [~]
    outrunArcRadiusM: 190, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 90,
  },
  environment: {
    altitudeM: 1040, // [~]
    temperatureC: -5,
    defaultWind: { baseHeadwindMs: 0.2, crosswindMs: 0.5, gustiness: 1.0 }, // [~]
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
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 117/SUI.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'Natural hill in a high valley; the last stop before the Four Hills.',
  ],
};
