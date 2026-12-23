import { DEFAULT_LOOK, isKitNation, readLook, type JumperLook } from '@esj/athletes';

/**
 * The player's own jumper: name, nation and looks, kept in this browser.
 * Presentation only; what a jumper can do lives in the athlete data.
 */
export interface MyJumper {
  /** Empty until the player names the jumper. */
  name: string;
  /** Country code, or empty. */
  nation: string;
  look: JumperLook;
}

export const JUMPER_KEY = 'esj-jumper';
export const JUMPER_NAME_MAX = 24;

export const DEFAULT_JUMPER: MyJumper = { name: '', nation: '', look: DEFAULT_LOOK };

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
  return {
    name: cleanName(o['name']).trim(),
    nation: isKitNation(o['nation']) ? o['nation'] : '',
    look: readLook(o['look']) ?? DEFAULT_LOOK,
  };
}

export function encodeJumper(j: MyJumper): string {
  return JSON.stringify({ name: j.name.trim(), nation: j.nation, look: j.look });
}
