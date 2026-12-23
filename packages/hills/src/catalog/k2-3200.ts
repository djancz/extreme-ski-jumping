import type { HillDefinition } from '../types.ts';

/**
 * K2 HS3200 — a made-up hill on a real mountain, and the hardest of the three
 * summits. The north side of K2 climbs more than 3 200 m above its glacier; the
 * hill is as long as that side is high. The wind swings hard and drops away.
 *
 * Real: the summit altitude and the air density that follows from it. Physics
 * honest: no gravity or density overrides.
 */
export const k2x3200: HillDefinition = {
  id: 'k2-3200',
  name: 'K2',
  country: 'PAK',
  category: 'extreme',
  theme: 'himalaya',
  tagline:
    'The Savage Mountain. Half the air of a normal hill and wind that never makes up its mind.',
  hsM: 3200,
  kM: 2700,
  geometry: {
    inrunAngleDeg: 34,
    inrunLengthM: 170,
    inrunFrictionMu: 0.05,
    transitionRadiusM: 450,
    tableAngleDeg: 10.5,
    tableLengthM: 10,
    landingStartAngleDeg: 40,
    landingAngleAtKDeg: 32.5,
    outrunArcRadiusM: 2000,
    outrunFlatLengthM: 900,
  },
  glide: { bandDeg: 30, settleM: 300, flareM: 600 },
  windZones: [
    { fromM: 400, toM: 900, alongMs: 2.4, periodS: 4 },
    { fromM: 1050, toM: 1350, upMs: -1 },
    { fromM: 1500, toM: 2100, alongMs: 2.8, periodS: 3.4 },
    { fromM: 2300, toM: 2800, alongMs: 2.4, periodS: 4.6 },
  ],
  environment: {
    altitudeM: 8611, // summit
    temperatureC: -32,
    defaultWind: { baseHeadwindMs: 2, crosswindMs: 3, gustiness: 1 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Fictional hill on a real mountain. Summit altitude 8 611 m; the north side rises more than',
    '3 200 m above the K2 (Qogir) Glacier — the hill size is that number.',
    'Air density is that of the summit all the way down (approximated); temperature is a typical value.',
    'Slope matched to the terminal glide (docs/physics.md §6).',
  ],
};
