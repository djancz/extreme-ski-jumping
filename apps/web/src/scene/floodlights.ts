import * as THREE from 'three';
import type { BuiltHill } from '@esj/hills';
import type { QualityTier } from './scene.ts';
import { terrainFor } from './terrain.ts';

/**
 * Evening competitions (Phase 15): the hill in the light of its masts, everything
 * around it dark. Real spotlights, so snow, jumper, trees and stands all answer to
 * them; by day they are out of the scene and cost nothing.
 */
export interface Flood {
  /** Foot of the mast on the ground. */
  x: number;
  y: number;
  z: number;
  /** Height of the mast that is drawn. */
  height: number;
  /** The light: always from the cameras' side, so that the jumper is never a
   *  silhouette, while the masts stand on both sides of the hill. */
  lamp: { y: number; z: number };
  /** Point on the slope it is aimed at, and the half angle of its cone. */
  aim: { x: number; y: number };
  angle: number;
}

/** Tallest mast drawn; on giant hills the light comes from higher up. */
const MAST_MAX_M = 58;

/** Lights along the whole hill, their pools overlapping on the track. */
export function planFloods(built: BuiltHill, count: number): Flood[] {
  const { poly } = built;
  const x0 = poly.xs[0]!;
  const x1 = poly.atS(Math.min(poly.marks.endS, poly.marks.outrunFlatS + 40)).x;
  const step = (x1 - x0) / count;
  const out = Math.max(70, step * 0.7);
  const up = Math.max(44, step * 0.45);
  const ground = terrainFor(built);
  return Array.from({ length: count }, (_, i) => {
    // The first and the last lamp stand near the ends, so the bar is not left dark.
    const end = 0.36 / count;
    const x = x0 + (x1 - x0) * (end + ((1 - 2 * end) * i) / (count - 1));
    const z = out * (i % 2 === 0 ? 1 : -1);
    const surface = poly.atX(x).y;
    const y = ground.height(x, z);
    return {
      x,
      y,
      z,
      lamp: { y: surface + up, z: out },
      height: Math.min(MAST_MAX_M, Math.max(24, surface + up - y)),
      aim: { x, y: surface },
      angle: Math.min(1.35, Math.atan((step * (count > 2 ? 1.3 : 1.4)) / Math.hypot(out, up))),
    };
  });
}

/** Lamps that really light the scene, per quality tier. */
export const floodCount = (tier: QualityTier): number => (tier === 'low' ? 2 : 4);

const HALO_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = length(mv.xyz);
  /* in front of its own lamp, and never smaller than a visible star */
  mv.xyz *= 1.0 - min(0.5, 3.0 / d);
  mv.xy += position.xy * (13.0 + d * 0.02);
  gl_Position = projectionMatrix * mv;
}
`;
const HALO_FRAGMENT = /* glsl */ `
varying vec2 vUv;
void main() {
  float r = length(vUv);
  float a = pow(max(0.0, 1.0 - r), 3.2) * 0.55 + smoothstep(0.16, 0.0, r);
  gl_FragColor = vec4(vec3(0.84, 0.91, 1.0) * a, 1.0);
}
`;

export class Floodlights {
  readonly group = new THREE.Group();
  private readonly lamps: THREE.SpotLight[] = [];
  private halos: THREE.InstancedMesh | null = null;
  private readonly halo = new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  constructor() {
    this.group.name = 'floodlights';
    this.group.visible = false;
  }

  get on(): boolean {
    return this.group.visible;
  }

  /** Place the lamps for a hill; `heads` are the lamp heads that get a halo. */
  place(
    built: BuiltHill,
    tier: QualityTier,
    heads: readonly { x: number; y: number; z: number }[],
  ): void {
    this.clear();
    for (const f of planFloods(built, floodCount(tier))) {
      const lamp = new THREE.SpotLight(0xf1f5ff, 0, 0, f.angle, 1, 0);
      lamp.position.set(f.x, f.lamp.y, f.lamp.z);
      lamp.target.position.set(f.aim.x, f.aim.y, 0);
      this.lamps.push(lamp);
      this.group.add(lamp, lamp.target);
    }
    if (heads.length === 0) return;
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), this.halo, heads.length);
    const m = new THREE.Matrix4();
    heads.forEach((h, i) => this.halos!.setMatrixAt(i, m.makeTranslation(h.x, h.y, h.z)));
    this.halos.name = 'halos';
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 4;
    this.group.add(this.halos);
  }

  /** Switch on with this illuminance, or off with 0. */
  set(level: number): void {
    this.group.visible = level > 0;
    for (const l of this.lamps) l.intensity = level;
  }

  /** Direction of the light at a point: from the nearest lamp. */
  direction(x: number, y: number, into: THREE.Vector3): THREE.Vector3 {
    let best: THREE.SpotLight | null = null;
    for (const l of this.lamps)
      if (!best || Math.abs(l.position.x - x) < Math.abs(best.position.x - x)) best = l;
    if (!best) return into.set(0.2, -1, -0.4).normalize();
    return into.set(x, y, 0).sub(best.position).normalize();
  }

  private clear(): void {
    this.group.clear();
    for (const l of this.lamps) l.dispose();
    this.lamps.length = 0;
    this.halos?.geometry.dispose();
    this.halos?.dispose();
    this.halos = null;
  }
}
