import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawFlag, FLAG_ATLAS, NATIONS } from './flags.ts';
import { ellipsoidRings, loft, type Ring } from './mesh-kit.ts';
import {
  ACCENT_COLORS,
  MOODS,
  PANTS_COLORS,
  SKIN_COLORS,
  type PlacedPerson,
} from './people-look.ts';

/**
 * People at the hill: spectators, coaches, officials. One geometry per level of
 * detail, instanced; clothes come from palettes read per instance, and all
 * movement (breathing, clapping, waving, jumping up) happens in the vertex
 * shader. A stand full of people therefore costs a few draw calls and no work on
 * the main thread.
 *
 * Figure space: feet at the origin, 1.74 m tall, facing +z.
 */

/** Palette slot of a vertex; `FIXED` keeps the vertex colour. */
const PART = { skin: 0, jacket: 1, pants: 2, hat: 3, scarf: 4, fixed: 5 } as const;

const SHOULDER_X = 0.205;
const SHOULDER_Y = 1.37;
const ELBOW_DROP = 0.29;

export type PersonDetail = 'near' | 'mid' | 'far';

function tag(
  geo: THREE.BufferGeometry,
  part: number,
  limb: -1 | 0 | 1 = 0,
  hex = 0xffffff,
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(hex);
  const col = new Float32Array(n * 3);
  const rig = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    col.set([c.r, c.g, c.b], i * 3);
    rig.set([part, limb], i * 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aRig', new THREE.BufferAttribute(rig, 2));
  return g;
}

const ring = (y: number, rx: number, rz: number, x = 0, z = 0): Ring => ({ y, rx, rz, x, z });

/** One standing person at the given level of detail. */
export function personGeometry(detail: PersonDetail): THREE.BufferGeometry {
  const near = detail === 'near';
  const far = detail === 'far';
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const lx = side * 0.1;
    const legSeg = near ? 6 : far ? 3 : 4;
    parts.push(
      tag(
        loft(
          near
            ? [
                ring(0.07, 0.062, 0.07, lx),
                ring(0.44, 0.068, 0.075, lx, 0.01),
                ring(0.86, 0.095, 0.105, lx * 0.92),
              ]
            : [ring(far ? 0 : 0.05, 0.068, 0.078, lx), ring(0.86, 0.095, 0.105, lx * 0.92)],
          legSeg,
        ),
        PART.pants,
      ),
    );
    if (!far) {
      // Winter boots, toes forward.
      const boot = new THREE.BoxGeometry(0.125, 0.11, 0.27);
      boot.translate(lx * 1.04, 0.055, 0.045);
      parts.push(tag(boot, PART.fixed, 0, 0x2a2422));
    }
    // Arm hanging from the shoulder; the elbow ring sits exactly at the bend.
    const ax = side * SHOULDER_X;
    const armSeg = near ? 6 : far ? 3 : 4;
    const sy = SHOULDER_Y;
    parts.push(
      tag(
        loft(
          [
            ...(near ? [ring(sy - 0.55, 0.043, 0.045, ax)] : [ring(sy - 0.58, 0.044, 0.048, ax)]),
            ring(sy - ELBOW_DROP, 0.058, 0.062, ax),
            ring(sy - 0.02, 0.072, 0.082, ax - side * 0.006),
            ...(far ? [] : [ring(sy + 0.05, 0.05, 0.062, ax - side * 0.03)]),
          ],
          armSeg,
          true,
        ),
        PART.jacket,
        side,
      ),
    );
    if (!far)
      parts.push(
        tag(
          loft(ellipsoidRings(sy - 0.6, 0.075, 0.046, 0.056, near ? 4 : 2), near ? 6 : 4).translate(
            ax,
            0,
            0,
          ),
          PART.hat, // gloves match the hat
          side,
        ),
      );
  }
  const bodySeg = near ? 10 : far ? 5 : 7;
  parts.push(
    tag(
      loft(
        near
          ? [
              ring(0.76, 0.182, 0.142),
              ring(0.8, 0.205, 0.162),
              ring(0.98, 0.196, 0.156),
              ring(1.18, 0.216, 0.158),
              ring(1.185, 0.216, 0.158),
              ring(1.34, 0.218, 0.138),
              ring(1.42, 0.17, 0.108),
              ring(1.47, 0.08, 0.078),
            ]
          : [
              ring(0.77, 0.2, 0.158),
              ...(far ? [] : [ring(0.98, 0.196, 0.154)]),
              ring(1.34, 0.22, 0.142),
              ring(1.46, 0.09, 0.084),
            ],
        bodySeg,
      ),
      PART.jacket,
    ),
  );
  const headSeg = near ? 10 : far ? 5 : 7;
  parts.push(
    tag(
      loft(
        far
          ? [ring(1.46, 0.05, 0.055), ring(1.55, 0.09, 0.104), ring(1.63, 0.09, 0.105)]
          : ellipsoidRings(1.585, 0.132, 0.092, 0.107, near ? 7 : 4),
        headSeg,
      ),
      PART.skin,
    ),
  );
  if (near) {
    // Just enough of a face to look back: a nose and the shade of the eyes.
    const nose = new THREE.ConeGeometry(0.017, 0.045, 4);
    nose.rotateX(-0.35);
    nose.translate(0, 1.582, 0.112);
    parts.push(tag(nose, PART.skin));
    for (const side of [-1, 1]) {
      const eye = new THREE.BoxGeometry(0.026, 0.012, 0.012);
      eye.translate(side * 0.037, 1.603, 0.097);
      parts.push(tag(eye, PART.fixed, 0, 0x2b211d));
    }
  }
  // Knitted hat with a brim, and a bobble up close.
  parts.push(
    tag(
      loft(
        near
          ? [
              ring(1.618, 0.106, 0.121),
              ring(1.655, 0.108, 0.123),
              ring(1.7, 0.09, 0.103),
              ring(1.735, 0.05, 0.057),
              ring(1.748, 0, 0),
            ]
          : [
              ring(1.62, 0.107, 0.122),
              ...(far ? [] : [ring(1.69, 0.093, 0.106)]),
              ring(1.748, 0, 0),
            ],
        headSeg,
      ),
      PART.hat,
    ),
  );
  if (near) {
    const bobble = new THREE.IcosahedronGeometry(0.036, 0);
    bobble.translate(0, 1.775, 0);
    parts.push(tag(bobble, PART.scarf));
  }
  if (!far)
    parts.push(
      tag(
        loft(
          [
            ring(1.4, 0.108, 0.108),
            ring(1.44, 0.122, 0.124, 0, 0.008),
            ring(1.485, 0.098, 0.104, 0, 0.006),
          ],
          headSeg,
        ),
        PART.scarf,
      ),
    );
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('people: geometry merge failed');
  for (const p of parts) p.dispose();
  return g;
}

