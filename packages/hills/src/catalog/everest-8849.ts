import type { HillDefinition } from '../types.ts';

/**
 * Mount Everest HS8849 — a made-up hill on a real mountain: one metre of jump
 * for every metre of altitude, the longest flight in the game. The jet stream
 * blows at the top, the middle is calm, the icefall below stirs the air again.
 *
 * Real: the summit altitude and the air density that follows from it. Physics
 * honest: no gravity or density overrides.
 */
export const everest8849: HillDefinition = {
  id: 'everest-8849',
  name: 'Mount Everest',
  country: 'NPL',
  category: 'extreme',
  theme: 'himalaya',
  tagline:
    'One metre of jump for every metre of the mountain. Through the jet stream, then hold on.',
  hsM: 8849,
  kM: 7600,
  geometry: {
    inrunAngleDeg: 32,
    inrunLengthM: 200,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 520,
    tableAngleDeg: 10.5,
    tableLengthM: 12,
    landingStartAngleDeg: 40,
    landingAngleAtKDeg: 29,
    outrunArcRadiusM: 3000,
    outrunFlatLengthM: 1400,
  },
  glide: { bandDeg: 30, settleM: 350, flareM: 900 },
  windZones: [
    { fromM: 500, toM: 1600, alongMs: 3.5 },
    { fromM: 2100, toM: 2900, alongMs: 2.2, periodS: 5 },
    { fromM: 4300, toM: 5000, upMs: 1.8 },
    { fromM: 5800, toM: 6700, alongMs: 2.4, periodS: 4.2 },
    { fromM: 7300, toM: 7900, upMs: -1.2 },
  ],
  environment: {
    altitudeM: 8849, // summit, 8 848.86 m (China–Nepal survey, December 2020)
    temperatureC: -30,
    defaultWind: { baseHeadwindMs: 2, crosswindMs: 3, gustiness: 0.7 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Fictional hill on a real mountain. Summit altitude 8 848.86 m: China–Nepal survey, December 2020;',
    'surveyors read −30 °C on the summit in May 2020.',
    'Air density is that of the summit all the way down (approximated).',
    'Slope matched to the terminal glide (docs/physics.md §6).',
  ],
};
