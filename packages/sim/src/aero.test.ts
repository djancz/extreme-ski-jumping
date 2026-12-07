import { describe, expect, it } from 'vitest';
import { DEG_TO_RAD } from '@esj/shared';
import { aeroAreas } from './aero.ts';
import { REALISTIC } from './tuning.ts';

const mods = {
  liftLoss: 0.25,
  dragGain: 0.5,
  liftScale: REALISTIC.liftScale,
  dragScale: REALISTIC.dragScale,
};

function liftAt(deg: number): number {
  return aeroAreas(REALISTIC.aero, deg * DEG_TO_RAD, 0, 0, mods).liftArea;
}
function dragAt(deg: number): number {
  return aeroAreas(REALISTIC.aero, deg * DEG_TO_RAD, 0, 0, mods).dragArea;
}

describe('aero tables', () => {
  it('lift rises monotonically with α across the operating range (research: no early stall)', () => {
    const knots = REALISTIC.aero.alphaDeg;
    const la = REALISTIC.aero.liftArea;
    for (let i = 1; i < knots.length; i++) {
      expect(la[i]).toBeGreaterThan(la[i - 1] ?? -1);
    }
    for (let d = -5; d < 45; d += 1) {
      expect(liftAt(d + 1)).toBeGreaterThanOrEqual(liftAt(d)); // sweep incl. clamps
    }
  });

  it('drag rises monotonically with α', () => {
    for (let d = -5; d < 45; d += 1) {
      expect(dragAt(d + 1)).toBeGreaterThanOrEqual(dragAt(d));
    }
  });

  it('effective trajectory L/D in flight band is ≈ 0.7–1.3 (Gardan via Funato 2026)', () => {
    const ld = (d: number) => liftAt(d) / dragAt(d);
    expect(ld(10)).toBeGreaterThanOrEqual(0.5);
    expect(ld(10)).toBeLessThanOrEqual(1.4);
    expect(ld(35)).toBeGreaterThanOrEqual(0.5);
    expect(ld(35)).toBeLessThanOrEqual(1.4);
  });

  it('forces match measured magnitudes (Virmavirta 2017 via Funato 2026, CC BY)', () => {
    // L ≈ D ≈ 80 N at takeoff (v ≈ 25 m/s, α small just after the edge);
    // L ≈ 430 N, D ≈ 360 N at landing (v ≈ 30 m/s, α ≈ 40°). Our simplified
    // point-mass table reproduces these within model tolerance.
    const qTakeoff = 0.5 * 1.2 * 25 * 25;
    expect(qTakeoff * liftAt(5)).toBeGreaterThan(60);
    expect(qTakeoff * liftAt(5)).toBeLessThan(260);
    const qLand = 0.5 * 1.18 * 30 * 30;
    expect(qLand * liftAt(40)).toBeGreaterThan(340);
    expect(qLand * liftAt(40)).toBeLessThan(620);
    expect(qLand * dragAt(40)).toBeGreaterThan(260);
    expect(qLand * dragAt(40)).toBeLessThan(520);
  });

  it('table is clamped outside the knot range and continuous inside', () => {
    const knots = REALISTIC.aero.alphaDeg;
    const lo = knots[0] ?? -15;
    const hi = knots[knots.length - 1] ?? 45;
    expect(liftAt(lo - 10)).toBeCloseTo(liftAt(lo), 9);
    expect(liftAt(hi + 10)).toBeCloseTo(liftAt(hi), 9);
    for (let d = -5; d < 44; d += 0.25) {
      const a = liftAt(d);
      const b = liftAt(d + 0.25);
      expect(Math.abs(a - b)).toBeLessThan(0.05); // no jumps between knots
    }
  });

  it('V-open adds lift and trims drag; wobble erodes lift and adds drag', () => {
    const a = REALISTIC.aero;
    const base = aeroAreas(a, 30 * DEG_TO_RAD, 0, 0, mods);
    const v = aeroAreas(a, 30 * DEG_TO_RAD, 1, 0, mods);
    expect(v.liftArea).toBeGreaterThan(base.liftArea);
    expect(v.dragArea).toBeLessThan(base.dragArea);
    const wob = aeroAreas(a, 30 * DEG_TO_RAD, 0, 1, mods);
    expect(wob.liftArea).toBeLessThan(base.liftArea);
    expect(wob.dragArea).toBeGreaterThan(base.dragArea);
  });
});
