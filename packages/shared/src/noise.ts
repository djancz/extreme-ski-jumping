import { createRng, type Rng } from './rng.ts';

/**
 * Deterministic smooth 1-D value noise.
 *
 * Used for wind gusts and other spatially/temporally varying fields.
 * Sampling only depends on (seed, position), so any process with the same
 * seed reproduces the same field exactly.
 */
export interface Noise1D {
  /** Smooth noise value in [-1, 1] at continuous coordinate x. */
  sample(x: number): number;
}

export function createNoise1D(seed: number): Noise1D {
  // Precompute a lattice of random values; positions hash into the lattice.
  const SIZE = 1024;
  const rng: Rng = createRng(seed);
  const lattice = new Float64Array(SIZE);
  for (let i = 0; i < SIZE; i++) lattice[i] = rng.next() * 2 - 1;

  const at = (i: number): number => lattice[i & (SIZE - 1)] ?? 0;

  return {
    sample(x: number): number {
      const xi = Math.floor(x);
      const t = x - xi;
      // Smoothstep interpolation for C1 continuity.
      const u = t * t * (3 - 2 * t);
      const a = at(xi);
      const b = at(xi + 1);
      return a + (b - a) * u;
    },
  };
}

/** Fractal (multi-octave) variant of a Noise1D; still fully deterministic. */
export function fractal(
  noise: Noise1D,
  x: number,
  octaves = 3,
  lacunarity = 2,
  gain = 0.5,
): number {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise.sample(x * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}
