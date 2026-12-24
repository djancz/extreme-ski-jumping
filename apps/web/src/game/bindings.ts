import { msg, t } from '../i18n.ts';
/**
 * Remappable keyboard bindings (M42, design §12) — pure data layer.
 *
 * Every game key lives here as data: one action, one or more keys. The
 * defaults reproduce the historical hardcoded mapping exactly (including the
 * alias keys W/S and the B/L/Enter telemark cluster), so a player who never
 * opens the Controls panel plays exactly the game they played before.
 *
 * The UI writes through `withBinding`, which REFUSES conflicts instead of
 * stealing keys — the refusal names the action that owns the key so the
 * player can move it deliberately. Persistence follows the M41 codec
 * doctrine: stable-order JSON of deviations-only, junk in storage degrades
 * to the defaults, never to a broken input pipeline.
 *
 * Deliberately reserved (not offered for rebinding): Tab (menu/screen-reader
 * navigation lifeline), Escape (focus escape hatch), Backspace/Delete,
 * modifiers and function keys (browser shortcuts).
 */

export const BIND_ACTIONS = [
  'crouch',
  'pitchUp',
  'pitchDown',
  'vOpen',
  'telemark',
  'restart',
  'cycleCamera',
  'camera1',
  'camera2',
  'camera3',
  'camera4',
  'camera5',
  'camera6',
  'overlay',
  'stats',
  'theater',
  'mute',
  // Last on purpose: a key the player already claimed for another action wins.
  'ribbon',
  'gateLower',
  'gateRaise',
] as const;

export type BindAction = (typeof BIND_ACTIONS)[number];

/** action → its keys (KeyboardEvent.code). First action wins on conflicts. */
export type BindingMap = Record<BindAction, string[]>;

export const DEFAULT_BINDINGS: BindingMap = {
  crouch: ['Space'],
  pitchUp: ['ArrowUp', 'KeyW'],
  pitchDown: ['ArrowDown', 'KeyS'],
  vOpen: ['KeyV'],
  telemark: ['KeyB', 'KeyL', 'Enter'],
  restart: ['KeyR'],
  cycleCamera: ['KeyC'],
  camera1: ['Digit1'],
  camera2: ['Digit2'],
  camera3: ['Digit3'],
  camera4: ['Digit4'],
  camera5: ['Digit5'],
  camera6: ['Digit6'],
  overlay: ['KeyO'],
  stats: ['KeyP'],
  theater: ['KeyT'],
  mute: ['KeyM'],
  ribbon: ['KeyG'],
  gateLower: ['ArrowLeft'],
  gateRaise: ['ArrowRight'],
};

/** Human names for the Controls panel and conflict refusals. */
export const ACTION_LABELS: Record<BindAction, string> = {
  crouch: msg('crouch/takeoff'),
  pitchUp: msg('pitch up'),
  pitchDown: msg('pitch down'),
  vOpen: msg('V-style'),
  telemark: msg('telemark'),
  restart: msg('restart'),
  cycleCamera: msg('cycle camera'),
  camera1: msg('camera 1'),
  camera2: msg('camera 2'),
  camera3: msg('camera 3'),
  camera4: msg('camera 4'),
  camera5: msg('camera 5'),
  camera6: msg('camera 6'),
  overlay: msg('debug overlay'),
  stats: msg('record book'),
  theater: msg('replay theater'),
  mute: msg('mute sound'),
  ribbon: msg('flight ribbon'),
  gateLower: msg('lower start gate'),
  gateRaise: msg('higher start gate'),
};

