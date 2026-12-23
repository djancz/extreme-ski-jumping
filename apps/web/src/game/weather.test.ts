import { describe, expect, it } from 'vitest';
import { isWeatherId, WEATHER_IDS, WEATHERS, weatherForAuto, type WeatherSpec } from './weather.ts';

const hex = /^#[0-9a-f]{6}$/;
const finite = (s: WeatherSpec): boolean =>
  [
    s.fogFarK,
    s.sunIntensity,
    s.sunAzimuthDeg,
    s.sunElevationDeg,
    s.hemiIntensity,
    s.exposure,
    s.snowfall,
    s.clouds,
    s.cloudTint,
    s.sunGlow,
    s.stars,
  ].every(Number.isFinite);

describe('weather (M26)', () => {
  it('every condition is fully specified and numerically safe', () => {
    for (const id of WEATHER_IDS) {
      const w = WEATHERS[id];
      expect(w.id).toBe(id);
      expect(w.label.length).toBeGreaterThan(0);
      for (const c of [
        w.skyZenith,
        w.skyHorizon,
        w.skyHaze,
        w.fogColor,
        w.sunColor,
        w.hemiSky,
        w.hemiGround,
      ])
        expect(c, `${id} color ${c}`).toMatch(hex);
      expect(finite(w), `${id} has non-finite params`).toBe(true);
      expect(w.sunIntensity).toBeGreaterThanOrEqual(0);
      expect(w.hemiIntensity).toBeGreaterThan(0);
      expect(w.fogFarK).toBeGreaterThan(0);
      expect(w.snowfall).toBeGreaterThanOrEqual(0);
      expect(w.snowfall).toBeLessThanOrEqual(1);
      expect(w.sunElevationDeg).toBeGreaterThan(0); // never below the horizon
    }
  });

  it('auto weather is deterministic per hill and a real condition', () => {
    expect(weatherForAuto('proto-100')).toBe(weatherForAuto('proto-100'));
    expect(weatherForAuto('vikersund-240')).toBe(weatherForAuto('vikersund-240'));
    for (const hill of [
      'rookie-valley',
      'proto-100',
      'oslo-134',
      'kulm-235',
      'vikersund-240',
      'planica-240',
      'abyss-5000',
    ]) {
      const id = weatherForAuto(hill);
      expect(isWeatherId(id), `${hill} → ${id}`).toBe(true);
    }
  });

  it('auto weather spreads across conditions over the catalog', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 400; i++) ids.add(weatherForAuto('hill-' + i));
    expect(ids.size).toBeGreaterThanOrEqual(4);
  });

  it('snowfall exists in the mix but is not the default identity', () => {
    expect(WEATHERS.snowfall.snowfall).toBe(1);
    expect(WEATHERS.clear.snowfall).toBe(0);
    expect(weatherForAuto('proto-100')).not.toBe('night'); // daytime default sanity
  });

  it('isWeatherId rejects foreign strings', () => {
    expect(isWeatherId('clear')).toBe(true);
    expect(isWeatherId('Clear')).toBe(false);
    expect(isWeatherId('hurricane')).toBe(false);
    expect(isWeatherId('')).toBe(false);
  });
});
