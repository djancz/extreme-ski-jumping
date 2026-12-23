import type { HillDefinition } from '../types.ts';

/**
 * Moon Base HS60 — fictional: a small hill under a glass dome. There is air (or
 * nobody could fly), but only about a third of the gravity: slow, high, long.
 */
export const moon60: HillDefinition = {
  id: 'moon-60',
  name: 'Moon Base',
  country: '???',
  category: 'fictional',
  theme: 'moon',
  tagline: 'A third of the gravity, all of the air: slow, high and very long in the air',
  hsM: 60,
  kM: 52,
  geometry: {
    inrunAngleDeg: 27,
    inrunLengthM: 22,
    inrunFrictionMu: 0.03,
    transitionRadiusM: 45,
    tableAngleDeg: 9,
    tableLengthM: 5,
    landingStartAngleDeg: 34,
    landingAngleAtKDeg: 26,
    outrunArcRadiusM: 90,
    outrunFlatLengthM: 90,
  },
  physics: { gravityScale: 0.35 },
  environment: {
    altitudeM: 0,
    temperatureC: -20,
    defaultWind: { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0.25 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional. Gravity ×0.35 is a labeled deviation (ADR-0007); the dome holds Earth air.'],
};