const LETTERS = Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`);
const DIGITS = Array.from({ length: 10 }, (_, i) => `Digit${i}`);

/** Codes a player may claim. Everything else stays with the browser/menu. */
export const REBINDABLE_CODES: ReadonlySet<string> = new Set([
  ...LETTERS,
  ...DIGITS,
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Enter',
]);

export function isBindAction(v: string): v is BindAction {
  return (BIND_ACTIONS as readonly string[]).includes(v);
}

/** code → action, first action in BIND_ACTIONS order wins (validated maps
 *  have no conflicts; junk-decoded maps are resolved the same way the rest
 *  of the codec does: deterministically and in favor of the earlier entry). */
export function flattenBindings(map: BindingMap): Record<string, BindAction> {
  const flat: Record<string, BindAction> = {};
  for (const action of BIND_ACTIONS) {
    for (const code of map[action]) {
      if (!(code in flat)) flat[code] = action;
    }
  }
  return flat;
}

/** Codes bound by more than one action, in stable order (the UI refuses to
 *  create these; the decoder resolves them). */
export function bindingConflicts(map: BindingMap): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const action of BIND_ACTIONS) {
    for (const code of map[action]) {
      if (seen.has(code)) dupes.add(code);
      seen.add(code);
    }
  }
  return [...dupes];
}

/** Codes currently bound to any action (the old GAME_CODES, now derived). */
export function boundCodes(map: BindingMap): Set<string> {
  return new Set(Object.keys(flattenBindings(map)));
}

export interface RebindResult {
  map: BindingMap;
  /** Refusal reason shown to the player verbatim; null when accepted. */
  error: string | null;
}

/** Re-point one action to a single key. The key is REPLACED, not added:
 *  remapping an action drops its aliases (Reset restores them). Never
 *  mutates the input map, never steals another action's key. */
export function withBinding(map: BindingMap, action: BindAction, code: string): RebindResult {
  if (!REBINDABLE_CODES.has(code)) {
    return {
      map,
      error: t('{key} is reserved for browser or menu navigation', { key: codeLabel(code) }),
    };
  }
  const owner = flattenBindings(map)[code];
  if (owner !== undefined && owner !== action) {
    return {
      map,
      error: t('{key} already belongs to {action}', {
        key: codeLabel(code),
        action: t(ACTION_LABELS[owner]),
      }),
    };
  }
  const next: BindingMap = { ...map };
  next[action] = [code];
  return { map: next, error: null };
}

/** Actions whose keys differ from the defaults, in stable order — the
 *  honest "custom" list (matches the M41 deviations doctrine). */
export function customActions(map: BindingMap): BindAction[] {
  return BIND_ACTIONS.filter((a) => map[a].join() !== DEFAULT_BINDINGS[a].join());
}

export function encodeBindings(map: BindingMap): string {
  const out: Record<string, string[]> = {};
  for (const a of customActions(map)) out[a] = [...map[a]];
  return JSON.stringify(out);
}

/** Accepts whatever storage holds and always returns a playable map:
 *  unknown actions and codes are dropped, conflicts go first-wins, and an
 *  action emptied by conflict resolution keeps nothing (honest degradation
 *  — the Controls panel shows it as unbound instead of lying). */
export function decodeBindings(raw: string | null): BindingMap {
  const map: BindingMap = { ...DEFAULT_BINDINGS };
  if (!raw) return map;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return map;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return map;
  for (const [k, v] of Object.entries(parsed)) {
    if (!isBindAction(k) || !Array.isArray(v)) continue;
    const codes = v.filter((c): c is string => typeof c === 'string' && REBINDABLE_CODES.has(c));
    if (codes.length > 0) map[k] = codes;
  }
  const claimed = new Set<string>();
  for (const action of BIND_ACTIONS) {
    map[action] = map[action].filter((code) => {
      if (claimed.has(code)) return false;
      claimed.add(code);
      return true;
    });
  }
  return map;
}

/** Friendly key names for the panel and the help footer. */
export function codeLabel(code: string): string {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1]!;
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1]!;
  const special: Record<string, string> = {
    Space: t('Space'),
    Enter: 'Enter',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  return special[code] ?? code;
}

/** Slash-joined labels of an action's keys ('↑/W'), '—' when unbound. */
export function labelList(map: BindingMap, action: BindAction): string {
  return map[action].map(codeLabel).join('/') || '—';
}

/** One-line honest summary per customized action, for the custom chip. */
export function customSummary(map: BindingMap): string[] {
  return customActions(map).map((a) => `${t(ACTION_LABELS[a])} ${labelList(map, a)}`);
}
