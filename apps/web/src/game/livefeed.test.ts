import { describe, expect, it } from 'vitest';
import type { SimState } from '@esj/sim';
import { LiveFeed, poseFromState, poseToState } from './livefeed.ts';

function state(over: Partial<SimState> = {}): SimState {
  return {
    tick: 100,
    timeS: 4.2,
    phase: 'flight',
    x: 120.4,
    y: 88.1,
    speed: 26.5,
    vx: 25,
    vy: -8.5,
    alphaRad: 0.32,
    styleBandDeg: 28,
    chordRad: -0.12,
    vOpen: 0.65,
    wobble: 0.2,
    charge: 0,
    trackS: 180,
    takeoffPending: false,
    heightAboveSurfaceM: 5,
    telemarkStance: false,
    crashed: false,
    distanceM: 0,
    ...over,
  };
}

describe('live feed (M33 spectating)', () => {
  it('pose round-trip preserves render-relevant fields', () => {
    const s = state({ telemarkStance: true, crashed: false });
    const wire = poseFromState(s);
    expect(wire).toHaveLength(14);
    const back = poseToState('flight', wire);
    expect(back.x).toBeCloseTo(s.x, 3);
    expect(back.y).toBeCloseTo(s.y, 3);
    expect(back.vOpen).toBeCloseTo(s.vOpen, 3);
    expect(back.phase).toBe('flight');
    expect(back.telemarkStance).toBe(true);
    expect(back.crashed).toBe(false);
    expect(back.tick).toBe(0); // the watcher's clock owns timing
  });

  it('viewAt interpolates behind arrivals by the jitter lag', () => {
    const feed = new LiveFeed();
    feed.push(1000, state({ x: 10 }));
    feed.push(1100, state({ x: 20 }));
    // At now=1150 with a 250 ms lag we render t=900 → before everything:
    // hold the earliest honestly.
    expect(feed.viewAt(1150)?.x).toBe(10);
    // At now=1300 render target 1050 → midway between 10 and 20.
    expect(feed.viewAt(1300)?.x).toBeCloseTo(15, 0);
    // At now=1350 target 1100 → exactly the second sample.
    expect(feed.viewAt(1350)?.x).toBe(20);
  });

  it('a silent stream freezes on the last frame — never extrapolates', () => {
    const feed = new LiveFeed();
    feed.push(1000, state({ x: 10 }));
    feed.push(1100, state({ x: 20 }));
    const frozen = feed.viewAt(9100);
    expect(frozen?.x).toBe(20);
    expect(feed.stalled(9100)).toBe(true);
    expect(feed.stalled(2400)).toBe(false);
  });

  it('phase transitions snap to the newer state', () => {
    const feed = new LiveFeed();
    feed.push(1000, state({ phase: 'flight', x: 100 }));
    feed.push(1100, state({ phase: 'outrun', x: 200 }));
    // Render target 1100 lands exactly on the outrun sample.
    expect(feed.viewAt(1350)?.phase).toBe('outrun');
    expect(feed.viewAt(1350)?.x).toBe(200);
    // Target straddling the transition also snaps (no blended phase).
    expect(feed.viewAt(1250)?.phase).toBe('outrun');
  });

  it('empty feed has no view at all', () => {
    expect(new LiveFeed().viewAt(5000)).toBeNull();
  });
});
