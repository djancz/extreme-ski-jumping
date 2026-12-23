import * as THREE from 'three';
import { DEFAULT_LOOK, sameLook, type JumperLook } from '@esj/athletes';
import type { SimState } from '@esj/sim';
import {
  bibGeometry,
  drawBib,
  faceGeometry,
  forearmGeometry,
  helmetGeometry,
  pelvisGeometry,
  shankGeometry,
  skiGeometry,
  thighGeometry,
  torsoGeometry,
  upperArmGeometry,
} from './jumper-model.ts';
import {
  blendPose,
  POSES,
  poseRate,
  solveRig,
  targetPose,
  type PoseParams,
  type Rig,
  type V3,
} from './jumper-pose.ts';

/**
 * Articulated ski jumper (Phase 7 WP4).
 *
 * The pose math lives in `jumper-pose.ts` (pure, unit-tested) and the shape and
 * colours in `jumper-model.ts`; this class turns a solved rig into Three.js
 * transforms. One geometry per bone and three materials: cloth, gloss (helmet,
 * goggles, skis) and the printed bib. The sim's point mass sits at the boots.
 *
 * The jumper casts no shadow into the sun's hill-sized map (about 0.7 m per
 * texel); `ground-shadow.ts` lays a crisp one on the slope instead.
 */

const _up = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Place a +y-oriented bone from joint a toward joint b (roll irrelevant). */
function aim(o: THREE.Object3D, a: V3, b: V3): void {
  _a.set(a.x, a.y, a.z);
  _b.set(b.x, b.y, b.z);
  _dir.subVectors(_b, _a).normalize();
  o.position.copy(_a);
  o.quaternion.setFromUnitVectors(_up, _dir);
}

/** Place a bone with a full basis: +y toward b, +x toward the body's front
 *  (perpendicular to the bone in the sagittal plane), +z lateral. */
function aimFramed(o: THREE.Object3D, a: V3, b: V3): void {
  _a.set(a.x, a.y, a.z);
  _b.set(b.x, b.y, b.z);
  _dir.subVectors(_b, _a).normalize();
  // Front = bone direction rotated −90° in the x-y plane; a bone pointing
  // straight out to the side has none, so it takes the body's.
  _x.set(_dir.y, -_dir.x, 0);
  if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _dir).normalize();
  _m.makeBasis(_x, _dir, _z);
  o.position.copy(_a);
  o.quaternion.setFromRotationMatrix(_m);
}

export class JumperRig {
  readonly group = new THREE.Group();
  /** Everything above the boots (hidden in cockpit view). */
  private readonly body = new THREE.Group();
  private readonly skiL = new THREE.Group();
  private readonly skiR = new THREE.Group();
  private readonly shankL: THREE.Mesh;
  private readonly shankR: THREE.Mesh;
  private readonly thighL: THREE.Mesh;
  private readonly thighR: THREE.Mesh;
  private readonly pelvis: THREE.Mesh;
  private readonly torso: THREE.Mesh;
  private readonly bib: THREE.Mesh | null;
  private readonly head: THREE.Mesh;
  private readonly helmet: THREE.Mesh;
  private readonly upperL: THREE.Mesh;
  private readonly upperR: THREE.Mesh;
  private readonly foreL: THREE.Mesh;
  private readonly foreR: THREE.Mesh;
  private readonly skiMeshL: THREE.Mesh;
  private readonly skiMeshR: THREE.Mesh;
  private readonly bibCanvas: HTMLCanvasElement | null = null;
  private readonly bibTexture: THREE.CanvasTexture | null = null;
  private bibKey = '';
  private look: JumperLook = DEFAULT_LOOK;

  private pose: PoseParams = { ...POSES.tuck };
  private snapNext = true;
  private phase: SimState['phase'] | null = null;
  private phaseAgeS = 0;
  private outcome: string | null = null;
  private wasStance = false;
  /** Last solved rig (tests/debug). */
  rig: Rig = solveRig(POSES.tuck);

  /** `ghost` builds the M40 phantom variant: unlit translucent cyan, no
   *  shadows — it reads as a pacing phantom, never as a real second jumper. */
  constructor(ghost = false) {
    const cloth: THREE.Material = ghost
      ? new THREE.MeshBasicMaterial({
          color: 0x6fe3ff,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    const gloss: THREE.Material = ghost
      ? cloth
      : new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.22,
          metalness: 0.05,
          side: THREE.DoubleSide,
        });
    const none = new THREE.BufferGeometry();
    const mesh = (parent: THREE.Object3D, mat = cloth): THREE.Mesh => {
      const m = new THREE.Mesh(none, mat);
      m.castShadow = false;
      parent.add(m);
      return m;
    };
    this.skiMeshL = mesh(this.skiL, gloss);
    this.skiMeshR = mesh(this.skiR, gloss);
    this.group.add(this.skiL, this.skiR, this.body);
    this.shankL = mesh(this.body);
    this.shankR = mesh(this.body);
    this.thighL = mesh(this.body);
    this.thighR = mesh(this.body);
    this.pelvis = mesh(this.body);
    this.torso = mesh(this.body);
    this.head = mesh(this.body);
    this.helmet = mesh(this.head, gloss);
    this.upperL = mesh(this.body);
    this.upperR = mesh(this.body);
    this.foreL = mesh(this.body);
    this.foreR = mesh(this.body);
    this.bib = null;
    if (!ghost && typeof document !== 'undefined') {
      this.bibCanvas = document.createElement('canvas');
      this.bibTexture = new THREE.CanvasTexture(this.bibCanvas);
      this.bibTexture.colorSpace = THREE.SRGBColorSpace;
      this.bibTexture.anisotropy = 4;
      this.bib = new THREE.Mesh(
        bibGeometry(),
        new THREE.MeshStandardMaterial({ map: this.bibTexture, roughness: 0.8 }),
      );
      this.torso.add(this.bib);
      this.setBib(null, '');
    }
    this.build(DEFAULT_LOOK);
    this.group.rotation.order = 'ZYX'; // roll about the ski axis first, then pitch
    this.apply(this.rig);
  }

