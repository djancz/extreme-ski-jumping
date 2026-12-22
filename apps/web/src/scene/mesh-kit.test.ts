import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { box, mergeParts, openBox, partsMesh, prism } from './mesh-kit.ts';

/** Every triangle's normal points away from the part's centroid (closed solids). */
function facesOutward(g: THREE.BufferGeometry): boolean {
  const p = g.getAttribute('position');
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) c.add(new THREE.Vector3().fromBufferAttribute(p, i));
  c.divideScalar(p.count);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    d.fromBufferAttribute(p, i + 2);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
    const mid = a.clone().add(b).add(d).divideScalar(3);
    if (n.dot(mid.sub(c)) <= 0) return false;
  }
  return true;
}

describe('mesh kit (WP8 venue structures)', () => {
  it('open boxes are 10 outward-facing triangles with a colour per vertex', () => {
    const g = openBox(0.4, 1.2, 0.3, 0.2, 0xff0000);
    expect(g.getAttribute('position').count).toBe(30);
    expect(g.getAttribute('color').count).toBe(30);
    expect(g.getAttribute('color').getX(0)).toBeCloseTo(1, 6);
    expect(facesOutward(g)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeCloseTo(0.2, 6);
    expect(g.boundingBox!.max.y).toBeCloseTo(1.4, 6);
  });

  it('boxes and prisms merge into one non-indexed, vertex-coloured geometry', () => {
    const parts = [
      box(2, 1, 1, 0, 0.5, 0, 0x00ff00),
      prism(
        [
          [0, 0],
          [0, 1],
          [3, 2],
          [3, 0],
        ],
        0.4,
        'z',
        5,
        0,
        0x0000ff,
      ),
    ];
    const merged = mergeParts(parts);
    expect(merged.index).toBeNull();
    expect(merged.getAttribute('color').count).toBe(merged.getAttribute('position').count);
    merged.computeBoundingBox();
    // The prism's outline runs along world z (0..3) at x = 5 ± 0.2.
    expect(merged.boundingBox!.max.z).toBeCloseTo(3, 5);
    expect(merged.boundingBox!.max.x).toBeCloseTo(5.2, 5);
  });

  it('parts meshes use one vertex-coloured material', () => {
    const m = partsMesh([box(1, 1, 1, 0, 0, 0, 0xffffff)], 'probe');
    expect(m.name).toBe('probe');
    expect((m.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(facesOutward(m.geometry)).toBe(true);
  });
});
