import type { HillDefinition } from '../types.ts';

/**
 * Horečky (Frenštát) HS106 — sizes, inrun, table and wind factor from FIS
 * certificate 380/CZE (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 25.00 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 34.0° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const frenstat106: HillDefinition = {
  id: 'frenstat-106',
  name: 'Horečky (Frenštát) HS106',
  country: 'CZE',
  category: 'normal',
  hsM: 106,
  kM: 95,
  geometry: {
    inrunAngleDeg: 35.0, // γ
    inrunLengthM: 45, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 85.0, // r1
    tableAngleDeg: 11.0, // α
    tableLengthM: 6.3, // t
    landingStartAngleDeg: 28.9, // [~] tuned headless, see above
    landingAngleAtKDeg: 25.4, // [~]
    outrunArcRadiusM: 150, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 82,
  },
  environment: {
    altitudeM: 430, // [~]
    temperatureC: -2,
    defaultWind: { baseHeadwindMs: 0.2, crosswindMs: 0.4, gustiness: 0.8 }, // [~]
  },
  scoring: { windFactorHeadMs: 8.0 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 380/CZE.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    "Jiří Raška's home hill, summer Grand Prix venue.",
  ],
};
