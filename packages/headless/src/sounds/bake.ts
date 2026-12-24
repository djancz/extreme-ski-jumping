/**
 * Bakes the crowd of `apps/web/public/sounds/` from a handful of CC0 recordings
 * (docs/ATTRIBUTIONS.md). A stadium is made of a few people: many copies of a small
 * group, each at its own pitch, moment and place, with an outdoor echo.
 *
 *   node packages/headless/src/sounds/bake.ts <folder for the downloads>
 *
 * Needs ffmpeg. The mix is seeded, so the same recordings give the same sounds.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRng } from '@esj/shared';

const RATE = 44_100;
const SOURCE = 'https://bigsoundbank.com/UPLOAD/ogg/';
const OUT = new URL('../../../../apps/web/public/sounds/', import.meta.url).pathname;

/** Number in the library → what is on it. */
const RECORDINGS = {
  talk: '2968', // Outside Talks #1: a hundred people in the open
  applause: '0021', // Applause: 600 People
  yeah1: '0236', // Shouts and Applauses of Teens #1
  yeah2: '0237', // Shouts and Applauses of Teens #2
  horn: '1049', // Gas Fog Horn #2
  rattle: '0316', // Rapid Rattle
} as const;

type Mono = Float32Array;
type Stereo = [Mono, Mono];

const cache = process.argv[2];
if (!cache) throw new Error('usage: node bake.ts <folder for the downloads>');
mkdirSync(cache, { recursive: true });
mkdirSync(OUT, { recursive: true });

const rng = createRng(20_261_224);
const between = (a: number, b: number): number => a + (b - a) * rng.next();
const samples = (s: number): number => Math.round(s * RATE);
const stereo = (s: number): Stereo => [new Float32Array(samples(s)), new Float32Array(samples(s))];

async function load(id: string, filter: string): Promise<Mono> {
  const path = join(cache!, `${id}.ogg`);
  if (!existsSync(path)) {
    const res = await fetch(`${SOURCE}${id}.ogg`);
    if (!res.ok) throw new Error(`${id}: ${res.status}`);
    writeFileSync(path, new Uint8Array(await res.arrayBuffer()));
  }
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-af', filter, '-ac', '1', '-ar', `${RATE}`, '-f', 'f32le', '-'],
    { maxBuffer: 1 << 30 },
  );
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

const at = (x: Mono, i: number): number => {
  const k = Math.floor(i);
  if (k < 0 || k + 1 >= x.length) return 0;
  return x[k]! + (x[k + 1]! - x[k]!) * (i - k);
};

/** Add a piece of `src` to the mix; `speed` maps 0..1 of the piece to a playback rate. */
function voice(
  mix: Stereo,
  src: Mono,
  o: {
    from: number;
    atS: number;
    lenS: number;
    gain: number;
    pan: number;
    speed: (p: number) => number;
    fade?: number;
  },
): void {
  const n = samples(o.lenS);
  const start = samples(o.atS);
  const fade = samples(o.fade ?? 0.08);
  const l = o.gain * Math.cos(((o.pan + 1) * Math.PI) / 4);
  const r = o.gain * Math.sin(((o.pan + 1) * Math.PI) / 4);
  let pos = samples(o.from);
  for (let i = 0; i < n && start + i < mix[0].length; i++) {
    const env = Math.min(1, i / fade, (n - i) / (fade * 3));
    const v = at(src, pos) * env;
    mix[0][start + i]! += v * l;
    mix[1][start + i]! += v * r;
    pos += o.speed(i / n);
  }
}

/** Slope and stands answer: a scatter of late, ever quieter copies. */
function outdoors(mix: Stereo, wet: number, tailS = 1.1): Stereo {
  const taps = Array.from({ length: 46 }, () => {
    const s = between(0.03, tailS);
    return { d: samples(s), g: (wet * Math.exp(-3.2 * s) * (rng.next() < 0.5 ? -1 : 1)) / 3 };
  });
  return mix.map((x, side) => {
    const y = Float32Array.from(x);
    taps.forEach(({ d, g }, k) => {
      if (k % 2 !== side) return;
      let low = 0;
      for (let i = d; i < y.length; i++) {
        low += (x[i - d]! - low) * 0.22; // the far side answers without its treble
        y[i]! += low * g * 2.4;
      }
    });
    return y;
  }) as Stereo;
}

/** A loop without a seam: its end is blended into its beginning, and a margin on both
 *  sides leaves the player free to loop anywhere, whatever the codec adds in front. */
function loop(x: Stereo, lenS: number, blendS: number, marginS: number): Stereo {
  const n = samples(lenS);
  const b = samples(blendS);
  const m = samples(marginS);
  return x.map((c) => {
    const one = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = Math.min(1, i / b);
      one[i] =
        c[i]! * Math.sin((p * Math.PI) / 2) + (i < b ? c[n + i]! : 0) * Math.cos((p * Math.PI) / 2);
    }
    return Float32Array.from({ length: n + 2 * m }, (_, i) => one[(i - m + n) % n]!);
  }) as Stereo;
}

