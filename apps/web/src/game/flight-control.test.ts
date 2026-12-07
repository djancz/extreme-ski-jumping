import { describe, expect, it } from 'vitest';
import {
  ALPHA_BOTTOM_DEG,
  ALPHA_TOP_DEG,
  alphaFromPointer,
  dragPitchCmd,
  followPitchCmd,
  isFlightControlMode,
  pointerForAlpha,
  PointerVelocityEstimator,
} from './flight-control.ts';

describe('mouse flight control (M17)', () => {
  it('maps pointer height to attitude across the full flying range', () => {
    expect(alphaFromPointer(0)).toBeCloseTo(ALPHA_TOP_DEG, 6);
    expect(alphaFromPointer(1)).toBeCloseTo(ALPHA_BOTTOM_DEG, 6);
    expect(alphaFromPointer(0.5)).toBeCloseTo((ALPHA_TOP_DEG + ALPHA_BOTTOM_DEG) / 2, 6);
    // off-screen pointer clamps, never leaves the range
    expect(alphaFromPointer(-2)).toBe(ALPHA_TOP_DEG);
    expect(alphaFromPointer(5)).toBe(ALPHA_BOTTOM_DEG);
    // monotone: higher pointer (smaller ny) means higher attitude
    expect(alphaFromPointer(0.2)).toBeGreaterThan(alphaFromPointer(0.8));
  });

  it('pointerForAlpha inverts the mapping', () => {
    for (const ny of [0, 0.13, 0.5, 0.87, 1]) {
      expect(pointerForAlpha(alphaFromPointer(ny))).toBeCloseTo(ny, 9);
    }
  });

  it('follow law is proportional, signed, and authority-capped', () => {
    expect(followPitchCmd(36, 30)).toBeCloseTo(0.75, 6); // 6° error / 8° gain
    expect(followPitchCmd(30, 36)).toBeCloseTo(-0.75, 6);
    expect(followPitchCmd(54, 10)).toBe(1);
    expect(followPitchCmd(10, 54)).toBe(-1);
    expect(followPitchCmd(33, 33)).toBe(0);
  });

  it('drag law scales pointer speed and caps at full authority', () => {
    expect(dragPitchCmd(400)).toBeCloseTo(0.5, 6);
    expect(dragPitchCmd(-400)).toBeCloseTo(-0.5, 6);
    expect(dragPitchCmd(5000)).toBe(1);
    expect(dragPitchCmd(-5000)).toBe(-1);
    expect(dragPitchCmd(0)).toBe(0);
  });

  it('velocity estimator smooths moves and decays a still pointer to neutral', () => {
    const est = new PointerVelocityEstimator();
    // 40 px moves every 20 ms ≈ 2000 px/s sustained
    for (let i = 1; i <= 10; i++) est.addMove(40, i * 20);
    expect(est.velocityUpPxS).toBeGreaterThan(1500);
    expect(dragPitchCmd(est.velocityUpPxS)).toBe(1); // fast flick = full authority
    // a still pointer must not keep commanding: fast decay toward neutral
    for (let i = 0; i < 60; i++) est.tick(1 / 60);
    expect(dragPitchCmd(est.velocityUpPxS)).toBeLessThan(0.01);
  });

  it('recognizes valid modes only', () => {
    expect(isFlightControlMode('follow')).toBe(true);
    expect(isFlightControlMode('drag')).toBe(true);
    expect(isFlightControlMode('keyboard')).toBe(true);
    expect(isFlightControlMode('joystick')).toBe(false);
    expect(isFlightControlMode(null)).toBe(false);
  });
});
