import * as THREE from 'three';

/**
 * Crisp shadow of the jumper on the slope. The sun's shadow map spans the whole
 * hill and is far too coarse for a person, so every part of the jumper is drawn a
 * second time, flattened along the sunlight onto the plane of the snow below. The
 * stencil keeps overlapping parts from darkening each other.
 *
 * The shadow walks away from the jumper with height, as a real one does; the soft
 * contact blob straight below (scene.ts) stays the height cue in flight.
 */

/** Height (m) at which the cast shadow has faded out. */
export const SHADOW_FADE_M = 9;

/** How dark the cast shadow is: strong in sun, gone in flat light and high up. */
export function castShadowOpacity(heightM: number, sunIntensity: number): number {
  const sun = Math.min(1, Math.max(0, (sunIntensity - 1.2) / 2.2));
  const near = Math.min(1, Math.max(0, 1 - heightM / SHADOW_FADE_M));
  return 0.42 * sun * near;
}

/**
 * Matrix flattening the world along `light` (direction the light travels) onto
 * the plane through `p` with unit normal `n`.
 */
export function flattenMatrix(
  light: THREE.Vector3,
  n: THREE.Vector3,
  p: THREE.Vector3,
  out = new THREE.Matrix4(),
): THREE.Matrix4 {
  // x' = x − l · (n·(x − p)) / (n·l)
  const k = -1 / n.dot(light);
  const d = n.dot(p);
  const { x: lx, y: ly, z: lz } = light;
  // prettier-ignore
  return out.set(
    1 + k * lx * n.x, k * lx * n.y,     k * lx * n.z,     -k * lx * d,
    k * ly * n.x,     1 + k * ly * n.y, k * ly * n.z,     -k * ly * d,
    k * lz * n.x,     k * lz * n.y,     1 + k * lz * n.z, -k * lz * d,
    0,                0,                0,                1,
  );
}

const _flat = new THREE.Matrix4();
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();

export class GroundShadow {
  readonly group = new THREE.Group();
  private readonly pairs: { source: THREE.Mesh; twin: THREE.Mesh }[] = [];
  private readonly mat = new THREE.MeshBasicMaterial({
    color: 0x1b2c4a,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });

  constructor(caster: THREE.Object3D) {
    this.group.name = 'jumper-shadow';
    caster.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const twin = new THREE.Mesh(o.geometry as THREE.BufferGeometry, this.mat);
      twin.matrixAutoUpdate = false;
      twin.frustumCulled = false;
      twin.renderOrder = 2;
      this.pairs.push({ source: o as THREE.Mesh, twin });
      this.group.add(twin);
    });
  }

  /** Lay the shadow for this frame; call after the caster has been posed. */
  update(
    ground: { x: number; y: number; angleRad: number },
    heightM: number,
    light: THREE.Vector3,
    sunIntensity: number,
  ): void {
    const opacity = castShadowOpacity(heightM, sunIntensity);
    this.group.visible = opacity > 0.01 && light.y < -0.05;
    if (!this.group.visible) return;
    this.mat.opacity = opacity;
    _n.set(-Math.sin(ground.angleRad), Math.cos(ground.angleRad), 0);
    _p.set(ground.x, ground.y + 0.02, 0);
    flattenMatrix(light, _n, _p, _flat);
    for (const { source, twin } of this.pairs) {
      source.updateWorldMatrix(true, false);
      twin.geometry = source.geometry;
      twin.visible = source.visible;
      twin.matrix.multiplyMatrices(_flat, source.matrixWorld);
      twin.matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    this.mat.dispose(); // the geometries belong to the jumper
  }
}
