import { inflateSync } from 'node:zlib';

/**
 * Reader for the Copernicus GLO-30 elevation tiles: cloud-optimised GeoTIFFs with
 * deflated, tiled float32 samples and the floating point predictor. It fetches only
 * the blocks it needs over HTTP ranges. Just enough TIFF for these files.
 */
const HOST = 'https://copernicus-dem-30m.s3.amazonaws.com';

interface Level {
  width: number;
  height: number;
  tileW: number;
  tileH: number;
  offsets: number[];
  sizes: number[];
}

/** Bytes per value of the TIFF field types used here. */
const TYPE_BYTES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 };

export class ElevationTile {
  private readonly blocks = new Map<string, Promise<Float32Array>>();
  private readonly url: string;
  private readonly levels: Level[];
  private readonly lon0: number;
  private readonly lat0: number;
  private readonly spanLon: number;
  private readonly spanLat: number;

  private constructor(url: string, levels: Level[], geo: [number, number, number, number]) {
    this.url = url;
    this.levels = levels;
    [this.lon0, this.lat0, this.spanLon, this.spanLat] = geo;
  }

  /** The 1° tile with this south-west corner; null over open sea. */
  static async open(latSW: number, lonSW: number): Promise<ElevationTile | null> {
    const part = (v: number, pos: string, neg: string, digits: number): string =>
      `${v < 0 ? neg : pos}${String(Math.abs(v)).padStart(digits, '0')}_00`;
    const name = `Copernicus_DSM_COG_10_${part(latSW, 'N', 'S', 2)}_${part(lonSW, 'E', 'W', 3)}_DEM`;
    const url = `${HOST}/${name}/${name}.tif`;
    const head = await range(url, 0, 65_535);
    if (!head) return null;
    if (head.toString('latin1', 0, 2) !== 'II' || head.readUInt16LE(2) !== 42)
      throw new Error(`${name}: not a little-endian TIFF`);
    const levels: Level[] = [];
    let geo: [number, number, number, number] | null = null;
    for (let ifd = head.readUInt32LE(4); ifd !== 0;) {
      const n = head.readUInt16LE(ifd);
      const tags = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        const o = ifd + 2 + i * 12;
        const type = head.readUInt16LE(o + 2);
        const count = head.readUInt32LE(o + 4);
        const len = (TYPE_BYTES[type] ?? 1) * count;
        let from = len <= 4 ? o + 8 : head.readUInt32LE(o + 8);
        let buf = head;
        if (from + len > head.length) {
          buf = (await range(url, from, from + len - 1))!;
          from = 0;
        }
        const read = (k: number): number =>
          type === 3
            ? buf.readUInt16LE(from + k * 2)
            : type === 4
              ? buf.readUInt32LE(from + k * 4)
              : type === 12
                ? buf.readDoubleLE(from + k * 8)
                : buf[from + k]!;
        tags.set(
          head.readUInt16LE(o),
          Array.from({ length: count }, (_, k) => read(k)),
        );
      }
      const one = (t: number): number => tags.get(t)?.[0] ?? 0;
      if (one(317) !== 3 || ![8, 32_946].includes(one(259)))
        throw new Error(`${name}: unexpected encoding`);
      const width = one(256);
      const height = one(257);
      if (!geo) {
        const tie = tags.get(33_922)!;
        const scale = tags.get(33_550)!;
        geo = [tie[3]!, tie[4]!, scale[0]! * width, scale[1]! * height];
      }
      levels.push({
        width,
        height,
        tileW: one(322),
        tileH: one(323),
        offsets: tags.get(324)!,
        sizes: tags.get(325)!,
      });
      ifd = head.readUInt32LE(ifd + 2 + n * 12);
    }
    return new ElevationTile(url, levels, geo!);
  }

  /** Height in metres, bilinear; level 0 is 30 m, each further one twice coarser. */
  async at(lat: number, lon: number, level = 0): Promise<number> {
    const l = this.levels[Math.min(level, this.levels.length - 1)]!;
    const clamp = (v: number, hi: number): number => Math.min(hi, Math.max(0, v));
    const x = clamp(((lon - this.lon0) / this.spanLon) * l.width - 0.5, l.width - 1);
    const y = clamp(((this.lat0 - lat) / this.spanLat) * l.height - 0.5, l.height - 1);
    const x0 = Math.min(l.width - 2, Math.floor(x));
    const y0 = Math.min(l.height - 2, Math.floor(y));
    const px = async (i: number, j: number): Promise<number> => {
      const b = await this.block(l, Math.floor(i / l.tileW), Math.floor(j / l.tileH));
      return b[(j % l.tileH) * l.tileW + (i % l.tileW)]!;
    };
    const [a, b, c, d] = await Promise.all([
      px(x0, y0),
      px(x0 + 1, y0),
      px(x0, y0 + 1),
      px(x0 + 1, y0 + 1),
    ]);
    const fx = x - x0;
    const fy = y - y0;
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  private block(l: Level, bx: number, by: number): Promise<Float32Array> {
    const i = by * Math.ceil(l.width / l.tileW) + bx;
    const key = `${l.width}/${i}`;
    let p = this.blocks.get(key);
    if (!p) {
      p = range(this.url, l.offsets[i]!, l.offsets[i]! + l.sizes[i]! - 1).then((raw) =>
        decodeBlock(inflateSync(raw!), l.tileW, l.tileH),
      );
      this.blocks.set(key, p);
    }
    return p;
  }
}

/** Undo the floating point predictor: byte deltas per row, bytes stored by plane. */
export function decodeBlock(raw: Buffer, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const four = Buffer.alloc(4);
  const row = w * 4;
  for (let y = 0; y < h; y++) {
    const r = raw.subarray(y * row, (y + 1) * row);
    for (let i = 1; i < row; i++) r[i] = (r[i]! + r[i - 1]!) & 255;
    for (let x = 0; x < w; x++) {
      four[3] = r[x]!;
      four[2] = r[x + w]!;
      four[1] = r[x + 2 * w]!;
      four[0] = r[x + 3 * w]!;
      out[y * w + x] = four.readFloatLE(0);
    }
  }
  return out;
}

async function range(url: string, from: number, to: number): Promise<Buffer | null> {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${from}-${to}` } });
      if (r.status === 404 || r.status === 403) return null;
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (tries >= 3) throw e;
      await new Promise((next) => setTimeout(next, 800 * (tries + 1)));
    }
  }
}
