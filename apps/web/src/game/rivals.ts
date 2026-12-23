import { ATHLETES_MEN, ATHLETES_WOMEN, type Athlete } from '@esj/athletes';
import { BOTS, type BotDef } from './meet.ts';

/**
 * Who the player competes against (Phase 13). `men` and `women` are the World Cup
 * field of `@esj/athletes`, strongest first; `classic` is the older invented
 * circuit, which careers begun before keep to their end.
 */
export type FieldKind = 'classic' | 'men' | 'women';

export function isFieldKind(v: unknown): v is FieldKind {
  return v === 'classic' || v === 'men' || v === 'women';
}

/** The field in order of strength, without the athlete the player has taken. */
export function fieldAthletes(kind: 'men' | 'women', taken: string | null): Athlete[] {
  return (kind === 'men' ? ATHLETES_MEN : ATHLETES_WOMEN).filter((a) => a.id !== taken);
}

/**
 * Skill at place `i` of `n` (0 = the leader): the measured 0.7 m elite anchor out
 * to a 6.5 m tail, attitude noise and missed telemarks widening the same way.
 */
export function placeSkill(
  i: number,
  n: number,
): Pick<BotDef, 'timingSigmaM' | 'alphaSigmaDeg' | 'telemarkSkipChance'> {
  const f = i / (n - 1);
  const half = Math.floor(n / 2);
  return {
    timingSigmaM: 0.7 + f * 5.8,
    alphaSigmaDeg: 1.0 + f * 2.6,
    telemarkSkipChance: i < half ? 0 : ((i - half) / (n - half - 1)) * 0.45,
  };
}

const asBot = (a: Athlete, skill: ReturnType<typeof placeSkill>): BotDef => ({
  name: a.name,
  country: a.nation,
  ...skill,
  athleteId: a.id,
  abilities: a.traits,
});

/** The strongest `size` of the field as computer jumpers. */
export function cupField(kind: 'men' | 'women', taken: string | null, size: number): BotDef[] {
  const list = fieldAthletes(kind, taken).slice(0, size);
  return list.map((a, i) => asBot(a, placeSkill(i, list.length)));
}

/** Places of the standings the five rivals of a small meet come from. */
const MEET_PLACES = [0, 3, 9, 16, 25];

/** Five rivals for a small meet: the skills of the old five, new faces. */
export function meetField(kind: FieldKind, taken: string | null): readonly BotDef[] {
  if (kind === 'classic') return BOTS;
  const list = fieldAthletes(kind, taken);
  return MEET_PLACES.map((p, i) => {
    const { timingSigmaM, alphaSigmaDeg, telemarkSkipChance } = BOTS[i]!;
    return asBot(list[p]!, { timingSigmaM, alphaSigmaDeg, telemarkSkipChance });
  });
}

/** The five names a career keeps head-to-head records with. */
export function careerRivals(kind: FieldKind): { name: string; country: string }[] {
  if (kind === 'classic') return BOTS.map((b) => ({ name: b.name, country: b.country }));
  return fieldAthletes(kind, null)
    .slice(0, 5)
    .map((a) => ({ name: a.name, country: a.nation }));
}
