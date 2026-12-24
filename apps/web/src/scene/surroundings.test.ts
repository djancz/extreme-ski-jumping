import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildHill,
  encodeSurroundings,
  HILL_CATALOG,
  SURROUND,
  Surroundings,
  surroundRadius,
  VENUES,
} from '@esj/hills';
import { WEATHERS } from '../game/weather.ts';
import { Backdrop, visibilityM } from './backdrop.ts';
import { planEnvironment } from './environment.ts';
import { landmarkParts } from './landmarks.ts';
import { introFocus, realGround, registerSurroundings } from './surroundings-store.ts';
import { corridorHalf, forgetTerrain, terrainFor } from './terrain.ts';
import {
  laneOverlap,
  liftPlan,
  nearLandmarks,
  neighbourJumps,
  neighbourLanes,
} from './venue-plan.ts';
import { inrunStructure, venueExtras } from './venue-structures.ts';
import { woodsAt } from './woods.ts';

const DIR = join(import.meta.dirname, '../../public/terrain');
const ids = Object.keys(VENUES);

const load = (id: string): Surroundings => {
  const b = readFileSync(join(DIR, `${id}.bin`));
  return Surroundings.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))!;
};
const built = new Map(ids.map((id) => [id, buildHill(HILL_CATALOG[id]!)]));

describe('terrain files', () => {
  it('exist for every real hill and hold sane heights', () => {
    expect(readdirSync(DIR).sort()).toEqual(ids.map((id) => `${id}.bin`).sort());
    for (const id of ids) {
      const s = load(id);
      expect(s, id).not.toBeNull();
      expect(Math.min(...s.heights), id).toBeGreaterThan(-20);
      expect(Math.max(...s.heights), id).toBeLessThan(3700);
    }
  });

  it('survive encoding, and foreign bytes are refused', () => {
    const n = SURROUND.rays * SURROUND.rings;
    const h = Float32Array.from({ length: n }, (_, i) => Math.round(Math.sin(i) * 4000) / 4 || 0);
    const w = Uint8Array.from({ length: n }, (_, i) => (i % 5 === 0 ? 1 : 0));
    const back = Surroundings.decode(encodeSurroundings(h, w).buffer as ArrayBuffer)!;
    expect(back.heights).toEqual(h);
    expect(back.water).toEqual(w);
    expect(Surroundings.decode(new ArrayBuffer(10))).toBeNull();
    expect(Surroundings.decode(new ArrayBuffer(encodeSurroundings(h, w).length))).toBeNull();
    expect(() =>
      encodeSurroundings(
        h.map(() => Number.NaN),
        w,
      ),
    ).toThrow();
    // Read back at a sample point: exactly the stored height.
    const a = (40 / SURROUND.rays) * Math.PI * 2;
    const r = surroundRadius(30);
    const got = back.heightAt(Math.cos(a) * r, Math.sin(a) * r);
    expect(got).toBeCloseTo(h[40 * SURROUND.rings + 30]!, 0);
  });
});

