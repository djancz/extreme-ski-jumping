import { createRng, hashString } from '@esj/shared';
import { seededLook } from './kits.ts';
import type { JumperLook } from './look.ts';

/**
 * The World Cup field of the game (Phase 13): fifty men and forty women. Their
 * order and nations follow the real standings after Engelberg, 20 December 2026.
 * The names are altered, and everything else about them (looks, traits) is drawn
 * from a seed: it says nothing about any real person.
 */
export interface AthleteTraits {
  push: number;
  glide: number;
  balance: number;
  landing: number;
}

export interface Athlete {
  id: string;
  name: string;
  nation: string;
  women: boolean;
  /** Place in the standings the field is seeded from, 1 = leader. */
  rank: number;
  look: JumperLook;
  /** −2…+2 each, adding up to zero (`Abilities` in `@esj/sim`). */
  traits: AthleteTraits;
}

const MEN = `
S. Embracher AUT|M. Lindvig NOR|M. Ortler AUT|R. Nikaida JPN|R. Zimmermeier AUT
R. Kobayama JPN|J. Hörndl AUT|A. Lanikšek SLO|I. Langmoen NOR|K. Sundalen NOR
D. Tschofenegg AUT|C. Aigmer AUT|S. Hauswerth SUI|K. Tomaszak POL|G. Deschwander SUI
H. Granerød NOR|N. Nakamuro JPN|D. Prevec SLO|A. Aigru EST|R. Imholz SUI
P. Reimund GER|P. Paschek GER|A. Aaltio FIN|V. Faubert FRA|R. Koudela CZE
J. Colbert USA|K. Bickley USA|A. Wellinghaus GER|J. Forfjord NOR|Y. Satomura JPN
P. Wąsik POL|S. Krafft AUT|T. Frantzen USA|T. Zajec SLO|H. Loeher USA
V. Zografov BUL|D. Vasiliev KAZ|L. Rother GER|K. Vagula EST|I. Mizerny KAZ
Y. Nakamori JPN|R. Oblakar SLO|K. Valtonen FIN|K. Peyer SUI|A. Gundersby NOR
J. Kesselring SUI|K. Jońca POL|N. Kytömaa FIN|K. Geigler GER|A. Zniszczak POL`;

const WOMEN = `
N. Prevec SLO|I. Midtskog NOR|E. Kvandahl NOR|Y. Itoi JPN|N. Maruyoshi JPN
A. Strømme NOR|A. Reischl GER|L. Fettinger AUT|G. Hansdal NOR|N. Vodnik SLO
A. Stratton CAN|F. Westerman SWE|J. Pagniez FRA|H. Traaserød NOR|P. Zheng CHN
S. Mattola FIN|S. Freytag GER|J. Rautio FIN|L. Görlach GER|H. Wiegler AUT
Y. Setoguchi JPN|A. Twardoch POL|S. Takanishi JPN|J. Malsinger ITA|A. Loutet CAN
R. Miyashima JPN|J. Mühlbauer AUT|M. Kovačec SLO|S. Arnetta SUI|A. Scharfenstein GER
T. Bodnar SLO|K. Komarc SLO|B. Deng CHN|K. Græsvik NOR|K. Kapustová SVK
J. Seyferth GER|Y. Satomi JPN|O. Thuren FIN|J. Johnston USA|K. Ulrychová CZE`;

/** Traits by seed: one or two strengths, paid for elsewhere. */
export function seededTraits(seed: number): AthleteTraits {
  const rng = createRng(seed);
  const keys: (keyof AthleteTraits)[] = ['push', 'glide', 'balance', 'landing'];
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [keys[i], keys[j]] = [keys[j]!, keys[i]!];
  }
  const shapes = [
    [2, 0, 0, -2],
    [2, 0, -1, -1],
    [1, 1, 0, -2],
    [1, 1, -1, -1],
    [1, 0, 0, -1],
    [2, 1, -1, -2],
  ];
  const shape = shapes[Math.floor(rng.next() * shapes.length)]!;
  const out: AthleteTraits = { push: 0, glide: 0, balance: 0, landing: 0 };
  keys.forEach((k, i) => (out[k] = shape[i]!));
  return out;
}

function field(list: string, prefix: string, women: boolean): Athlete[] {
  return list
    .trim()
    .split(/[|\n]/)
    .map((entry, i) => {
      const cut = entry.lastIndexOf(' ');
      const id = `${prefix}${String(i + 1).padStart(2, '0')}`;
      const nation = entry.slice(cut + 1);
      return {
        id,
        name: entry.slice(0, cut),
        nation,
        women,
        rank: i + 1,
        look: seededLook(nation, hashString(`look:${id}`), women),
        traits: seededTraits(hashString(`traits:${id}`)),
      };
    });
}

export const ATHLETES_MEN: readonly Athlete[] = field(MEN, 'm', false);
export const ATHLETES_WOMEN: readonly Athlete[] = field(WOMEN, 'w', true);

const BY_ID = new Map([...ATHLETES_MEN, ...ATHLETES_WOMEN].map((a) => [a.id, a]));

export function athleteById(id: string): Athlete | null {
  return BY_ID.get(id) ?? null;
}