const palette = (hex: readonly number[]): THREE.Color[] => hex.map((h) => new THREE.Color(h));

/** Shared by every people material: the clock and how excited the crowd is. */
export interface CrowdPulse {
  uTime: { value: number };
  /** 0 = watching, 1 = everybody up. */
  uCheer: { value: number };
}

export const newPulse = (): CrowdPulse => ({ uTime: { value: 0 }, uCheer: { value: 0 } });

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aRig;
attribute vec4 aLook;
attribute vec4 aMove;
uniform float uTime;
uniform float uCheer;
uniform vec3 uSkin[${SKIN_COLORS.length}];
uniform vec3 uPants[${PANTS_COLORS.length}];
uniform vec3 uAccent[${ACCENT_COLORS.length}];
mat2 rot2(float a) { float c = cos(a); float s = sin(a); return mat2(c, s, -s, c); }
/* forward raise, sideways raise, elbow bend, turn-in of the forearm */
vec4 armOf(float side) {
  float t = uTime + aMove.x * 40.0;
  float mood = aMove.y;
  float up = uCheer * smoothstep(0.0, 0.35, aMove.z - (1.0 - uCheer) * 0.6);
  vec4 a = vec4(0.12, 0.1, 0.55 + 0.1 * sin(t * 0.7), 0.35);
  float clap = 0.5 + 0.5 * sin(t * 15.0);
  vec4 clapping = vec4(0.62, 0.02, 1.35, 0.55 + 0.32 * clap);
  vec4 waving = vec4(0.25, 2.45 + 0.28 * sin(t * 6.5), 0.35, 0.0);
  vec4 both = vec4(0.3, 2.6 + 0.2 * sin(t * 7.0 + side), 0.25, 0.0);
  if (mood > 0.5 && mood < 1.5) a = mix(a, clapping, step(0.45, fract(t * 0.05)));
  if (mood > 1.5 && mood < 2.5 && side > 0.0) a = waving;
  if (mood > 2.5 && mood < 3.5) a = both;
  if (mood > 3.5 && side > 0.0) a = vec4(1.9 + 0.12 * sin(t * 1.9), 0.25, 0.7, 0.0);
  vec4 joy = fract(aMove.x * 7.0) < 0.55 ? both : clapping;
  if (mood > 3.5 && side > 0.0) joy = a;
  return mix(a, joy, up);
}
vec3 bendArm(vec3 p, vec4 a, float side, float whole) {
  vec3 q = p - vec3(side * ${SHOULDER_X}, ${SHOULDER_Y}, 0.0) * whole;
  if (whole < 0.5 ? position.y < ${(SHOULDER_Y - ELBOW_DROP).toFixed(3)} : q.y < -${ELBOW_DROP}) {
    q.y += ${ELBOW_DROP} * whole;
    q.zy = rot2(-a.z) * q.zy;
    q.xz = rot2(-side * a.w) * q.xz;
    q.y -= ${ELBOW_DROP} * whole;
  }
  q.zy = rot2(-a.x) * q.zy;
  q.xy = rot2(side * a.y) * q.xy;
  return q + vec3(side * ${SHOULDER_X}, ${SHOULDER_Y}, 0.0) * whole;
}
`;

const VERTEX_COLOR = /* glsl */ `
#include <color_vertex>
{
  float part = aRig.x;
  vec3 cloth = color.rgb;
  if (part < 0.5) cloth = uSkin[int(aLook.x)];
  else if (part < 1.5) cloth = aMove.w > 0.5 && position.y > 1.182 ? uAccent[int(aLook.w)] : instanceColor.rgb;
  else if (part < 2.5) cloth = uPants[int(aLook.y)];
  else if (part < 3.5) cloth = uAccent[int(aLook.z)];
  else if (part < 4.5) cloth = uAccent[int(aLook.w)];
  vColor.rgb = cloth;
}
`;

const VERTEX_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
if (aRig.y != 0.0) objectNormal = bendArm(objectNormal, armOf(aRig.y), aRig.y, 0.0);
`;

