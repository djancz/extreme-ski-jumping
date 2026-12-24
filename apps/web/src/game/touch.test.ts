import { describe, expect, it } from 'vitest';
import { AUTO_LEVELS, AUTO_START, AutoQuality, handLabel, TouchStick } from './touch.ts';

describe('a finger as a stick', () => {
  const H = 400; // reach 80

  it('leans back when it goes up and stands still where it came down', () => {
    const s = new TouchStick();
    s.begin(1, 200, H);
    expect(s.lift).toBe(0);
    s.move(1, 197);
    expect(s.lift).toBe(0); // trembling
    s.move(1, 160);
    expect(s.lift).toBeGreaterThan(0.3);
    s.move(1, 240);
    expect(s.lift).toBeLessThan(-0.3);
    s.end(1);
    expect(s.lift).toBe(0);
    expect(s.active).toBe(false);
  });

  it('answers at once when the finger turns back after going too far', () => {
    const s = new TouchStick();
    s.begin(1, 300, H);
    s.move(1, 100); // far past the full lean
    expect(s.lift).toBe(1);
    s.move(1, 140); // half the reach back
    expect(s.lift).toBeLessThan(0.55);
    s.move(1, 180);
    expect(s.lift).toBe(0);
  });

  it('belongs to the first finger; a second one changes nothing', () => {
    const s = new TouchStick();
    s.begin(1, 200, H);
    s.begin(2, 50, H);
    s.move(2, 390);
    expect(s.lift).toBe(0);
    s.move(1, 120);
    expect(s.lift).toBe(1);
    s.end(2);
    expect(s.lift).toBe(1);
  });

  it('starts over under a finger that was down before the flight', () => {
    const s = new TouchStick();
    s.begin(1, 200, H);
    s.move(1, 130);
    s.recentre(130);
    expect(s.lift).toBe(0);
    s.move(1, 90);
    expect(s.lift).toBeGreaterThan(0);
  });
});

describe('labels', () => {
  it('name what the hand does, and leave the rest to the keys', () => {
    expect(handLabel('crouch', 'touch')).toBe('tap');
    expect(handLabel('overlay', 'touch')).toBeNull();
    expect(handLabel('crouch', 'xbox')).toBe('A');
  });
});

describe('a picture that finds its own level', () => {
  const run = (q: AutoQuality, fps: number, s = 12): boolean => {
    for (let i = 0; i < fps * s; i++) q.frame(1 / fps);
    return q.settle();
  };

  it('goes down on a slow device and does not try the expensive level again', () => {
    const q = new AutoQuality();
    expect(q.level).toBe(AUTO_START);
    expect(run(q, 30)).toBe(true);
    expect(q.level).toBe(AUTO_START - 1);
    expect(run(q, 60)).toBe(false);
    expect(run(q, 25)).toBe(true);
    expect(run(q, 20)).toBe(false); // nothing cheaper left
    expect(q.level).toBe(0);
  });

  it('goes up on a fast one, and back for good when that was too much', () => {
    const q = new AutoQuality();
    expect(run(q, 60)).toBe(true);
    expect(AUTO_LEVELS[q.level]!.quality).toBe('medium');
    expect(run(q, 35)).toBe(true);
    expect(run(q, 60)).toBe(false);
    expect(q.level).toBe(AUTO_START);
    const again = AutoQuality.decode(q.encode());
    expect(run(again, 60)).toBe(false);
  });

  it('learns nothing from a short run, a sleeping tab, or damaged storage', () => {
    const q = new AutoQuality();
    expect(run(q, 20, 2)).toBe(false);
    for (let i = 0; i < 500; i++) q.frame(3);
    expect(q.settle()).toBe(false);
    expect(AutoQuality.decode('x').level).toBe(AUTO_START);
    expect(AutoQuality.decode('9,9').level).toBe(AUTO_LEVELS.length - 1);
  });
});
