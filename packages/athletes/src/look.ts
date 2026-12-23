/**
 * What a jumper looks like. Plain data, small enough to travel with a room
 * roster or a replay; the client turns it into a model. Every field is checked on
 * the way in (`readLook`), because looks arrive from other players and from files.
 */
export const SUIT_PATTERNS = ['plain', 'sides', 'yoke', 'split', 'hoops', 'slash'] as const;
export type SuitPattern = (typeof SUIT_PATTERNS)[number];

export const HELMET_PATTERNS = ['plain', 'stripe', 'crown', 'halves'] as const;
export type HelmetPattern = (typeof HELMET_PATTERNS)[number];

export const SKI_PATTERNS = ['plain', 'tips', 'bands', 'halves'] as const;
export type SkiPattern = (typeof SKI_PATTERNS)[number];

export const HAIR_STYLES = ['none', 'short', 'long', 'braid'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

/** Skin and hair are picked from these, by index. */
export const JUMPER_SKINS = [0xf6d5bb, 0xecc09b, 0xdca67d, 0xb9805a, 0x8a5a3b, 0x5f3d28] as const;
export const HAIR_COLORS = [0x2a1d16, 0x5a3a22, 0x9c6b3a, 0xd9b36a, 0xa8452a, 0x9a9a9a] as const;

export interface JumperLook {
  /** Colours are 0xRRGGBB. */
  suit: number;
  suit2: number;
  pattern: SuitPattern;
  helmet: number;
  helmet2: number;
  helmetPattern: HelmetPattern;
  /** Goggle lens. */
  lens: number;
  gloves: number;
  boots: number;
  skis: number;
  skis2: number;
  skiPattern: SkiPattern;
  /** Indices into JUMPER_SKINS and HAIR_COLORS. */
  skin: number;
  hair: HairStyle;
  hairColor: number;
  /** Body size, 1 = 1.78 m. */
  size: number;
}

export const SIZE_MIN = 0.93;
export const SIZE_MAX = 1.06;

/** The jumper everybody starts with. */
export const DEFAULT_LOOK: JumperLook = {
  suit: 0xff6a1a,
  suit2: 0x1c2a44,
  pattern: 'sides',
  helmet: 0x1f6fff,
  helmet2: 0xffffff,
  helmetPattern: 'stripe',
  lens: 0xe08a2c,
  gloves: 0x161c24,
  boots: 0x20262e,
  skis: 0xe23b2e,
  skis2: 0xffffff,
  skiPattern: 'tips',
  skin: 1,
  hair: 'short',
  hairColor: 1,
  size: 1,
};

const COLOR_KEYS = [
  'suit',
  'suit2',
  'helmet',
  'helmet2',
  'lens',
  'gloves',
  'boots',
  'skis',
  'skis2',
] as const satisfies readonly (keyof JumperLook)[];

const isColor = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffff;

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : fallback;

const index = (v: unknown, n: number, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n ? v : fallback;

/**
 * A look from untrusted data: known fields are taken when valid, everything else
 * falls back field by field. Null when it is not even an object.
 */
export function readLook(v: unknown, base: JumperLook = DEFAULT_LOOK): JumperLook | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: JumperLook = { ...base };
  for (const k of COLOR_KEYS) if (isColor(o[k])) out[k] = o[k];
  out.pattern = oneOf(SUIT_PATTERNS, o['pattern'], base.pattern);
  out.helmetPattern = oneOf(HELMET_PATTERNS, o['helmetPattern'], base.helmetPattern);
  out.skiPattern = oneOf(SKI_PATTERNS, o['skiPattern'], base.skiPattern);
  out.hair = oneOf(HAIR_STYLES, o['hair'], base.hair);
  out.skin = index(o['skin'], JUMPER_SKINS.length, base.skin);
  out.hairColor = index(o['hairColor'], HAIR_COLORS.length, base.hairColor);
  const size = o['size'];
  if (typeof size === 'number' && Number.isFinite(size))
    out.size = Math.round(Math.min(SIZE_MAX, Math.max(SIZE_MIN, size)) * 1000) / 1000;
  return out;
}

export function sameLook(a: JumperLook, b: JumperLook): boolean {
  return (Object.keys(DEFAULT_LOOK) as (keyof JumperLook)[]).every((k) => a[k] === b[k]);
}
