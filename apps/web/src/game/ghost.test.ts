import { describe, expect, it } from 'vitest';
import { REPLAY_FORMAT_V1, stateAtTick, type ReplayFile } from '@esj/replay';
import type { SimEvent, SimState } from '@esj/sim';
import { ghostInfo, ghostRejectReason, GhostRunner } from './ghost.ts';

const mk = (tick: number, phase: SimState['phase'], x: number): SimState => ({
  tick,
  timeS: tick / 240,
  phase,
  x,
  y: 10,
  speed: 20,
  vx: 20,
  vy: -1,
  alphaRad: 0.3,
  styleBandDeg: 30,
  chordRad: 0,
  vOpen: 0.6,
  wobble: 0,
  charge: 0,
  trackS: x,
  takeoffPending: false,
  heightAboveSurfaceM: 2,
  telemarkStance: false,
  crashed: false,
  distanceM: 0,
});

const TAKEOFF = 100;
const LANDING = 300;

function jumpFile(over: { hillId?: string; tickRateHz?: number; withDistance?: boolean } = {}): {
  file: ReplayFile;
  events: SimEvent[];
} {
  const events: SimEvent[] = [
    {
      kind: 'takeoff',
      tick: TAKEOFF,
      timeS: TAKEOFF / 240,
      timingErrorS: 0,
      quality: 1,
      impulseMs: 1,
    },
    {
      kind: 'landing',
      tick: LANDING,
      timeS: LANDING / 240,
      distanceM: 103.2,
      normalImpactMs: 3,
      tangentialMs: 20,
      angleMismatchRad: 0.02,
      telemarkQuality: 0.8,
      outcome: 'telemark',
      contactS: 300,
    },
  ];
  const file: ReplayFile = {
    header: {
      format: REPLAY_FORMAT_V1,
      hillId: over.hillId ?? 'proto-100',
      profileId: 'realistic',
      tickRateHz: over.tickRateHz ?? 240,
      snapshotEveryTicks: 1,
      windSeed: 7,
      configHash: 1,
      player: 'Testa',
      ...(over.withDistance === false ? {} : { distanceM: 105.5, outcome: 'telemark' }),
    },
    commands: [],
    snapshots: [
      mk(0, 'inrun', 0),
      mk(TAKEOFF, 'flight', 60),
      mk(200, 'flight', 120), // x grows 0.6/tick between takeoff and landing
      mk(LANDING, 'flight', 180),
      mk(320, 'stopped', 210),
    ],
    events,
    totalTicks: 320,
  };
  return { file, events };
}

describe('ghost info + rejection (M40)', () => {
  it('extracts what the UI announces from a recorded flight', () => {
    const { file } = jumpFile();
    const info = ghostInfo(file)!;
    expect(info.player).toBe('Testa');
    expect(info.hillId).toBe('proto-100');
    expect(info.distanceM).toBe(105.5); // header wins over the landing event
    expect(info.takeoffTick).toBe(TAKEOFF);
  });

  it('falls back to the landing event, then to an honest unlabeled pilot', () => {
    const { file } = jumpFile({ withDistance: false });
    expect(ghostInfo(file)!.distanceM).toBe(103.2);
    const anon: ReplayFile = { ...file, header: { ...file.header, player: undefined } };
    expect(ghostInfo(anon)!.player).toBe('a ghost pilot');
  });

  it('a recording with no takeoff mark is no ghost', () => {
    const { file } = jumpFile();
    const noFlight: ReplayFile = { ...file, events: [] };
    expect(ghostInfo(noFlight)).toBeNull();
    expect(ghostRejectReason(noFlight, 'proto-100', 240)).toMatch(/no takeoff/);
  });

  it('rejects foreign hills and tick rates with the honest numbers', () => {
    const { file } = jumpFile();
    expect(ghostRejectReason(file, 'proto-100', 240)).toBeNull();
    expect(ghostRejectReason(file, 'rookie-valley', 240)).toMatch(/flew 'proto-100'/);
    expect(ghostRejectReason(file, 'rookie-valley', 240)).toMatch(/on 'rookie-valley'/);
    const slow = ghostRejectReason(file, 'proto-100', 60);
    expect(slow).toMatch(/240 Hz/);
    expect(slow).toMatch(/60 Hz/);
  });
});

describe('ghost runner (M40)', () => {
  it('waits for your takeoff, then mirrors the recording one-for-one', () => {
    const { file } = jumpFile();
    const g = new GhostRunner(file, ghostInfo(file)!);
    // Before the live takeoff the ghost does not exist on stage.
    expect(g.viewFor(999)).toBeNull();
    expect(g.armed).toBe(false);

    g.arm(1000); // live jumper leaves the table
    expect(g.tickFor(1000)).toBe(TAKEOFF);
    expect(g.viewFor(1000)).toEqual(stateAtTick(file, TAKEOFF));
    expect(g.viewFor(1050)).toEqual(stateAtTick(file, 150)); // 1:1 tick mapping
    // Fractional ticks interpolate exactly like the theater's own playback.
    expect(g.viewFor(1050.5)).toEqual(stateAtTick(file, 150.5));

    // Past its own tail the ghost holds the final recorded pose — never
    // extrapolates flight physics we are not simulating.
    expect(g.tickFor(10_000)).toBe(320);
    expect(g.viewFor(10_000)!.phase).toBe('stopped');
    expect(g.done(10_000)).toBe(true);
    expect(g.done(1000)).toBe(false);
  });

  it('re-arms cleanly for the next attempt and ignores backward clocks', () => {
    const { file } = jumpFile();
    const g = new GhostRunner(file, ghostInfo(file)!);
    g.arm(1000);
    expect(g.viewFor(900)).toEqual(stateAtTick(file, TAKEOFF)); // clamps at ghost takeoff
    g.reset();
    expect(g.viewFor(1200)).toBeNull();
    g.arm(2000);
    expect(g.tickFor(2010)).toBe(TAKEOFF + 10);
  });
});
