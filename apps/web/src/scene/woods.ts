import { realGround, type RealGround } from './surroundings-store.ts';
import type { BuiltHill } from '@esj/hills';

/**
 * Where the forest grows around a real hill. The far land computes the same thing
 * per pixel (`WOODS_GLSL`), so trees standing on the near slopes continue the
 * woods drawn behind them.
 */
export const WOODS_GLSL = /* glsl */ `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/* n1: patch noise 0..1; steep: 1 − normal.y; alt: metres above sea level */
float woods(float n1, float steep, float alt, float share, float treeline) {
  float upTo = 1.0 - smoothstep(treeline - 130.0, treeline + 110.0, alt + (n1 - 0.5) * 320.0);
  return upTo * smoothstep(0.44, 0.6, n1 * 0.85 + share * 0.5 - 0.2 + min(steep * 1.5, 0.28));
}
`;

const fract = (v: number): number => v - Math.floor(v);

function hash(x: number, y: number): number {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const fx = u * u * (3 - 2 * u);
  const fy = v * v * (3 - 2 * v);
  const top = hash(i, j) * (1 - fx) + hash(i + 1, j) * fx;
  const low = hash(i, j + 1) * (1 - fx) + hash(i + 1, j + 1) * fx;
  return top * (1 - fy) + low * fy;
}

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const patchNoise = (x: number, z: number): number =>
  noise(x / 420, z / 420) * 0.6 + noise(x / 170, z / 170) * 0.4;

/** Share of forest 0..1 at a place, by the same rule as the shader. */
export function woodsAt(real: RealGround, x: number, z: number): number {
  const { treelineM, forest } = real.venue;
  const y = real.height(x, z);
  const steep =
    1 - 1 / Math.hypot(1, (real.height(x + 30, z) - y) / 30, (real.height(x, z + 30) - y) / 30);
  const n1 = patchNoise(x, z);
  const alt = y - real.seaLevelY;
  const upTo = 1 - smoothstep(treelineM - 130, treelineM + 110, alt + (n1 - 0.5) * 320);
  return upTo * smoothstep(0.44, 0.6, n1 * 0.85 + forest * 0.5 - 0.2 + Math.min(steep * 1.5, 0.28));
}

/** Forest share around a hill, or null where nothing real is known. */
export function woodsOf(built: BuiltHill): ((x: number, z: number) => number) | null {
  const real = realGround(built);
  return real && ((x, z) => woodsAt(real, x, z));
}
