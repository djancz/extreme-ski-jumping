import type { HillDefinition } from '../types.ts';

/**
 * Mühlenkopfschanze, Willingen (GER) — the largest regular large hill in the
 * world. HS147 / K130 verified (published infobox + FIS 2025-26 calendar);
 * the M7 ruleset research used this hill's published jury sheets as the
 * 11.70 pts/m/s wind-factor anchor. Geometry [~] validated headless 2026-12-07
 * (σ1.2 keyboard-human median 127.4 m = K−2.6 m, 100 % clean landings).
 */
export const willingen147: HillDefinition = {
  id: 'willingen-147',
  name: 'Mühlenkopf (Willingen) HS147',
  country: 'GER',
  category: 'large',
  hsM: 147,
  kM: 130,
  geometry: {
    inrunAngleDeg: 26.1,
    inrunLengthM: 80,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 95, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 30.9, // [~]
    landingAngleAtKDeg: 29.5, // [~] tuned +1.7° above the normal-hill rule — big HS−K gap
    outrunArcRadiusM: 355,
    outrunFlatLengthM: 148,
  },
  environment: {
    altitudeM: 680, // [~] Willingen (Upland) plateau
    temperatureC: -3,
    // [~] exposed plateau venue; gusty.
    defaultWind: { baseHeadwindMs: 1.5, crosswindMs: 0.5, gustiness: 1.3 },
  },
  scoring: { windFactorHeadMs: 11.7 },
  provenance: {
    hs: 'verified',
    k: 'verified',
    geometry: 'approximated',
    environment: 'approximated',
    scoring: 'verified',
  },
  notes: [
    'HS 147 / K 130 verified; largest Großschanze worldwide.',
    'Wind factor 11.70 pts/(m·s) head (tail 1.5× = 17.55) — Mühlenkopfschanze',
    'jury-sheet anchor (docs/scoring.md), attached to this hill (M22).',
    'Exit speed 26.4 m/s.',
  ],
};
