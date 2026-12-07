import type { HillDefinition } from '../types.ts';

/**
 * The Abyss HS5000 — fictional mega-hill and simultaneously the numerical stress test
 * for geometry and (in Milestone 3) collision robustness. Physics honest by default:
 * no gravity/density overrides set here; Extreme Mode may add labeled ones (ADR-0007).
 */
export const abyss5000: HillDefinition = {
  id: 'abyss-5000',
  name: 'The Abyss',
  country: '???',
  category: 'extreme',
  hsM: 5000,
  kM: 4200,
  geometry: {
    inrunAngleDeg: 32,
    inrunLengthM: 200, // absurd by design — sandbox flavor
    inrunFrictionMu: 0.05,
    transitionRadiusM: 500,
    tableAngleDeg: 10.5,
    tableLengthM: 12,
    landingStartAngleDeg: 20, // shallow so a terminal-glide trajectory survives toward HS
    landingAngleAtKDeg: 16,
    outrunArcRadiusM: 2000,
    outrunFlatLengthM: 2500,
  },
  environment: {
    altitudeM: 1200,
    temperatureC: -10,
    defaultWind: { baseHeadwindMs: 2, crosswindMs: 1.5, gustiness: 1.6 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Fictional; exists to host spectacular jumps and to fuzz collision robustness.',
    'See docs/physics.md §6: mega-hill flight behaves as a terrain-limited terminal glide.',
  ],
};
