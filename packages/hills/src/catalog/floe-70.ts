import type { HillDefinition } from '../types.ts';

/**
 * Ice Floe HS70 — fictional: a glazed inrun with almost no friction, a landing on
 * an iceberg and a run-out across the frozen sea.
 */
export const floe70: HillDefinition = {
  id: 'floe-70',
  name: 'Ice Floe',
  country: '???',
  category: 'fictional',
  theme: 'arctic',
  tagline: 'Bare ice on the inrun: you arrive at the table much faster than you expect',
  hsM: 70,
  kM: 62,
  geometry: {
    inrunAngleDeg: 30,
    inrunLengthM: 46,
    inrunFrictionMu: 0.012,
    transitionRadiusM: 55,
    tableAngleDeg: 9,
    tableLengthM: 5,
    landingStartAngleDeg: 24,
    landingAngleAtKDeg: 22,
    outrunArcRadiusM: 120,
    outrunFlatLengthM: 190,
  },
  environment: {
    altitudeM: 0,
    temperatureC: -25,
    defaultWind: { baseHeadwindMs: 0.6, crosswindMs: 0.8, gustiness: 1.3 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional. Honest physics on glazed ice (μ 0.012) and in dense polar air.'],
};