function write(name: string, x: Stereo, kbps: number, peak = 0.8): void {
  let max = 0;
  for (const c of x) for (const v of c) max = Math.max(max, Math.abs(v));
  if (!(max > 0) || !Number.isFinite(max)) throw new Error(`${name}: silent or broken mix`);
  const pcm = new Float32Array(x[0].length * 2);
  for (let i = 0; i < x[0].length; i++) {
    pcm[2 * i] = (x[0][i]! / max) * peak;
    pcm[2 * i + 1] = (x[1][i]! / max) * peak;
  }
  const path = join(OUT, `${name}.mp3`);
  execFileSync(
    'ffmpeg',
    // prettier-ignore
    ['-v', 'error', '-y', '-f', 'f32le', '-ar', `${RATE}`, '-ac', '2', '-i', '-', '-map_metadata', '-1',
      '-fflags', '+bitexact', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, path],
    { input: new Uint8Array(pcm.buffer) },
  );
  console.log(`${name}.mp3  ${(x[0].length / RATE).toFixed(1)} s  ${statSync(path).size} B`);
}

const talk = await load(RECORDINGS.talk, 'highpass=f=170,lowpass=f=5200');
const applause = await load(RECORDINGS.applause, 'highpass=f=250,lowpass=f=7500');
const yeah = [
  await load(RECORDINGS.yeah1, 'highpass=f=220,lowpass=f=6500'),
  await load(RECORDINGS.yeah2, 'highpass=f=220,lowpass=f=6500'),
];
const horn = await load(RECORDINGS.horn, 'lowpass=f=3200');
const rattle = await load(RECORDINGS.rattle, 'highpass=f=300,lowpass=f=5000');

// Murmur: three stretches of the same hundred people over each other.
{
  const mix = stereo(19);
  for (const [from, pan] of [
    [12, -0.7],
    [75, 0.7],
    [140, 0],
  ] as const)
    voice(mix, talk, {
      from,
      atS: 0,
      lenS: 19,
      gain: 0.6,
      pan,
      speed: () => between(0.999, 1.001),
      fade: 0.001,
    });
  write('murmur', loop(outdoors(mix, 0.5), 16, 2.5, 0.15), 72);
}

// Applause that can go on for as long as it is deserved.
{
  const mix = stereo(11);
  voice(mix, applause, {
    from: 7,
    atS: 0,
    lenS: 11,
    gain: 0.7,
    pan: -0.55,
    speed: () => 1,
    fade: 0.001,
  });
  voice(mix, applause, {
    from: 11,
    atS: 0,
    lenS: 11,
    gain: 0.7,
    pan: 0.55,
    speed: () => 0.94,
    fade: 0.001,
  });
  write('applause', loop(mix, 8, 2, 0.15), 80);
}

// Roar: a landing everybody has been waiting for.
{
  const mix = stereo(6.5);
  for (let i = 0; i < 46; i++) {
    const late = i < 30 ? rng.next() ** 2 * 0.55 : between(0.6, 2.6);
    const rate = between(0.7, 1.08);
    voice(mix, yeah[i % 2]!, {
      from: between(0.02, 0.2),
      atS: late,
      lenS: between(2.2, 3.4),
      gain: i < 30 ? between(0.5, 1) : between(0.2, 0.55),
      pan: between(-1, 1),
      speed: (p) => rate * (1 - 0.06 * p),
    });
  }
  write('roar', outdoors(mix, 0.75), 96);
}

// The call that carries a jumper: one long rising vowel while they fly.
{
  const mix = stereo(4.2);
  for (let i = 0; i < 34; i++) {
    const from = between(0.6, 0.8);
    const rate = between(0.6, 0.84);
    voice(mix, yeah[i % 2]!, {
      from: between(0.35, 0.6),
      atS: rng.next() * 0.35,
      lenS: between(2.8, 3.5),
      gain: between(0.4, 1),
      pan: between(-1, 1),
      speed: (p) => rate * (from + 0.42 * p),
      fade: 0.4,
    });
  }
  write('call', outdoors(mix, 0.7), 80);
}

// A fall: low, short, sinking.
{
  const mix = stereo(3);
  for (let i = 0; i < 30; i++) {
    const rate = between(0.42, 0.62);
    voice(mix, yeah[i % 2]!, {
      from: between(0.3, 0.5),
      atS: rng.next() ** 2 * 0.28,
      lenS: between(1, 1.7),
      gain: between(0.4, 1),
      pan: between(-1, 1),
      speed: (p) => rate * (1.08 - 0.4 * p),
      fade: 0.1,
    });
  }
  write('gasp', outdoors(mix, 0.8), 64);
}

{
  const mix = stereo(2.4);
  voice(mix, horn, {
    from: 0.04,
    atS: 0,
    lenS: 1.26,
    gain: 0.7,
    pan: 0,
    speed: () => 1,
    fade: 0.02,
  });
  write('horn', outdoors(mix, 0.6), 56);
}
{
  const mix = stereo(2.8);
  voice(mix, rattle, {
    from: 0.3,
    atS: 0,
    lenS: 2.1,
    gain: 0.7,
    pan: 0,
    speed: () => 1,
    fade: 0.05,
  });
  write('rattle', outdoors(mix, 0.4), 56);
}
