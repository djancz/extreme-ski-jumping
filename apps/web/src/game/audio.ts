/**
 * Procedural atmosphere audio (ADR-0008 spirit: no external assets — every
 * sound is synthesized, so licensing is a non-issue). Presentation-only: the
 * simulation never sees this module; muting or an unsupported browser changes
 * nothing observable in the sim.
 *
 * Layers (all continuous sources get their gain/cutoff driven per frame from
 * sim state, so the audio is a *reading* of the physics, not a soundtrack):
 *  • inrun rumble   — skis on snow: loudness and cutoff follow speed
 *  • gate tone      — rising pitch across the final ~2 s, click at the gate:
 *                     the timing game finally has a rhythm affordance
 *  • flight wind    — bandpassed air: louder with speed, harsher with wobble
 *                     (danger you can hear), swelling as the hill closes in;
 *                     on-surface the live wind itself hisses (M28 ambient bed),
 *                     and snowfall muffles the whole air layer (M28)
 *  • takeoff whoosh — noise sweep + low thump scaled by push quality
 *  • landing thump  — impact loudness/pitch follow the slope-normal speed;
 *                     a stuck telemark adds a cheer swell, a fall a dull tumble
 *
 * Phase 17 adds the people: recorded crowds (crowd-audio.ts) and the stadium
 * announcer (announcer.ts), each with a volume of its own.
 */
import { Announcer } from './announcer.ts';
import {
  crowdTension,
  CrowdAudio,
  landingReaction,
  standGain,
  type Reaction,
} from './crowd-audio.ts';

// ── pure parameter maps (unit-tested; no WebAudio types involved) ──────────

/** Ski-on-snow rumble gain while on-surface (0 at standstill). */
export function rumbleGain(speedMs: number): number {
  return Math.min(0.22, Math.max(0, (speedMs - 2) / 24) * 0.22);
}

/** Rumble lowpass cutoff — faster skis sound brighter. */
export function rumbleCutoffHz(speedMs: number): number {
  return 140 + Math.max(0, speedMs - 2) * 14;
}

/** Flight wind bed: airspeed loudness + wobble harshness + hill proximity.
 * The proximity swell only applies while the hill is actually closing in
 * (right after takeoff the gap opens again — no false swell). */
export function windGain(speedMs: number, wobble: number, gapM: number, closing: boolean): number {
  const air = Math.min(1, Math.max(0, (speedMs - 18) / 16));
  const harsh = 1 + wobble * 0.9;
  const near = closing && gapM < 14 ? 1 + (14 - gapM) / 14 : 1;
  return Math.min(0.3, air * 0.14 * harsh * near);
}

/** Wind bandpass centre follows airspeed. */
export function windCenterHz(speedMs: number): number {
  return 320 + Math.max(0, speedMs - 18) * 26;
}

/** Distant crowd swell as the landing hill closes under the jumper. */
export function crowdGain(gapM: number, closing: boolean): number {
  if (!closing || gapM > 20) return 0;
  return Math.min(0.12, ((20 - gapM) / 20) * 0.12);
}

/**
 * Gate approach tone: gain and rising pitch over the final metres before the
 * release gate; null silences it (outside the window / past the gate).
 */
export function gateTone(gateDistM: number): { gain: number; freqHz: number } | null {
  if (gateDistM < 0 || gateDistM > 10) return null;
  const k = 1 - gateDistM / 10; // 0 far → 1 at the gate
  return { gain: 0.02 + k * k * 0.1, freqHz: 280 + k * k * 760 };
}

/**
 * Phase 7 countdown (review P6): two lead ticks before the release point, so
 * the gate click at the ideal moment is the third beat of a rhythm the player
 * can anticipate — reacting to a single click always lands late.
 */
export const COUNTDOWN_TICKS_S: readonly number[] = [0.9, 0.45];

