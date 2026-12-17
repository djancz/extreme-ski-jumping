/**
 * Procedural hill generation (M39). A seeded, pure-data hill FACTORY — never a
 * data source pretending to be a venue: every generated hill is category
 * 'fictional' with provenance 'seed', and carries no published scoring data
 * (M22 gate: fictional hills must not claim wind factors).
 *
 * The sampling rules implement the documented approximation-engine rules from
 * docs/hills/hill-catalog.md §"Hill construction rules" as the center line,
 * with every jitter envelope MEASURED from the hand-authored catalog (see
 * the constants below — run: `node packages/headless/src/cli.ts gen` for the
 * playability sweep over generated hills). K is sampled inside [95, 200] so
 * every rule below interpolates between its two documented anchors (K90/K200)
 * and never extrapolates beyond measured validation.
 */

import { createRng, hashString, type Rng } from '@esj/shared';
import type { HillDefinition } from './types.ts';
import { validateHill } from './validate.ts';

/** Id prefix for generated hills. The seed IS the hill's identity, so a
 *  replay or share referencing `proc:<seed>` rebuilds the exact same hill. */
export const PROC_ID_PREFIX = 'proc:';

/** Inclusive K range sampled — inside the rule anchors (K90–K200). */
export const GEN_K_MIN = 95;
export const GEN_K_MAX = 200;

// ── Measured catalog envelope (all ranges below come from HILL_CATALOG
//    geometry on 2026-12-17, excluding rookie-valley and abyss-5000;
//    center lines are the documented construction rules) ────────────────────

/** HS/K: catalog runs 1.067 (innsbruck-128) … 1.200 (planica-240). */
const HS_RATIO = [1.067, 1.2] as const;
/** Inrun angle rule: 25°@K90 → 28°@K200; catalog agrees within 0.1°. */
const INRUN_ANGLE_JITTER = 0.5;
/** Inrun length: catalog 82 m@K90 → 76–78 m@K200. */
const INRUN_LEN = { k90: 82, k200: 77, jitter: 2 } as const;
/** Friction: 0.05 up to K147, 0.042 on flying hills (catalog). */
const MU_NORMAL = 0.05;
const MU_FLYING = 0.042;
/** Transition radius rule: ≈ 0.73·K (catalog 0.728–0.733). */
const TRANSITION_K_FACTOR = 0.73;
/** Table: catalog is 10.5° (normal/large) / 10.7° (flying), length 6.8 m. */
const TABLE_ANGLE = { base: 10.5, flying: 10.7, jitter: 0.15 } as const;
const TABLE_LEN = [6.6, 7.0] as const;
/** Breakover rule: 28°@K90 → 36°@K200; catalog agrees within 0.1°. */
const BREAKOVER_JITTER = 0.5;
/** K-point angle: the catalog's VALIDATED centers form a hump, not the linear
 *  rule line — measured deviations from the documented 24.5°@K90→30°@K200
 *  rule: +0.0° (proto-100 K90, kulm/planica/vikersund K200) … +2.0…+3.1° at
 *  K116–K130 (the ten M11-validated hills). Generated hills follow that
 *  catalog center ± 0.75°. (The M39 sweep proved the linear rule mis-centers
 *  mid-K hills by ≈ −13 %, scattering σ1.2 medians up to ±17 % of K.) */
const K_CENTER = { k90: 0, k125: 2.8, k200: 0, jitter: 0.75 } as const;
/** Outrun arc radius / HS: catalog 3.0@K90 → ≈2.5@K130 → 1.9@K200. */
const OUTRUN_ARC_RATIO = { k90: 3.0, k130: 2.5, k200: 1.9, jitter: 0.12 } as const;
/** Flat outrun / HS: catalog 1.30@K90 → ≈1.0@K130 → 0.76@K200. */
const OUTRUN_FLAT_RATIO = { k90: 1.3, k200: 0.76, jitter: 0.12 } as const;
/** Environment: catalog altitude 130–1000 m, temp −10…0 °C. Typical headwind
 *  restricted to the catalog's VALIDATED band [1.0, 1.6] — every σ1.2-verified
 *  hill lives there; a zero-headwind regime was never validated against the
 *  K-placement rule and makes any angle center land short (M39 sweep). */
const ALTITUDE = [130, 1000] as const;
const TEMPERATURE = [-10, 0] as const;
const HEADWIND = [1.0, 1.6] as const;
const CROSSWIND = [0, 0.7] as const;
const GUSTINESS = [0.2, 1.3] as const;

const NAME_FRONT = [
  'Frost',
  'Raven',
  'Silver',
  'Gale',
  'Nord',
  'Echo',
  'Granite',
  'Mist',
  'Pine',
  'White',
  'Aurora',
  'Basalt',
  'Kestrel',
  'Iron',
  'Antler',
];
const NAME_BACK = [
  'fell',
  'ridge',
  'gap',
  'horn',
  'col',
  'spire',
  'bench',
  'gully',
  'pass',
  'saddle',
  'crown',
  'vein',
  'reach',
  'wall',
  'flight',
];

const lerp = (x: number, x0: number, y0: number, x1: number, y1: number): number =>
  y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Section-seeded stream: adding a field to one section never rewrites
 *  another section's draws, so already-published seeds keep their hills. */
const stream = (id: string, section: string): Rng =>
  createRng(hashString(`${section}:${id}`) ^ 0x3f9a1);

