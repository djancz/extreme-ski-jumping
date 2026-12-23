import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TWEAKS,
  RENDER_SCALES,
  decodeTweaks,
  encodeTweaks,
  isTweakKey,
  isTweakValue,
  resolveGraphics,
  tierSettings,
  type GraphicsTweaks,
} from './graphics.ts';

const tweak = (patch: Partial<GraphicsTweaks>): GraphicsTweaks => ({
  ...DEFAULT_TWEAKS,
  ...patch,
});

describe('tier presets (M41)', () => {
  it('matches the historical three-tier behaviour', () => {
    expect(tierSettings('low')).toEqual({
      pixelRatioCap: 1,
      shadows: false,
      shadowMapSize: 1024,
      envTier: 'low',
      dressingScale: 1,
      snow: true,
      ribbon: true,
    });
    expect(tierSettings('medium').pixelRatioCap).toBe(1.5);
    expect(tierSettings('medium').shadows).toBe(true);
    expect(tierSettings('high')).toMatchObject({ pixelRatioCap: 2, shadowMapSize: 2048 });
  });
});

describe('resolveGraphics — tweaks over presets', () => {
  it('auto everywhere reproduces the preset with zero deviations', () => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      const r = resolveGraphics(tier, DEFAULT_TWEAKS);
      expect(r.settings).toEqual(tierSettings(tier));
      expect(r.deviations).toEqual([]);
    }
  });

  it('shadow overrides beat the tier and report honestly', () => {
    const off = resolveGraphics('medium', tweak({ shadows: 'off' }));
    expect(off.settings.shadows).toBe(false);
    expect(off.deviations).toEqual(['shadows off']);
    const on = resolveGraphics('low', tweak({ shadows: 'on' }));
    expect(on.settings.shadows).toBe(true);
    expect(on.deviations).toEqual(['shadows forced on']);
    // medium already has shadows on — forcing it is invisible, so no claim.
    expect(resolveGraphics('medium', tweak({ shadows: 'on' })).deviations).toEqual([]);
  });

  it('render scale caps follow the tweak, presets read as auto', () => {
    expect(resolveGraphics('high', tweak({ renderScale: '0.5' })).settings.pixelRatioCap).toBe(0.5);
    expect(resolveGraphics('high', tweak({ renderScale: '2' })).deviations).toEqual([]);
    const r = resolveGraphics('low', tweak({ renderScale: '1.5' }));
    expect(r.settings.pixelRatioCap).toBe(1.5);
    expect(r.deviations).toEqual(['1.5× render scale']);
  });

  it('dressing maps to scale factors with honest labels', () => {
    expect(resolveGraphics('medium', tweak({ dressing: 'off' })).settings.dressingScale).toBe(0);
    expect(resolveGraphics('medium', tweak({ dressing: 'sparse' })).settings.dressingScale).toBe(
      0.4,
    );
    expect(resolveGraphics('medium', tweak({ dressing: 'off' })).deviations).toEqual([
      'dressing off',
    ]);
    expect(resolveGraphics('medium', tweak({ dressing: 'sparse' })).deviations).toEqual([
      'sparse dressing',
    ]);
  });

  it('snowfall off suppresses weather snow and deviates from every tier', () => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      const r = resolveGraphics(tier, tweak({ snow: 'off' }));
      expect(r.settings.snow).toBe(false);
      expect(r.deviations).toContain('snowfall off');
    }
  });

  it('hides the flight ribbon on every tier and says so (Phase 8)', () => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      const r = resolveGraphics(tier, { ...DEFAULT_TWEAKS, ribbon: 'off' });
      expect(r.settings.ribbon).toBe(false);
      expect(r.deviations).toEqual(['flight ribbon hidden']);
    }
  });

  it('stacks multiple overrides, reporting each deviation', () => {
    const r = resolveGraphics(
      'medium',
      tweak({ shadows: 'off', renderScale: '0.75', dressing: 'sparse', snow: 'off' }),
    );
    expect(r.settings).toMatchObject({
      shadows: false,
      pixelRatioCap: 0.75,
      dressingScale: 0.4,
      snow: false,
      envTier: 'medium', // density budgets still follow the tier
    });
    expect(r.deviations).toEqual([
      'shadows off',
      '0.75× render scale',
      'sparse dressing',
      'snowfall off',
    ]);
  });

  it('never mutates the input tweaks', () => {
    const t = tweak({ shadows: 'off' });
    resolveGraphics('high', t);
    expect(t).toEqual(tweak({ shadows: 'off' }));
  });
});

describe('tweak codec — persistence must survive junk', () => {
  it('serializes only non-default entries, in a stable order', () => {
    expect(encodeTweaks(DEFAULT_TWEAKS)).toBe('{}');
    expect(encodeTweaks(tweak({ snow: 'off', shadows: 'on' }))).toBe(
      '{"shadows":"on","snow":"off"}',
    );
  });

  it('round-trips every valid combination', () => {
    const full = tweak({
      shadows: 'off',
      renderScale: '1.5',
      dressing: 'sparse',
      snow: 'off',
    });
    expect(decodeTweaks(encodeTweaks(full))).toEqual(full);
    expect(decodeTweaks(encodeTweaks(DEFAULT_TWEAKS))).toEqual(DEFAULT_TWEAKS);
  });

  it('falls back to defaults on corrupt data, keeps only valid entries', () => {
    expect(decodeTweaks(null)).toEqual(DEFAULT_TWEAKS);
    expect(decodeTweaks('not json')).toEqual(DEFAULT_TWEAKS);
    expect(decodeTweaks('[]')).toEqual(DEFAULT_TWEAKS);
    expect(decodeTweaks('"medium"')).toEqual(DEFAULT_TWEAKS);
    const partial = decodeTweaks('{"dressing":"sparse","shadows":"purple","bogus":1}');
    expect(partial).toEqual(tweak({ dressing: 'sparse' }));
  });
});

describe('value guards', () => {
  it('accepts only the documented vocabularies', () => {
    expect(isTweakKey('shadows')).toBe(true);
    expect(isTweakKey('gravity')).toBe(false);
    expect(isTweakValue('shadows', 'auto')).toBe(true);
    expect(isTweakValue('shadows', 'maybe')).toBe(false);
    expect(isTweakValue('snow', 'on')).toBe(false); // snow is auto|off
    expect(isTweakValue('dressing', 'sparse')).toBe(true);
    for (const v of RENDER_SCALES) expect(isTweakValue('renderScale', v)).toBe(true);
    expect(isTweakValue('renderScale', '3')).toBe(false);
  });
});
