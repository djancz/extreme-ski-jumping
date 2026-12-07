import * as THREE from 'three';

/**
 * K-point windsock — turns the simulated wind field into something legible
 * in-scene. Points downwind, droops in calm air and flutters harder in
 * stronger wind. Purely visual: direction/extension come from the
 * deterministic `sim.sampleWind()` sample handed in by the engine.
 * (windAlongMs > 0 is a headwind, i.e. air moving toward −x.)
 */
export class Windsock {
  readonly group = new THREE.Group();

  private readonly sock: THREE.Group;
  private readonly cone: THREE.Mesh;
  private flutterT = 0;

  /** Wind speed (m/s) at which the sock hangs limply. */
  private static readonly CALM_MS = 2.2;

  constructor(x: number, surfaceY: number, z: number) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x33475c, roughness: 0.6 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.2, 6), poleMat);
    pole.position.set(x, surfaceY + 1.6, z);
    pole.castShadow = true;
    this.group.add(pole);

    const sockGeo = new THREE.ConeGeometry(0.42, 2.6, 10, 1, true);
    // Anchor the base at the sock origin so scaling grows the tip outward
    // from the pole, like a real windsock on its ring.
    sockGeo.translate(0, 1.3, 0);
    this.cone = new THREE.Mesh(
      sockGeo,
      new THREE.MeshStandardMaterial({
        color: 0xff8c1a,
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    );
    // Cone axis is +y; rotate so the tip points along +x of the sock frame.
    this.cone.rotation.z = -Math.PI / 2;
    this.cone.castShadow = true;
    this.sock = new THREE.Group();
    this.sock.add(this.cone);
    this.sock.position.set(x, surfaceY + 3.2, z);
    this.group.add(this.sock);
  }

  setWind(alongMs: number, verticalMs: number, dt: number): void {
    this.flutterT += dt;
    const speed = Math.hypot(alongMs, verticalMs);
    // Air velocity in world x,y; calm air lets gravity pull the sock down.
    const wx = -alongMs;
    const droop = Math.max(0, Windsock.CALM_MS - speed) * 1.6;
    const wy = verticalMs - droop;
    const angle = Math.atan2(wy, Math.abs(wx) < 1e-3 ? 1e-3 : wx);
    const flutter = Math.sin(this.flutterT * (2.5 + speed)) * 0.07 * Math.min(1, speed / 3);
    this.sock.rotation.z = angle + flutter;
    this.cone.scale.y = 0.35 + Math.min(1, speed / 6) * 0.9;
  }

  reset(): void {
    this.flutterT = 0;
  }
}
