import type { QualityTier } from '../scene/scene.ts';
import { fx, t } from '../i18n.ts';

/**
 * M41 advanced graphics: the three tiers stay as presets, and each
 * presentation feature can additionally be overridden by hand. Pure data
 * logic — the scene consumes the resolved settings, the HUD renders the
 * overrides and lists the deviations honestly ("custom — shadows off").
 * Nothing here touches physics, scoring or records: like camera choice,
 * graphics settings are presentation-only state.
 */

/** Shadow casting: follow the tier, or force it on/off. */
export type ShadowTweak = 'auto' | 'on' | 'off';
/** World dressing (forest, stands, crowd, banners): full, thinner, or gone. */
export type DressingTweak = 'auto' | 'sparse' | 'off';
/** Snowfall weather effect: follow the weather, or suppress flakes. */
export type SnowTweak = 'auto' | 'off';

/** The green flight-guide ribbon: shown, or hidden for a clean sky. */
export type RibbonTweak = 'auto' | 'off';

/** Render-scale caps offered in the UI, as strings (select values). */
export const RENDER_SCALES = ['auto', '0.5', '0.75', '1', '1.5', '2'] as const;
export type RenderScaleTweak = (typeof RENDER_SCALES)[number];

export interface GraphicsTweaks {
  shadows: ShadowTweak;
  renderScale: RenderScaleTweak;
  dressing: DressingTweak;
  snow: SnowTweak;
  ribbon: RibbonTweak;
}

export const DEFAULT_TWEAKS: GraphicsTweaks = {
  shadows: 'auto',
  renderScale: 'auto',
  dressing: 'auto',
  snow: 'auto',
  ribbon: 'auto',
};

export type TweakKey = keyof GraphicsTweaks;

const VALUES: Record<TweakKey, readonly string[]> = {
  shadows: ['auto', 'on', 'off'],
  renderScale: RENDER_SCALES,
  dressing: ['auto', 'sparse', 'off'],
  snow: ['auto', 'off'],
  ribbon: ['auto', 'off'],
};

export function isTweakKey(k: string): k is TweakKey {
  return Object.hasOwn(VALUES, k);
}

export function isTweakValue(k: TweakKey, v: string): boolean {
  return VALUES[k].includes(v);
}

/** Fully-resolved presentation settings the scene applies verbatim. */
export interface GraphicsSettings {
  /** Device-pixel-ratio ceiling; the scene still clamps by the real DPR. */
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Tier whose density budgets the dressing plan follows. */
  envTier: QualityTier;
  /** Multiplier on those budgets; 0 removes the dressing entirely. */
  dressingScale: number;
  /** false suppresses snowfall regardless of weather staging. */
  snow: boolean;
  /** false hides the flight-guide ribbon (the α gauge still guides). */
  ribbon: boolean;
}

/** What the tier alone means — the preset the tweaks are measured against. */
export function tierSettings(tier: QualityTier): GraphicsSettings {
  return {
    pixelRatioCap: tier === 'high' ? 2 : tier === 'medium' ? 1.5 : 1,
    shadows: tier !== 'low',
    shadowMapSize: tier === 'high' ? 2048 : 1024,
    envTier: tier,
    dressingScale: 1,
    snow: true,
    ribbon: true,
  };
}

/** Sparse dressing keeps layout and identity but thins the instance counts. */
const SPARSE_SCALE = 0.4;

export interface ResolvedGraphics {
  settings: GraphicsSettings;
  /**
   * Human-readable overrides that actually differ from the tier preset —
   * empty exactly when the tweaks are invisible. The HUD shows these under
   * a "custom" chip so the tier label can never pose as the whole truth.
   */
  deviations: string[];
}

export function resolveGraphics(tier: QualityTier, tweaks: GraphicsTweaks): ResolvedGraphics {
  const preset = tierSettings(tier);
  const s: GraphicsSettings = { ...preset };
  if (tweaks.shadows !== 'auto') s.shadows = tweaks.shadows === 'on';
  if (tweaks.renderScale !== 'auto') s.pixelRatioCap = Number.parseFloat(tweaks.renderScale);
  if (tweaks.dressing !== 'auto') s.dressingScale = tweaks.dressing === 'sparse' ? SPARSE_SCALE : 0;
  if (tweaks.snow === 'off') s.snow = false;
  if (tweaks.ribbon === 'off') s.ribbon = false;

  const deviations: string[] = [];
  if (s.shadows !== preset.shadows)
    deviations.push(s.shadows ? t('shadows forced on') : t('shadows off'));
  if (s.pixelRatioCap !== preset.pixelRatioCap)
    deviations.push(
      t('{x}× render scale', {
        x: fx(s.pixelRatioCap, s.pixelRatioCap % 1 ? 2 : 0).replace(/0$/, ''),
      }),
    );
  if (s.dressingScale !== preset.dressingScale)
    deviations.push(s.dressingScale === 0 ? t('dressing off') : t('sparse dressing'));
  if (s.snow !== preset.snow) deviations.push(t('snowfall off'));
  if (s.ribbon !== preset.ribbon) deviations.push(t('flight ribbon hidden'));
  return { settings: s, deviations };
}

/** Stable serialization: only non-default entries, in declaration order. */
export function encodeTweaks(t: GraphicsTweaks): string {
  const entries = (Object.keys(DEFAULT_TWEAKS) as TweakKey[])
    .filter((k) => t[k] !== DEFAULT_TWEAKS[k])
    .map((k) => `"${k}":"${t[k]}"`);
  return `{${entries.join(',')}}`;
}

/** Lenient decode: corrupt or unknown data falls back to tier presets. */
export function decodeTweaks(json: string | null): GraphicsTweaks {
  const t: GraphicsTweaks = { ...DEFAULT_TWEAKS };
  if (!json) return t;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return t;
  }
  if (typeof raw !== 'object' || raw === null) return t;
  for (const [k, v] of Object.entries(raw)) {
    if (isTweakKey(k) && typeof v === 'string' && isTweakValue(k, v))
      (t as Record<TweakKey, string>)[k] = v; // per-key validated above
  }
  return t;
}
