import type { HillDefinition } from '../types.ts';

/**
 * Windy Alley HS80 — fictional: a red canyon where the wind comes from ahead and
 * from behind by turns. Short flight, three pushes.
 */
export const alley80: HillDefinition = {
  id: 'alley-80',
  name: 'Windy Alley',
  country: '???',
  category: 'fictional',
  theme: 'canyon',
  tagline: 'Headwind, tailwind, headwind: three pushes in one short flight',
  hsM: 80,
  kM: 72,
  geometry: {
    inrunAngleDeg: 27,
    inrunLengthM: 62,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 62,
    tableAngleDeg: 10,
    tableLengthM: 5.5,
    landingStartAngleDeg: 28,
    landingAngleAtKDeg: 24,
    outrunArcRadiusM: 110,
    outrunFlatLengthM: 80,
  },
  windZones: [
    { fromM: 8, toM: 32, alongMs: 5 },
    { fromM: 30, toM: 54, alongMs: -4 },
    { fromM: 52, toM: 84, alongMs: 5 },
  ],
  environment: {
    altitudeM: 1300,
    temperatureC: 8,
    defaultWind: { baseHeadwindMs: 0, crosswindMs: 0.3, gustiness: 0.8 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional. Honest physics: the canyon only shapes the wind.'],
};
