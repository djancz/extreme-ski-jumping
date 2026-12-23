import * as THREE from 'three';
import type { QualityTier } from './scene.ts';

/**
 * Snow. The surface detail is computed per pixel from the world position, so it
 * needs no textures and never repeats: soft drifts and grain in the normal,
 * groomed corduroy on the prepared hill, and a glitter of crystals in the sun.
 */
export interface SnowOptions {
  /** Corduroy of the piste machines, running down the hill. */
  groomed?: boolean;
  /** Dark ground is forest seen from afar and gets a pattern of crowns. */
  wooded?: boolean;
  roughness?: number;
  side?: THREE.Side;
}

/** 0 plain, 1 drifts and grooming, 2 adds fine grain and glitter. */
export function snowDetailFor(tier: QualityTier): 0 | 1 | 2 {
  return tier === 'high' ? 2 : tier === 'medium' ? 1 : 0;
}

const FRAG_HEAD = /* glsl */ `
#if SNOW_DETAIL > 0
varying vec3 vSnowPos;
float snowHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/* value noise with its gradient: x = value, yz = d/dp */
vec3 snowNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = snowHash(i);
  float b = snowHash(i + vec2(1.0, 0.0));
  float c = snowHash(i + vec2(0.0, 1.0));
  float d = snowHash(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
    du * vec2(b - a + k * u.y, c - a + k * u.x));
}
#endif
`;

const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#if SNOW_DETAIL > 0
{
  float dist = length(vViewPosition);
  vec2 p = vSnowPos.xz;
  /* turned against the axes, and gone where its cells would read as a pattern */
  vec3 broad = snowNoise(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.083);
  float wide = 1.0 - smoothstep(110.0, 420.0, dist);
  vec2 slope = mat2(0.8, -0.6, 0.6, 0.8) * broad.yz * 0.083 * 2.0 * wide;
  float mid = 1.0 - smoothstep(60.0, 220.0, dist);
  vec3 ripple = snowNoise(p * vec2(0.55, 0.9));
  slope += ripple.yz * vec2(0.55, 0.9) * 0.16 * mid;
  float tone = (broad.x - 0.5) * 0.07 * wide + (ripple.x - 0.5) * 0.045 * mid;
  #ifdef SNOW_GROOMED
    slope *= 0.35;
    tone *= 0.6;
    float nearK = 1.0 - smoothstep(9.0, 34.0, dist);
    slope.y += cos(p.y * 39.0) * 0.17 * nearK;
    /* seams between two passes of the machine */
    float seam = abs(fract(p.y / 4.3 + 0.5) - 0.5) * 4.3;
    tone -= 0.05 * (1.0 - smoothstep(0.04, 0.16 + dist * 0.004, seam));
  #endif
  #if SNOW_DETAIL > 1
    float close = 1.0 - smoothstep(6.0, 30.0, dist);
    vec3 grain = snowNoise(p * 9.0);
    slope += grain.yz * 0.05 * close;
  #endif
  diffuseColor.rgb *= 1.0 + tone;
  #ifdef SNOW_WOODED
    /* where the ground is dark with woods: crowns and the snow between them */
    float under = 1.0 - smoothstep(0.18, 0.6, vColor.g);
    float fine = 1.0 - smoothstep(180.0, 620.0, dist);
    float crowns = (snowNoise(p * 0.15).x - 0.5) * fine + (snowNoise(p * 0.04 + 7.0).x - 0.5) * 0.7;
    diffuseColor.rgb *= 1.0 + under * (crowns * 0.75 - 0.12);
  #endif
  normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz);
}
#endif
`;

const FRAG_GLITTER = /* glsl */ `
#include <lights_fragment_end>
#if SNOW_DETAIL > 1
{
  float dist = length(vViewPosition);
  vec2 cell = floor(vSnowPos.xz * 16.0);
  float r = snowHash(cell);
  vec2 inCell = fract(vSnowPos.xz * 16.0) - 0.5;
  float turn = dot(normalize(vViewPosition), vec3(37.0, 61.0, 23.0)) + r * 60.0;
  float lit = smoothstep(0.985, 1.0, r) * smoothstep(0.93, 1.0, sin(turn)) *
    (1.0 - smoothstep(0.1, 0.3, length(inCell))) * (1.0 - smoothstep(10.0, 45.0, dist));
  reflectedLight.directSpecular += lit * 2.5 * reflectedLight.directDiffuse;
}
#endif
`;

export function snowMaterial(o: SnowOptions = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: o.roughness ?? 0.92,
    side: o.side ?? THREE.FrontSide,
  });
  mat.defines = {
    ...mat.defines,
    SNOW_DETAIL: 1,
    ...(o.groomed ? { SNOW_GROOMED: '' } : {}),
    ...(o.wooded ? { SNOW_WOODED: '' } : {}),
  };
  mat.userData['snow'] = true;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n#if SNOW_DETAIL > 0\nvarying vec3 vSnowPos;\n#endif',
      )
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
         #if SNOW_DETAIL > 0
         vSnowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', FRAG_GLITTER);
  };
  mat.customProgramCacheKey = () => 'snow';
  return mat;
}

/** Switch every snow surface under `root` to the detail of a quality tier. */
export function applySnowDetail(root: THREE.Object3D, tier: QualityTier): void {
  const want = snowDetailFor(tier);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (!m.userData?.['snow'] || !m.defines || m.defines['SNOW_DETAIL'] === want) return;
    m.defines['SNOW_DETAIL'] = want;
    m.needsUpdate = true;
  });
}
