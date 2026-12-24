import * as THREE from 'three';
import type { WeatherSpec } from '../game/weather.ts';
import type { QualityTier } from './scene.ts';

/**
 * The sky dome: a gradient from the haze over the horizon to the zenith, a sun
 * with its glow, drifting clouds and stars. Colours are written as given (no
 * tone mapping), so the horizon meets the fog exactly.
 */
const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uGlow;
uniform float uClouds;
uniform float uStars;
uniform float uTime;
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
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(0.0, d.y);
  vec3 col = mix(uHorizon, uZenith, 1.0 - pow(1.0 - min(1.0, up * 1.25), 2.2));
  col = mix(col, uHaze, exp(-up * 16.0) * 0.7);
  float s = max(0.0, dot(d, uSunDir));
  col += uSunColor * uGlow * (0.16 * pow(s, 6.0) + 0.3 * pow(s, 60.0));
#ifdef SKY_DETAIL
  if (uStars > 0.0 && d.y > 0.0) {
    vec2 sp = d.xz / (1.0 + d.y) * 190.0;
    float r = hash(floor(sp));
    float star = step(0.985, r) * (1.0 - smoothstep(0.05, 0.32, length(fract(sp) - 0.5)));
    col += uStars * star * (0.35 + 0.65 * fract(r * 91.7)) * smoothstep(0.02, 0.3, d.y);
  }
  if (uClouds > 0.0 && d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.14) * 1.15 + uTime * vec2(0.004, 0.0015);
    float n = fbm(p * vec2(1.0, 1.55));
    float cover = smoothstep(0.86 - uClouds * 0.62, 1.06 - uClouds * 0.52, n + 0.18);
    float toward = fbm(p * vec2(1.0, 1.55) + uSunDir.xz * 0.22);
    float lit = clamp(0.62 + (n - toward) * 2.6, 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloudLit, lit);
    col = mix(col, cloud, cover * 0.9 * smoothstep(0.015, 0.16, d.y));
  }
#endif
  float disc = smoothstep(0.99965, 0.9998, s);
  col = mix(col, vec3(1.0, 0.99, 0.95), disc * min(1.0, uGlow * 1.4));
  gl_FragColor = vec4(col, 1.0);
}
`;

const color = (hex: string): THREE.Color => {
  // Display colours go through untouched, like the fog colour.
  const c = new THREE.Color(hex);
  return c.convertLinearToSRGB();
};

export class SkyDome {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

  constructor(radius: number) {
    const u = (value: unknown) => ({ value });
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
        defines: { SKY_DETAIL: '' },
        uniforms: {
          uZenith: u(new THREE.Color()),
          uHorizon: u(new THREE.Color()),
          uHaze: u(new THREE.Color()),
          uSunDir: u(new THREE.Vector3(0, 1, 0)),
          uSunColor: u(new THREE.Color()),
          uCloudLit: u(new THREE.Color()),
          uCloudShade: u(new THREE.Color()),
          uGlow: u(1),
          uClouds: u(0),
          uStars: u(0),
          uTime: u(0),
        },
      }),
    );
    this.mesh.name = 'sky';
    this.mesh.renderOrder = -10; // behind everything, and nothing hides in front of it
    this.mesh.frustumCulled = false;
  }

  setWeather(w: WeatherSpec, sunDir: THREE.Vector3): void {
    const u = this.mesh.material.uniforms;
    u['uZenith']!.value = color(w.skyZenith);
    u['uHorizon']!.value = color(w.skyHorizon);
    u['uHaze']!.value = color(w.skyHaze);
    u['uSunColor']!.value = color(w.sunColor);
    (u['uSunDir']!.value as THREE.Vector3).copy(sunDir).normalize();
    const horizon = color(w.skyHorizon);
    u['uCloudLit']!.value = color(w.sunColor).lerp(horizon, w.cloudTint);
    u['uCloudShade']!.value = color(w.skyZenith).lerp(horizon, 0.62);
    u['uGlow']!.value = w.sunGlow;
    u['uClouds']!.value = w.clouds;
    u['uStars']!.value = w.stars;
  }

  setQuality(tier: QualityTier): void {
    const m = this.mesh.material;
    const want = tier !== 'low';
    if ('SKY_DETAIL' in m.defines! === want) return;
    if (want) m.defines!['SKY_DETAIL'] = '';
    else delete m.defines!['SKY_DETAIL'];
    m.needsUpdate = true;
  }

  /** Clouds drift by the presentation clock. */
  tick(timeS: number): void {
    this.mesh.material.uniforms['uTime']!.value = timeS;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
