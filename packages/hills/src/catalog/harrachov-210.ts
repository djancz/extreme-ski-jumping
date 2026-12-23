import type { HillDefinition } from '../types.ts';

/**
 * Čerťák (Harrachov) HS210 — the Czech ski flying hill. It has no valid FIS
 * certificate any more (the database lists only the HS100 and HS73 hills), so
 * its profile is reconstructed: HS and K are published, the shape follows the
 * catalog's design rules for flying hills, scaled to K185.
 */
export const harrachov210: HillDefinition = {
  id: 'harrachov-210',
  name: 'Čerťák (Harrachov) HS210',
  country: 'CZE',
  category: 'flying',
  hsM: 210,
  kM: 185,
  geometry: {
    inrunAngleDeg: 36, // [~]
    inrunLengthM: 45, // [~] start gate
    inrunFrictionMu: 0.042, // [seed]
    transitionRadiusM: 125, // [~]
    tableAngleDeg: 11, // [~]
    tableLengthM: 7.5, // [~]
    landingStartAngleDeg: 35.2, // [~] tuned headless
    landingAngleAtKDeg: 29.2, // [~]
    outrunArcRadiusM: 270, // [~]
    outrunFlatLengthM: 120, // [~]
  },
  environment: {
    altitudeM: 700, // [~]
    temperatureC: -4,
    defaultWind: { baseHeadwindMs: 0.6, crosswindMs: 0.9, gustiness: 1.4 }, // [~]
  },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'HS 210 / K 185: skisprungschanzen.com hill archive. No valid FIS certificate exists.',
    'Hill record 214.5 m; longest jump 220 m (Jurij Tepeš, 2013) per the same archive.',
    'Known for its wind; the weather here is an approximation of that reputation.',
  ],
};
