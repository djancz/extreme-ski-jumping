import type { HillDefinition } from '../types.ts';

/**
 * Volcano HS110 — fictional: the landing hill crosses a field of hot vents, and
 * the rising air carries the jumper up again in the middle of the flight.
 */
export const volcano110: HillDefinition = {
  id: 'volcano-110',
  name: 'The Volcano',
  country: '???',
  category: 'fictional',
  theme: 'volcano',
  tagline: 'Hot air over the vents lifts you in mid-flight and tips you back: be ready for it',
  hsM: 110,
  kM: 98,
  geometry: {
    inrunAngleDeg: 28,
    inrunLengthM: 72,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 80,
    tableAngleDeg: 10.5,
    tableLengthM: 6,
    landingStartAngleDeg: 28,
    landingAngleAtKDeg: 24,
    outrunArcRadiusM: 150,
    outrunFlatLengthM: 90,
  },
  windZones: [{ fromM: 38, toM: 80, upMs: 4.5 }],
  environment: {
    altitudeM: 1500,
    temperatureC: 12,
    defaultWind: { baseHeadwindMs: 0, crosswindMs: 0.4, gustiness: 0.7 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional. Honest physics: only the weather is unusual (rising air over the vents).'],
};
