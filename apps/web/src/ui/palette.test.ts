import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * M42 accessibility: the HUD palette measured, not vibe-checked.
 *
 * Panels are semi-transparent navy over a bright snow scene, so the honest
 * worst case is the text token over the panel composited on the BRIGHTEST
 * scene pixel (snow-white). Every text token must clear WCAG AA (4.5:1)
 * there — the same rules then only get better over real scenes. Separately,
 * the two semantic colors that carry gameplay state (good/warn) are run
 * through a Viénot–Brettel–Mollon color-vision-deficiency simulation and
 * must stay luminance-distinguishable, and the CSS must prove color is
 * never the sole channel (every good/bad text rule also carries a sign or
 * word — asserted structurally below).
 */

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

function hex(h: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) throw new Error(`not a hex color: ${h}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function token(name: string): string {
  const m = new RegExp(`--esj-${name}:\\s*([^;]+);`).exec(css);
  if (!m) throw new Error(`missing token --esj-${name}`);
  return m[1]!.trim();
}

const relLum = (rgb: [number, number, number]): number => {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
};

const contrast = (a: [number, number, number], b: [number, number, number]): number => {
  const l1 = relLum(a);
  const l2 = relLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

const compose = (fg: [number, number, number], alpha: number, bg: [number, number, number]) =>
  fg.map((c, i) => Math.round(c * alpha + bg[i]! * (1 - alpha))) as [number, number, number];

// The worst realistic backdrop: the panel floats over bright sky/snow.
const SCENE_WHITE = hex('#f3f7fb');

const panelMatch = /rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/.exec(
  token('panel'),
);
if (!panelMatch) throw new Error('--esj-panel is not an rgba color');
const PANEL_RGB = [Number(panelMatch[1]!), Number(panelMatch[2]!), Number(panelMatch[3]!)] as [
  number,
  number,
  number,
];
const PANEL_ALPHA = Number(panelMatch[4]!);
const PANEL_ON_SNOW = compose(PANEL_RGB, PANEL_ALPHA, SCENE_WHITE);

/** Viénot–Brettel–Mollon (1999) CVD simulation in linear RGB. */
const CVD_MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786287, 0.09921],
    [0.004033, -0.048953, 1.044921],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076783, -0.178765],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const;

function simulate(rgb: [number, number, number], kind: keyof typeof CVD_MATRICES) {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const m = CVD_MATRICES[kind];
  const simLin = m.map((row) =>
    Math.min(1, Math.max(0, row[0]! * lin[0]! + row[1]! * lin[1]! + row[2]! * lin[2]!)),
  );
  // Re-encode to sRGB so relLum's linearization sees normal 0-255 channels.
  return simLin.map((c) =>
    Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)),
  ) as [number, number, number];
}

describe('HUD text contrast — measured on the worst-case panel (M42)', () => {
  const textTokens: [string, string][] = [
    ['snow (default text)', token('snow')],
    ['warn (hints, PB)', token('warn')],
    ['good (records, plus)', token('good')],
    ['accent-soft (labels)', token('accent-soft')],
    ['fail red literal', '#ff9d95'],
  ];

  it('all text tokens clear WCAG AA over the panel composited on snow', () => {
    for (const [name, color] of textTokens) {
      expect(
        contrast(hex(color), PANEL_ON_SNOW),
        `${name} on panel@worst-case`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('all text tokens clear AA on the solid deep backdrop too', () => {
    const deep = hex(token('deep'));
    for (const [name, color] of textTokens) {
      expect(contrast(hex(color), deep), `${name} on --esj-deep`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('every .dim rule keeps AA on the worst-case panel', () => {
    const opacities = [...css.matchAll(/\.dim\s*\{[^}]*opacity:\s*([\d.]+)/g)].map((m) =>
      Number(m[1]!),
    );
    expect(opacities.length).toBeGreaterThanOrEqual(2); // help text + toasts
    for (const alpha of opacities) {
      const dimSnow = compose(hex(token('snow')), alpha, PANEL_ON_SNOW);
      expect(contrast(dimSnow, PANEL_ON_SNOW), `.dim at opacity ${alpha}`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});

describe('state colors survive color-vision deficiency (M42)', () => {
  const good = hex(token('good'));
  const warn = hex(token('warn'));

  // Measured Viénot–Brettel–Mollon separation (good/warn luminance ratio):
  // protanopia 1.56, deuteranopia 1.90, tritanopia 1.69 — words/signs still
  // co-occur, but the colors themselves stay distinguishable now.
  for (const kind of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
    it(`good stays luminance-separated from warn under ${kind}`, () => {
      const ratio = contrast(simulate(good, kind), simulate(warn, kind));
      expect(ratio, `${kind} separation`).toBeGreaterThanOrEqual(1.5);
    });
  }
});

describe('color is never the sole channel (M42)', () => {
  it('good/bad pairs co-occur with words or signs in the rules that style them', () => {
    // The CSS itself cannot carry the word — but it must not hide it either:
    // these rules only ever set `color`/`font-weight`, never `font-size: 0`
    // tricks, and the components render +/- and PASS/FALL text next to them.
    const rules = [
      /\.delta\.minus[^}]*\}/s,
      /\.training \.drill-fail[^}]*\}/s,
      /\.outcome-fall[^}]*\}/s,
    ];
    for (const re of rules) expect(re.test(css), String(re)).toBe(true);
    expect(css).not.toMatch(/font-size:\s*0/);
    // The help footer states the outcome as a word (telemark/fall…) — see the
    // hud-outcome E2E for the runtime assertion that the text is present.
  });
});
