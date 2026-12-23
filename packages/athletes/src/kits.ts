import { createRng, type Rng } from '@esj/shared';
import {
  DEFAULT_LOOK,
  HAIR_COLORS,
  HELMET_PATTERNS,
  JUMPER_SKINS,
  SKI_PATTERNS,
  SUIT_PATTERNS,
  type HairStyle,
  type JumperLook,
} from './look.ts';

/**
 * Team colours by nation: main and second suit colour and the helmet. Taken from
 * the national flags, not from any real team's kit.
 */
export const KITS = {
  AUT: [0xc8102e, 0xffffff, 0xffffff],
  BUL: [0x00966e, 0xffffff, 0xd62612],
  CAN: [0xd80621, 0xffffff, 0xffffff],
  CHN: [0xde2910, 0xffde00, 0xffde00],
  CZE: [0x11457e, 0xd7141a, 0xffffff],
  DEN: [0xc8102e, 0xffffff, 0xffffff],
  EST: [0x0072ce, 0x15181c, 0xffffff],
  FIN: [0xffffff, 0x003580, 0x003580],
  FRA: [0x0055a4, 0xffffff, 0xef4135],
  GER: [0x1a1d22, 0xffce00, 0xdd0000],
  ISL: [0x02529c, 0xdc1e35, 0xffffff],
  ITA: [0x1c62b0, 0xffffff, 0x009246],
  JPN: [0xffffff, 0xbc002d, 0xbc002d],
  KAZ: [0x00abc2, 0xffec2d, 0xffec2d],
  NOR: [0xba0c2f, 0x00205b, 0x00205b],
  POL: [0xffffff, 0xdc143c, 0xdc143c],
  ROU: [0x002b7f, 0xfcd116, 0xfcd116],
  SLO: [0x3f9c35, 0x005da4, 0xffffff],
  SUI: [0xd52b1e, 0xffffff, 0xd52b1e],
  SVK: [0x0b4ea2, 0xee1c25, 0xffffff],
  SWE: [0x006aa7, 0xfecc00, 0xfecc00],
  TUR: [0xe30a17, 0xffffff, 0xffffff],
  UKR: [0x0057b7, 0xffd700, 0xffd700],
  USA: [0x20315f, 0xb22234, 0xffffff],
} as const satisfies Record<string, readonly [number, number, number]>;

export type KitNation = keyof typeof KITS;

/** Nations a jumper can start for, alphabetically by code. */
export const JUMPER_NATIONS = Object.keys(KITS) as KitNation[];

export function isKitNation(v: unknown): v is KitNation {
  return typeof v === 'string' && Object.hasOwn(KITS, v);
}

const LENSES = [0xe08a2c, 0x2f7bff, 0x8a4bd0, 0x2a2f36, 0x36a56b, 0xd9463a] as const;
const SKI_COLORS = [
  0xe23b2e, 0x1f6fff, 0xf4c430, 0x15181c, 0x2f9e57, 0xff7a1f, 0xf4f6f9, 0x7a3fb0,
] as const;

const pick = <T>(rng: Rng, list: readonly T[]): T =>
  list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;

/** Only the team colours of a nation, for putting them on an existing look. */
export function kitColors(
  nation: KitNation,
): Pick<JumperLook, 'suit' | 'suit2' | 'helmet' | 'helmet2'> {
  const [suit, suit2, helmet] = KITS[nation];
  return { suit, suit2, helmet, helmet2: helmet === suit ? suit2 : suit };
}

/**
 * A jumper of a nation: team colours, the rest drawn from the seed. The same seed
 * always gives the same person.
 */
export function seededLook(nation: string, seed: number, women = false): JumperLook {
  const rng = createRng(seed);
  const base = isKitNation(nation) ? kitColors(nation) : kitColors(pick(rng, JUMPER_NATIONS));
  // Team mates share the colours but not the cut.
  const swap = rng.next() < 0.3;
  const hair: HairStyle = women
    ? pick(rng, ['braid', 'long', 'braid', 'short'] as const)
    : pick(rng, ['short', 'short', 'none', 'short', 'long'] as const);
  const east = nation === 'JPN' || nation === 'CHN' || nation === 'KAZ';
  const skis = pick(rng, SKI_COLORS);
  return {
    ...DEFAULT_LOOK,
    ...base,
    ...(swap ? { suit: base.suit2, suit2: base.suit } : {}),
    pattern: pick(rng, SUIT_PATTERNS),
    helmetPattern: pick(rng, HELMET_PATTERNS),
    lens: pick(rng, LENSES),
    gloves: pick(rng, [0x161c24, 0xf0f2f5, base.suit2, 0x161c24]),
    boots: pick(rng, [0x20262e, 0x20262e, 0xe8ebef, base.suit2]),
    skis,
    skis2: skis === 0xf4f6f9 ? 0x15181c : 0xffffff,
    skiPattern: pick(rng, SKI_PATTERNS),
    skin:
      rng.next() < 0.94
        ? Math.floor(rng.next() * 3)
        : 3 + Math.floor(rng.next() * (JUMPER_SKINS.length - 3)),
    hair,
    hairColor: east ? 0 : Math.floor(rng.next() * (HAIR_COLORS.length - 1)),
    size: Math.round((women ? 0.94 + rng.next() * 0.05 : 0.97 + rng.next() * 0.07) * 1000) / 1000,
  };
}