const VERTEX_POSITION = /* glsl */ `
#include <begin_vertex>
{
  if (aRig.y != 0.0) transformed = bendArm(transformed, armOf(aRig.y), aRig.y, 1.0);
  float t = uTime + aMove.x * 40.0;
  float up = uCheer * smoothstep(0.0, 0.35, aMove.z - (1.0 - uCheer) * 0.6);
  float bounce = abs(sin(t * 5.2));
  transformed.x += (0.018 * sin(t * 0.8) + 0.012 * sin(t * 1.7)) * transformed.y;
  transformed.y += up * 0.2 * bounce;
  if (transformed.y > 0.8) transformed.z += 0.02 * sin(t * 1.1) * (transformed.y - 0.8);
}
`;

function peopleMaterial(pulse: CrowdPulse): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, pulse, {
      uSkin: { value: palette(SKIN_COLORS) },
      uPants: { value: palette(PANTS_COLORS) },
      uAccent: { value: palette(ACCENT_COLORS) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <color_vertex>', VERTEX_COLOR)
      .replace('#include <beginnormal_vertex>', VERTEX_NORMAL)
      .replace('#include <begin_vertex>', VERTEX_POSITION);
  };
  mat.customProgramCacheKey = () => 'people';
  return mat;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** Instanced people sharing one level of detail. */
export function peopleMesh(
  people: readonly PlacedPerson[],
  detail: PersonDetail,
  pulse: CrowdPulse,
  name = 'crowd',
): THREE.InstancedMesh {
  const geo = personGeometry(detail);
  const look = new Float32Array(people.length * 4);
  const move = new Float32Array(people.length * 4);
  const mesh = new THREE.InstancedMesh(geo, peopleMaterial(pulse), people.length);
  people.forEach((p, i) => {
    _p.set(p.x, p.y, p.z);
    _q.setFromAxisAngle(UP, p.yaw);
    _s.set(p.s * p.b, p.s, p.s * p.b);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    mesh.setColorAt(i, _c.setHex(p.color));
    look.set([p.skin, p.pants, p.hat, p.scarf], i * 4);
    // The colour break needs the close-up's extra ring; further off it would smear.
    move.set([p.phase, p.mood, p.energy, p.yoke && detail === 'near' ? 1 : 0], i * 4);
  });
  geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
  geo.setAttribute('aMove', new THREE.InstancedBufferAttribute(move, 4));
  mesh.name = name;
  return mesh;
}

let atlas: THREE.CanvasTexture | null = null;

/** All flags on one canvas, a cell each; one texture for the whole game. */
function flagAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const w = 96;
  const h = 64;
  const cv = document.createElement('canvas');
  cv.width = w * FLAG_ATLAS.cols;
  cv.height = h * FLAG_ATLAS.rows;
  const ctx = cv.getContext('2d');
  if (ctx)
    NATIONS.forEach((code, i) =>
      drawFlag(ctx, code, (i % FLAG_ATLAS.cols) * w, Math.floor(i / FLAG_ATLAS.cols) * h, w, h),
    );
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  atlas = tex;
  return tex;
}

