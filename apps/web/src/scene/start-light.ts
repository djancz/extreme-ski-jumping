import * as THREE from 'three';
import type { BuiltHill } from '@esj/hills';
import { START_GATE_M } from '@esj/sim';
import { box, partsMesh } from './mesh-kit.ts';

/**
 * The traffic light in front of the start bar (Phase 18), and the bar's place on the
 * inrun: both stand where the present start gate is.
 */
export type LightColor = 'red' | 'yellow' | 'green';
const LAMPS: readonly { color: LightColor; hex: number; y: number }[] = [
  { color: 'red', hex: 0xff2a1f, y: 0.56 },
  { color: 'yellow', hex: 0xffc21a, y: 0 },
  { color: 'green', hex: 0x27e05a, y: -0.56 },
];
const DARK = 0x15191f;

/** Metres down the track from the bar, and height of the middle lamp over it. */
const AHEAD_M = 7;
const HEIGHT_M = 2.1;

export function buildStartLight(built: BuiltHill, side: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'start-light';
  const a = built.poly.atS(AHEAD_M);
  const z = -(side + 0.42);
  const y = a.y + HEIGHT_M;
  const housing = partsMesh(
    [
      box(0.24, 1.86, 0.66, a.x + 0.16, y, z, DARK),
      box(0.12, HEIGHT_M + 0.6, 0.12, a.x + 0.2, a.y + HEIGHT_M / 2 - 0.4, z, 0x8b949e),
    ],
    'start-light-housing',
    0.7,
  );
  g.add(housing);
  const disc = new THREE.CircleGeometry(0.23, 20);
  for (const l of LAMPS) {
    const lamp = new THREE.Mesh(
      disc,
      // Lamps shine by themselves, by day as well as under floodlights.
      new THREE.MeshBasicMaterial({ color: DARK, toneMapped: false }),
    );
    lamp.name = `lamp-${l.color}`;
    lamp.position.set(a.x + 0.03, y + l.y, z);
    lamp.rotation.y = -Math.PI / 2; // faces the jumper, up the hill
    g.add(lamp);
  }
  g.visible = false;
  return g;
}

export function setStartLamp(group: THREE.Object3D, on: LightColor | null): void {
  group.visible = on !== null;
  for (const l of LAMPS) {
    const lamp = group.getObjectByName(`lamp-${l.color}`) as
      THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
    const color = new THREE.Color(l.hex);
    if (l.color !== on) color.multiplyScalar(0.12);
    lamp?.material.color.copy(color);
  }
}

/** Shift of everything that stands at the bar, for a start gate below the top one. */
export function gateShift(built: BuiltHill, gate: number): { x: number; y: number } {
  const top = built.poly.atS(0);
  const at = built.poly.atS(gate * START_GATE_M);
  return { x: at.x - top.x, y: at.y - top.y };
}
