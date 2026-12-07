import type { HillDefinition } from '../types.ts';

/**
 * Local HS100 prototype hill — the Phase-1 calibration vehicle ("proto-100").
 * HS/K typical of normal hills [~]; profile reconstructed from standard design rules.
 */
export const proto100: HillDefinition = {
  id: 'proto-100',
  name: 'Local Training Hill HS100',
  country: 'ESJ',
  category: 'normal',
  hsM: 100,
  kM: 90,
  geometry: {
    inrunAngleDeg: 25,
    inrunLengthM: 82,
    inrunFrictionMu: 0.12, // [seed] lumped friction incl. technique/aero losses; M3 calibration
    transitionRadiusM: 66, // ≈0.73·K design rule [~]
    tableAngleDeg: 10.5, // FIS range 9.7–11 [V rule]
    tableLengthM: 6.8,
    landingAngleAtKDeg: 32, // [~] typical normal-hill landing angle at K
    landingEndAngleDeg: 33.2, // [~] parabola reaches this just before HS=100
    outrunArcRadiusM: 300,
    outrunFlatLengthM: 130,
  },
  environment: {
    altitudeM: 600,
    temperatureC: -5,
    defaultWind: { baseHeadwindMs: 0.5, crosswindMs: 0.3, gustiness: 1 },
  },
  provenance: {
    hs: 'approximated',
    k: 'approximated',
    geometry: 'approximated',
    environment: 'approximated',
  },
  notes: [
    'Calibration prototype: exit-speed target 24–25.5 m/s (docs/physics.md §7).',
    'Inrun vertical drop designed at ~1.6× the ideal drop for target exit speed.',
  ],
};
