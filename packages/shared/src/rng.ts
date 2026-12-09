/**
 * Deterministic pseudo-random number generation.
 *
 * All randomness in the simulation MUST flow through a seeded Rng instance.
 * Never use Math.random() in @esj/sim or anywhere that affects simulation
 * state — it would break replays, headless validation and server-side checks.
 */

/** Splitmix64-style 32-bit hash: turns an integer seed into well-mixed state words. */
function splitmix32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    let t = Math.imul(a ^ (a >>> 16), 0x21f0aaad) >>> 0;
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97) >>> 0;
    t = (t ^ (t >>> 15)) >>> 0;
    return t;
  };
}

/**
 * Small Fast Counter (sfc32) — a fast, high-quality 32-bit PRNG.
 * Deterministic across JS engines: it uses only integer ops and divisions.
 *
 * NOTE: this is the CORRECTED sfc32 (bryc's fixed version / PractRand's
 * reference): `c` receives output feedback (`c += t`). The widely copied
 * older Stack Overflow variant omits that line — it degenerates toward a
 * pure linear rotation and produces measurably biased streams (draw means
 * of 0.58–0.61 instead of 0.5). A regression test guards the mean.
 */
export interface Rng {
  /** Next uint32. */
  nextU32(): number;
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
}

export function createRng(seed: number): Rng {
  const mix = splitmix32(seed);
  let a = mix();
  let b = mix();
  let c = mix();
  let d = mix();
  const nextU32 = (): number => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (((c << 21) | (c >>> 11)) + t) | 0; // output feedback: the line the
    // copy-paste variants drop — without it the stream is biased.
    return t >>> 0;
  };
  // PractRand's author recommends discarding 12 outputs after seeding.
  for (let i = 0; i < 12; i++) nextU32();
  return {
    nextU32,
    next() {
      return nextU32() / 0x100000000;
    },
    range(min, max) {
      return min + (nextU32() / 0x100000000) * (max - min);
    },
  };
}

/** Stable 32-bit hash of a string (FNV-1a). Used to derive child seeds. */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
