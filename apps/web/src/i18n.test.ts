import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HILL_CATALOG } from '@esj/hills';
import { ARCADE, SPORT, tuningLabels } from '@esj/sim';
import { CS } from './i18n-cs.ts';
import { detectLang, fx, pluralIndex, setLang, t, tuningLabelText } from './i18n.ts';

afterEach(() => setLang('en', false));

/** Every sentence handed to `t()` or `msg()` in the web client. */
function sentences(): Set<string> {
  const root = import.meta.dirname;
  const out = new Set<string>();
  for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(f) || f.includes('.test.') || f.endsWith('i18n-cs.ts')) continue;
    const src = readFileSync(join(root, f), 'utf8').replace(/^\s*(\*|\/\/).*$/gm, '');
    for (const m of src.matchAll(/\b(?:t|msg)\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g))
      out.add((m[1] ?? m[2]!).replace(/\\(['"])/g, '$1'));
  }
  return out;
}

/** Words that reach `t()` from data: hills, profiles, assists. */
const FROM_DATA = [
  ...Object.values(HILL_CATALOG).flatMap((h) => (h.tagline ? [h.tagline] : [])),
  ...['sport', 'realistic', 'arcade', 'extreme', 'sandbox', 'standard', 'beginner'],
];

const placeholders = (s: string): string => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();

describe('Czech dictionary', () => {
  const used = new Set([...sentences(), ...FROM_DATA]);

  it('covers every sentence in the code, and holds nothing else', () => {
    expect(used.size).toBeGreaterThan(400);
    expect([...used].filter((k) => !(k in CS))).toEqual([]);
    expect(Object.keys(CS).filter((k) => !used.has(k))).toEqual([]);
  });

  it('keeps the placeholders and never leaves a translation empty', () => {
    for (const [en, cs] of Object.entries(CS))
      for (const form of typeof cs === 'string' ? [cs] : cs) {
        expect(form.trim(), en).not.toBe('');
        expect(placeholders(form), en).toBe(placeholders(en));
      }
  });

  it('gives plural forms only to sentences with {n}', () => {
    for (const [en, cs] of Object.entries(CS))
      if (typeof cs !== 'string') expect(en).toContain('{n}');
  });
});

describe('t()', () => {
  it('is the English text itself in English, without the |context', () => {
    expect(t('Press {key} to go', { key: 'Space' })).toBe('Press Space to go');
    expect(t('off|shadows')).toBe('off');
    expect(fx(92.44, 1)).toBe('92.4');
  });

  it('speaks Czech with plurals and a decimal comma', () => {
    setLang('cs', false);
    expect([1, 3, 5, 0, 22].map((n) => t('{n} jumps', { n }))).toEqual([
      '1 skok',
      '3 skoky',
      '5 skoků',
      '0 skoků',
      '22 skoků',
    ]);
    expect(fx(92.44, 1)).toBe('92,4');
    expect(t('off|shadows')).toBe('vypnuté');
  });

  it('falls back to English for an unknown sentence', () => {
    setLang('cs', false);
    expect(t('Nobody translated this|ctx')).toBe('Nobody translated this');
  });

  it('counts like Czech does', () => {
    expect([1, 2, 4, 5, 11, 1.5].map(pluralIndex)).toEqual([0, 1, 1, 2, 2, 2]);
  });
});

describe('the starting language', () => {
  it('is the saved one, else the browser one, else English', () => {
    expect(detectLang('en', ['cs-CZ'])).toBe('en');
    expect(detectLang(null, ['cs-CZ', 'en'])).toBe('cs');
    expect(detectLang(null, ['sk'])).toBe('cs');
    expect(detectLang(null, ['en-US', 'cs'])).toBe('en');
    expect(detectLang('klingon', [])).toBe('en');
  });
});

describe('physics labels from the simulation', () => {
  it('are all translated', () => {
    setLang('cs', false);
    const labels = [
      ...tuningLabels(ARCADE),
      ...tuningLabels(SPORT, { gravityScale: 0.35, airDensityScale: 1.2 }),
    ];
    expect(labels.length).toBeGreaterThan(4);
    for (const l of labels) expect(tuningLabelText(l), l).not.toBe(l);
    expect(tuningLabelText('gravity ×0.35 — LABELED deviation, not record-legal')).toContain(
      '0,35',
    );
  });
});
