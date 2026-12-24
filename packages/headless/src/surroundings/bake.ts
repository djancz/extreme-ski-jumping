import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeSurroundings, placeAt, SURROUND, surroundRadius, VENUES } from '@esj/hills';
import { ElevationTile } from './geotiff.ts';

/**
 * Bakes the terrain around the real hills into small files for the client:
 *
 *   node packages/headless/src/surroundings/bake.ts [hill-id …]
 *
 * Every hill gets a fan of rays from the table edge out to 22 km. Along each ray a
 * cell keeps the spot that stands highest above the horizon as seen from the hill,
 * so the skyline survives the coarse sampling. Needs network access; the results
 * are committed, the game never fetches elevation data itself.
 */
const OUT = join(import.meta.dirname, '../../../../apps/web/public/terrain');

const tiles = new Map<string, Promise<ElevationTile | null>>();
async function height(lat: number, lon: number, level: number): Promise<number> {
  const la = Math.floor(lat);
  const lo = Math.floor(lon);
  const key = `${la},${lo}`;
  let t = tiles.get(key);
  if (!t) tiles.set(key, (t = ElevationTile.open(la, lo)));
  return (await t)?.at(lat, lon, level) ?? 0;
}

async function bake(id: string): Promise<void> {
  const v = VENUES[id];
  if (!v) throw new Error(`no venue for ${id}`);
  const { rays, rings } = SURROUND;
  const heights = new Float32Array(rays * rings);
  const water = new Uint8Array(rays * rings);
  const base = await height(v.lat, v.lon, 0);
  const sample = (a: number, r: number, level: number): Promise<number> => {
    const p = placeAt(v, Math.cos(a) * r, Math.sin(a) * r);
    return height(p.lat, p.lon, level);
  };
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    await Promise.all(
      Array.from({ length: rings }, async (_, j) => {
        const r = surroundRadius(j);
        const inner = j === 0 ? r : (r + surroundRadius(j - 1)) / 2;
        const outer = j === rings - 1 ? r : (r + surroundRadius(j + 1)) / 2;
        const level = r > 9000 ? 2 : r > 3000 ? 1 : 0;
        const n = r < 900 ? 1 : Math.min(9, Math.max(3, Math.round((outer - inner) / 55)));
        let best = -Infinity;
        let h = 0;
        for (let k = 0; k < n; k++) {
          const q = n === 1 ? r : inner + ((outer - inner) * (k + 0.5)) / n;
          const y = await sample(a, q, level);
          const angle = (y - base) / q;
          if (angle > best) [best, h] = [angle, y];
        }
        heights[i * rings + j] = h;
        // Lakes and sea are perfectly level in this data set.
        const d = 45;
        const around = await Promise.all(
          [0, 1, 2, 3].map((k) => {
            const p = placeAt(
              v,
              Math.cos(a) * r + (k === 0 ? d : k === 1 ? -d : 0),
              Math.sin(a) * r + (k === 2 ? d : k === 3 ? -d : 0),
            );
            return height(p.lat, p.lon, 0);
          }),
        );
        const flat = around.every((y) => Math.abs(y - around[0]!) < 0.02);
        if (flat) {
          water[i * rings + j] = 1;
          heights[i * rings + j] = around[0]!;
        }
      }),
    );
  }
  mkdirSync(OUT, { recursive: true });
  const file = encodeSurroundings(heights, water);
  writeFileSync(join(OUT, `${id}.bin`), file);
  let lo = Infinity;
  let hi = -Infinity;
  for (const h of heights) {
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const wet = water.reduce((n, w) => n + w, 0) / water.length;
  console.log(
    `${id}: table edge ${base.toFixed(0)} m, ${lo.toFixed(0)}–${hi.toFixed(0)} m, ` +
      `${(wet * 100).toFixed(1)} % water, ${(file.length / 1024).toFixed(0)} kB`,
  );
}

const ids = process.argv.slice(2);
for (const id of ids.length > 0 ? ids : Object.keys(VENUES)) await bake(id);
