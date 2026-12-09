import type { HillDefinition } from '../types.ts';

/**
 * Wielka Krokiew im. Stanisława Marusarza, Zakopane (POL) — natural hill, no
 * inrun tower. K125 / HS140 verified (published hill specification), site at
 * ~1050 m a.s.l. Geometry [~] validated headless 2026-12-07 (σ1.2
 * keyboard-human median 122.5 m = K−2.5 m, 100 % clean landings).
 */
export const zakopane140: HillDefinition = {
  id: 'zakopane-140',
  name: 'Wielka Krokiew (Zakopane) HS140',
  country: 'POL',
  category: 'large',
  hsM: 140,
  kM: 125,
  geometry: {
    inrunAngleDeg: 26.0,
    inrunLengthM: 81,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 91, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 30.5, // [~]
    landingAngleAtKDeg: 29.3, // [~] validated headless (thin air: tuned like K125 peers)
    outrunArcRadiusM: 348,
    outrunFlatLengthM: 146,
  },
  environment: {
    altitudeM: 1000, // [V site ~1050 m; valley floor value rounded [~]]
    temperatureC: -5,
    // [~] forest-sheltered natural hill: often near-calm with sudden gusts.
    defaultWind: { baseHeadwindMs: 1.0, crosswindMs: 0.4, gustiness: 1.3 },
  },
  scoring: { windFactorHeadMs: 10.8 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'K 125 / HS 140 verified; site elevation ~1050 m → thin air (more drag AND lift lost).',
    'Wind factor 10.80 pts/(m·s) head (tail 1.5× = 16.20) — Wielka Krokiew sheets,',
    'WC 2025/26 + CC Mar 2026 Hill Data blocks.',
    'Exit speed 26.4 m/s.',
  ],
};
