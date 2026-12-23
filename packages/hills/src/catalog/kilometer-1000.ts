import type { HillDefinition } from '../types.ts';

/**
 * The Kilometer HS1000 — fictional: the mythical one-kilometre jump, about half
 * a minute in the air. Same idea as The Abyss (slope matched to the glide),
 * short enough for "one more try". Physics honest.
 */
export const kilometer1000: HillDefinition = {
  id: 'kilometer-1000',
  name: 'The Kilometer',
  country: '???',
  category: 'extreme',
  tagline: 'Half a minute of flight to the one-kilometre mark',
  hsM: 1000,
  kM: 850,
  geometry: {
    inrunAngleDeg: 32,
    inrunLengthM: 140,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 330,
    tableAngleDeg: 10.5,
    tableLengthM: 9,
    landingStartAngleDeg: 40,
    landingAngleAtKDeg: 29,
    outrunArcRadiusM: 900,
    outrunFlatLengthM: 420,
  },
  glide: { bandDeg: 30, settleM: 180, flareM: 180 },
  windZones: [
    { fromM: 330, toM: 560, alongMs: 1.6, periodS: 4.5 },
    { fromM: 640, toM: 780, upMs: 1.2 },
  ],
  environment: {
    altitudeM: 900,
    temperatureC: -8,
    defaultWind: { baseHeadwindMs: 1.2, crosswindMs: 1.0, gustiness: 0.7 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional; the 1 km barrier. Slope matched to the terminal glide (docs/physics.md §6).'],
};
