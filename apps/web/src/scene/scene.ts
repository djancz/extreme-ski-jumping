import * as THREE from 'three';
import type { SimState } from '@esj/sim';
import type { BuiltHill } from '@esj/hills';
import { buildHillGroup, disposeGroup, halfWidth } from './hill-mesh.ts';
import { JumperRig } from './jumper.ts';
import { DebugOverlay } from './debug-overlay.ts';
import { Windsock } from './windsock.ts';

/** Camera rigs (roadmap M5): side pan, chase behind, cockpit. */
export type CameraMode = 'side' | 'chase' | 'cockpit';
export const CAMERA_MODES: CameraMode[] = ['side', 'chase', 'cockpit'];

export type QualityTier = 'low' | 'medium' | 'high';

/** Deterministic wind sample from the sim (alongMs > 0 = headwind). */
export interface WindSample {
  alongMs: number;
  verticalMs: number;
}

const SKY = 0xbdd7ee;

/**
 * Owns the Three.js renderer/world for one hill. The engine drives `update`
 * once per animation frame with the interpolated simulation state; the scene
 * never touches the simulation itself.
 */
export class GameScene {
  readonly overlay = new DebugOverlay();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sun = new THREE.DirectionalLight(0xfff2df, 2.2);
  private readonly mount: HTMLElement;
  private readonly jumper = new JumperRig();
  private hillGroup: THREE.Group | null = null;
  private windsock: Windsock | null = null;
  private built: BuiltHill | null = null;