/** The flags held up by people of the `flag` mood: a pole and a waving cloth. */
export function flagsMesh(people: readonly PlacedPerson[], pulse: CrowdPulse): THREE.InstancedMesh {
  const cloth = new THREE.PlaneGeometry(1.15, 0.77, 7, 2);
  cloth.translate(0.6, 0.95, 0);
  const pole = new THREE.CylinderGeometry(0.012, 0.012, 1.7, 3, 1, true).toNonIndexed();
  pole.translate(0, 0.5, 0);
  const uv = pole.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, -1, -1); // no cloth: plain grey
  const geo = mergeGeometries([cloth.toNonIndexed(), pole], false);
  if (!geo) throw new Error('people: flag geometry merge failed');
  cloth.dispose();
  pole.dispose();
  const mat = new THREE.MeshLambertMaterial({ map: flagAtlas(), side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, pulse);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec4 aFlag;\nuniform float uTime;\nuniform float uCheer;\nvarying float vCloth;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vCloth = step(0.0, uv.x);
         vMapUv = (aFlag.yz + clamp(uv, 0.01, 0.99)) / vec2(${FLAG_ATLAS.cols}.0, ${FLAG_ATLAS.rows}.0);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float t = uTime * (1.0 + uCheer) + aFlag.x * 40.0;
         float free = clamp(position.x, 0.0, 1.2);
         transformed.z += free * 0.16 * sin(free * 5.0 - t * 5.0);
         transformed.y -= free * free * 0.12;
         float sway = 0.22 * sin(t * 1.9) + 0.1;
         transformed.xy = mat2(cos(sway), sin(sway), -sin(sway), cos(sway)) * transformed.xy;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCloth;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n if (vCloth < 0.5) diffuseColor.rgb = vec3(0.32);',
      );
  };
  mat.customProgramCacheKey = () => 'flags';
  const holders = people.filter((p) => p.mood === MOODS.flag && p.flag >= 0);
  const mesh = new THREE.InstancedMesh(geo, mat, holders.length);
  const data = new Float32Array(holders.length * 4);
  holders.forEach((p, i) => {
    // The raised right hand, in front of the face and a little to the side.
    const r = 0.3 * p.s;
    const f = 0.42 * p.s;
    _p.set(
      p.x + Math.cos(p.yaw) * r + Math.sin(p.yaw) * f,
      p.y + 1.62 * p.s,
      p.z - Math.sin(p.yaw) * r + Math.cos(p.yaw) * f,
    );
    _q.setFromAxisAngle(UP, p.yaw);
    _s.setScalar(1);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    const row = Math.floor(p.flag / FLAG_ATLAS.cols);
    data.set([p.phase, p.flag % FLAG_ATLAS.cols, FLAG_ATLAS.rows - 1 - row, 0], i * 4);
  });
  geo.setAttribute('aFlag', new THREE.InstancedBufferAttribute(data, 4));
  mesh.name = 'crowd-flags';
  return mesh;
}
