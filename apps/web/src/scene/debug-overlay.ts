import * as THREE from 'three';
import type { SimState } from '@esj/sim';
import type { TelemetryFrame } from '@esj/headless';

/**
 * Debug vector overlay (roadmap M5) — consumes live simulation states plus the
 * recorded TelemetryStream v1 frames of the current jump:
 *  • green arrow   velocity vector (0.35 m per m/s)
 *  • blue arrow    lift direction (perpendicular to airflow, rotated "up")
 *  • red arrow     drag direction (against airflow)
 *  • yellow line   gap to the hill surface
 *  • white curve   flight-path trail of the recorded telemetry frames
 * Toggle with O. Purely presentational: never writes to the simulation.
 */

const MAX_TRAIL = 4096;

export class DebugOverlay {
  readonly group = new THREE.Group();

  private readonly velArrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(),
    1,
    0x2ecc40,
    1.6,
    0.9,
  );
  private readonly liftArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(),
    1,
    0x2f7bff,
    1.6,
    0.9,
  );
  private readonly dragArrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(),
    1,
    0xff3b30,
    1.6,
    0.9,
  );
  private readonly gapLine: THREE.Line;
  private readonly trailGeo = new THREE.BufferGeometry();
  private readonly trailPos = new Float32Array(MAX_TRAIL * 3);
  private readonly trailLine: THREE.Line;
  // M44: scratch vectors — the overlay redraws every arrow each frame it is
  // on, and these used to be rebuilt per frame.
  private readonly _origin = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _perp = new THREE.Vector3();

  constructor() {
    this.group.name = 'debug-overlay';
    const gapGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.gapLine = new THREE.Line(gapGeo, new THREE.LineBasicMaterial({ color: 0xffdc00 }));
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setDrawRange(0, 0);
    this.trailLine = new THREE.Line(
      this.trailGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    );
    this.group.add(this.velArrow, this.liftArrow, this.dragArrow, this.gapLine, this.trailLine);
  }

  clearTrail(): void {
    this.trailGeo.setDrawRange(0, 0);
  }

  /** Append newly recorded telemetry frames to the flight-path trail. */
  extendTrail(frames: readonly TelemetryFrame[], startIndex: number): void {
    let count = Math.min(this.trailGeo.drawRange.count, MAX_TRAIL);
    for (let i = Math.max(0, startIndex); i < frames.length && count < MAX_TRAIL; i++) {
      const f = frames[i]!;
      if (f.phase !== 'flight') continue;
      this.trailPos[count * 3] = f.x;
      this.trailPos[count * 3 + 1] = f.y + 0.9;
      this.trailPos[count * 3 + 2] = 0.35;
      count++;
    }
    this.trailGeo.setDrawRange(0, count);
    (this.trailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(view: SimState, surfaceY: number, on: boolean): void {
    this.group.visible = on;
    if (!on) return;
    const origin = this._origin.set(view.x, view.y + 0.9, 0.35);
    const speed = Math.max(1e-3, Math.hypot(view.vx, view.vy));
    const dir = this._dir.set(view.vx / speed, view.vy / speed, 0);

    this.velArrow.position.copy(origin);
    this.velArrow.setDirection(dir);
    this.velArrow.setLength(speed * 0.35, 1.6, 0.9);

    // Lift ⟂ airflow (rotated "up"); drag opposes airflow. Scaled by magnitude
    // proxy q·S at α — cheap qualitative length here, exact forces stay in sim.
    const q = 0.5 * 1.15 * speed * speed * 0.7; // ~typical area
    this.liftArrow.position.copy(origin);
    this.liftArrow.setDirection(this._perp.set(-dir.y, dir.x, 0));
    this.liftArrow.setLength(Math.min(14, q * 0.02), 1.4, 0.8);
    this.dragArrow.position.copy(origin);
    this.dragArrow.setDirection(dir.negate()); // dir is done pointing downwind
    this.dragArrow.setLength(Math.min(14, q * 0.016), 1.4, 0.8);

    const pts = this.gapLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    pts.setXYZ(0, view.x, view.y, 0.35);
    pts.setXYZ(1, view.x, surfaceY, 0.35);
    pts.needsUpdate = true;
    this.gapLine.visible = view.phase === 'flight' && view.heightAboveSurfaceM > 0.05;
  }

  dispose(): void {
    this.trailGeo.dispose();
    this.gapLine.geometry.dispose();
  }
}
