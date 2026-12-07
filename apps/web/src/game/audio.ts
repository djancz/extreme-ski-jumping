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
 *                     (danger you can hear), swelling as the hill closes in
 *  • takeoff thump  — short low sweep scaled by push quality
 *  • landing thump  — impact loudness/pitch follow the slope-normal speed;
 *                     a stuck telemark adds a cheer swell, a fall a dull tumble
 */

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
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private layers: Layers | null = null;
  private muted = false;
  private gateArmed = true;

  constructor(muted: boolean) {
    this.muted = muted;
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
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.applyMute();
    } catch {
      this.ctx = null; // audio unsupported — the game plays silent
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyMute();
  }

  private applyMute(): void {
    if (!this.ctx || !this.layers) return;
    const t = this.ctx.currentTime;
    this.layers.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, t, 0.05);
  }

  /** Called once per presentation frame with live sim state. */
  frame(f: AudioFrame): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const L = this.layers;
    const t = this.ctx.currentTime;
    const surface = f.phase === 'inrun' || f.phase === 'outrun';
    L.rumbleGainN.gain.setTargetAtTime(surface ? rumbleGain(f.speedMs) : 0, t, 0.06);
    L.rumbleLP.frequency.setTargetAtTime(rumbleCutoffHz(f.speedMs), t, 0.06);
    L.windGainN.gain.setTargetAtTime(
      f.phase === 'flight' ? windGain(f.speedMs, f.wobble, f.gapM, f.closing) : 0,
      t,
      0.08,
    );
    L.windBP.frequency.setTargetAtTime(windCenterHz(f.speedMs), t, 0.08);
    L.crowdGainN.gain.setTargetAtTime(
      f.phase === 'flight' ? crowdGain(f.gapM, f.closing) : 0,
      t,
      0.25,
    );
    const tone = f.phase === 'inrun' && f.gateDistM !== null ? gateTone(f.gateDistM) : null;
    L.toneGain.gain.setTargetAtTime(tone ? tone.gain : 0, t, 0.03);
    if (tone) L.toneOsc.frequency.setTargetAtTime(tone.freqHz, t, 0.03);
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
  }

  landingEvent(normalMs: number, outcome: string, telemarkQuality: number): void {
    const p = landingThump(normalMs, outcome);
    this.thump(p.freqHz, p.gain, p.durS);
    const cheer = cheerGain(outcome, telemarkQuality);
    if (cheer > 0) this.swell(cheer, outcome === 'telemark' ? 1.6 : 0.9);
    if (outcome === 'fall' || outcome === 'crash') this.thump(34, 0.22, 0.8);
  }

  /** Ramp everything toward silence (jump restart). */
  reset(): void {
    this.gateArmed = true;
    if (!this.ctx || !this.layers) return;
    const t = this.ctx.currentTime;
    const L = this.layers;
    L.rumbleGainN.gain.setTargetAtTime(0, t, 0.05);
    L.windGainN.gain.setTargetAtTime(0, t, 0.05);
    L.crowdGainN.gain.setTargetAtTime(0, t, 0.05);
    L.toneGain.gain.setTargetAtTime(0, t, 0.05);
  }

  dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      /* already gone */
    }
    this.ctx = null;
    this.layers = null;
  }

  // ── internals ────────────────────────────────────────────────────────────

  private build(ctx: AudioContext): Layers {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.55;
    master.connect(ctx.destination);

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

  private swell(gain: number, durS: number): void {
    if (!this.ctx || !this.layers || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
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
