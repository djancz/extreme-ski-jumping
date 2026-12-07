import type { HillDefinition } from '../types.ts';

/**
 * Rookie Valley — the first hill everyone ever jumps. Fully fictional, fully feasible.
 * Teaches the takeoff rhythm at ~9 m/s exit speed, ~1 s flight.
 */
export const rookieValley: HillDefinition = {
  id: 'rookie-valley',
  name: 'Rookie Valley',
  country: 'ESJ',
  category: 'training',
  hsM: 20,
  kM: 15,
  geometry: {
    inrunAngleDeg: 14,
    inrunLengthM: 26,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 11,
    tableAngleDeg: 9.7,
    tableLengthM: 3.2,
    landingAngleAtKDeg: 26,
    landingEndAngleDeg: 30, // sized so the profile reaches HS=20 just after this angle
    outrunArcRadiusM: 45,
    outrunFlatLengthM: 70,
  },
  environment: {
    altitudeM: 500,
    temperatureC: 0,
    defaultWind: { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0.2 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: ['Fictional game hill designed for first-time players (design target, not researched).'],
};
