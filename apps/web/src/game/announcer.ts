/**
 * The stadium announcer (Phase 17): the voice built into the player's own computer
 * or browser. Only voices that work offline are used, so no name leaves the machine;
 * where there is none for the language of the game, the announcer keeps silent.
 */
import { fx, getLang, t } from '../i18n.ts';
import { NATION_NAMES } from './nations.ts';

export interface VoiceLike {
  lang: string;
  localService: boolean;
  default?: boolean;
}

/** The voice to use for a language; null when the computer has none of its own. */
export function chooseVoice<V extends VoiceLike>(voices: readonly V[], lang: string): V | null {
  const fit = voices.filter(
    (v) => v.localService && v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang,
  );
  return fit.find((v) => v.default) ?? fit[0] ?? null;
}

/** A name as one would call it out: initials are for the board. */
export function spokenName(name: string): string {
  const words = name.trim().split(/\s+/);
  const full = words.filter((w) => !/^\p{L}{1,2}\.$/u.test(w));
  return (full.length ? full : words).join(' ');
}

export function startCall(o: { name: string; nation: string; bib: number | null }): string {
  const nation = NATION_NAMES[o.nation];
  return [
    o.bib === null ? '' : t('Number {bib}', { bib: o.bib }),
    spokenName(o.name),
    nation ? t(nation) : '',
  ]
    .filter(Boolean)
    .join(', ')
    .concat('.');
}

export function resultCall(o: {
  distanceM: number;
  points: number | null;
  rank: number | null;
  fell: boolean;
}): string {
  const m = o.distanceM;
  // Czech counts whole metres and parts of a metre differently.
  const said = [Number.isInteger(m) ? t('{n} metres', { n: m }) : t('{m} metres', { m: fx(m, 1) })];
  if (o.points !== null) said.push(t('{pts} points|spoken', { pts: fx(o.points, 1) }));
  if (o.rank === 1 && !o.fell) said.push(t('That is the lead!'));
  else if (o.rank !== null && o.rank <= 10) said.push(t('Place {p}', { p: o.rank }));
  return said.map((s) => (/[.!]$/.test(s) ? s : `${s}.`)).join(' ');
}

export class Announcer {
  volume: number;
  /** Told when the voice starts and stops, to make room for it. */
  onSpeaking: (on: boolean) => void = () => {};
  private readonly synth: SpeechSynthesis | null;
  private speaking = false;
  private timer = 0;

  constructor(volume: number) {
    this.volume = volume;
    this.synth = typeof window !== 'undefined' ? (window.speechSynthesis ?? null) : null;
    this.synth?.getVoices(); // the list is filled in the background
  }

  /** The computer has a voice for the language of the game. */
  get available(): boolean {
    return this.synth !== null && chooseVoice(this.synth.getVoices(), getLang()) !== null;
  }

  /** Say it after `delayS`, instead of whatever was being said. */
  say(text: string, delayS = 0): void {
    this.stop();
    if (!this.synth || this.volume <= 0) return;
    this.timer = window.setTimeout(() => this.speak(text), delayS * 1000);
  }

  private speak(text: string): void {
    const voice = this.synth && chooseVoice(this.synth.getVoices(), getLang());
    if (!this.synth || !voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.volume = Math.min(1, this.volume);
    u.rate = 1.02;
    u.onstart = () => this.setSpeaking(true);
    u.onend = u.onerror = () => this.setSpeaking(false);
    this.synth.speak(u);
  }

  stop(): void {
    window.clearTimeout(this.timer);
    if (this.speaking || this.synth?.pending) this.synth?.cancel();
    this.setSpeaking(false);
  }

  private setSpeaking(on: boolean): void {
    if (this.speaking === on) return;
    this.speaking = on;
    this.onSpeaking(on);
  }
}
