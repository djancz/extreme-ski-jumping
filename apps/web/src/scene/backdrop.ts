import * as THREE from 'three';
import { createRng, hashString } from '@esj/shared';
import { SURROUND, surroundRadius, type BuiltHill } from '@esj/hills';
import type { WeatherSpec } from '../game/weather.ts';
import { landmarkParts } from './landmarks.ts';
import { mergeParts } from './mesh-kit.ts';
import type { QualityTier } from './scene.ts';
import { realGround, type RealGround } from './surroundings-store.ts';
import { terrainFor } from './terrain.ts';
import { WOODS_GLSL } from './woods.ts';

/**
 * Everything beyond the near hillside of a real hill: the mountains, forests,
 * lakes and towns out to 22 km, and the landmarks standing among them. The scene
 * draws it before the venue with a camera that sees much further (scene.ts), so
 * neither depth precision nor the fog of the venue has to stretch that far.
 */

/** Haze shared by all far materials: how much is left after `d` metres. */
const HAZE = /* glsl */ `
uniform vec3 uHaze;
uniform float uVisibility;
vec3 inHaze(vec3 c, float d) { return mix(uHaze, c, exp(-d / uVisibility)); }
`;

/**
 * Houses of the towns are plain boxes, one instance each. For the windows on their
 * walls: where a point lies on its wall (m) and a number of the wall; landmarks
 * bring windows of their own and have no number.
 */
const WALL = 'varying vec3 vWall;\n';
const WALL_VERTEX = /* glsl */ `
vWall = vec3(-1.0);
#ifdef USE_INSTANCING
vWall = vec3(
  abs(normal.x) > 0.5
    ? position.z * length(instanceMatrix[2].xyz)
    : position.x * length(instanceMatrix[0].xyz),
  position.y * length(instanceMatrix[1].xyz),
  20.0 + floor(fract(dot(instanceMatrix[3].xz, vec2(0.137, 0.071))) * 91.0) + 7.0 * normal.x + 3.0 * normal.z
);
#endif
`;
/** How much of the wall shines: some windows are lit, from afar a faint mean. */
const WINDOWS = /* glsl */ `
float windows() {
  if (vWall.z < 0.0) return 1.0;
  vec2 w = vWall.xy / vec2(3.6, 3.2);
  vec2 f = abs(fract(w) - 0.5);
  vec2 cell = floor(w) + floor(vWall.z + 0.5);
  float on = step(0.62, fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453));
  float pane = 2.0 * on * step(f.x, 0.27) * step(f.y, 0.3);
  vec2 px = fwidth(w);
  return mix(pane, 0.16, smoothstep(0.4, 1.0, max(px.x, px.y)));
}
`;

