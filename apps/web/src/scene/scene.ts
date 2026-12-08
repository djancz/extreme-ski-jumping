import * as THREE from 'three';
import type { SimState } from '@esj/sim';
import type { BuiltHill } from '@esj/hills';
import { buildHillGroup, disposeGroup, halfWidth } from './hill-mesh.ts';
import { cameraRig, speedFovK, type CameraMode } from './camera.ts';
import { JumperRig } from './jumper.ts';
import { DebugOverlay } from './debug-overlay.ts';
import { Windsock } from './windsock.ts';

export type { CameraMode };
export { CAMERA_MODES, CAMERA_LABELS } from './camera.ts';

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
  private targetMarker: THREE.LineSegments | null = null;
  private ribbon: THREE.Group | null = null;
  private ribbonFillMat: THREE.MeshBasicMaterial | null = null;
  private ribbonCenterMat: THREE.LineBasicMaterial | null = null;
  private ribbonActive = false;
  private gate: THREE.Group | null = null;
  private gateS: number | null = null;
  private gateLeadM: number | null = null;
  private gateBright = 1;
  private gateMats: { mat: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
  private built: BuiltHill | null = null;

  private readonly smoothPos = new THREE.Vector3(40, 60, 140);
  private readonly smoothTarget = new THREE.Vector3(40, 20, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private fovTarget = 50;
  // Presentation-only impact juice: decaying shake + FOV kick on big moments.
  private juiceT = 0;
  private juiceDur = 1;
  private juiceAmp = 0;
  private fovKick = 0;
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
    this.setTargetMarker(null); // old hill's ghost must not float over new terrain
    this.clearCorridorRibbon();
    if (this.gateLeadM !== null) this.setTakeoffGate(this.gateLeadM); // rebuilt hill, same gate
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

    // Opening shot: the established static overview, then the engine's rig
    // takes over from the first update tick.
    const gateS = built.poly.marks.tableEdgeS - 80;
    const gate = built.poly.atS(Math.max(0, gateS));
    const opening = cameraRig(
      'overview',
      { x: gate.x, y: gate.y + 0.9, vx: 0, vy: 0 } as Parameters<typeof cameraRig>[1],
      built,
    );
    this.smoothPos.set(opening.pos.x, opening.pos.y, opening.pos.z);
    this.smoothTarget.set(opening.target.x, opening.target.y, opening.target.z);
    this.camera.position.copy(this.smoothPos);
  }

  resetVisual(): void {
    this.jumper.reset();
    this.overlay.clearTrail();
    this.clearCorridorRibbon();
    this.windsock?.reset();
  }

  /**
   * Corridor ribbon (M17): the style corridor made visible in the world — a
   * translucent band between the lift-side and stall-side ride lines with a
   * bright racing line through it, drawn where a quiet, fully open flight
   * riding the corridor would carry. The mouse-steered corridor reads as
   * "keep the skis inside the ribbon", not as instrument watching.
   */
  setCorridorRibbon(paths: {
    center: { points: { x: number; y: number }[] };
    low: { points: { x: number; y: number }[] };
    high: { points: { x: number; y: number }[] };
  }): void {
    this.clearCorridorRibbon();
    const { center, low, high } = paths;
    if (center.points.length < 2) return;
    const group = new THREE.Group();
    const v = (p: { x: number; y: number }) => new THREE.Vector3(p.x, p.y, 0);
    const line = (
      pts: { x: number; y: number }[],
      color: number,
      opacity: number,
    ): THREE.LineBasicMaterial => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(v));
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      group.add(new THREE.Line(geo, mat));
      return mat;
    };
    line(low.points, 0x2fae66, 0.55);
    line(high.points, 0x2fae66, 0.55);
    const centerMat = line(center.points, 0x57e38f, 0.95);
    // Translucent fill between the edges (quad strip, both camera sides).
    const n = Math.min(low.points.length, high.points.length);
    const pos: number[] = [];
    for (let i = 0; i + 1 < n; i++) {
      const a = low.points[i]!;
      const b = low.points[i + 1]!;
      const c = high.points[i + 1]!;
      const d = high.points[i]!;
      pos.push(a.x, a.y, 0, b.x, b.y, 0, c.x, c.y, 0, a.x, a.y, 0, c.x, c.y, 0, d.x, d.y, 0);
    }
    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x35d07a,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(fillGeo, fillMat));
    this.ribbon = group;
    this.scene.add(group);
    this.ribbonFillMat = fillMat;
    this.ribbonCenterMat = centerMat;
  }

  /**
   * In-band feedback pulse (M18): while the jumper's attitude rides inside
   * the corridor the ribbon breathes brighter — confirmation you can read in
   * the world, not on a gauge.
   */
  setRibbonActive(active: boolean): void {
    this.ribbonActive = active;
  }

  clearCorridorRibbon(): void {
    if (!this.ribbon) return;
    this.scene.remove(this.ribbon);
    disposeGroup(this.ribbon);
    this.ribbon = null;
    this.ribbonFillMat = null;
    this.ribbonCenterMat = null;
    this.ribbonActive = false;
  }

  /**
   * Training ghost: a bright band across the landing hill at `distanceM`
   * from the table edge (null removes it). Purely visual drill guidance.
   */
  setTargetMarker(distanceM: number | null): void {
    if (this.targetMarker) {
      this.scene.remove(this.targetMarker);
      this.targetMarker.geometry.dispose();
      (this.targetMarker.material as THREE.Material).dispose();
      this.targetMarker = null;
    }
    if (!this.built || distanceM === null) return;
    const built = this.built;
    const edgeS = built.poly.marks.tableEdgeS;
    const s0 = edgeS + distanceM;
    if (s0 > built.poly.marks.endS) return;
    const pts: number[] = [];
    for (let s = s0 - 0.8; s <= s0 + 0.8; s += 0.4) {
      const p = built.poly.atS(s);
      const hw = halfWidth(built, s);
      pts.push(p.x, p.y + 0.12, -hw, p.x, p.y + 0.12, hw);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xff7f27, transparent: true, opacity: 0.85 });
    this.targetMarker = new THREE.LineSegments(geo, mat);
    this.scene.add(this.targetMarker);
  }

  /** Hills differ in scale; the kick amplitude rides along so proto-100 and
   * Kulm get the same perceived punch. */
  private juiceScale(): number {
    return this.built ? Math.max(1, this.built.def.kM / 90) : 1;
  }

  /** Kick for a takeoff push — a subtle pop so flight "starts" physically. */
  juiceTakeoff(quality: number): void {
    this.juiceDur = 0.45;
    this.juiceT = this.juiceDur;
    this.juiceAmp = 0.1 + quality * 0.16;
    this.fovKick = 2 + quality * 1.5;
  }

  /** Kick for landing impact, scaled by the slope-normal speed. */
  juiceLanding(normalMs: number, rough: boolean): void {
    const str = Math.min(1, normalMs / 6);
    this.juiceDur = rough ? 0.8 : 0.55;
    this.juiceT = this.juiceDur;
    this.juiceAmp = 0.12 + str * 0.4 + (rough ? 0.15 : 0);
    this.fovKick = -1.5 - str * 1.5;
  }

  /**
   * Takeoff gate: the one readable timing reference on the inrun — a bright
   * blue line with posts exactly where the release should happen for the
   * active profile. Brightens as the jumper approaches it.
   */
  setTakeoffGate(leadM: number): void {
    this.gateLeadM = leadM;
    if (this.gate) {
      this.scene.remove(this.gate);
      disposeGroup(this.gate);
      this.gate = null;
      this.gateS = null;
      this.gateMats = [];
    }
    if (!this.built) return;
    const built = this.built;
    const s = built.poly.marks.tableEdgeS - leadM;
    const p = built.poly.atS(s);
    const hw = halfWidth(built, s);
    const gate = new THREE.Group();
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.1, 2 * hw),
      new THREE.MeshBasicMaterial({ color: 0x1f6fff }),
    );
    bar.position.set(p.x, p.y + 0.14, 0);
    bar.rotation.z = p.angleRad;
    gate.add(bar);
    const postMat = new THREE.MeshBasicMaterial({ color: 0x79aaff });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 0.25), postMat);
      post.position.set(p.x, p.y + 1.2, side * (hw + 0.5));
      gate.add(post);
    }
    this.scene.add(gate);
    this.gate = gate;
    this.gateS = s;
    this.gateBright = 1;
    this.gateMats = [
      { mat: bar.material as THREE.MeshBasicMaterial, base: new THREE.Color(0x1f6fff) },
      { mat: postMat, base: new THREE.Color(0x79aaff) },
    ];
  }

  /** Gate proximity pulse — legs-up cue just before the release point. */
  private updateGatePulse(view: SimState, dt: number): void {
    if (this.gateS === null) return;
    const near =
      view.phase === 'inrun' && view.trackS > this.gateS - 8 && view.trackS < this.gateS + 2;
    const approach = Math.min(1, Math.max(0, (2 + (this.gateS - view.trackS)) / 8));
    const target = near ? 1 + 1.6 * approach : 1;
    this.gateBright += (target - this.gateBright) * Math.min(1, dt * 12);
    for (const g of this.gateMats) g.mat.color.copy(g.base).multiplyScalar(this.gateBright);
  }

  update(
    view: SimState,
    dt: number,
    cameraMode: CameraMode,
    overlayOn: boolean,
    wind: WindSample,
  ): void {
    if (!this.built) return;
    if (this.ribbon && this.ribbonFillMat && this.ribbonCenterMat) {
      // In-band breathing pulse (M18): fast attack, gentle release.
      const k = 1 - Math.pow(0.5, Math.max(dt, 1e-4) / 0.15);
      this.ribbonFillMat.opacity +=
        ((this.ribbonActive ? 0.2 : 0.1) - this.ribbonFillMat.opacity) * k;
      this.ribbonCenterMat.opacity +=
        ((this.ribbonActive ? 1 : 0.95) - this.ribbonCenterMat.opacity) * k;
    }
    const poly = this.built.poly;
    const xMax = poly.xs[poly.pointCount - 1]!;
    const clampedX = THREE.MathUtils.clamp(view.x, poly.xs[0]!, xMax);
    const surf = poly.atX(clampedX);

    this.jumper.update(view, surf.angleRad, dt);
    this.updateGatePulse(view, dt);
    const rig = cameraRig(cameraMode, view, this.built);
    this.jumper.setFirstPerson(rig.firstPerson);
    this.windsock?.setWind(wind.alongMs, wind.verticalMs, dt);

    this.desiredPos.set(rig.pos.x, rig.pos.y, rig.pos.z);
    this.desiredTarget.set(rig.target.x, rig.target.y, rig.target.z);
    // Action rigs stretch with speed (pure helper); broadcast/overview keep
    // their tuned lenses. fovKick adds the takeoff/landing punch on top.
    this.fovKick *= Math.exp(-dt * 7);
    const fovStretch =
      cameraMode === 'chase' || cameraMode === 'cockpit' ? speedFovK(view.speed) : 0;
    this.fovTarget = rig.fov + fovStretch + this.fovKick;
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

    const a = 1 - Math.exp(-rig.k * dt);
    this.smoothPos.lerp(this.desiredPos, Math.min(1, a));
    this.smoothTarget.lerp(this.desiredTarget, Math.min(1, a));
    this.camera.position.copy(this.smoothPos);
    // Impact juice: decaying tremble applied straight to the camera (post the
    // rig smoothing, which would otherwise eat the high-frequency kick).
    if (this.juiceT > 0) {
      this.juiceT = Math.max(0, this.juiceT - dt);
      const env = this.juiceT / this.juiceDur;
      const s = this.juiceAmp * env * this.juiceScale();
      this.camera.position.x += Math.sin(view.timeS * 57) * s;
      this.camera.position.y += Math.sin(view.timeS * 41 + 1.7) * s;
    }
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
