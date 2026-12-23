import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SimState } from '@esj/sim';
import {
  isTumbling,
  blendPose,
  BODY,
  POSES,
  SKI,
  solveRig,
  targetPose,
  type PoseParams,
  type Rig,
  type V3,
} from './jumper-pose.ts';

/**
 * Articulated ski jumper (Phase 7 WP4, critical review L3).
 *
 * The pose math lives in `jumper-pose.ts` (pure, unit-tested); this class only
 * turns a solved rig into Three.js transforms. Human proportions (1.78 m
 * athlete, 2.6 m skis, binding at 57 %), one vertex-coloured geometry per bone
 * and ONE shared material, so the whole athlete costs 13 draw calls and a
 * single shader program. The sim's point mass sits at the boots, exactly as
 * before — the renderer contract with @esj/sim is unchanged.
 *
 * The jumper casts no sun shadow (the hill-sized shadow map is ~0.7 m per
 * texel — the old jumper's shadow was never visible); the scene draws a crisp
 * contact shadow under it instead (scene.ts).
 */

const SUIT = 0xff6a1a; // the identity orange
const SUIT_DARK = 0x1c2a44; // side panels / shorts
const BIB = 0xf4f7fb;
const HELMET = 0x1f6fff;
const VISOR = 0x182230;
const GLOVE = 0x161c24;
const BOOT = 0x20262e;
const SKI_TOP = 0xe23b2e;
const SKI_BASE = 0xeef3f8;

/** Paint every vertex of a geometry one colour (non-indexed, no uv). */
function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('jumper: geometry merge failed');
  g.computeBoundingSphere();
  return g;
}

/** Capsule spanning y ∈ [0, len] (caps overlap the joints at both ends). */
function limb(radius: number, len: number, hex: number, seg = 8): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(radius, len, 3, seg);
  g.translate(0, len / 2, 0);
  return paint(g, hex);
}

/** Jumping ski in its own frame: boot centre at the origin, tip toward +x,
 *  base at y = 0, an upturned shovel, boot + binding merged on top. */
function skiGeometry(): THREE.BufferGeometry {
  const tail = -SKI.tailBehindM;
  const tip = SKI.tipAheadM;
  const t = 0.022; // ski thickness
  const s = new THREE.Shape();
  s.moveTo(tail, 0);
  s.lineTo(tip - 0.34, 0);
  s.quadraticCurveTo(tip - 0.08, 0.005, tip, 0.13);
  s.lineTo(tip - 0.02, 0.13 + t * 0.6);
  s.quadraticCurveTo(tip - 0.1, t + 0.02, tip - 0.36, t);
  s.lineTo(tail + 0.04, t);
  s.lineTo(tail, t * 0.5);
  s.lineTo(tail, 0);
  const width = 0.112;
  const body = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, steps: 1 });
  body.translate(0, 0, -width / 2);
  const base = paint(body, SKI_BASE);
  // Coloured top-sheet stripe.
  const top = new THREE.BoxGeometry(tip - tail - 0.5, 0.004, width * 0.7);
  top.translate((tail + tip - 0.5) / 2 + 0.02, t + 0.002, 0);
  const boot = new THREE.BoxGeometry(0.3, 0.13, 0.115);
  boot.translate(-0.02, t + 0.065, 0);
  const cuff = new THREE.BoxGeometry(0.16, 0.12, 0.12);
  cuff.translate(-0.06, t + 0.17, 0);
  return merge([base, paint(top, SKI_TOP), paint(boot, BOOT), paint(cuff, BOOT)]);
}

function torsoGeometry(): THREE.BufferGeometry {
  // Local frame: +y along the torso (hip → shoulders), +x = chest side.
  const core = new THREE.CapsuleGeometry(0.15, BODY.torso - 0.12, 4, 10);
  core.scale(0.82, 1, 1);
  core.translate(0, BODY.torso / 2, 0);
  const bibBack = new THREE.BoxGeometry(0.012, 0.28, 0.2);
  bibBack.translate(-0.117, BODY.torso * 0.55, 0);
  const bibFront = new THREE.BoxGeometry(0.012, 0.24, 0.18);
  bibFront.translate(0.117, BODY.torso * 0.55, 0);
  const shoulders = new THREE.CapsuleGeometry(0.075, BODY.shoulderHalfWidth * 2 - 0.1, 3, 8);
  shoulders.rotateX(Math.PI / 2);
  shoulders.translate(0, BODY.torso - 0.02, 0);
  return merge([
    paint(core, SUIT),
    paint(bibBack, BIB),
    paint(bibFront, BIB),
    paint(shoulders, SUIT),
  ]);
}

