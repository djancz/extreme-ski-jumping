import { describe, expect, it } from 'vitest';
import { REPLAY_FORMAT_V1, type ReplayFile } from '@esj/replay';
import type { SimState } from '@esj/sim';
import { ReplayTheater, theaterTrailPoints, THEATER_SPEEDS } from './theater.ts';

const mk = (tick: number, phase: SimState['phase'], x: number): SimState => ({
  tick,
  timeS: tick / 240,
  phase,
  x,
  y: 10,
  speed: 20,
  vx: 20,
  vy: 0,
  alphaRad: 0,
  styleBandDeg: 30,
  chordRad: 0,
  vOpen: 0,
  wobble: 0,
  charge: 0,
  trackS: x,
  takeoffPending: false,
  heightAboveSurfaceM: 1,
  telemarkStance: false,
  crashed: false,
  distanceM: 0,
});

const file = (totalTicks = 600): ReplayFile => ({
  header: {
    format: REPLAY_FORMAT_V1,
    hillId: 'proto-100',
    profileId: 'realistic',
    tickRateHz: 240,
    snapshotEveryTicks: 60,
    windSeed: 7,
    configHash: 1,
    distanceM: 90,
    outcome: 'telemark',
  },
  commands: [{ startTick: 1, command: { pitch: 0.5 } }],
  snapshots: [
    mk(0, 'inrun', 0),
    mk(300, 'flight', 300),
    mk(360, 'flight', 360),
    mk(totalTicks, 'outrun', 600),
  ],
  events: [
    { kind: 'takeoff', tick: 250, timeS: 250 / 240, quality: 1, timingErrorS: 0, impulseMs: 8 },
    {
      kind: 'landing',
      tick: 550,
      timeS: 550 / 240,
      distanceM: 90,
      normalImpactMs: 3,
      tangentialMs: 20,
      angleMismatchRad: 0.02,
      telemarkQuality: 0.8,
      outcome: 'telemark',
      contactS: 500,
    },
  ],
  totalTicks,
});

describe('ReplayTheater (M24)', () => {
  it('advances at tickRate × speed and pauses at the end', () => {
    const t = new ReplayTheater(file());
    t.advance(0.5); // 0.5 s × 240 Hz × 1 = 120 ticks
    expect(t.currentTick).toBe(120);
    t.setSpeed(0.25);
    t.advance(0.5); // 0.5 s × 240 Hz × 0.25 = 30 ticks
    expect(t.currentTick).toBe(150);
    t.setSpeed(2);
    t.advance(10);
    expect(t.currentTick).toBe(600);
    expect(t.atEnd).toBe(true);
    expect(t.playing).toBe(false);
  });

  it('fractional time accumulates — sub-frame dt never loses ticks', () => {
    const t = new ReplayTheater(file());
    for (let i = 0; i < 240; i++) t.advance(1 / 60); // 4 s at 60 fps → 960 ticks
    expect(t.currentTick).toBe(600); // clamped, not wrapped
  });

  it('frame-step pauses and clamps; play from end rewinds', () => {
    const t = new ReplayTheater(file());
    t.playing = false;
    t.step(1);
    expect(t.currentTick).toBe(1);
    t.seek(599);
    t.step(50);
    expect(t.currentTick).toBe(600);
    t.play(); // at end → rewind + play
    expect(t.currentTick).toBe(0);
    expect(t.playing).toBe(true);
  });

  it('state/command read the codec honestly at the cursor', () => {
    const t = new ReplayTheater(file());
    t.seek(150); // inside the inrun→flight gap: hold earlier phase, never mix
    expect(t.state().phase).toBe('inrun');
    t.seek(300);
    expect(t.state().phase).toBe('flight');
    expect(t.state().x).toBe(300);
    expect(t.command().pitch).toBe(0.5);
  });

  it('events map to timeline marks', () => {
    const t = new ReplayTheater(file());
    const marks = t.events();
    expect(marks.map((m) => m.label)).toEqual(['Takeoff', 'Landing']);
    expect(marks[1]!.tick).toBe(550);
  });

  it('speeds are the documented slow-mo ladder', () => {
    expect(THEATER_SPEEDS).toEqual([0.25, 0.5, 1, 2]);
  });

  it('trajectory draws itself along playback, including the head position', () => {
    const f = file();
    const mid = theaterTrailPoints(f, 330); // inside the same-phase flight stretch
    expect(mid.length).toBe(3); // snapshots 0 + 300, then the interpolated head
    expect(mid.at(-1)!.x).toBeGreaterThan(300);
    expect(mid.at(-1)!.x).toBeLessThan(360);
    const full = theaterTrailPoints(f, 600);
    expect(full.length).toBe(4); // every snapshot; head coincides with the last
    expect(full.at(-1)).toEqual({ x: 600, y: 10 });
  });
});
