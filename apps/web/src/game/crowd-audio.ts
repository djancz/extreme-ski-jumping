/**
 * The crowd one can hear (Phase 17): recordings of real people, baked by
 * `packages/headless/src/sounds/bake.ts`, played as the competition deserves.
 * Presentation only. Until the files are in, or without them, the synthesized
 * swells of audio.ts stand alone.
 */

// ── pure maps ──────────────────────────────────────────────────────────────

/** How much of the stands is heard from where the camera is. A broadcast has
 *  microphones among the people, so they are never quite gone. */
export function standGain(distanceM: number): number {
  return 0.3 + 0.7 / (1 + (Math.max(0, distanceM) / 170) ** 1.6);
}

/**
 * How tightly the stands hold their breath, 0..1: they notice a jumper on the way
 * down the inrun and carry the flight more, the closer it gets to the K-point.
 */
export function crowdTension(o: { phase: string; flownM: number; kM: number }): number {
  if (o.phase === 'inrun') return 0.12;
  if (o.phase !== 'flight') return 0;
  const p = Math.min(1.25, Math.max(0, o.flownM / Math.max(1, o.kM)));
  return Math.min(1, 0.2 + 0.65 * p ** 1.5);
}

export interface Reaction {
  /** Peak level of the roar, 0 = none. */
  roar: number;
  applause: number;
  applauseS: number;
  gasp: number;
  horns: number;
  bells: number;
  rattles: number;
}

/**
 * What the stands make of a landing. `cheer` is the picture's own measure
 * (people-look.ts crowdCheer), so nobody jumps up in silence.
 */
export function landingReaction(o: {
  cheer: number;
  outcome: string;
  /** The jump takes the lead of a competition. */
  lead: boolean;
  /** The jumper starts for the country the hill stands in. */
  home: boolean;
}): Reaction {
  if (o.outcome === 'fall' || o.outcome === 'crash')
    // Relief comes later, when the jumper is on their feet again.
    return { roar: 0, applause: 0.16, applauseS: 3.5, gasp: 1, horns: 0, bells: 0, rattles: 0 };
  const joy = Math.min(1, o.cheer + (o.lead ? 0.25 : 0) + (o.home ? 0.12 : 0));
  return {
    roar: joy < 0.5 ? 0 : (joy - 0.4) / 0.6,
    applause: 0.2 + 0.6 * joy,
    applauseS: 2.5 + 5 * joy,
    gasp: 0,
    horns: joy < 0.6 ? 0 : Math.round((joy - 0.5) * 8),
    bells: joy < 0.45 ? 0 : Math.round(joy * 5),
    rattles: joy < 0.7 ? 0 : 1 + Math.round((joy - 0.7) * 5),
  };
}

// ── sounds ─────────────────────────────────────────────────────────────────

const FILES = ['murmur', 'applause', 'roar', 'call', 'gasp', 'horn', 'rattle'] as const;
type Sound = (typeof FILES)[number];
/** Period of the two loops (bake.ts); any stretch of it repeats without a seam. */
const LOOP_S: Partial<Record<Sound, number>> = { murmur: 16, applause: 8 };
const LOOP_FROM_S = 0.1;

const pick = (a: number, b: number): number => a + Math.random() * (b - a);

export interface CrowdFrame {
  /** 0..1, see crowdTension. */
  tension: number;
  /** 0..1, see standGain. */
  near: number;
  /** Size of the crowd, 0..1. */
  size: number;
  /** Snow in the air swallows the treble and some of the level. */
  muffleGain: number;
  muffleTone: number;
  /** Somebody waits on the bar in a competition: the stands clap them down. */
  clapping: boolean;
}

