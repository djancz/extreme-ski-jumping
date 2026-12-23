import {
  athleteById,
  DEFAULT_LOOK,
  isKitNation,
  readLook,
  type Athlete,
  type JumperLook,
} from '@esj/athletes';
import { NO_ABILITIES, readAbilities, type Abilities } from '@esj/sim';
import { OWN_JUMPER } from './records.ts';

/**
 * Who the player jumps as, kept in this browser: a jumper of their own (name,
 * nation, looks, traits) or an athlete of the World Cup field.
 */
export interface MyJumper {
  /** Empty until the player names the jumper. */
  name: string;
  /** Country code, or empty. */
  nation: string;
  /** Which field the jumper races in. */
  women: boolean;
  look: JumperLook;
  traits: Abilities;
  /** Athlete taken from the field; null = the player's own jumper. */
  pick: string | null;
}

export const JUMPER_KEY = 'esj-jumper';
export const JUMPER_NAME_MAX = 24;

export const DEFAULT_JUMPER: MyJumper = {
  name: '',
  nation: '',
  women: false,
  look: DEFAULT_LOOK,
  traits: NO_ABILITIES,
  pick: null,
};

/** Names are shown to others, so control characters and overlong ones stay out. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex -- stripping control chars is the point
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, JUMPER_NAME_MAX);
}

/** Lenient decode: whatever is missing or damaged falls back field by field. */
export function decodeJumper(json: string | null): MyJumper {
  if (!json) return DEFAULT_JUMPER;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_JUMPER;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_JUMPER;
  const o = raw as Record<string, unknown>;
  const pick = o['pick'];
  return {
    name: cleanName(o['name']).trim(),
    nation: isKitNation(o['nation']) ? o['nation'] : '',
    women: o['women'] === true,
    look: readLook(o['look']) ?? DEFAULT_LOOK,
    traits: readAbilities(o['traits']) ?? NO_ABILITIES,
    pick: typeof pick === 'string' && athleteById(pick) ? pick : null,
  };
}

export function encodeJumper(j: MyJumper): string {
  return JSON.stringify({ ...j, name: j.name.trim() });
}

// ── names given to the athletes of the field ────────────────────────────────

/** Athlete id → the name this player wants to read. */
export type AthleteNames = Readonly<Record<string, string>>;

export const NAMES_KEY = 'esj-names';
const NAMES_FORMAT = 'esj-names-v1';

/** Names from storage or a file: known athletes with a usable name, else nothing. */
export function decodeNames(json: string | null): AthleteNames | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const o = raw as { format?: unknown; names?: unknown } | null;
  if (typeof o !== 'object' || o === null || o.format !== NAMES_FORMAT) return null;
  if (typeof o.names !== 'object' || o.names === null) return null;
  const out: Record<string, string> = {};
  for (const [id, v] of Object.entries(o.names)) {
    const name = cleanName(v).trim();
    if (athleteById(id) && name) out[id] = name;
  }
  return out;
}

export function encodeNames(names: AthleteNames): string {
  return JSON.stringify({ format: NAMES_FORMAT, names }, null, 1);
}

export function shownName(a: Pick<Athlete, 'id' | 'name'>, names: AthleteNames): string {
  return names[a.id] ?? a.name;
}

/** The jumper on the hill right now, whoever it is. */
export interface ActiveJumper {
  /** Key on the record boards. */
  key: string;
  name: string;
  nation: string;
  women: boolean;
  look: JumperLook;
  traits: Abilities;
}

export function activeJumper(j: MyJumper, names: AthleteNames): ActiveJumper {
  const a = j.pick ? athleteById(j.pick) : null;
  if (!a)
    return {
      key: OWN_JUMPER,
      name: j.name,
      nation: j.nation,
      women: j.women,
      look: j.look,
      traits: j.traits,
    };
  return {
    key: a.id,
    name: shownName(a, names),
    nation: a.nation,
    women: a.women,
    look: a.look,
    traits: a.traits,
  };
}
