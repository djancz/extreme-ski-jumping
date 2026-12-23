import { CS } from './i18n-cs.ts';

/**
 * Game language (Phase 10). The English text stays in the code, where it is read
 * in context; `t()` looks the same sentence up in the Czech dictionary. No key
 * names to invent, no dependency, and a missing entry shows English instead of a
 * blank. `i18n.test.ts` fails when a sentence has no Czech, or the other way round.
 *
 * - `t('Land within {m} m', { m })` fills placeholders; English is untouched.
 * - `t('off|shadows')` — the part after `|` only tells two Czech words for one
 *   English word apart, it is never shown.
 * - A Czech entry may be `[one, few, many]`; the form follows the variable `n`.
 * - `msg('…')` marks a constant that is translated later, where it is shown.
 */
export type Lang = 'en' | 'cs';
export const LANGS: readonly Lang[] = ['en', 'cs'];
export const LANG_LABELS: Record<Lang, string> = { en: 'English', cs: 'Čeština' };
const LANG_KEY = 'esj-lang';

export type Vars = Record<string, string | number>;

let lang: Lang = 'en';

export function getLang(): Lang {
  return lang;
}

export function isLang(v: unknown): v is Lang {
  return (LANGS as readonly unknown[]).includes(v);
}

/** The saved choice wins; otherwise a Czech or Slovak browser starts in Czech. */
export function detectLang(saved: string | null, browser: readonly string[]): Lang {
  if (isLang(saved)) return saved;
  return /^(cs|sk)\b/i.test(browser[0] ?? '') ? 'cs' : 'en';
}

export function setLang(next: Lang, persist = true): void {
  lang = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  if (!persist) return;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    /* private mode: the choice lasts for this tab */
  }
}

/** Called once before the first render. */
export function initLang(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    /* private mode */
  }
  setLang(detectLang(saved, navigator.languages ?? [navigator.language]), false);
}

/** Czech plural form: 1 skok · 2–4 skoky · 0, 5+ and decimals skoků. */
export function pluralIndex(n: number): 0 | 1 | 2 {
  if (n === 1) return 0;
  return n >= 2 && n <= 4 && Number.isInteger(n) ? 1 : 2;
}

export function t(en: string, vars?: Vars): string {
  let s: string | undefined;
  if (lang === 'cs') {
    const e = CS[en];
    s = typeof e === 'string' ? e : e?.[pluralIndex(Number(vars?.['n'] ?? 0))];
  }
  if (s === undefined) {
    const bar = en.indexOf('|');
    s = bar === -1 ? en : en.slice(0, bar);
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Marks a constant for the dictionary; it is translated where it is shown. */
export const msg = (en: string): string => en;

/** A number for the player: fixed decimals, with a decimal comma in Czech. */
export function fx(v: number, digits: number): string {
  const s = v.toFixed(digits);
  return lang === 'cs' ? s.replace('.', ',') : s;
}

/** Physics labels are composed in `@esj/sim`, which knows no languages. */
const TUNING_LABELS: readonly [RegExp, string][] = [
  [/^lift ×(\S+) vs realistic$/, msg('lift ×{x} vs realistic')],
  [/^drag ×(\S+) vs realistic$/, msg('drag ×{x} vs realistic')],
  [/^gusts ×(\S+) vs realistic$/, msg('gusts ×{x} vs realistic')],
  [
    /^wider takeoff window \(τ (\S+) s vs realistic\)$/,
    msg('wider takeoff window (τ {x} s vs realistic)'),
  ],
  [
    /^landing forgiveness ↑ \(fall at (\S+) m\/s normal\)$/,
    msg('landing forgiveness ↑ (fall at {x} m/s normal)'),
  ],
  [
    /^gravity ×(\S+) — LABELED deviation, not record-legal$/,
    msg('gravity ×{x} — LABELED deviation, not record-legal'),
  ],
  [
    /^air density ×(\S+) — LABELED deviation, not record-legal$/,
    msg('air density ×{x} — LABELED deviation, not record-legal'),
  ],
];

export function tuningLabelText(label: string): string {
  for (const [re, en] of TUNING_LABELS) {
    const m = re.exec(label);
    if (m) return t(en, { x: lang === 'cs' ? m[1]!.replace('.', ',') : m[1]! });
  }
  return label;
}