/**
 * Build the deterministic hill definition for a seed. Pure: same seed →
 * byte-identical definition, every engine, every run. Throws only on a
 * malformed seed or on violating its own invariants (validateHill is the
 * final gate — sampling ranges make that unreachable by design, and
 * generate.test.ts proves it across hundreds of seeds).
 */
export function generateHill(seed: number): HillDefinition {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error(`generateHill: seed must be an integer in 0..2^32-1, got ${seed}`);
  }
  const id = `${PROC_ID_PREFIX}${seed}`;

  const g = stream(id, 'geom');
  const kM = Math.round(g.range(GEN_K_MIN, GEN_K_MAX + 1));
  const hsM = Math.round(kM * g.range(HS_RATIO[0], HS_RATIO[1]));
  const flying = kM >= 150; // catalog: μ and table flip at the flying tier
  const inrunAngleDeg = round1(
    lerp(kM, 90, 25, 200, 28) + g.range(-INRUN_ANGLE_JITTER, INRUN_ANGLE_JITTER),
  );
  const inrunLengthM = round1(
    lerp(kM, 90, INRUN_LEN.k90, 200, INRUN_LEN.k200) + g.range(-INRUN_LEN.jitter, INRUN_LEN.jitter),
  );
  const transitionRadiusM = round1(TRANSITION_K_FACTOR * kM);
  const tableAngleDeg = round1(
    (flying ? TABLE_ANGLE.flying : TABLE_ANGLE.base) +
      g.range(-TABLE_ANGLE.jitter, TABLE_ANGLE.jitter),
  );
  const landingStartAngleDeg = round1(
    lerp(kM, 90, 28, 200, 36) + g.range(-BREAKOVER_JITTER, BREAKOVER_JITTER),
  );
  // Catalog-following K-point center (see K_CENTER), never above the knoll
  // angle minus a real breakover (the corner that would invert the profile is
  // clamped defensively — it is unreachable with these bands).
  const kCenter =
    kM <= 125
      ? lerp(kM, 90, K_CENTER.k90, 125, K_CENTER.k125)
      : lerp(kM, 125, K_CENTER.k125, 200, K_CENTER.k200);
  const landingAngleAtKDeg = Math.min(
    round1(lerp(kM, 90, 24.5, 200, 30) + kCenter + g.range(-K_CENTER.jitter, K_CENTER.jitter)),
    round1(landingStartAngleDeg - 1.2), // catalog's min breakover (lahti);
    // round1 keeps the 0.1° grid exact in floating point
  );
  const arcRatio =
    (kM <= 130
      ? lerp(kM, 90, OUTRUN_ARC_RATIO.k90, 130, OUTRUN_ARC_RATIO.k130)
      : lerp(kM, 130, OUTRUN_ARC_RATIO.k130, 200, OUTRUN_ARC_RATIO.k200)) +
    g.range(-OUTRUN_ARC_RATIO.jitter, OUTRUN_ARC_RATIO.jitter);
  const flatRatio =
    lerp(kM, 90, OUTRUN_FLAT_RATIO.k90, 200, OUTRUN_FLAT_RATIO.k200) +
    g.range(-OUTRUN_FLAT_RATIO.jitter, OUTRUN_FLAT_RATIO.jitter);

  const e = stream(id, 'env');
  const altitudeM = Math.round(e.range(ALTITUDE[0], ALTITUDE[1]));
  const temperatureC = round1(e.range(TEMPERATURE[0], TEMPERATURE[1]));
  const baseHeadwindMs = round2(e.range(HEADWIND[0], HEADWIND[1]));
  const crosswindMs = round2(e.range(CROSSWIND[0], CROSSWIND[1]));
  const gustiness = round2(e.range(GUSTINESS[0], GUSTINESS[1]));

  const n = stream(id, 'name');
  const name = `${NAME_FRONT[Math.floor(n.next() * NAME_FRONT.length)]}${
    NAME_BACK[Math.floor(n.next() * NAME_BACK.length)]
  } ${hsM}`;

  const def: HillDefinition = {
    id,
    name,
    country: 'ESJ',
    category: 'fictional',
    hsM,
    kM,
    geometry: {
      inrunAngleDeg,
      inrunLengthM,
      inrunFrictionMu: flying ? MU_FLYING : MU_NORMAL,
      transitionRadiusM,
      tableAngleDeg,
      tableLengthM: round1(g.range(TABLE_LEN[0], TABLE_LEN[1])),
      landingStartAngleDeg,
      landingAngleAtKDeg,
      outrunArcRadiusM: round1(arcRatio * hsM),
      outrunFlatLengthM: round1(flatRatio * hsM),
    },
    environment: {
      altitudeM,
      temperatureC,
      defaultWind: { baseHeadwindMs, crosswindMs, gustiness },
    },
    provenance: { hs: 'seed', k: 'seed', geometry: 'seed', environment: 'seed' },
    notes: [
      `Procedurally generated (M39) from seed ${seed} — fictional hill, not a real venue.`,
      'Rule line: docs/hills/hill-catalog.md §Hill construction rules (K90–K200 anchors);',
      'jitter envelopes measured from the hand-authored catalog; playability swept',
      'headlessly (packages/headless cli `gen`).',
    ],
  };
  validateHill(def);
  return def;
}
