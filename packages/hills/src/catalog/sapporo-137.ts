import type { HillDefinition } from '../types.ts';

/**
 * Ōkurayama Ski Jump Stadium, Sapporo (JPN) — Okurayama HS137 (FIS calendar).
 * K123 widely published but the English infobox lists two configurations, so
 * K carries [~] here. Cold, calm venue. Geometry [~] validated headless
 * 2026-12-07 (σ1.2 keyboard-human median 120.0 m = K−2.4 %, 100 % clean landings).
 */
export const sapporo137: HillDefinition = {
  id: 'sapporo-137',
  name: 'Ōkurayama (Sapporo) HS137',
  country: 'JPN',
  category: 'large',
  hsM: 137,
  kM: 123,
  geometry: {
    inrunAngleDeg: 25.9,
    inrunLengthM: 81,
    inrunFrictionMu: 0.05, // [seed]
    transitionRadiusM: 90, // ≈0.73·K [~]
    tableAngleDeg: 10.5,
    tableLengthM: 6.8,
    landingStartAngleDeg: 30.4, // [~]
    landingAngleAtKDeg: 28.1, // [~] validated headless
    outrunArcRadiusM: 345,
    outrunFlatLengthM: 145,
  },
  environment: {
    altitudeM: 200, // [~] Ōkurayama park
    temperatureC: -8, // [~] notorious January cold
    // [~] cold, settled air; calm sessions are the norm.
    defaultWind: { baseHeadwindMs: 1.3, crosswindMs: 0.4, gustiness: 0.9 },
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
    'HS 137 / K 123 verified (WC Okurayama sheets 2025 + 2026 Hill Data; earlier',
    'sources listed two K configurations).',
    'Wind factor 10.80 pts/(m·s) head (tail 1.5× = 16.20) — same sheets.',
    'Cold air (−8 °C, ~200 m) → denser air than Alpine venues: slightly more drag and lift.',
    'Exit speed 26.1 m/s.',
  ],
};