/** Countdown ticks crossed between two consecutive time-to-ideal readings. */
export function crossedTicks(prevToIdealS: number | null, toIdealS: number | null): number[] {
  if (prevToIdealS === null || toIdealS === null) return [];
  return COUNTDOWN_TICKS_S.filter((t) => prevToIdealS > t && toIdealS <= t);
}

/** Takeoff thump parameters from push quality. */
export function takeoffThump(quality: number): { gain: number; freqHz: number; durS: number } {
  return { gain: 0.1 + quality * 0.22, freqHz: 90 + quality * 90, durS: 0.16 };
}

/** Landing impact from slope-normal speed and outcome. */
export function landingThump(
  normalMs: number,
  outcome: string,
): { gain: number; freqHz: number; durS: number } {
  const base = Math.min(1, Math.max(0.15, normalMs / 7));
  if (outcome === 'fall' || outcome === 'crash')
    return { gain: 0.3 + base * 0.2, freqHz: 48, durS: 0.6 };
  return { gain: 0.1 + base * 0.22, freqHz: 62 + base * 34, durS: 0.22 + base * 0.12 };
}

/** Crowd cheer after landing: full roar for a stuck telemark, applause-sized
 * for a plain landing, nothing for falls. */
export function cheerGain(outcome: string, telemarkQuality: number): number {
  if (outcome === 'telemark') return 0.1 + telemarkQuality * 0.14;
  if (outcome === 'landed') return 0.07;
  return 0;
}

// ── M28 audio audit additions ───────────────────────────────────────────────
//
// Audit findings against the design (§11) and honest limits found in data:
//  • Wind *conditions* were silent — only airspeed voiced the air. An ambient
//    bed now follows the live along-track wind during inrun/outrun too.
//  • Weather (M26) was inaudible — fresh snow physically absorbs sound, so
//    snowfall now muffles brightness and level. Night stays acoustically
//    neutral: quiet nights are a myth, cold air carries fine.
//  • The takeoff had only a sine thump; the design asked for a whoosh — a
//    noise-layer sweep now rides with it, scaled by push quality.
//  • "Crowd scaled by crowd size": the M19 environment planner builds
//    near-equal-size crowds per quality tier (measured: 1560–1800 instances
//    across all hills), so honest size scaling is deliberately subtle —
//    better a true 15 % than a fake doubling.

/** Ambient wind bed on-surface: a windy hillside is never silent.
 *  Signed wind loudness: head- and tailwind both hiss, cap keeps it under
 *  the ski rumble so the carving stays the surface voice. */
export function ambientWindGain(alongMs: number): number {
  return Math.min(1, Math.abs(alongMs) / 15) * 0.07;
}

/** Weather muffle: gain and band-center multipliers. Only snowfall damps
 *  audibly (wet flakes are an acoustic blanket); overcast just dulls a touch. */
export function weatherMuffle(weather: string): { gainK: number; centerK: number } {
  if (weather === 'snowfall') return { gainK: 0.72, centerK: 0.7 };
  if (weather === 'overcast') return { gainK: 0.9, centerK: 0.92 };
  return { gainK: 1, centerK: 1 };
}

/** Crowd-size weight relative to the planner's largest crowd (~1800).
 *  See audit note: honest range, measured from the env plan. */
export function crowdSizeK(crowdInstances: number): number {
  return Math.min(1, Math.max(0.6, crowdInstances / 1800));
}

/** Takeoff whoosh (noise layer riding the thump) from push quality. */
export function takeoffWhoosh(quality: number): { gain: number; durS: number; centerHz: number } {
  return { gain: 0.04 + quality * 0.1, durS: 0.26 + quality * 0.18, centerHz: 1800 };
}

// ── volumes ────────────────────────────────────────────────────────────────

/** 0..1 each; the announcer at 0 is switched off. */
export interface Volumes {
  master: number;
  crowd: number;
  voice: number;
}
export const DEFAULT_VOLUMES: Volumes = { master: 1, crowd: 0.8, voice: 0.8 };