function headGeometry(): THREE.BufferGeometry {
  // Local frame: +y along the neck (head up), +x = face.
  const neck = new THREE.CylinderGeometry(0.05, 0.055, 0.12, 8);
  neck.translate(0, 0.02, 0);
  const helmet = new THREE.SphereGeometry(0.118, 16, 12);
  helmet.scale(1.08, 1, 0.95);
  helmet.translate(0, BODY.neck - 0.08, 0);
  const visor = new THREE.BoxGeometry(0.05, 0.07, 0.19);
  visor.translate(0.11, BODY.neck - 0.08, 0);
  return merge([paint(neck, SUIT_DARK), paint(helmet, HELMET), paint(visor, VISOR)]);
}

function forearmGeometry(): THREE.BufferGeometry {
  const arm = limb(0.04, BODY.forearm - 0.04, SUIT, 7);
  const glove = new THREE.SphereGeometry(0.052, 8, 6);
  glove.translate(0, BODY.forearm - 0.01, 0);
  return merge([arm, paint(glove, GLOVE)]);
}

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
  // Front = bone direction rotated −90° in the x-y plane.
  _x.set(_dir.y, -_dir.x, 0).normalize();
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
  private readonly head: THREE.Mesh;
  private readonly upperL: THREE.Mesh;
  private readonly upperR: THREE.Mesh;
  private readonly foreL: THREE.Mesh;
  private readonly foreR: THREE.Mesh;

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
    const mat: THREE.Material = ghost
      ? new THREE.MeshBasicMaterial({
          color: 0x6fe3ff,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04 });
    const mesh = (geo: THREE.BufferGeometry, parent: THREE.Object3D): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = false;
      parent.add(m);
      return m;
    };
    const skiGeo = skiGeometry();
    mesh(skiGeo, this.skiL);
    mesh(skiGeo, this.skiR);
    this.group.add(this.skiL, this.skiR, this.body);

    const shankGeo = limb(0.058, BODY.shank, SUIT_DARK);
    const thighGeo = limb(0.08, BODY.thigh, SUIT);
    this.shankL = mesh(shankGeo, this.body);
    this.shankR = mesh(shankGeo, this.body);
    this.thighL = mesh(thighGeo, this.body);
    this.thighR = mesh(thighGeo, this.body);
    this.pelvis = mesh(paint(new THREE.SphereGeometry(0.135, 12, 8), SUIT_DARK), this.body);
    this.torso = mesh(torsoGeometry(), this.body);
    this.head = mesh(headGeometry(), this.body);
    const upperGeo = limb(0.047, BODY.upperArm, SUIT, 7);
    const foreGeo = forearmGeometry();
    this.upperL = mesh(upperGeo, this.body);
    this.upperR = mesh(upperGeo, this.body);
    this.foreL = mesh(foreGeo, this.body);
    this.foreR = mesh(foreGeo, this.body);
    this.group.rotation.order = 'ZYX'; // roll about the ski axis first, then pitch
    this.apply(this.rig);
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
    this.pose = this.snapNext ? { ...target } : blendPose(this.pose, target, dt, 14);
    this.snapNext = false;
    this.rig = solveRig(this.pose);

    this.group.position.set(view.x, view.y, 0);
    let skiAngle = surfaceAngleRad;
    if (view.phase === 'flight') {
      // Skis ride the sim's chord line; wobble shakes them a little.
      const shake = isTumbling(view) ? 0 : view.wobble * 0.05;
      skiAngle = view.chordRad + Math.sin(this.phaseAgeS * 13) * shake;
    }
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
    aim(this.shankL, r.ankleL, r.kneeL);
    aim(this.shankR, r.ankleR, r.kneeR);
    aim(this.thighL, r.kneeL, r.hipL);
    aim(this.thighR, r.kneeR, r.hipR);
    this.pelvis.position.set(r.hip.x, r.hip.y, r.hip.z);
    aimFramed(this.torso, r.hip, r.neckBase);
    aimFramed(this.head, r.neckBase, r.head);
    aim(this.upperL, r.shoulderL, r.elbowL);
    aim(this.upperR, r.shoulderR, r.elbowR);
    aim(this.foreL, r.elbowL, r.handL);
    aim(this.foreR, r.elbowR, r.handR);
  }
}
