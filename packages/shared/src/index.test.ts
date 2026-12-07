import { describe, expect, it } from 'vitest';
import { createNoise1D, fractal } from './noise.ts';
import { airDensity, clamp, lerp } from './index.ts';
import { createRng, hashString } from './rng.ts';

describe('rng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createRng(1337);
    const b = createRng(1337);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('produces different sequences for different seeds', () => {
    const a = Array.from({ length: 8 }, () => createRng(1).next());
    const b = Array.from({ length: 8 }, () => createRng(2).next());
    expect(a).not.toEqual(b);
  });

  it('returns floats in range', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const r = rng.range(-5, 5);
      expect(r).toBeGreaterThanOrEqual(-5);
      expect(r).toBeLessThan(5);
    }
  });

  it('hashString is stable', () => {
    expect(hashString('planica')).toBe(hashString('planica'));
    expect(hashString('planica')).not.toBe(hashString('vikersund'));
  });
});

describe('noise', () => {
  it('is reproducible and bounded', () => {
    const a = createNoise1D(99);
    const b = createNoise1D(99);
    for (let i = 0; i < 50; i++) {
      const x = i * 0.37;
      expect(a.sample(x)).toBe(b.sample(x));
      expect(a.sample(x)).toBeGreaterThanOrEqual(-1.0000001);
      expect(a.sample(x)).toBeLessThanOrEqual(1.0000001);
    }
  });

  it('fractal stays bounded and reproducible', () => {
    const n = createNoise1D(5);
    const m = createNoise1D(5);
    for (let i = 0; i < 20; i++) {
      expect(fractal(n, i * 1.7)).toBe(fractal(m, i * 1.7));
      expect(Math.abs(fractal(n, i * 1.7))).toBeLessThanOrEqual(1.0000001);
    }
  });
});

describe('math', () => {
  it('clamps and lerps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
    expect(lerp(0, 10, 0.25)).toBe(2.5);
  });
});

describe('physics constants', () => {
  it('air density matches ISA sea level', () => {
    // ISA: 15 °C at sea level → ~1.225 kg/m³
    expect(airDensity(0, 15)).toBeCloseTo(1.225, 2);
    // Colder and higher altitude → denser air.
    expect(airDensity(0, -20)).toBeGreaterThan(airDensity(0, 15));
    expect(airDensity(1000, 15)).toBeLessThan(airDensity(0, 15));
  });
});
