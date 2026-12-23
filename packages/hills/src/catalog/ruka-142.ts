import type { HillDefinition } from '../types.ts';

/**
 * Rukatunturi (Ruka) HS142 — sizes, inrun, table and wind factor from FIS
 * certificate 61/FIN (fis-ski.com homologation database, read 2026-12-23).
 *
 * The inrun length is the start gate that gives the certificate's v0 of
 * 24.70 m/s at the table edge under the game's friction and drag. The landing
 * curve is the catalog's parabola, tuned so the ideal jump ends just short of
 * HS; the certificate prints β 36.9° at K, on a differently shaped slope
 * (docs/hills/hill-catalog.md).
 */
export const ruka142: HillDefinition = {
  id: 'ruka-142',
  name: 'Rukatunturi (Ruka) HS142',
  country: 'FIN',
  category: 'large',
  hsM: 142,
  kM: 120,
  geometry: {
    inrunAngleDeg: 35.0, // γ
    inrunLengthM: 39, // [~] start gate, see above
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 103.0, // r1
    tableAngleDeg: 10.8, // α
    tableLengthM: 6.75, // t
    landingStartAngleDeg: 31.1, // [~] tuned headless, see above
    landingAngleAtKDeg: 29.4, // [~]
    outrunArcRadiusM: 200, // [~] one arc for the certificate's r2L/r2 transition
    outrunFlatLengthM: 80,
  },
  environment: {
    altitudeM: 290, // [~]
    temperatureC: -10,
    defaultWind: { baseHeadwindMs: 0.8, crosswindMs: 1.2, gustiness: 1.5 }, // [~]
  },
  scoring: { windFactorHeadMs: 11.7 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS, K, wind factor, inrun and table geometry verified: FIS certificate 61/FIN.',
    'Landing curve, start gate, outrun, altitude and wind are game-side approximations.',
    'Steep, exposed fell-top hill; the World Cup opener is known for its wind.',
  ],
};
