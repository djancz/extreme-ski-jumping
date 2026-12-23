import type { BindAction } from './bindings.ts';
import { msg, t } from '../i18n.ts';

/**
 * Game controllers (Phase 15): the browser's standard layout read once per frame
 * and turned into the same actions the keyboard fires. The stick leans the body
 * smoothly; up is the same as the ↑ key and as "up" on the balance gauge. There is
 * no vibration.
 */
export const PAD = {
  south: 0,
  east: 1,
  west: 2,
  north: 3,
  l1: 4,
  r1: 5,
  select: 8,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

/** What a button does outside the menu. */
export const PAD_ACTIONS: Partial<Record<BindAction, number>> = {
  crouch: PAD.south,
  restart: PAD.east,
  cycleCamera: PAD.west,
  theater: PAD.north,
  vOpen: PAD.l1,
  telemark: PAD.r1,
  stats: PAD.select,
};

export type PadFamily = 'xbox' | 'playstation' | 'nintendo';

export function padFamily(id: string): PadFamily {
  if (/054c|sony|dualsense|dualshock|playstation/i.test(id)) return 'playstation';
  if (/057e|nintendo|joy-con/i.test(id)) return 'nintendo';
  return 'xbox';
}

const BUTTON_NAMES: Record<PadFamily, Partial<Record<number, string>>> = {
  xbox: { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 8: '⧉', 9: '☰' },
  playstation: { 0: '✕', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 8: 'Create', 9: 'Options' },
  // The same places, other letters.
  nintendo: { 0: 'B', 1: 'A', 2: 'Y', 3: 'X', 4: 'L', 5: 'R', 8: '−', 9: '+' },
};

export const padButtonName = (button: number, family: PadFamily): string =>
  BUTTON_NAMES[family][button] ?? '';

const STICK_UP = msg('stick ↑');
const STICK_DOWN = msg('stick ↓');

/** Label of an action on the controller; null when it has no button there. */
export function padLabel(action: BindAction, family: PadFamily): string | null {
  if (action === 'pitchUp') return t(STICK_UP);
  if (action === 'pitchDown') return t(STICK_DOWN);
  const b = PAD_ACTIONS[action];
  return b === undefined ? null : padButtonName(b, family);
}

export const STICK_DEAD = 0.14;

/** Stick deflection (browser: up is −1) → lift −1..1, fine around the middle. */
export function stickLift(y: number): number {
  if (!Number.isFinite(y)) return 0;
  const a = Math.min(1, Math.abs(y));
  if (a <= STICK_DEAD) return 0;
  return -Math.sign(y) * ((a - STICK_DEAD) / (1 - STICK_DEAD)) ** 1.4;
}

/** The body follows the stick almost at once (time constant, s). */
const STICK_TAU_S = 0.05;

export function stickShift(prev: number, lift: number, dtS: number): number {
  const next = prev + (lift - prev) * (1 - Math.exp(-Math.max(0, dtS) / STICK_TAU_S));
  return Math.abs(next - lift) < 0.005 ? lift : next;
}

/** The part of the browser's Gamepad that is read. */
export interface PadLike {
  id: string;
  index: number;
  connected: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

export interface PadFrame {
  family: PadFamily;
  /** Buttons that went down in this frame, directions held in a menu repeated. */
  pressed: number[];
  repeated: number[];
  released: number[];
  lift: number;
  /** The player touched it in this frame. */
  touched: boolean;
}

const REPEAT_AFTER_S = 0.4;
const REPEAT_EVERY_S = 0.11;
const REPEATS: readonly number[] = [PAD.up, PAD.down, PAD.left, PAD.right];

/** Follows the controller the player last touched. */
export class PadReader {
  private index: number | null = null;
  private down = new Set<number>();
  private heldS = new Map<number, number>();

  poll(pads: readonly (PadLike | null)[], dtS: number): PadFrame | null {
    const live = pads.filter((p): p is PadLike => p !== null && p.connected);
    const busy = live.find((p) => p.index !== this.index && p.buttons.some((b) => b.pressed));
    let pad = live.find((p) => p.index === this.index);
    if (!pad || (busy && this.down.size === 0)) pad = busy ?? pad ?? live[0];
    if (!pad) {
      if (this.index === null) return null;
      // Unplugged: let go of everything that was held.
      const released = [...this.down];
      this.index = null;
      this.down.clear();
      this.heldS.clear();
      return { family: 'xbox', pressed: [], repeated: [], released, lift: 0, touched: false };
    }
    this.index = pad.index;
    const now = new Set(pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
    const pressed = [...now].filter((b) => !this.down.has(b));
    const released = [...this.down].filter((b) => !now.has(b));
    const repeated: number[] = [];
    for (const b of REPEATS) {
      if (!now.has(b) || !this.down.has(b)) {
        this.heldS.set(b, 0);
        continue;
      }
      const held = this.heldS.get(b)! + dtS;
      const due = held >= REPEAT_AFTER_S;
      if (due) repeated.push(b);
      this.heldS.set(b, due ? held - REPEAT_EVERY_S : held);
    }
    this.down = now;
    const lift = stickLift(pad.axes[1] ?? 0);
    return {
      family: padFamily(pad.id),
      pressed,
      repeated,
      released,
      lift,
      touched: pressed.length > 0 || Math.abs(lift) > 0.2,
    };
  }
}
