import * as THREE from 'three';
import type { SimState } from '@esj/sim';

/**
 * Procedural ski jumper: two skis + body + head, posed from simulation state
 * (no skeletal animation in M5 — readable primitives, tuned poses).
 * The sim's chordRad is the ski/body line; alphaRad is the ski line above the
 * airflow, so the torso leans toward the velocity vector as α grows.
 */

const SKI_LEN = 2.68;

export class JumperRig {
  readonly group = new THREE.Group();

  private readonly skiL = new THREE.Group();
  private readonly skiR = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head: THREE.Mesh;
  private readonly armL: THREE.Mesh;
  private readonly armR: THREE.Mesh;

  private crashRoll = 0;
  private poseT = 0; // seconds since construction — used for wobble sway

  /** `ghost` builds the M40 phantom variant: unlit translucent cyan, no
   *  shadows — it reads as a pacing phantom, never as a real second jumper. */
  constructor(ghost = false) {
    const phantom = { transparent: true, opacity: 0.4, depthWrite: false } as const;
    const suit = ghost
      ? new THREE.MeshBasicMaterial({ color: 0x6fe3ff, ...phantom })
      : new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.7 });
    const skiMat = ghost
      ? new THREE.MeshBasicMaterial({ color: 0xd8f6ff, ...phantom })
      : new THREE.MeshStandardMaterial({ color: 0xe8f1ff, roughness: 0.4 });
    const helmet = ghost
      ? new THREE.MeshBasicMaterial({ color: 0x2aa8d8, ...phantom })
      : new THREE.MeshStandardMaterial({ color: 0x1f6fff, roughness: 0.35 });

    const makeSki = (holder: THREE.Group, zSide: number): void => {
      const ski = new THREE.Mesh(new THREE.BoxGeometry(SKI_LEN, 0.06, 0.12), skiMat);
      ski.position.set(0.25, 0.03, 0); // binding near the front third
      ski.castShadow = !ghost;
      holder.add(ski);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), skiMat);
      tip.position.set(0.25 + SKI_LEN / 2 - 0.1, 0.12, 0);
      tip.rotation.z = 0.32;
      holder.add(tip);
      holder.position.set(0, 0, zSide);
      this.group.add(holder);
    };
    makeSki(this.skiL, -0.13);
    makeSki(this.skiR, 0.13);

    // Torso pivots at the hips (~0.9 m above the skis when standing).
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.3), suit);
    body.position.set(-0.12, 0.06, 0);
    body.castShadow = !ghost;
    this.torso.add(body);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.16), suit);
    thigh.position.set(0.16, -0.16, 0);
    this.torso.add(thigh);

    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), helmet);
    this.head.position.set(0.24, 0.2, 0);
    this.head.castShadow = !ghost;
    this.torso.add(this.head);

    const armGeo = new THREE.BoxGeometry(0.55, 0.1, 0.1);
    this.armL = new THREE.Mesh(armGeo, suit);
    this.armL.position.set(0.05, 0.1, -0.22);
    this.armR = new THREE.Mesh(armGeo.clone(), suit);
    this.armR.position.set(0.05, 0.1, 0.22);
    this.torso.add(this.armL, this.armR);

    this.torso.position.set(0, 0.95, 0);
    this.group.add(this.torso);
  }

  /** Reset transient animation state (called on restart). */
  reset(): void {
    this.crashRoll = 0;
    this.group.rotation.set(0, 0, 0);
  }

  /**
   * Cockpit mode hides everything but the skis so the camera (placed above
   * the head) never clips the body; skis stay visible for style/telemark cues.
   */
  setFirstPerson(on: boolean): void {
    this.head.visible = !on;
    this.torso.visible = !on;
  }

  update(view: SimState, surfaceAngleRad: number, dt: number): void {
    this.poseT += dt;
    const flight = view.phase === 'flight';
    const airAngle = Math.atan2(view.vy, view.vx);

    this.group.position.set(view.x, view.y, 0);
    this.group.rotation.set(0, 0, 0);

    if (flight) {
      // Skis: chord line + wobble sway; V-style yaws the tips out *and* rolls
      // the skis onto their inside edges so the V reads from side cameras too.
      const sway = Math.sin(this.poseT * 13) * view.wobble * 0.05;
      const v = view.vOpen;
      this.skiL.rotation.set(-v * 0.42, v * 0.38, view.chordRad + sway);
      this.skiR.rotation.set(v * 0.42, -v * 0.38, view.chordRad + sway);
      // Torso leans with the airflow; in V the arms sweep back tight along
      // the body (real style) — the pull-in is what reads from the side.
      const bodyAngle = THREE.MathUtils.clamp(airAngle + view.alphaRad * 0.28, -1.2, 0.35);
      this.torso.rotation.set(0, 0, bodyAngle);
      this.torso.position.y = view.telemarkStance ? 0.5 : 0.35;
      if (view.telemarkStance) {
        // Telemark: skis split fore/aft, torso upright, arms out for balance.
        this.skiL.position.set(0.45, 0.12, -0.3);
        this.skiR.position.set(-0.45, 0.02, 0.3);
        this.torso.rotation.z = bodyAngle + 0.5;
        this.armL.rotation.z = 0.9;
        this.armR.rotation.z = -0.9;
        this.armL.position.set(0.05, 0.1, -0.22);
        this.armR.position.set(0.05, 0.1, 0.22);
      } else {
        this.skiL.position.set(0, v * 0.07, -0.13);
        this.skiR.position.set(0, v * 0.07, 0.13);
        this.armL.rotation.z = 0.05 - v * 0.35;
        this.armR.rotation.z = -0.05 + v * 0.35;
        this.armL.position.set(0.05 - v * 0.14, 0.1, -0.22 + v * 0.05);
        this.armR.position.set(0.05 - v * 0.14, 0.1, 0.22 - v * 0.05);
      }
      // Group rotation is per-ski in flight; keep the root upright.
    } else {
      // On-surface poses (inrun crouch / outrun stand / crash tumble).
      const slope = surfaceAngleRad;
      this.skiL.rotation.set(0, 0, slope);
      this.skiR.rotation.set(0, 0, slope);
      this.skiL.position.set(0, 0, -0.13);
      this.skiR.position.set(0, 0, 0.13);
      if (view.crashed && view.phase === 'outrun') {
        this.crashRoll += dt * (2 + view.speed * 0.5);
        this.group.rotation.x = this.crashRoll;
        this.group.position.y = view.y + Math.abs(Math.sin(this.crashRoll)) * 0.35;
        this.torso.rotation.z = Math.sin(this.crashRoll) * 0.6;
      } else if (view.phase === 'inrun') {
        // Deep aggressive crouch: torso drops and folds toward the thighs as
        // the charge builds — reads clearly as "charging" from every camera.
        const crouch = THREE.MathUtils.clamp(view.charge * 2, 0, 1);
        this.torso.position.y = 0.95 - crouch * 0.62;
        this.torso.rotation.z = slope - 0.35 - crouch * 1.1;
        this.armL.rotation.z = -0.4 - crouch * 0.9;
        this.armR.rotation.z = -0.4 - crouch * 0.9;
        this.armL.position.set(-0.15 - crouch * 0.05, 0.05, -0.2);
        this.armR.position.set(-0.15 - crouch * 0.05, 0.05, 0.2);
      } else {
        this.torso.position.y = 0.95;
        this.torso.rotation.z = slope + 0.1;
        this.armL.rotation.z = 0.25;
        this.armR.rotation.z = -0.25;
        this.armL.position.set(0.05, 0.1, -0.22);
        this.armR.position.set(0.05, 0.1, 0.22);
      }
    }
  }
}
