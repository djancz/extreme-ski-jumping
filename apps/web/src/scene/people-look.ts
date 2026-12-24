import type { Rng } from '@esj/shared';
import { NATIONS, isNation } from './flags.ts';

/**
 * Who stands at the hill: clothes, build and temper of one person, drawn from a
 * seeded stream. Pure data, no Three.js; `people.ts` turns it into meshes. The
 * palette fields are indices, which is what the shader reads per instance.
 */

/** Winter jackets, weighted toward dark and navy like a real crowd, with
 *  red, white and yellow accents. */
export const CROWD_COLORS = [
  0x2b3038, 0x2b3038, 0x323b4d, 0x34476b, 0x34476b, 0x9e3a34, 0xb8443b, 0xe4e7eb, 0xd8dde3,
  0x5f6f84, 0xd2a73f, 0x6d2f35, 0x2f6a5b, 0x7d8f3a, 0xc96a2b, 0x7a4f8a,
];

export const SKIN_COLORS = [0xf2cdb0, 0xe8b993, 0xdba57c, 0xc58a62, 0x94613f, 0x6b432c];
export const PANTS_COLORS = [0x1d2129, 0x272d38, 0x2c3a55, 0x3a3f47, 0x4a4238, 0x20242b];
/** Hats, scarves and gloves; the hair colours from `HAIR_FROM` on are bare heads. */
export const ACCENT_COLORS = [
  0x23282f, 0xc4302b, 0x2b3550, 0xf0f2f5, 0x1f4fa8, 0x8a8f98, 0xe0b02c, 0x3d4a3a, 0xd8662a,
  0xb03a6b, 0x6fa6d6, 0x4a3323, 0x2a1d16, 0xa77f4c, 0x8d8a86,
];
export const HAIR_FROM = 11;

/** What a person does while nothing happens; everybody joins a big cheer. */
export const MOODS = { idle: 0, clap: 1, wave: 2, cheer: 3, flag: 4 } as const;
export type Mood = (typeof MOODS)[keyof typeof MOODS];

export interface PersonLook {
  /** Jacket (sRGB hex). */
  color: number;
  skin: number;
  pants: number;
  hat: number;
  scarf: number;
  /** Height scale (1 = 1.74 m) and breadth on top of it. */
  s: number;
  b: number;
  mood: Mood;
  /** 0..1: how readily this person jumps up at a good landing. */
  energy: number;
  /** 0..1 offset of all their movements. */
  phase: number;
  /** Index into NATIONS, or −1 without a flag. */
  flag: number;
  /** Two-tone jacket: shoulders in the scarf's colour. */
  yoke: boolean;
}

/** A person standing somewhere. */
export interface PlacedPerson extends PersonLook {
  x: number;
  y: number;
  z: number;
  /** Where they look: rotation about y, 0 = +z. */
  yaw: number;
}

/** Yaw that turns a person at (x, z) toward a point. */
export const facing = (x: number, z: number, tx: number, tz: number): number =>
  Math.atan2(tx - x, tz - z);

const pick = (rng: Rng, n: number): number => Math.min(n - 1, Math.floor(rng.next() * n));

/** Nations whose fans travel to ski jumping. */
const TRAVELLERS = ['AUT', 'GER', 'NOR', 'POL', 'SLO', 'JPN', 'FIN', 'CZE', 'SUI', 'ITA', 'USA'];

/** One person of a crowd at a venue in `country`. */
export function drawPerson(rng: Rng, country: string | undefined): PersonLook {
  const child = rng.next() < 0.09;
  const temper = rng.next();
  const holds = rng.next();
  const bare = rng.next() < 0.22;
  const home = rng.next() < 0.6 && isNation(country) ? country : TRAVELLERS[pick(rng, 11)]!;
  const mood: Mood =
    holds < 0.075
      ? MOODS.flag
      : temper < 0.68
        ? MOODS.idle
        : temper < 0.88
          ? MOODS.clap
          : temper < 0.96
            ? MOODS.wave
            : MOODS.cheer;
  return {
    color: CROWD_COLORS[pick(rng, CROWD_COLORS.length)]!,
    skin: rng.next() < 0.86 ? pick(rng, 3) : 3 + pick(rng, 3),
    pants: pick(rng, PANTS_COLORS.length),
    // Squared draw: dark hats are the common ones.
    hat: bare
      ? HAIR_FROM + pick(rng, ACCENT_COLORS.length - HAIR_FROM)
      : Math.min(HAIR_FROM - 1, Math.floor(rng.next() ** 1.5 * HAIR_FROM)),
    scarf: pick(rng, HAIR_FROM),
    s: child ? 0.64 + rng.next() * 0.16 : 0.9 + rng.next() * 0.17,
    b: 0.93 + rng.next() * 0.2,
    mood,
    energy: 0.25 + rng.next() * 0.75,
    phase: rng.next(),
    flag: mood === MOODS.flag ? NATIONS.indexOf(home as (typeof NATIONS)[number]) : -1,
    yoke: rng.next() < 0.3,
  };
}

/**
 * How the crowd takes a landing, 0..1: nothing for a fall, polite applause short
 * of K, everybody up for a jump to the hill size; a telemark lifts it.
 */
export function crowdCheer(outcome: string, distanceM: number, kM: number, hsM: number): number {
  if (outcome === 'fall' || outcome === 'crash') return 0;
  const reach = (distanceM - kM * 0.85) / Math.max(1, hsM - kM * 0.85);
  const level = 0.3 + 0.55 * Math.min(1, Math.max(0, reach)) + (outcome === 'telemark' ? 0.15 : 0);
  return Math.min(1, level);
}
