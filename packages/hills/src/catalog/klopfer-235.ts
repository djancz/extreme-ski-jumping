import type { HillDefinition } from '../types.ts';

/**
 * Heini Klopfer (Oberstdorf) HS235 — sizes, inrun, table and wind factor from FIS
 * certificate FLY1/GER (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is a lower start gate than the certificate's v0 of 30 m/s:
 * ski flying in this game is calibrated to 28–29 m/s at the table. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 33.9° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const klopfer235: HillDefinition = {
  id: 'klopfer-235',
  name: 'Heini Klopfer (Oberstdorf) HS235',
  country: 'GER',
  category: 'flying',
  hsM: 235,
  kM: 200,
  geometry: {
    inrunAngleDeg: 38.7, // γ
    inrunLengthM: 28, // [~] start gate, see above
    inrunFrictionMu: 0.042, // [seed]
    transitionRadiusM: 170.0, // r1
    tableAngleDeg: 11.2, // α
    tableLengthM: 8.5, // t
    landingStartAngleDeg: 35.7, // [~] tuned headless, see above
    landingAngleAtKDeg: 29.7, // [~]
    outrunArcRadiusM: 300, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 120,
  },
  environment: {
    altitudeM: 900, // [~]
    temperatureC: -5,
    defaultWind: { baseHeadwindMs: 0.8, crosswindMs: 0.6, gustiness: 1.1 }, // [~]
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
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate FLY1/GER.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'Ski flying hill in the Stillach valley with a free-standing inrun tower.',
  ],
};