export class CrowdAudio {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly buffers = new Map<Sound, AudioBuffer>();
  private readonly clap: AudioBuffer;
  private readonly bell: AudioBuffer;
  private murmur: GainNode | null = null;
  private applause: GainNode | null = null;
  private call: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private near = 0;
  private nextClapS = 0;
  private nextNoiseS = 0;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 9000;
    this.tone.connect(this.out).connect(destination);
    this.clap = this.clapBuffer();
    this.bell = this.bellBuffer();
    void this.load();
  }

  /** The recordings are in. */
  get ready(): boolean {
    return this.buffers.size === FILES.length;
  }

  levels(): { murmur: number; applause: number; out: number; ready: boolean } {
    return {
      murmur: this.murmur?.gain.value ?? 0,
      applause: this.applause?.gain.value ?? 0,
      out: this.out.gain.value,
      ready: this.ready,
    };
  }

  private async load(): Promise<void> {
    const base = `${import.meta.env?.BASE_URL ?? '/'}sounds/`;
    await Promise.all(
      FILES.map(async (f) => {
        try {
          const res = await fetch(`${base}${f}.mp3`);
          if (!res.ok) return;
          this.buffers.set(f, await this.ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          /* offline or an unsupported codec: the synthesized crowd stays */
        }
      }),
    );
    this.murmur = this.loop('murmur');
    this.applause = this.loop('applause');
  }

  private loop(name: Sound): GainNode | null {
    const buffer = this.buffers.get(name);
    if (!buffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = LOOP_FROM_S;
    src.loopEnd = LOOP_FROM_S + LOOP_S[name]!;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(this.tone);
    src.start(0, LOOP_FROM_S);
    return gain;
  }

  /** Volume of the whole crowd; `duck` makes room for the announcer. */
  setLevel(volume: number, duck: boolean): void {
    this.out.gain.setTargetAtTime(volume * (duck ? 0.45 : 1), this.ctx.currentTime, 0.18);
  }

  frame(f: CrowdFrame): void {
    const now = this.ctx.currentTime;
    this.near = f.near * f.size * f.muffleGain;
    this.tone.frequency.setTargetAtTime((1800 + 9000 * f.near) * f.muffleTone, now, 0.3);
    this.murmur?.gain.setTargetAtTime(this.near * (0.34 + 0.3 * f.tension), now, 0.4);
    this.call?.gain.gain.setTargetAtTime(this.near * 1.15 * f.tension ** 1.4, now, 0.12);
    if (f.clapping) this.clapAlong(now);
    else this.nextClapS = 0;
    if (now >= this.nextNoiseS) {
      if (this.nextNoiseS > 0 && this.near > 0.1) this.somebody();
      this.nextNoiseS = now + pick(3, 9);
    }
  }

  /** Two claps ahead of the clock, so that a slow frame never breaks the rhythm. */
  private clapAlong(now: number): void {
    if (this.nextClapS === 0) this.nextClapS = now + 0.6;
    while (this.nextClapS < now + 0.35) {
      this.play(this.clap, { at: this.nextClapS, gain: 1.1, rate: pick(0.97, 1.03) });
      this.nextClapS += 0.56;
    }
  }

  /** One fan with a bell, a horn or a rattle, now and then. */
  private somebody(): void {
    const r = Math.random();
    if (r < 0.6) this.ring(0.4);
    else if (r < 0.82)
      this.shot('horn', { gain: 0.24, rate: pick(0.9, 1.12), pan: pick(-0.9, 0.9) });
    else this.shot('rattle', { gain: 0.24, rate: pick(0.92, 1.08), pan: pick(-0.9, 0.9) });
  }

  /** A cowbell shaken a few times. */
  private ring(gain: number, atS = 0): void {
    const rate = pick(0.8, 1.35);
    const pan = pick(-0.9, 0.9);
    const beats = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < beats; i++)
      this.play(this.bell, {
        at: this.ctx.currentTime + atS + i * pick(0.19, 0.24),
        gain: gain * pick(0.6, 1),
        rate: rate * pick(0.995, 1.005),
        pan,
      });
  }

  /** The jumper has left the table; how they left decides how loud it gets. */
  carry(quality: number): void {
    this.release();
    const buffer = this.buffers.get('call');
    if (!buffer || quality < 0.45) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(this.tone);
    src.start();
    this.call = { src, gain };
  }

  private release(fadeS = 0.12): void {
    const c = this.call;
    if (!c) return;
    const t = this.ctx.currentTime;
    c.gain.gain.setTargetAtTime(0, t, fadeS);
    c.src.stop(t + fadeS * 6);
    this.call = null;
  }

  react(r: Reaction): void {
    this.release(0.25);
    const t = this.ctx.currentTime;
    if (r.gasp > 0) this.shot('gasp', { gain: 1.3 * r.gasp });
    if (r.roar > 0)
      this.shot('roar', { gain: 0.7 + 0.9 * r.roar, rate: pick(0.96, 1.04), atS: 0.05 });
    if (this.applause) {
      const g = this.applause.gain;
      const wait = r.gasp > 0 ? 2.6 : 0.25;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this.near * 0.75 * r.applause, t + wait, 0.35);
      g.setTargetAtTime(0, t + wait + r.applauseS, 0.9);
    }
    for (let i = 0; i < r.horns; i++)
      this.shot('horn', {
        gain: pick(0.22, 0.42),
        rate: pick(0.86, 1.15),
        pan: pick(-1, 1),
        atS: pick(0.2, 3.2),
      });
    for (let i = 0; i < r.bells; i++) this.ring(pick(0.3, 0.55), pick(0.1, 3));
    for (let i = 0; i < r.rattles; i++)
      this.shot('rattle', {
        gain: 0.36,
        rate: pick(0.9, 1.1),
        pan: pick(-1, 1),
        atS: pick(0.2, 2),
      });
  }

  /** A new attempt: nobody is cheering the last one any more. */
  hush(): void {
    this.release();
    const t = this.ctx.currentTime;
    this.applause?.gain.cancelScheduledValues(t);
    this.applause?.gain.setTargetAtTime(0, t, 0.25);
  }

  /** Silence for a place without people (the Moon has its own quiet). */
  empty(): void {
    this.hush();
    this.murmur?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
  }

  private shot(name: Sound, o: { gain: number; rate?: number; pan?: number; atS?: number }): void {
    const buffer = this.buffers.get(name);
    if (buffer) this.play(buffer, { ...o, at: this.ctx.currentTime + (o.atS ?? 0) });
  }

  private play(
    buffer: AudioBuffer,
    o: { at: number; gain: number; rate?: number; pan?: number },
  ): void {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = o.rate ?? 1;
    const gain = this.ctx.createGain();
    gain.gain.value = o.gain * this.near;
    let node: AudioNode = src.connect(gain);
    if (o.pan) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = o.pan;
      node = node.connect(pan);
    }
    node.connect(this.tone);
    src.start(Math.max(o.at, this.ctx.currentTime));
  }

  /** Sixty pairs of hands that nearly agree on the beat. */
  private clapBuffer(): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, Math.round(rate * 0.3), rate);
    for (let side = 0; side < 2; side++) {
      const d = buf.getChannelData(side);
      for (let k = 0; k < 60; k++) {
        const from = Math.round(((Math.random() + Math.random()) / 2) * 0.085 * rate);
        const f = pick(700, 1900);
        const level = pick(0.02, 0.09);
        const len = Math.round(0.05 * rate);
        for (let i = 0; i < len && from + i < d.length; i++) {
          const s = i / rate;
          d[from + i]! +=
            level * Math.exp(-s * 95) * (Math.random() * 2 - 1 + Math.sin(2 * Math.PI * f * s));
        }
      }
    }
    return buf;
  }

  /** A cowbell: a handful of partials that do not agree, and a clapper. */
  private bellBuffer(): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, Math.round(rate * 0.5), rate);
    const d = buf.getChannelData(0);
    const partials = [
      [612, 1, 9],
      [921, 0.8, 11],
      [1494, 0.5, 15],
      [2236, 0.35, 21],
      [3380, 0.2, 30],
    ] as const;
    for (let i = 0; i < d.length; i++) {
      const s = i / rate;
      let v = Math.exp(-s * 160) * (Math.random() * 2 - 1) * 0.5;
      for (const [f, g, decay] of partials)
        v += g * Math.exp(-s * decay) * Math.sin(2 * Math.PI * f * s);
      d[i] = v * 0.3;
    }
    return buf;
  }
}
