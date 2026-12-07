import { describe, expect, it } from 'vitest';
import type { SimState } from '@esj/sim';
import { interpSimState } from './interp.ts';

function state(over: Partial<SimState>): SimState {
  return {
    tick: 0,
    timeS: 0,
    phase: 'flight',
    x: 0,
    y: 0,
    speed: 0,
    vx: 0,
    vy: 0,
    alphaRad: 0,
    styleBandDeg: 30,
    chordRad: 0,
    vOpen: 0,
    wobble: 0,
    charge: 0,
    trackS: 0,
    takeoffPending: false,
    heightAboveSurfaceM: 0,
    telemarkStance: false,
    crashed: false,
    distanceM: 0,
    ...over,
  };
}

describe('interpSimState', () => {
  it('lerps scalar channels between same-phase states', () => {
    const a = state({ x: 10, y: 20, vx: 25, vy: -2, alphaRad: 0.5, wobble: 0.2 });
    const b = state({ tick: 1, x: 12, y: 19, vx: 26, vy: -1, alphaRad: 0.6, wobble: 0.4 });
    const m = interpSimState(a, b, 0.5);
    expect(m.x).toBeCloseTo(11);
    expect(m.y).toBeCloseTo(19.5);
    expect(m.vx).toBeCloseTo(25.5);
    expect(m.alphaRad).toBeCloseTo(0.55);
    expect(m.wobble).toBeCloseTo(0.3);
  });

  it('clamps t and snaps on phase transitions (no blending across phases)', () => {
    const a = state({ phase: 'inrun', x: 1 });
    const b = state({ phase: 'flight', x: 2 });
    expect(interpSimState(a, b, 0.5)).toBe(b);
    const same = state({ x: 0 });
    const next = state({ x: 10 });
    expect(interpSimState(same, next, -0.2).x).toBe(0);
    expect(interpSimState(same, next, 1.2).x).toBe(10);
  });

  it('boolean channels come from the newer state', () => {
    const a = state({});
    const b = state({ telemarkStance: true, crashed: true, distanceM: 87.5 });
    const m = interpSimState(a, b, 0.3);
    expect(m.telemarkStance).toBe(true);
    expect(m.crashed).toBe(true);
    expect(m.distanceM).toBe(87.5);
  });
});