  /** Dress the jumper; rebuilding the parts takes a few milliseconds, so only on change. */
  setLook(look: JumperLook): void {
    if (!sameLook(look, this.look)) this.build(look);
  }

  /** Start number and nation on the bib; null shows a blank one. */
  setBib(number: number | null, nation: string): void {
    const key = `${number ?? ''}|${nation}`;
    if (!this.bibCanvas || !this.bibTexture || key === this.bibKey) return;
    this.bibKey = key;
    drawBib(this.bibCanvas, number, nation);
    this.bibTexture.needsUpdate = true;
  }

  private build(look: JumperLook): void {
    this.look = { ...look };
    const put = (geo: THREE.BufferGeometry, ...meshes: THREE.Mesh[]): void => {
      // Left and right may share one geometry: release it once.
      for (const old of new Set(meshes.map((m) => m.geometry))) old.dispose();
      for (const m of meshes) m.geometry = geo;
    };
    put(skiGeometry(look), this.skiMeshL, this.skiMeshR);
    // The left side of the body is +z; patterns run down the outside of each leg.
    put(shankGeometry(look, 1), this.shankL);
    put(shankGeometry(look, -1), this.shankR);
    put(thighGeometry(look, 1), this.thighL);
    put(thighGeometry(look, -1), this.thighR);
    put(pelvisGeometry(look), this.pelvis);
    put(torsoGeometry(look), this.torso);
    put(faceGeometry(look), this.head);
    put(helmetGeometry(look), this.helmet);
    put(upperArmGeometry(look), this.upperL, this.upperR);
    put(forearmGeometry(look), this.foreL, this.foreR);
    this.body.scale.setScalar(look.size);
  }

  /** Reset transient animation state (called on restart). */
  reset(): void {
    this.snapNext = true;
    this.phase = null;
    this.phaseAgeS = 0;
    this.outcome = null;
    this.wasStance = false;
    this.group.rotation.set(0, 0, 0);
  }

  /**
   * Cockpit mode hides everything but the skis so the camera (placed above
   * the head) never clips the body; skis stay visible for style/telemark cues.
   */
  setFirstPerson(on: boolean): void {
    this.body.visible = !on;
  }

  /** Stand and turn on the spot, for the look editor. */
  showOff(x: number, y: number, turnRad: number): void {
    this.pose = { ...POSES.stand };
    this.snapNext = true; // whatever comes next starts from its own pose
    this.rig = solveRig(this.pose);
    this.group.position.set(x, y, 0);
    this.group.rotation.set(0, turnRad, 0);
    this.apply(this.rig);
  }

  update(view: SimState, surfaceAngleRad: number, dt: number): void {
    if (view.phase !== this.phase) {
      // Touchdown with the stance armed = telemark landing shape.
      if (view.phase === 'outrun' && this.phase === 'flight') {
        this.outcome = view.crashed ? 'fall' : this.wasStance ? 'telemark' : 'landed';
      }
      if (view.phase === 'inrun') this.outcome = null;
      this.phase = view.phase;
      this.phaseAgeS = 0;
    } else {
      this.phaseAgeS += Math.max(0, dt);
    }
    this.wasStance = view.phase === 'flight' && view.telemarkStance;

    const target = targetPose(view, { phaseAgeS: this.phaseAgeS, outcome: this.outcome });
    this.pose = this.snapNext
      ? { ...target }
      : blendPose(this.pose, target, dt, poseRate(view, this.phaseAgeS));
    this.snapNext = false;
    this.rig = solveRig(this.pose);

    this.group.position.set(view.x, view.y, 0);
    // In the air the skis ride the sim's chord line.
    const skiAngle = view.phase === 'flight' ? view.chordRad : surfaceAngleRad;
    this.group.rotation.set(this.rig.roll, 0, skiAngle);
    this.apply(this.rig);
  }

  private apply(r: Rig): void {
    for (const [g, s] of [
      [this.skiL, r.skiL],
      [this.skiR, r.skiR],
    ] as const) {
      g.position.set(s.x, 0, s.z);
      // Positive yaw = tip out toward the ski's own side (+z for the left ski).
      g.rotation.set(s.roll, -s.yaw, 0, 'YXZ');
    }
    aimFramed(this.shankL, r.ankleL, r.kneeL);
    aimFramed(this.shankR, r.ankleR, r.kneeR);
    aimFramed(this.thighL, r.kneeL, r.hipL);
    aimFramed(this.thighR, r.kneeR, r.hipR);
    this.pelvis.position.set(r.hip.x, r.hip.y, r.hip.z);
    aimFramed(this.torso, r.hip, r.neckBase);
    aimFramed(this.head, r.neckBase, r.head);
    aim(this.upperL, r.shoulderL, r.elbowL);
    aim(this.upperR, r.shoulderR, r.elbowR);
    aim(this.foreL, r.elbowL, r.handL);
    aim(this.foreR, r.elbowR, r.handR);
  }
}