const LAND_VERTEX = /* glsl */ `
attribute float aWater;
varying vec3 vPos;
varying vec3 vN;
varying float vWater;
varying float vDist;
void main() {
  vPos = position;
  vN = normal;
  vWater = aWater;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const MAX_TOWNS = 5;

const LAND_FRAGMENT = /* glsl */ `
varying vec3 vPos;
varying vec3 vN;
varying float vWater;
varying float vDist;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uGround;
uniform float uSea;
uniform float uTreeline;
uniform float uForest;
uniform float uIce;
uniform float uNight;
uniform vec4 uTowns[${MAX_TOWNS}];
${HAZE}
${WOODS_GLSL}
void main() {
  vec3 n = normalize(vN);
  vec2 p = vPos.xz;
  float alt = vPos.y - uSea;
  float px = max(length(fwidth(p)), 0.001);
  float n1 = noise(p / 420.0) * 0.6 + noise(p / 170.0) * 0.4;
  float n2 = noise(p / 46.0);
  float fine = noise(p / 11.0) * (1.0 - smoothstep(4.0, 16.0, px)) + 0.5 * smoothstep(4.0, 16.0, px);
  float steep = 1.0 - n.y;

  vec3 snow = vec3(0.86, 0.9, 0.96) * (0.95 + 0.08 * n2);
  float forest = woods(n1, steep, alt, uForest, uTreeline);
  vec3 trees = mix(vec3(0.035, 0.07, 0.055), vec3(0.2, 0.27, 0.27), 0.25 * n2 + 0.55 * fine);
  vec3 albedo = mix(snow, trees, forest * 0.93);
  /* bare rock where snow cannot stay */
  float rock = smoothstep(0.34, 0.52, steep + (n2 - 0.5) * 0.16) * (1.0 - forest);
  albedo = mix(albedo, mix(vec3(0.17, 0.165, 0.17), vec3(0.42, 0.43, 0.47), fine), rock * 0.85);

  float town = 0.0;
  for (int i = 0; i < ${MAX_TOWNS}; i++) {
    if (uTowns[i].z <= 0.0) continue;
    float d = length(p - uTowns[i].xy) / uTowns[i].z;
    town = max(town, 1.0 - smoothstep(0.45, 1.05, d + (n1 - 0.5) * 0.7));
  }
  town *= (1.0 - smoothstep(0.1, 0.22, steep)) * (1.0 - vWater);
  vec3 lights = vec3(0.0);
  if (town > 0.0) {
    vec2 g = mat2(0.94, 0.34, -0.34, 0.94) * p / 21.0;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float r = hash(cell);
    float detail = 1.0 - smoothstep(5.0, 20.0, px);
    vec2 size = vec2(0.24 + 0.16 * r, 0.22 + 0.16 * fract(r * 7.0));
    float house = step(abs(f.x), size.x) * step(abs(f.y), size.y) * step(0.24, r);
    vec3 roof = r > 0.72 ? vec3(0.42, 0.25, 0.2) : r > 0.45 ? vec3(0.82, 0.85, 0.9) : vec3(0.4, 0.42, 0.46);
    vec3 street = vec3(0.5, 0.53, 0.58);
    vec3 city = mix(vec3(0.54, 0.54, 0.57), mix(street, roof, house), detail);
    albedo = mix(albedo, city, town * 0.9);
    /* A street lamp at every other corner of the lots. Its distance is taken in
       pixels, so it stays a round point however flat the ground is seen; the
       pool of light around it lies on the ground. */
    vec2 post = floor(g + 0.5);
    vec2 to = post + 0.5 * vec2(hash(post + 3.0), hash(post + 29.0)) - 0.25 - g;
    vec2 gx = dFdx(g);
    vec2 gy = dFdy(g);
    float det = gx.x * gy.y - gy.x * gx.y;
    vec2 s = vec2(gy.y * to.x - gy.x * to.y, gx.x * to.y - gx.y * to.x);
    float away = length(s) / max(abs(det), 1e-9);
    float mPerPx = 21.0 * max(min(length(gx), length(gy)), 1e-4);
    float radius = clamp(0.9 / mPerPx, 0.8, 3.0);
    float kind = hash(post + 17.0);
    float m = 21.0 * length(to);
    float lamp = 1.7 * (1.0 - smoothstep(radius - 0.4, radius + 0.7, away)) + 0.13 * exp(-m * m / 40.0);
    vec3 warm = mix(vec3(1.0, 0.6, 0.27), vec3(1.0, 0.86, 0.64), fract(kind * 9.0));
    lights = warm * town * uNight * mix(0.13, lamp * step(0.45, kind), detail);
  }

  if (vWater > 0.5) {
    albedo = mix(vec3(0.03, 0.075, 0.12), vec3(0.72, 0.8, 0.88) * (0.92 + 0.1 * n2), uIce);
    n = vec3(0.0, 1.0, 0.0);
  }
  float sun = max(0.0, dot(n, uSunDir));
  /* trees shade each other: wooded slopes take less of the low sun */
  sun *= mix(1.0, 0.72, forest);
  vec3 light = uSun * sun + mix(uGround, uSky, 0.5 + 0.5 * n.y);
  gl_FragColor = vec4(albedo * light * 0.31831 + lights, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = inHaze(gl_FragColor.rgb, vDist);
}
`;

/** Colours leave the shader as they are shown; the haze has to be given that way. */
const shown = (hex: string): THREE.Color => new THREE.Color(hex).convertLinearToSRGB();

/** How far one sees (m): the weather's fog scale, less in falling snow. */
export function visibilityM(w: Pick<WeatherSpec, 'fogFarK' | 'snowfall'>): number {
  return 15_000 * w.fogFarK ** 2 * (1 - 0.72 * w.snowfall);
}

export class Backdrop {
  readonly group = new THREE.Group();
  private readonly land: THREE.ShaderMaterial;
  private readonly solid: THREE.MeshLambertMaterial;
  private readonly haze = { uHaze: { value: new THREE.Color() }, uVisibility: { value: 15_000 } };
  private readonly sun = new THREE.DirectionalLight();
  private readonly hemi = new THREE.HemisphereLight();
  /** Lit windows on buildings and landmarks at night, 0..1. */
  private readonly night = { value: 0 };

  private constructor(built: BuiltHill, real: RealGround, tier: QualityTier) {
    const { venue } = real;
    const towns = venue.towns.slice(0, MAX_TOWNS).map((t) => {
      const { x, z } = real.locate(t);
      return new THREE.Vector4(x, z, t.radiusM, 0);
    });
    while (towns.length < MAX_TOWNS) towns.push(new THREE.Vector4());
    this.land = new THREE.ShaderMaterial({
      vertexShader: LAND_VERTEX,
      fragmentShader: LAND_FRAGMENT,
      fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSun: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() },
        uSea: { value: real.seaLevelY },
        uTreeline: { value: venue.treelineM },
        uForest: { value: venue.forest },
        uIce: { value: venue.water === 'frozen' ? 1 : 0 },
        uNight: this.night,
        uTowns: { value: towns },
        ...this.haze,
      },
    });
    this.solid = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.solid.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.haze, { uNight: this.night });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute float aLit;\nvarying float vLit;\nvarying float vDist;\n${WALL}`,
        )
        .replace(
          '#include <fog_vertex>',
          `vLit = aLit;\nvDist = length(mvPosition.xyz);\n${WALL_VERTEX}`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying float vLit;\nvarying float vDist;\nuniform float uNight;\n${WALL}${WINDOWS}${HAZE}`,
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight += uNight * (max(vLit, 0.0) * windows() * vec3(1.6, 1.15, 0.62) + max(-vLit, 0.0) * diffuseColor.rgb * vec3(0.62, 0.56, 0.46));\n#include <opaque_fragment>',
        )
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = inHaze(gl_FragColor.rgb, vDist);');
    };
    this.group.add(this.buildLand(built, real, tier));
    for (const m of this.buildTowns(built, real, tier)) this.group.add(m);
    const marks = this.buildLandmarks(built, real);
    if (marks) this.group.add(marks);
    this.group.add(this.hemi, this.sun, this.sun.target);
  }

  /** The backdrop of a hill, or null while its surroundings are unknown. */
  static for(built: BuiltHill, tier: QualityTier): Backdrop | null {
    const real = realGround(built);
    return real && new Backdrop(built, real, tier);
  }

  private buildLand(built: BuiltHill, real: RealGround, tier: QualityTier): THREE.Mesh {
    const { rays, rings } = SURROUND;
    const step = tier === 'low' ? 2 : 1;
    const nA = rays / step;
    const ex = built.tableEdge.x;
    const e = terrainFor(built).extent;
    const pos = new Float32Array(nA * rings * 3);
    const wet = new Float32Array(nA * rings);
    for (let i = 0; i < nA; i++) {
      const a = ((i * step) / rays) * Math.PI * 2;
      for (let j = 0; j < rings; j++) {
        const r = surroundRadius(j);
        const x = ex + Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const src = i * step * rings + j;
        let y = real.data.heights[src]! + real.seaLevelY;
        // Under the near hillside the far land ducks away, or it would show
        // wherever the hill of the game is lower than the real one.
        const inside = Math.min(x - e.minX, e.maxX - x, z - e.minZ, e.maxZ - z);
        if (inside > 25) y -= Math.min(160, (inside - 25) * 1.2);
        pos.set([x, y, z], (i * rings + j) * 3);
        wet[i * rings + j] = real.data.water[src]!;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < nA; i++) {
      const n = ((i + 1) % nA) * rings;
      const c = i * rings;
      for (let j = 0; j + 1 < rings; j++) {
        idx.push(c + j, n + j, c + j + 1, c + j + 1, n + j, n + j + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aWater', new THREE.BufferAttribute(wet, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.land);
    mesh.name = 'far-land';
    mesh.frustumCulled = false;
    this.land.side = THREE.DoubleSide;
    return mesh;
  }

  /** Houses with height for the towns one can make out from the hill. */
  private buildTowns(built: BuiltHill, real: RealGround, tier: QualityTier): THREE.Object3D[] {
    const budget = tier === 'low' ? 300 : tier === 'medium' ? 2400 : 4800;
    const rng = createRng(hashString('towns:' + built.def.id));
    const e = terrainFor(built).extent;
    const spots: { x: number; z: number; r: number; w: number }[] = [];
    for (const t of real.venue.towns) {
      const { x, z } = real.locate(t);
      const d = Math.hypot(x - built.tableEdge.x, z);
      // Nearer and larger towns get more of the houses.
      spots.push({ x, z, r: t.radiusM, w: t.radiusM ** 1.3 / (600 + d) });
    }
    const total = spots.reduce((s, t) => s + t.w, 0);
    if (total === 0) return [];
    const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    box.translate(0, 0.5, 0);
    box.deleteAttribute('uv');
    const nor = box.getAttribute('normal');
    const col = new Float32Array(nor.count * 3).fill(1);
    const lit = new Float32Array(nor.count);
    for (let i = 0; i < nor.count; i++) {
      if (nor.getY(i) > 0.5)
        col.set([1.25, 1.3, 1.4], i * 3); // snow on the roof
      else lit[i] = 0.5;
    }
    box.setAttribute('color', new THREE.BufferAttribute(col, 3));
    box.setAttribute('aLit', new THREE.BufferAttribute(lit, 1));
    const list: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const walls = [0xcfc6b6, 0xb9b3a8, 0xd9d4c8, 0x9c8f82, 0xc7a98a, 0xa9b2bb];
    for (const t of spots) {
      const n = Math.round((budget * t.w) / total);
      const big = t.r > 2000;
      for (let i = 0; i < n; i++) {
        const a = rng.next() * Math.PI * 2;
        const u = rng.next() ** 0.75;
        const x = t.x + Math.cos(a) * u * t.r;
        const z = t.z + Math.sin(a) * u * t.r;
        if (x > e.minX - 40 && x < e.maxX + 40 && z > e.minZ - 40 && z < e.maxZ + 40) continue;
        const y = real.height(x, z);
        // Nobody builds on the steep: skip what the ground does not carry.
        if (Math.abs(real.height(x + 60, z) - y) + Math.abs(real.height(x, z + 60) - y) > 22)
          continue;
        const h = big
          ? 8 + rng.next() ** 3 * (t.r > 4000 && u < 0.35 ? 75 : 22)
          : 6 + rng.next() * 5;
        const w = (big ? 12 : 9) + rng.next() ** 2 * (big ? 30 : 9);
        q.setFromAxisAngle(up, Math.floor(rng.next() * 4) * 0.4);
        list.push({
          m: new THREE.Matrix4().compose(
            new THREE.Vector3(x, y - 1.5, z),
            q,
            new THREE.Vector3(w, h, w * (0.6 + rng.next() * 0.5)),
          ),
          c: new THREE.Color(walls[Math.floor(rng.next() * walls.length)]!),
        });
      }
    }
    const mesh = new THREE.InstancedMesh(box, this.solid, list.length);
    list.forEach(({ m, c }, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.name = 'towns';
    mesh.frustumCulled = false;
    return [mesh];
  }

  private buildLandmarks(built: BuiltHill, real: RealGround): THREE.Mesh | null {
    const e = terrainFor(built).extent;
    const parts: THREE.BufferGeometry[] = [];
    for (const l of real.venue.landmarks) {
      const { x, z } = real.locate(l);
      const isNear = x > e.minX && x < e.maxX && z > e.minZ && z < e.maxZ;
      if (isNear) continue; // the venue itself draws those (hill-mesh.ts)
      parts.push(...landmarkParts(l.kind, x, real.height(x, z), z, l.heightM));
    }
    if (parts.length === 0) return null;
    const mesh = new THREE.Mesh(mergeParts(parts), this.solid);
    // Walls without lit windows stand in their own floodlight at night (aLit < 0).
    const lit = mesh.geometry.getAttribute('aLit');
    for (let i = 0; i < lit.count; i++) if (lit.getX(i) === 0) lit.setX(i, -1);
    mesh.name = 'landmarks';
    return mesh;
  }

  setWeather(w: WeatherSpec, light: THREE.Vector3): void {
    this.haze.uHaze.value = shown(w.fogColor);
    this.haze.uVisibility.value = visibilityM(w);
    const u = this.land.uniforms;
    (u['uSunDir']!.value as THREE.Vector3).copy(light).negate();
    (u['uSun']!.value as THREE.Color).set(w.sunColor).multiplyScalar(w.sunIntensity);
    (u['uSky']!.value as THREE.Color).set(w.hemiSky).multiplyScalar(w.hemiIntensity);
    (u['uGround']!.value as THREE.Color).set(w.hemiGround).multiplyScalar(w.hemiIntensity);
    this.night.value = w.id === 'night' ? 1 : w.id === 'dusk' ? 0.45 : 0;
    this.sun.color.set(w.sunColor);
    this.sun.intensity = w.sunIntensity;
    this.sun.position.copy(light).multiplyScalar(-1000);
    this.hemi.color.set(w.hemiSky);
    this.hemi.groundColor.set(w.hemiGround);
    this.hemi.intensity = w.hemiIntensity;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.land.dispose();
    this.solid.dispose();
  }
}