/** Stored volumes, whatever is missing or out of range at its default. */
export function readVolumes(json: string | null): Volumes {
  const v = { ...DEFAULT_VOLUMES };
  try {
    const raw = JSON.parse(json ?? '{}') as Partial<Record<keyof Volumes, unknown>> | null;
    for (const k of Object.keys(v) as (keyof Volumes)[]) {
      const x = raw?.[k];
      if (typeof x === 'number' && x >= 0 && x <= 1) v[k] = x;
    }
  } catch {
    /* damaged: the defaults */
  }
  return v;
}

/** Level of the whole mix at full volume; the rest is headroom for a roar. */
const MASTER = 0.75;

/** What a jump means to the people watching it. */
export interface CrowdEvent {
  /** 0..1, the picture's own measure of the joy (people-look.ts). */
  cheer: number;
  lead: boolean;
  home: boolean;
}

// ── WebAudio engine (side effects live only here) ──────────────────────────

interface Layers {
  master: GainNode;
  rumbleGainN: GainNode;
  rumbleLP: BiquadFilterNode;
  windGainN: GainNode;
  windBP: BiquadFilterNode;
  crowdGainN: GainNode;
  toneOsc: OscillatorNode;
  toneGain: GainNode;
}

export interface AudioFrame {
  phase: string;
  speedMs: number;
  gapM: number;
  /** True while the gap to the surface is actively shrinking. */
  closing: boolean;
  wobble: number;
  /** Distance to the takeoff gate along the track (inrun only). */
  gateDistM: number | null;
  /** Seconds to the ideal release point (inrun only; drives the countdown). */
  gateTimeS?: number | null;
  /** Live along-track wind (m/s, + headwind) — M28 ambient bed input. */
  windAlongMs: number;
  /** Active weather id (M28): snowfall muffles the air. */
  weather: string;
  /** Planned crowd instances for the venue (M28 honest size scaling). */
  crowd: number;
  /** People in the stands; penguins and astronauts keep to the synthesized air. */
  people?: boolean;
  /** Metres from the camera to the stands. */
  standsM?: number;
  /** Metres flown past the table, and the K-point they are measured against. */
  flownM?: number;
  kM?: number;
  /** The player is on the bar of a competition. */
  clapping?: boolean;
}

const TUMBLE_REACTION: Reaction = {
  roar: 0,
  applause: 0,
  applauseS: 0,
  gasp: 0.9,
  horns: 0,
  bells: 0,
  rattles: 0,
};

export class GameAudio {
  private ctx: AudioContext | null = null;
  private layers: Layers | null = null;
  private muted = false;
  private gateArmed = true;
  private lastGateTimeS: number | null = null;
  private crowd: CrowdAudio | null = null;
  readonly announcer: Announcer;
  private volumes: Volumes;

  constructor(muted: boolean, volumes: Volumes = DEFAULT_VOLUMES) {
    this.muted = muted;
    this.volumes = { ...volumes };
    this.announcer = new Announcer(0);
    this.announcer.onSpeaking = (on) => this.crowd?.setLevel(this.volumes.crowd, on);
    this.applyMute();
  }

  setVolumes(v: Volumes): void {
    this.volumes = { ...v };
    this.crowd?.setLevel(v.crowd, false);
    this.applyMute();
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Must run inside a user gesture (browser autoplay policy). Idempotent. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.layers = this.build(this.ctx);
        this.crowd = new CrowdAudio(this.ctx, this.layers.master);
        this.crowd.setLevel(this.volumes.crowd, false);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.applyMute();
    } catch {
      this.ctx = null; // audio unsupported — the game plays silent
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.announcer.stop();
    this.applyMute();
  }

  private get masterLevel(): number {
    return this.muted ? 0 : MASTER * this.volumes.master;
  }

