import * as THREE from 'three';

/**
 * Wind made visible (Phase 8): short snow streaks racing past the jumper just
 * before a gust arrives. The direction and strength are the simulation's own
 * look-ahead (`sampleGustAhead`), so what you see is what will hit you: streaks
 * blowing up the hill lift the tips, streaks blowing down drop them.
 */
const COUNT = 46;
const HALF_X = 13;
const HALF_Y = 4.5;
const HALF_Z = 5;
/** Gusts weaker than this stay invisible (m/s). */
const SHOW_FROM_MS = 0.7;

/** Opacity of the streaks for a gust (m/s): silent for breezes, capped. */
export function streakOpacity(gustMs: number): number {
  return Math.min(0.85, Math.max(0, (Math.abs(gustMs) - SHOW_FROM_MS) / 1.4));
}

export class GustStreaks {
  readonly mesh: THREE.LineSegments;
  private readonly seeds: Float32Array;
  private readonly pos: THREE.BufferAttribute;
  private readonly mat: THREE.LineBasicMaterial;
  private drift = 0;
  private shown = 0;
  private dir = 1;

  constructor() {
    this.seeds = new Float32Array(COUNT * 4);
    // Fixed golden-ratio scatter: even, and the same on every run.
    for (let i = 0; i < COUNT; i++) {
      this.seeds[i * 4] = (i * 0.61803) % 1;
      this.seeds[i * 4 + 1] = (i * 0.75488) % 1;
      this.seeds[i * 4 + 2] = (i * 0.56984) % 1;
      this.seeds[i * 4 + 3] = 0.6 + 0.8 * ((i * 0.32471) % 1);
    }
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    this.mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.mesh = new THREE.LineSegments(geo, this.mat);
    this.mesh.name = 'gust-streaks';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  reset(): void {
    this.shown = 0;
    this.mesh.visible = false;
  }

  /** `gustMs` > 0 is a headwind gust: the air moves toward −x. */
  update(x: number, y: number, gustMs: number, dt: number): void {
    const want = streakOpacity(gustMs);
    this.shown += (want - this.shown) * (1 - Math.exp(-dt * (want > this.shown ? 14 : 5)));
    if (want > 0) this.dir = gustMs > 0 ? -1 : 1;
    this.mesh.visible = this.shown > 0.02;
    if (!this.mesh.visible) return;
    this.drift += this.dir * dt * (16 + 14 * this.shown);
    const len = this.dir * (1.1 + 2.2 * this.shown);
    const span = 2 * HALF_X;
    for (let i = 0; i < COUNT; i++) {
      const u = this.seeds[i * 4]! * span + this.drift * this.seeds[i * 4 + 3]!;
      const sx = (((u % span) + span) % span) - HALF_X;
      const sy = (this.seeds[i * 4 + 1]! * 2 - 1) * HALF_Y + 1;
      const sz = (this.seeds[i * 4 + 2]! * 2 - 1) * HALF_Z;
      this.pos.setXYZ(i * 2, x + sx, y + sy, sz);
      this.pos.setXYZ(i * 2 + 1, x + sx + len, y + sy + 0.12 * Math.abs(len), sz);
    }
    this.pos.needsUpdate = true;
    this.mat.opacity = this.shown;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
