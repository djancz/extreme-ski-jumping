import * as THREE from 'three';
import { createRng } from '@esj/shared';

/** Ski tracks left in the snow and the snow thrown up by the skis. */

const TRACK_MAX = 900;
/** Distance between two cross-sections of the track (m). */
const TRACK_STEP = 0.45;
const SKI_HALF = 0.055;

export interface SlopePoint {
  x: number;
  y: number;
  angleRad: number;
}

/**
 * Two grooves behind the skis, growing with the run; one buffer that only gets
 * longer, cleared at the start of an attempt.
 */
export class SkiTracks {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private n = 0;
  private lastX = Number.NEGATIVE_INFINITY;

  constructor() {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(TRACK_MAX * 4 * 3), 3);
    g.setAttribute('position', this.pos);
    const idx: number[] = [];
    for (let i = 0; i + 1 < TRACK_MAX; i++)
      for (const s of [0, 2]) {
        const a = i * 4 + s;
        idx.push(a, a + 1, a + 4, a + 4, a + 1, a + 5);
      }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        color: 0x7f97b8,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.mesh.name = 'ski-tracks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Extend the grooves to here; `spread` is each ski's distance from the axis. */
  extend(p: SlopePoint, spread: number): void {
    if (p.x - this.lastX < TRACK_STEP || this.n >= TRACK_MAX) return;
    this.lastX = p.x;
    const o = this.n * 4;
    const y = p.y + 0.018;
    for (const [k, z] of [
      -spread - SKI_HALF,
      -spread + SKI_HALF,
      spread - SKI_HALF,
      spread + SKI_HALF,
    ].entries())
      this.pos.setXYZ(o + k, p.x, y, z);
    this.pos.clearUpdateRanges();
    this.pos.addUpdateRange(o * 3, 12);
    this.pos.needsUpdate = true;
    this.n++;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.n - 1) * 12);
  }

  get length(): number {
    return this.n;
  }

  clear(): void {
    this.n = 0;
    this.lastX = Number.NEGATIVE_INFINITY;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const FLAKES = 220;
const GRAVITY = 9.81;

interface Flake {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

/** How much snow the skis throw per second on the ground, by speed and trouble. */
export function sprayRate(phase: string, speedMs: number, crashed: boolean): number {
  if (phase === 'inrun') return speedMs > 6 ? 10 : 0;
  if (phase !== 'outrun' || speedMs < 2) return 0;
  return crashed ? 160 : 14 + speedMs * 2.4;
}

/** Puffs of snow: a pool of flakes on ballistic paths, all presentation. */
export class SnowSpray {
  readonly mesh: THREE.InstancedMesh;
  private readonly flakes: Flake[] = [];
  private readonly rng = createRng(0x5a0e);
  private owed = 0;
  private readonly m = new THREE.Matrix4();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
      FLAKES,
    );
    this.mesh.name = 'snow-spray';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  /** Throw `n` flakes from here; `power` scales how high and wide they go (m/s). */
  burst(p: SlopePoint, n: number, speedMs: number, power: number): void {
    const r = this.rng;
    for (let i = 0; i < n && this.flakes.length < FLAKES; i++) {
      const along = speedMs * r.range(0.25, 0.75);
      const up = power * r.range(0.25, 1);
      const c = Math.cos(p.angleRad);
      const s = Math.sin(p.angleRad);
      this.flakes.push({
        x: p.x - r.range(0, 1.2) * c,
        y: p.y + 0.05,
        z: r.range(-0.4, 0.4),
        vx: along * c - up * s,
        vy: along * s + up * c,
        vz: power * r.range(-0.6, 0.6),
        age: 0,
        life: r.range(0.35, 1.1),
        size: r.range(0.012, 0.042),
      });
    }
  }

  update(p: SlopePoint, rate: number, speedMs: number, dt: number): void {
    this.owed = Math.min(20, this.owed + rate * dt);
    const n = Math.floor(this.owed);
    this.owed -= n;
    if (n > 0) this.burst(p, n, speedMs, rate > 100 ? 4.5 : 1.7);
    let k = 0;
    for (const f of this.flakes) {
      f.age += dt;
      if (f.age >= f.life) continue;
      f.vy -= GRAVITY * 0.55 * dt; // powder hangs in the air
      f.vx *= Math.exp(-1.6 * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      const size = f.size * (1 + 2.2 * (f.age / f.life)) * Math.min(1, (f.life - f.age) * 5);
      this.m.makeScale(size, size, size).setPosition(f.x, f.y, f.z);
      this.mesh.setMatrixAt(k, this.m);
      this.flakes[k++] = f;
    }
    this.flakes.length = k;
    this.mesh.count = k;
    if (k > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.flakes.length = 0;
    this.mesh.count = 0;
    this.owed = 0;
  }

  dispose(): void {
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