describe('a real hill in its real land', () => {
  beforeAll(() => {
    for (const id of ids) {
      registerSurroundings(id, load(id));
      forgetTerrain(built.get(id)!);
    }
  });
  afterAll(() => {
    for (const b of built.values()) forgetTerrain(b);
  });

  it('keeps the jump itself untouched and is all real at the edge', () => {
    for (const [id, b] of built) {
      const t = terrainFor(b);
      const real = realGround(b)!;
      for (const x of [b.tableEdge.x + 40, b.bounds.maxX - 20])
        for (const z of [0, corridorHalf(b, x) - 0.5])
          expect(t.height(x, z), id).toBeCloseTo(b.poly.atX(x).y - 0.05, 6);
      const { minX, maxX, minZ, maxZ } = t.extent;
      for (const [x, z] of [
        [minX, 0],
        [maxX, 0],
        [(minX + maxX) / 2, minZ],
        [(minX + maxX) / 2, maxZ],
      ] as const)
        expect(t.height(x, z), id).toBeCloseTo(real.height(x, z), 3);
    }
  });

  it('has no step across the slope at the table', () => {
    for (const [id, b] of built) {
      const t = terrainFor(b);
      for (const z of [-150, -60, 70, 160]) {
        const jump = Math.abs(
          t.height(b.tableEdge.x + 0.05, z) - t.height(b.tableEdge.x - 0.05, z),
        );
        expect(jump, `${id} z=${z}`).toBeLessThan(0.3);
      }
    }
  });

  it('shows Ještěd over the Liberec hill, seen from the run-out', () => {
    const focus = introFocus(built.get('liberec-136')!)!;
    const b = built.get('liberec-136')!;
    expect(focus.y).toBeGreaterThan(b.bounds.maxY + 80); // far above the start hut
    expect(focus.x).toBeLessThan(b.tableEdge.x);
    expect(focus.z).toBeLessThan(0);
    expect(introFocus(buildHill(HILL_CATALOG['proto-100']!))).toBeNull();
  });

  it('spaces neighbours, lift and near landmarks off the track and the cameras', () => {
    for (const [id, b] of built) {
      for (const n of neighbourJumps(b)) {
        expect(Math.abs(n.z) - n.halfW, `${id} K${n.kM}`).toBeGreaterThan(n.z < 0 ? 38 : 55);
        expect(Number.isFinite(n.x + n.turn)).toBe(true);
      }
      const lift = liftPlan(b);
      if (lift)
        for (const p of lift.pylons) {
          expect(Math.abs(p.z), id).toBeGreaterThan(55);
          expect(p.top).toBeGreaterThan(p.y);
        }
      for (const l of nearLandmarks(b))
        expect(Math.abs(l.z), `${id} ${l.kind}`).toBeGreaterThanOrEqual(corridorHalf(b, l.x) + 39);
    }
  });

  it('grows no trees on the slopes next door', () => {
    for (const [id, b] of built) {
      const lanes = neighbourLanes(b);
      const wrong = planEnvironment(b, 'medium').trees.filter((t) =>
        lanes.some((l) => laneOverlap(l, t.x, t.z) > 4),
      );
      // Stands and judges may push a tree back; never more than a stray one.
      expect(wrong.length, id).toBeLessThanOrEqual(3);
    }
  });

  it('builds every inrun and all the extras with finite geometry', () => {
    const finite = (g: THREE.BufferGeometry): boolean =>
      [...g.getAttribute('position').array].every(Number.isFinite);
    for (const [id, b] of built) {
      const style = VENUES[id]!.inrun;
      const s = inrunStructure(b, style, 1.4, 0.6);
      expect(s === null, id).toBe(style === 'truss');
      for (const p of [...(s?.solid ?? []), ...(s?.glass ?? [])]) expect(finite(p), id).toBe(true);
      for (const o of venueExtras(b))
        if (o instanceof THREE.Mesh) expect(finite(o.geometry), `${id} ${o.name}`).toBe(true);
    }
  });

  it('draws the land, its towns and landmarks, and lets go of them', () => {
    const b = built.get('innsbruck-128')!;
    const back = Backdrop.for(b, 'low')!;
    const names = back.group.children.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['far-land', 'towns', 'landmarks']));
    back.setWeather(WEATHERS.clear, new THREE.Vector3(0.2, -0.9, 0.1).normalize());
    let gone = 0;
    back.group.traverse((o) => {
      if (o instanceof THREE.Mesh)
        (o.geometry as THREE.BufferGeometry).addEventListener('dispose', () => gone++);
    });
    back.dispose();
    expect(gone).toBe(3);
    expect(Backdrop.for(buildHill(HILL_CATALOG['proto-100']!), 'low')).toBeNull();
  });

  it('puts the woods below the tree line', () => {
    const real = realGround(built.get('innsbruck-128')!)!;
    let high = 0;
    let low = 0;
    for (let i = 0; i < 600; i++) {
      const x = Math.cos(i) * (1500 + i * 14);
      const z = Math.sin(i) * (1500 + i * 14);
      const alt = real.height(x, z) - real.seaLevelY;
      const w = woodsAt(real, x, z);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
      if (alt > 2250) high = Math.max(high, w);
      if (alt < 1500) low = Math.max(low, w);
    }
    expect(high).toBeLessThan(0.05);
    expect(low).toBeGreaterThan(0.8);
  });
});

describe('landmarks and haze', () => {
  it('stand on their foot at about their real height', () => {
    for (const v of Object.values(VENUES))
      for (const l of v.landmarks) {
        const box = new THREE.Box3();
        for (const p of landmarkParts(l.kind, 0, 100, 0, l.heightM)) {
          p.computeBoundingBox();
          box.union(p.boundingBox!);
          expect(p.getAttribute('aLit').count).toBe(p.getAttribute('position').count);
        }
        expect(box.min.y, l.name).toBeLessThan(100);
        expect(box.max.y - 100, l.name).toBeGreaterThan(l.heightM * 0.8);
        expect(box.max.y - 100, l.name).toBeLessThan(l.heightM * 1.25 + 3);
      }
  });

  it('see far on a clear day and hardly past the hill in falling snow', () => {
    expect(visibilityM(WEATHERS.clear)).toBeGreaterThan(12_000);
    expect(visibilityM(WEATHERS.snowfall)).toBeLessThan(2000);
  });
});
