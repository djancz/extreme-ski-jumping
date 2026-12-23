import type { HillDefinition } from '../types.ts';

/**
 * Mont Blanc HS2000 — a made-up hill on a real mountain: from the summit dome
 * down toward Chamonix, about a minute in the air. The friendliest of the three
 * summits: thin air, but steady, with warm wind rising out of the valley.
 *
 * Real: the summit altitude and the air density that follows from it. Everything
 * else is fictional. Physics honest: no gravity or density overrides.
 */
export const montblanc2000: HillDefinition = {
  id: 'montblanc-2000',
  name: 'Mont Blanc',
  country: 'FRA',
  category: 'extreme',
  theme: 'alps',
  tagline: 'From the roof of the Alps toward Chamonix. Thin air, and a warm wind that carries you.',
  hsM: 2000,
  kM: 1700,
  geometry: {
    inrunAngleDeg: 32,
    inrunLengthM: 150,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 380,
    tableAngleDeg: 10.5,
    tableLengthM: 9,
    landingStartAngleDeg: 40,
    landingAngleAtKDeg: 29,
    outrunArcRadiusM: 1300,
    outrunFlatLengthM: 600,
  },
  glide: { bandDeg: 30, settleM: 200, flareM: 400 },
  windZones: [
    { fromM: 450, toM: 850, upMs: 1.4 },
    { fromM: 1000, toM: 1350, alongMs: 1.6, periodS: 5 },
    { fromM: 1500, toM: 1800, upMs: 1.2 },
  ],
  environment: {
    altitudeM: 4807, // summit, 4 807.47 m (Haute-Savoie surveyors, October 2026)
    temperatureC: -15,
    defaultWind: { baseHeadwindMs: 1.5, crosswindMs: 1.5, gustiness: 0.6 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Fictional hill on a real mountain. Summit altitude 4 807.47 m: survey announced 14 October 2026.',
    'Air density is that of the summit all the way down (approximated); temperature is a typical value.',
    'Slope matched to the terminal glide (docs/physics.md §6).',
  ],
};