  private applyMute(): void {
    this.announcer.volume = this.muted ? 0 : this.volumes.master * this.volumes.voice;
    if (!this.ctx || !this.layers) return;
    this.layers.master.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.05);
  }

  /** Called once per presentation frame with live sim state. */
  frame(f: AudioFrame): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const L = this.layers;
    const t = this.ctx.currentTime;
    const surface = f.phase === 'inrun' || f.phase === 'outrun';
    const muffle = weatherMuffle(f.weather);
    const sizeK = crowdSizeK(f.crowd);
    L.rumbleGainN.gain.setTargetAtTime(surface ? rumbleGain(f.speedMs) : 0, t, 0.06);
    L.rumbleLP.frequency.setTargetAtTime(rumbleCutoffHz(f.speedMs), t, 0.06);
    // Air voice: flight carries speed+wobble+proximity; on-surface the live
    // wind itself hisses — the hillside is never silent when it blows.
    const air =
      f.phase === 'flight'
        ? windGain(f.speedMs, f.wobble, f.gapM, f.closing)
        : surface
          ? ambientWindGain(f.windAlongMs)
          : 0;
    L.windGainN.gain.setTargetAtTime(air * muffle.gainK, t, 0.08);
    L.windBP.frequency.setTargetAtTime(windCenterHz(f.speedMs) * muffle.centerK, t, 0.08);
    const people = f.people !== false && this.crowd?.ready === true;
    L.crowdGainN.gain.setTargetAtTime(
      // Under the recorded crowd the old swell is only a bed.
      f.phase === 'flight' ? crowdGain(f.gapM, f.closing) * sizeK * (people ? 0.35 : 1) : 0,
      t,
      0.25,
    );
    if (people)
      this.crowd!.frame({
        tension: crowdTension({ phase: f.phase, flownM: f.flownM ?? 0, kM: f.kM ?? 100 }),
        near: standGain(f.standsM ?? 200),
        size: sizeK,
        muffleGain: muffle.gainK,
        muffleTone: muffle.centerK,
        clapping: f.clapping === true,
      });
    else if (f.people === false) this.crowd?.empty();
    const tone = f.phase === 'inrun' && f.gateDistM !== null ? gateTone(f.gateDistM) : null;
    L.toneGain.gain.setTargetAtTime(tone ? tone.gain : 0, t, 0.03);
    if (tone) L.toneOsc.frequency.setTargetAtTime(tone.freqHz, t, 0.03);
    // Countdown ticks lead into the gate click (one rhythm: tick · tick · CLICK).
    const gt = f.phase === 'inrun' ? (f.gateTimeS ?? null) : null;
    crossedTicks(this.lastGateTimeS, gt).forEach(() => this.blip(880, 0.09, 0.05));
    this.lastGateTimeS = gt;
    // The gate click: one short blip the instant the release point passes.
    if (f.phase !== 'inrun') this.gateArmed = true;
    else if (f.gateDistM !== null) {
      if (f.gateDistM > 0.5) this.gateArmed = true;
      if (f.gateDistM <= 0 && this.gateArmed) {
        this.gateArmed = false;
        this.blip(1250, 0.12, 0.07);
      }
    }
  }

  takeoffEvent(quality: number): void {
    const p = takeoffThump(quality);
    this.thump(p.freqHz, p.gain, p.durS);
    // M28: the design asked for a whoosh, not just a thump — a noise sweep
    // rides the push, louder and longer the better the impulse.
    const w = takeoffWhoosh(quality);
    this.swell(w.gain, w.durS, w.centerHz);
    if (this.audible) this.crowd?.carry(quality);
  }

  private get audible(): boolean {
    return this.ctx !== null && !this.muted;
  }

  /** The light has changed: a high note for green, a low one for red. */
  lightEvent(color: string): void {
    if (color === 'green') this.blip(1046, 0.07, 0.22);
    else if (color === 'red') this.blip(262, 0.06, 0.3);
  }

  /** For the three best: a short call of brass, a longer one when it is for the player. */
  fanfare(mine: boolean): void {
    if (!this.ctx || !this.layers || !this.audible) return;
    const ctx = this.ctx;
    // Pitch in semitones from G4, start and length in beats.
    const notes = mine
      ? [
          [0, 0, 0.5],
          [5, 0.5, 0.5],
          [9, 1, 0.5],
          [12, 1.5, 1],
          [9, 2.5, 0.5],
          [12, 3, 2],
        ]
      : [
          [0, 0, 0.5],
          [5, 0.5, 0.5],
          [9, 1, 1.5],
        ];
    const beat = 0.24;
    for (const [semi, from, len] of notes as [number, number, number][])
      for (const [part, level] of [
        [0, 1],
        [-5, 0.6],
        [-12, 0.5],
      ] as const) {
        const at = ctx.currentTime + 0.1 + from * beat;
        const end = at + len * beat;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 392 * 2 ** ((semi + part) / 12);
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(500, at);
        tone.frequency.linearRampToValueAtTime(2600, at + 0.06);
        tone.frequency.linearRampToValueAtTime(1500, end);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.07 * level, at + 0.03);
        g.gain.setValueAtTime(0.06 * level, Math.max(at + 0.04, end - 0.04));
        g.gain.exponentialRampToValueAtTime(0.0001, end + 0.14);
        osc.connect(tone).connect(g).connect(this.layers.master);
        osc.start(at);
        osc.stop(end + 0.2);
      }
  }

  /** Two notes of the loudspeakers before the announcer speaks. */
  chime(): void {
    if (!this.ctx || !this.layers || !this.audible) return;
    const ctx = this.ctx;
    [659.3, 523.3].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.34;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      g.connect(this.layers!.master);
      for (const [k, level] of [
        [1, 1],
        [2, 0.35],
        [3.01, 0.12],
      ] as const) {
        const osc = ctx.createOscillator();
        const part = ctx.createGain();
        part.gain.value = level;
        osc.frequency.value = f * k;
        osc.connect(part).connect(g);
        osc.start(t);
        osc.stop(t + 1.15);
      }
    });
  }

  /** Call something out: the chime, then the voice. */
  announce(text: string, delayS = 0, chime = false): void {
    if (this.muted || this.volumes.voice <= 0 || !this.announcer.available) return;
    if (chime) this.chime();
    this.announcer.say(text, delayS + (chime ? 1 : 0));
  }

  /** Balance lost in the air (Phase 8): the crowd gasps, the air tears. */
  tumbleEvent(): void {
    if (this.audible) this.crowd?.react(TUMBLE_REACTION);
    this.swell(0.2, 0.7, 480);
    this.swell(0.14, 1.3, 1500);
  }

  landingEvent(
    normalMs: number,
    outcome: string,
    telemarkQuality: number,
    crowdInstances: number,
    people: CrowdEvent | null = null,
  ): void {
    const p = landingThump(normalMs, outcome);
    this.thump(p.freqHz, p.gain, p.durS);
    if (people && this.crowd?.ready) {
      if (this.audible) this.crowd.react(landingReaction({ ...people, outcome }));
      if (outcome === 'fall' || outcome === 'crash') this.thump(34, 0.22, 0.8);
      return;
    }
    const cheer = cheerGain(outcome, telemarkQuality) * crowdSizeK(crowdInstances);
    if (cheer > 0) this.swell(cheer, outcome === 'telemark' ? 1.6 : 0.9, 1100);
    if (outcome === 'fall' || outcome === 'crash') this.thump(34, 0.22, 0.8);
  }

  /** Honest live snapshot for E2E: context state + current layer gains. */
  audioState(): {
    state: string;
    muted: boolean;
    master: number;
    rumble: number;
    wind: number;
    crowd: number;
    tone: number;
    stands: ReturnType<CrowdAudio['levels']> | null;
    volumes: Volumes;
  } {
    if (!this.ctx || !this.layers)
      return {
        state: 'none',
        muted: this.muted,
        master: 0,
        rumble: 0,
        wind: 0,
        crowd: 0,
        tone: 0,
        stands: null,
        volumes: this.volumes,
      };
    const L = this.layers;
    return {
      state: this.ctx.state,
      muted: this.muted,
      master: L.master.gain.value,
      rumble: L.rumbleGainN.gain.value,
      wind: L.windGainN.gain.value,
      crowd: L.crowdGainN.gain.value,
      tone: L.toneGain.gain.value,
      stands: this.crowd?.levels() ?? null,
      volumes: this.volumes,
    };
  }

  /** Ramp everything toward silence (jump restart). */
  reset(): void {
    this.gateArmed = true;
    this.crowd?.hush();
    this.announcer.stop();
    if (!this.ctx || !this.layers) return;
    const t = this.ctx.currentTime;
    const L = this.layers;
    L.rumbleGainN.gain.setTargetAtTime(0, t, 0.05);
    L.windGainN.gain.setTargetAtTime(0, t, 0.05);
    L.crowdGainN.gain.setTargetAtTime(0, t, 0.05);
    L.toneGain.gain.setTargetAtTime(0, t, 0.05);
  }

  dispose(): void {
    this.announcer.stop();
    try {
      void this.ctx?.close();
    } catch {
      /* already gone */
    }
    this.ctx = null;
    this.layers = null;
    this.crowd = null;
  }

  // ── internals ────────────────────────────────────────────────────────────

  private build(ctx: AudioContext): Layers {
    const master = ctx.createGain();
    master.gain.value = this.masterLevel;
    // A roar, horns and applause at once stay under full scale.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 9;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    master.connect(limiter).connect(ctx.destination);

    const noise = this.noiseBuffer(ctx);
    const mkNoiseLoop = (): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.start();
      return src;
    };

    const rumbleLP = ctx.createBiquadFilter();
    rumbleLP.type = 'lowpass';
    rumbleLP.frequency.value = 140;
    const rumbleGainN = ctx.createGain();
    rumbleGainN.gain.value = 0;
    mkNoiseLoop().connect(rumbleLP).connect(rumbleGainN).connect(master);

    const windBP = ctx.createBiquadFilter();
    windBP.type = 'bandpass';
    windBP.frequency.value = 320;
    windBP.Q.value = 0.7;
    const windGainN = ctx.createGain();
    windGainN.gain.value = 0;
    mkNoiseLoop().connect(windBP).connect(windGainN).connect(master);

    const crowdBP = ctx.createBiquadFilter();
    crowdBP.type = 'bandpass';
    crowdBP.frequency.value = 950;
    crowdBP.Q.value = 0.4;
    const crowdGainN = ctx.createGain();
    crowdGainN.gain.value = 0;
    mkNoiseLoop().connect(crowdBP).connect(crowdGainN).connect(master);

    const toneOsc = ctx.createOscillator();
    toneOsc.type = 'triangle';
    toneOsc.frequency.value = 280;
    const toneGain = ctx.createGain();
    toneGain.gain.value = 0;
    toneOsc.connect(toneGain).connect(master);
    toneOsc.start();

    return { master, rumbleGainN, rumbleLP, windGainN, windBP, crowdGainN, toneOsc, toneGain };
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Deterministic-ish brown-ish noise (presentation only; no RNG contract).
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      d[i] = last * 3.2;
    }
    return buf;
  }

  private thump(freqHz: number, gain: number, durS: number): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * 1.8, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqHz * 0.55), t + durS);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durS);
    osc.connect(g).connect(this.layers.master);
    osc.start(t);
    osc.stop(t + durS + 0.02);
  }

  private blip(freqHz: number, gain: number, durS: number): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freqHz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durS);
    osc.connect(g).connect(this.layers.master);
    osc.start(t);
    osc.stop(t + durS + 0.02);
  }

  private swell(gain: number, durS: number, centerHz: number): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = centerHz;
    bp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + durS * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durS);
    const lfo = ctx.createOscillator(); // crowd murmur flutter
    lfo.frequency.value = 7;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = gain * 0.35;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(bp).connect(g).connect(this.layers.master);
    src.start(t);
    lfo.start(t);
    src.stop(t + durS + 0.05);
    lfo.stop(t + durS + 0.05);
  }
}
