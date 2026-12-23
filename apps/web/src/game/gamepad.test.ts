import { describe, expect, it } from 'vitest';
import {
  PAD,
  padFamily,
  padLabel,
  PadReader,
  STICK_DEAD,
  stickLift,
  stickShift,
  type PadLike,
} from './gamepad.ts';

const pad = (down: number[] = [], y = 0, index = 0, id = 'Xbox Wireless Controller'): PadLike => ({
  id,
  index,
  connected: true,
  axes: [0, y],
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
});

describe('the stick', () => {
  it('rests in the middle, reaches full lean, and lifts when pushed up', () => {
    expect(stickLift(STICK_DEAD)).toBe(0);
    expect(stickLift(-1)).toBe(1);
    expect(stickLift(1)).toBe(-1);
    expect(stickLift(-0.4)).toBeGreaterThan(0);
    expect(stickLift(-0.4)).toBeLessThan(0.3); // fine control around the middle
    expect(stickLift(NaN)).toBe(0);
    let v = 0;
    for (let i = 0; i < 60; i++) v = stickShift(v, 1, 1 / 240);
    expect(v).toBeGreaterThan(0.98);
    for (let i = 0; i < 240; i++) v = stickShift(v, 0, 1 / 240);
    expect(v).toBe(0);
  });
});

describe('buttons', () => {
  it('are pressed and released once', () => {
    const r = new PadReader();
    expect(r.poll([], 0.016)).toBeNull();
    expect(r.poll([pad()], 0.016)).toMatchObject({ pressed: [], touched: false });
    expect(r.poll([pad([PAD.south])], 0.016)).toMatchObject({ pressed: [0], touched: true });
    expect(r.poll([pad([PAD.south])], 0.016)!.pressed).toEqual([]);
    expect(r.poll([pad()], 0.016)!.released).toEqual([0]);
  });

  it('repeat a held direction, and nothing else', () => {
    const r = new PadReader();
    const held = [PAD.down, PAD.south];
    r.poll([pad(held)], 0.05);
    const repeats: number[] = [];
    for (let i = 0; i < 20; i++) repeats.push(...r.poll([pad(held)], 0.05)!.repeated);
    expect(repeats.length).toBeGreaterThan(4);
    expect(repeats.length).toBeLessThan(8);
    expect(new Set(repeats)).toEqual(new Set([PAD.down]));
  });

  it('are let go when the controller is unplugged', () => {
    const r = new PadReader();
    r.poll([pad([PAD.l1])], 0.016);
    expect(r.poll([null], 0.016)).toMatchObject({ released: [PAD.l1], lift: 0 });
    expect(r.poll([null], 0.016)).toBeNull();
  });

  it('move to the controller that is being used', () => {
    const r = new PadReader();
    r.poll([pad(), pad([], 0, 1)], 0.016);
    const f = r.poll([pad(), pad([PAD.south], 0, 1, 'DualSense (054c)')], 0.016)!;
    expect(f).toMatchObject({ pressed: [0], family: 'playstation' });
  });
});

describe('labels', () => {
  it('are those of the controller in hand', () => {
    expect(padFamily('Pro Controller (Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(padLabel('crouch', 'xbox')).toBe('A');
    expect(padLabel('crouch', 'playstation')).toBe('✕');
    expect(padLabel('crouch', 'nintendo')).toBe('B');
    expect(padLabel('pitchUp', 'xbox')).toBe('stick ↑');
    expect(padLabel('mute', 'xbox')).toBeNull();
  });
});
