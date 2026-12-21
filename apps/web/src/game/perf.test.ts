import { describe, expect, it } from 'vitest';
import { FrameRecorder, PERF_CAPACITY, statFrom } from './perf.ts';

/** Scriptable clock: the test decides what "now" is on every read. */
function fakeClock(): { now: () => number; advance: (ms: number) => void } {
  let t = 0;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe('FrameRecorder', () => {
  it('records segment durations and the whole-frame total', () => {
    const c = fakeClock();
    const r = new FrameRecorder(c.now);
    r.begin();
    c.advance(5);
    r.seg('sim');
    c.advance(7);
    r.seg('scene');
    c.advance(3);
    r.end();
    const rep = r.report();
    expect(rep.frames).toBe(1);
    expect(rep.segments['sim']?.mean).toBe(7); // measured between seg('sim') and seg('scene')
    expect(rep.segments['scene']?.mean).toBe(3); // measured between seg('scene') and end()
    expect(rep.segments['frame']?.mean).toBe(15); // begin() to end()
  });

  it('counts frames and ignores calls outside an open frame window', () => {
    const c = fakeClock();
    const r = new FrameRecorder(c.now);
    r.seg('sim'); // no begin() yet → no-op
    r.end(); // likewise
    expect(r.report().frames).toBe(0);
    r.begin();
    r.seg('sim');
    r.end();
    r.begin(); // begin inside a begin is refused (no double commit)
    r.end();
    expect(r.report().frames).toBe(2);
  });

  it('keeps extra named samples (substep counts) alongside durations', () => {
    const c = fakeClock();
    const r = new FrameRecorder(c.now);
    for (const steps of [4, 10, 16]) {
      r.begin();
      r.sample('simSteps', steps);
      r.end();
    }
    const rep = r.report();
    expect(rep.segments['simSteps']).toEqual({ n: 3, mean: 10, p50: 10, p95: 16, max: 16 });
  });

  it('retains only the last PERF_CAPACITY samples per segment', () => {
    const c = fakeClock();
    const r = new FrameRecorder(c.now);
    // 10 fat frames of 1000 ms, then capacity thin frames of 1 ms.
    for (let i = 0; i < 10; i++) {
      r.begin();
      r.seg('sim');
      c.advance(1000);
      r.end();
    }
    for (let i = 0; i < PERF_CAPACITY; i++) {
      r.begin();
      r.seg('sim');
      c.advance(1);
      r.end();
    }
    const rep = r.report();
    expect(rep.frames).toBe(10 + PERF_CAPACITY);
    const sim = rep.segments['sim']!;
    expect(sim.n).toBe(PERF_CAPACITY); // the fat frames rolled out of the ring
    expect(sim.max).toBe(1);
  });

  it('reset drops retained samples and the frame count', () => {
    const c = fakeClock();
    const r = new FrameRecorder(c.now);
    r.begin();
    r.seg('sim');
    r.end();
    r.reset();
    const rep = r.report();
    expect(rep.frames).toBe(0);
    expect(Object.keys(rep.segments)).toHaveLength(0);
  });
});

describe('statFrom (nearest-rank percentiles)', () => {
  it('matches hand-computed nearest-rank percentiles', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(statFrom(samples)).toEqual({ n: 100, mean: 50.5, p50: 50, p95: 95, max: 100 });
  });

  it('returns all zeros for an empty set', () => {
    expect(statFrom([])).toEqual({ n: 0, mean: 0, p50: 0, p95: 0, max: 0 });
  });

  it('single sample is mean, p50 and p95 alike', () => {
    expect(statFrom([2.5])).toEqual({ n: 1, mean: 2.5, p50: 2.5, p95: 2.5, max: 2.5 });
  });
});
