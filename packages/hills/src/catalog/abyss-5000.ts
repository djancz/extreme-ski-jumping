import type { HillDefinition } from '../types.ts';

/**
 * The Abyss HS5000 — fictional mega-hill: two and a half minutes in the air.
 *
 * Until Phase 8 its landing slope lay at 20–16° while a ski jumper glides at
 * 32–37° below the horizon (docs/physics.md §6), so every flight ended after
 * ~227 m. The slope now follows the glide. Physics honest: no gravity or
 * density overrides, only weather.
 */
export const abyss5000: HillDefinition = {
  id: 'abyss-5000',
  name: 'The Abyss',
  country: '???',
  category: 'extreme',
  tagline:
    'Two and a half minutes in the air. Calm stretches, wild stretches: how far can you hold it?',
  hsM: 5000,
  kM: 4200,
  geometry: {
    inrunAngleDeg: 32,
    inrunLengthM: 200, // absurd by design
    inrunFrictionMu: 0.05,
    transitionRadiusM: 500,
    tableAngleDeg: 10.5,
    tableLengthM: 12,
    landingStartAngleDeg: 40, // steeper than the glide: air opens under the jumper…
    landingAngleAtKDeg: 30, // …then the slope flattens and comes back up to them
    outrunArcRadiusM: 2000,
    outrunFlatLengthM: 900,
  },
  glide: { bandDeg: 30, settleM: 220, flareM: 260 },
  windZones: [
    { fromM: 700, toM: 1250, alongMs: 1.8, periodS: 5 },
    { fromM: 1700, toM: 2150, upMs: 1.6 },
    { fromM: 2500, toM: 3100, alongMs: 2.2, periodS: 4.4 },
    { fromM: 3500, toM: 3900, upMs: -1 },
    { fromM: 4150, toM: 4650, alongMs: 2, periodS: 3.6 },
  ],
  environment: {
    altitudeM: 1200,
    temperatureC: -10,
    defaultWind: { baseHeadwindMs: 1.2, crosswindMs: 1.5, gustiness: 0.8 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Fictional; an endurance test for balance and a stress test for the geometry.',
    'Slope matched to the terminal glide (docs/physics.md §6). Calm stretches alternate with',
    'swinging wind, rising air and sinking air.',
  ],
};