  private readonly smoothPos = new THREE.Vector3(40, 60, 140);
  private readonly smoothTarget = new THREE.Vector3(40, 20, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private fovTarget = 50;
  private quality: QualityTier = 'medium';
  private onResize = (): void => this.resize();

  constructor(mount: HTMLElement) {
    this.mount = mount;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(mount.clientWidth, mount.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 260, 2400);
    this.camera = new THREE.PerspectiveCamera(
      50,
      mount.clientWidth / Math.max(1, mount.clientHeight),
      0.1,
      4000,
    );

    this.scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x9fb4c8, 1.1));
    this.sun.position.set(-200, 260, 220);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.jumper.group, this.overlay.group);
    window.addEventListener('resize', this.onResize);
  }

  setQuality(tier: QualityTier): void {
    this.quality = tier;
    const dpr = window.devicePixelRatio || 1;
    const ratio = tier === 'high' ? Math.min(dpr, 2) : tier === 'medium' ? Math.min(dpr, 1.5) : 1;
    this.renderer.setPixelRatio(ratio);
    const wantShadow = tier !== 'low';
    if (this.renderer.shadowMap.enabled !== wantShadow) {
      this.renderer.shadowMap.enabled = wantShadow;
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material)
          o.material.needsUpdate = true;
      });
    }
    this.sun.shadow.mapSize.set(tier === 'high' ? 2048 : 1024, tier === 'high' ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  get qualityTier(): QualityTier {
    return this.quality;
  }

  setHill(built: BuiltHill): void {
    if (this.hillGroup) {
      this.scene.remove(this.hillGroup);
      disposeGroup(this.hillGroup);
    }
    if (this.windsock) {
      this.scene.remove(this.windsock.group);
      disposeGroup(this.windsock.group);
      this.windsock = null;
    }
    this.built = built;
    this.hillGroup = buildHillGroup(built);
    this.scene.add(this.hillGroup);

    // K-point windsock — visual feedback for the wind field (side of track).
    const k = built.poly.atS(built.poly.marks.kPointS);
    this.windsock = new Windsock(k.x, k.y, halfWidth(built, built.poly.marks.kPointS) + 2.5);
    this.scene.add(this.windsock.group);

    this.jumper.reset();
    this.overlay.clearTrail();

    // Fit the sun's ortho shadow volume and fog around the hill.
    const b = built.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const half = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.75 + 60;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(cx - 260, cy + 320, 240);
    this.sun.target.position.set(cx, cy, 0);
    this.sun.target.updateMatrixWorld();
    (this.scene.fog as THREE.Fog).far = Math.max(1600, half * 6);

    const edge = built.tableEdge;
    this.smoothPos.set(edge.x - 60, edge.y + 40, 150);
    this.smoothTarget.set(edge.x, edge.y - 20, 0);
    this.camera.position.copy(this.smoothPos);
  }

  resetVisual(): void {
    this.jumper.reset();
    this.overlay.clearTrail();
    this.windsock?.reset();
  }

  update(
    view: SimState,
    dt: number,
    cameraMode: CameraMode,
    overlayOn: boolean,
    wind: WindSample,
  ): void {
    if (!this.built) return;
    const poly = this.built.poly;
    const xMax = poly.xs[poly.pointCount - 1]!;
    const clampedX = THREE.MathUtils.clamp(view.x, poly.xs[0]!, xMax);
    const surf = poly.atX(clampedX);

    this.jumper.update(view, surf.angleRad, dt);
    this.jumper.setFirstPerson(cameraMode === 'cockpit');
    this.windsock?.setWind(wind.alongMs, wind.verticalMs, dt);

    const vel = Math.max(1e-3, Math.hypot(view.vx, view.vy));
    const dirX = view.vx / vel;
    const dirY = view.vy / vel;
    const px = view.x;
    const py = view.y + 0.9;

    let k: number; // exponential smoothing rate (1/s)
    switch (cameraMode) {
      case 'side': {
        this.desiredPos.set(px + 14, py + 11, 44);
        this.desiredTarget.set(px, py - 2, 0);
        this.fovTarget = 34;
        k = 2.4;
        break;
      }
      case 'chase': {
        const d = view.phase === 'inrun' ? 10 : 9;
        this.desiredPos.set(px - dirX * d, py - dirY * d + 4.2, 6.5);
        // During flight damp the downward look and bias slightly up, so the
        // landing hill stays framed instead of the camera staring at the fall.
        if (view.phase === 'flight') {
          this.desiredTarget.set(px + dirX * 16, py + dirY * 8 + 1.4, 0);
        } else {
          this.desiredTarget.set(px + dirX * 14, py + dirY * 14 - 1.5, 0);
        }
        this.fovTarget = 55;
        k = 7;
        break;
      }
      case 'cockpit': {
        this.desiredPos.set(px + dirX * 0.15, py + 0.75 + dirY * 0.15, 0.25);
        this.desiredTarget.set(px + dirX * 22, py + dirY * 22 - 3, 0);
        this.fovTarget = 78;
        k = 18;
        break;
      }
    }
    // Crash camera shake (visual only).
    if (view.crashed && view.phase === 'outrun') {
      const s = Math.min(1, view.speed / 10) * 0.35;
      this.desiredPos.x += Math.sin(view.timeS * 43) * s;
      this.desiredPos.y += Math.sin(view.timeS * 31 + 2) * s;
    }
    // Instability warning shake — subtle camera tremble while wobbling in
    // flight, so the wobble reads in-scene before the crash actually lands.
    if (view.phase === 'flight' && view.wobble > 0.65) {
      const s = Math.min(1, (view.wobble - 0.65) / 0.35) * 0.14;
      this.desiredPos.x += Math.sin(view.timeS * 27) * s;
      this.desiredPos.y += Math.sin(view.timeS * 23 + 1.3) * s;
    }

    const a = 1 - Math.exp(-k * dt);
    this.smoothPos.lerp(this.desiredPos, Math.min(1, a));
    this.smoothTarget.lerp(this.desiredTarget, Math.min(1, a));
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothTarget);
    if (Math.abs(this.camera.fov - this.fovTarget) > 0.01) {
      this.camera.fov += (this.fovTarget - this.camera.fov) * Math.min(1, a);
      this.camera.updateProjectionMatrix();
    }

    this.overlay.update(view, surf.y, overlayOn);
    this.renderer.render(this.scene, this.camera);
  }

  /** Append recorded telemetry frames to the overlay trail. */
  extendTrail(frames: Parameters<DebugOverlay['extendTrail']>[0], start: number): void {
    this.overlay.extendTrail(frames, start);
  }

  private resize(): void {
    const w = this.mount.clientWidth;
    const h = Math.max(1, this.mount.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.overlay.dispose();
    if (this.hillGroup) disposeGroup(this.hillGroup);
    disposeGroup(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
