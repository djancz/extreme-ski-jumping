import type { BindAction } from './bindings.ts';
import { padLabel, type PadFamily } from './gamepad.ts';
import { msg, t } from '../i18n.ts';

/**
 * Touch (Phase 21, ADR-0023): a finger anywhere on the hill leans the body up and down
 * like the stick of a controller, a tap jumps, and one big button does both the takeoff
 * and the landing for whoever keeps a thumb on it. Pure logic; the engine listens.
 */

/** What the player holds instead of a keyboard. */
export type Hand = PadFamily | 'touch';

const LABELS: Partial<Record<BindAction, string>> = {
  crouch: msg('tap'),
  pitchUp: msg('drag ↑'),
  pitchDown: msg('drag ↓'),
  restart: '↻',
  cycleCamera: '🎥',
};

/** Label of an action on whatever is in the player's hands; null = name the key. */
export function handLabel(action: BindAction, hand: Hand): string | null {
  if (hand !== 'touch') return padLabel(action, hand);
  const l = LABELS[action];
  return l === undefined ? null : t(l);
}

/** Travel of the finger for a full lean, as a share of the height of the screen. */
const REACH = 0.2;
/** Fingers tremble: this much of the travel does nothing. */
const DEAD = 0.07;

/**
 * One finger as a stick. It is zero where the finger came down; when the finger goes
 * past the full lean the zero follows, so that turning back answers at once.
 */
export class TouchStick {
  private id: number | null = null;
  private zeroY = 0;
  private reach = 100;
  /** −1 leans forward, +1 leans back; up is back, as on the keys and the stick. */
  lift = 0;

  get active(): boolean {
    return this.id !== null;
  }

  begin(id: number, y: number, screenH: number): void {
    if (this.id !== null) return; // the first finger has it
    this.id = id;
    this.zeroY = y;
    this.reach = Math.max(60, screenH * REACH);
    this.lift = 0;
  }

  move(id: number, y: number): void {
    if (id !== this.id) return;
    let up = (this.zeroY - y) / this.reach;
    if (Math.abs(up) > 1) {
      this.zeroY = y + Math.sign(up) * this.reach;
      up = Math.sign(up);
    }
    const a = Math.abs(up);
    this.lift = a <= DEAD ? 0 : Math.sign(up) * ((a - DEAD) / (1 - DEAD)) ** 1.2;
  }

  end(id: number): void {
    if (id !== this.id) return;
    this.id = null;
    this.lift = 0;
  }

  /** The flight begins under a finger that is already down: zero is where it is now. */
  recentre(y: number): void {
    if (this.id === null) return;
    this.zeroY = y;
    this.lift = 0;
  }

  reset(): void {
    this.id = null;
    this.lift = 0;
  }
}

// ── picture quality that finds its own level ────────────────────────────────

export interface AutoLevel {
  quality: 'low' | 'medium';
  renderScale: '0.5' | '0.75' | 'auto';
}

/** From the cheapest picture up. Phones begin at the third. */
export const AUTO_LEVELS: readonly AutoLevel[] = [
  { quality: 'low', renderScale: '0.5' },
  { quality: 'low', renderScale: '0.75' },
  { quality: 'low', renderScale: 'auto' },
  { quality: 'medium', renderScale: 'auto' },
];
export const AUTO_START = 2;

const FPS_LOW = 42;
const FPS_HIGH = 56;
/** Shorter runs say nothing about the picture. */
const MIN_FRAMES = 120;

/**
 * Picks the level by the frames of the jumps themselves. A level that turned out too
 * expensive once is never tried again on this device.
 */
export class AutoQuality {
  level: number;
  /** Highest level worth trying. */
  private ceiling: number;
  private frames = 0;
  private seconds = 0;

  constructor(level = AUTO_START, ceiling = AUTO_LEVELS.length - 1) {
    this.ceiling = Math.min(AUTO_LEVELS.length - 1, Math.max(0, ceiling));
    this.level = Math.min(this.ceiling, Math.max(0, level));
  }

  /** One frame of a run. */
  frame(dtS: number): void {
    if (dtS <= 0 || dtS > 0.25) return; // a tab that slept, not a slow picture
    this.frames++;
    this.seconds += dtS;
  }

  /** The run is over: true when the picture should change before the next one. */
  settle(): boolean {
    const { frames, seconds } = this;
    this.frames = 0;
    this.seconds = 0;
    if (frames < MIN_FRAMES) return false;
    const fps = frames / seconds;
    if (fps < FPS_LOW && this.level > 0) {
      this.level--;
      this.ceiling = this.level;
      return true;
    }
    if (fps > FPS_HIGH && this.level < this.ceiling) {
      this.level++;
      return true;
    }
    return false;
  }

  encode(): string {
    return `${this.level},${this.ceiling}`;
  }

  static decode(raw: string | null): AutoQuality {
    const [level, ceiling] = (raw ?? '').split(',').map(Number);
    return Number.isInteger(level) && Number.isInteger(ceiling)
      ? new AutoQuality(level, ceiling)
      : new AutoQuality();
  }
}

/** A device whose main way in is a finger. */
export const isTouchDevice = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches;
