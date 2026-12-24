import { describe, expect, it } from 'vitest';
import { buildHill, proto100 } from '@esj/hills';
import { hashString } from '@esj/shared';
import { createSimulation, type PlayerCommand, type SimState } from '@esj/sim';
import {
  ReplayRecorder,
  REPLAY_FORMAT_V1,
  REPLAY_PACKAGE_VERSION,
  commandAtTick,
  configHashString,
  decodeReplay,
  encodeReplay,
  stateAtTick,
  type ReplayFile,
} from './index.ts';

const mkState = (
  tick: number,
  phase: SimState['phase'],
  over: Partial<SimState> = {},
): SimState => ({
  tick,
  timeS: tick / 240,
  phase,
  x: tick,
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
});

const baseHeader = {
  hillId: 'manual',
  profileId: 'realistic',
  tickRateHz: 240,
  snapshotEveryTicks: 60,
  windSeed: 1,
  configHash: 42,
};

/** First byte where two strings differ, with context — for byte-stability messages. */
function firstDiff(a: string, b: string): string {
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (i === a.length && a.length === b.length) return 'identical';
  return `at ${i}: A«${a.slice(Math.max(0, i - 40), i + 40)}» B«${b.slice(Math.max(0, i - 40), i + 40)}»`;
}

/** A real simulated proto-100 jump driven through the recorder API. */
function recordPilotJump(): { file: ReplayFile; takeoffTick: number } {
  const sim = createSimulation({
    hill: proto100,
    profileId: 'realistic',
    windSeed: 7,
    tickRateHz: 240,
  });
  const edgeS = buildHill(proto100).poly.marks.tableEdgeS;
  const rec = new ReplayRecorder({
    hillId: proto100.id,
    profileId: 'realistic',
    tickRateHz: 240,
    snapshotEveryTicks: 60,
    windSeed: 7,
    configHash: hashString(
      configHashString({
        hillId: proto100.id,
        profileId: 'realistic',
        tickRateHz: 240,
        windSeed: 7,
      }),
    ),
  });
  let takeoffTick = -1;
  let launched = false;
  for (let tick = 1; tick <= 40 * 240; tick++) {
    const pre = sim.getState();
    const cmd: PlayerCommand = {
      crouch: !launched,
      pitch: launched ? Math.sin(tick / 40) * 0.5 : 0,
      vOpen: launched ? 1 : 0,
      telemark: pre.phase === 'flight' && pre.heightAboveSurfaceM < 3,
    };
    if (!launched && pre.trackS >= edgeS - 3) {
      cmd.takeoff = true;
      launched = true;
      takeoffTick = tick;
    }
    rec.command(tick, cmd);
    sim.pushCommand(tick, cmd);
    sim.step(1);
    const st = sim.getState();
    rec.tick(st);
    for (const e of sim.drainEvents()) rec.event(e);
    if (st.phase === 'stopped') break;
  }
  const file = rec.finish({ distanceM: sim.getState().distanceM, outcome: 'crash' });
  const land = file.events.find((e) => e.kind === 'landing');
  if (land && land.kind === 'landing') {
    file.header.outcome = land.outcome;
  }
  return { file, takeoffTick };
}

describe('@esj/replay esj-replay-v1 (ADR-0006)', () => {
  it('exports package and format identities', () => {
    expect(REPLAY_PACKAGE_VERSION).toBeTruthy();
    expect(REPLAY_FORMAT_V1).toBe('esj-replay-v1');
  });

  it('carries who jumped, byte-stable, and drops what it cannot trust', () => {
    const { file } = recordPilotJump();
    const plain = encodeReplay(file);
    expect(plain).not.toContain('abilities'); // older files keep their exact bytes
    const dressed: ReplayFile = {
      ...file,
      header: {
        ...file.header,
        abilities: [1, 0, 0, -1],
        start: [3, 960, -0.4],
        nation: 'NOR',
        bib: 31,
        look: { suit: 255, pattern: 'yoke' },
      },
    };
    const json = encodeReplay(dressed);
    const back = decodeReplay(json);
    expect(back.header).toMatchObject({
      abilities: [1, 0, 0, -1],
      start: [3, 960, -0.4],
      nation: 'NOR',
      bib: 31,
      look: { suit: 255, pattern: 'yoke' },
    });
    expect(encodeReplay(back)).toBe(json);
    const odd = JSON.parse(json) as { header: Record<string, unknown> };
    Object.assign(odd.header, {
      abilities: [1, 2],
      start: ['low', 0, 0],
      nation: '<b>',
      bib: -4,
      look: { suit: { r: 1 }, ok: 2 },
    });
    const kept = decodeReplay(JSON.stringify(odd)).header;
    expect(kept.abilities).toBeUndefined();
    expect(kept.start).toBeUndefined();
    expect(kept.nation).toBeUndefined();
    expect(kept.bib).toBeUndefined();
    expect(kept.look).toEqual({ ok: 2 });
  });

  it('puts abilities into the config hash, and nothing for a plain jumper', () => {
    const base = { hillId: 'h', profileId: 'sport', tickRateHz: 240, windSeed: 1 };
    expect(configHashString({ ...base, abilities: '' })).toBe(configHashString(base));
    expect(configHashString({ ...base, abilities: '1,0,0,-1' })).not.toBe(configHashString(base));
    expect(configHashString({ ...base, start: '' })).toBe(configHashString(base));
    expect(configHashString({ ...base, start: '2,0,0' })).not.toBe(configHashString(base));
  });

  it('records a real jump: header, cadence, events, tail snapshot', () => {
    const { file, takeoffTick } = recordPilotJump();
    expect(file.header.hillId).toBe('proto-100');
    expect(file.header.distanceM).toBeGreaterThan(10);
    expect(takeoffTick).toBeGreaterThan(0);
    expect(file.events.map((e) => e.kind)).toContain('takeoff');
    expect(file.events.map((e) => e.kind)).toContain('landing');
    expect(file.snapshots[file.snapshots.length - 1]!.tick).toBe(file.totalTicks);
    // Cadence: flight is documented EVERY tick, so
    // frame-rate style claims stay provable; outside flight the configured
    // 60-tick cadence rules, plus the ragged tail snapshot.
    expect(file.snapshots.some((s) => s.phase === 'flight')).toBe(true);
    let prev: (typeof file.snapshots)[number] | undefined;
    for (const s of file.snapshots) {
      if (prev && prev.phase === 'flight' && s.phase === 'flight')
        expect(s.tick - prev.tick).toBe(1);
      if (prev && s.phase !== 'flight' && s.tick !== file.totalTicks) expect(s.tick % 60).toBe(0);
      prev = s;
    }
    // RLE runs stay well under one per tick. NOTE: dedupe alone does NOT
    // collapse same-phase input ramps — the pilot's sine pitch genuinely
    // changes every tick — so runs ≈ command-bearing ticks; per-jump size is
    // bounded by the format's compact per-run encoding, not by run count.
    expect(file.commands.length).toBeLessThan(file.totalTicks);
    // byte-stability lever: quantized consecutive inputs collapse on encode
    expect(JSON.parse(encodeReplay(file)).commands.length).toBeLessThanOrEqual(
      file.commands.length,
    );
    expect(file.commands[0]!.startTick).toBe(1);
  });

  it('sim never mutates pushed command objects (recorder contract)', () => {
    const sim = createSimulation({ hill: proto100, profileId: 'realistic', windSeed: 3 });
    const cmd: PlayerCommand = { crouch: true, pitch: 0.25 };
    const snapshot = JSON.stringify(cmd);
    sim.pushCommand(1, cmd);
    sim.step(5);
    expect(JSON.stringify(cmd)).toBe(snapshot);
  });

  it('decode→re-encode is byte-identical, and insertion order cannot leak', () => {
    const { file } = recordPilotJump();
    const json = encodeReplay(file);
    const decoded = decodeReplay(json);
    const json2 = encodeReplay(decoded);
    expect(json2, firstDiff(json, json2)).toBe(json);
    // Shuffled key insertion order must canonicalize to the same bytes.
    const shuffled: ReplayFile = {
      totalTicks: file.totalTicks,
      events: file.events.map((e) => ({ ...e }) as typeof e),
      snapshots: file.snapshots.map((s) => {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(s).reverse())
          out[k] = (s as unknown as Record<string, unknown>)[k];
        return out as unknown as SimState;
      }),
      commands: file.commands.map((r) => ({ command: { ...r.command }, startTick: r.startTick })),
      header: {
        outcome: file.header.outcome,
        distanceM: file.header.distanceM,
        configHash: file.header.configHash,
        windSeed: file.header.windSeed,
        snapshotEveryTicks: file.header.snapshotEveryTicks,
        tickRateHz: file.header.tickRateHz,
        profileId: file.header.profileId,
        hillId: file.header.hillId,
        format: REPLAY_FORMAT_V1,
      },
    };
    const json3 = encodeReplay(shuffled);
    expect(json3, firstDiff(json, json3)).toBe(json);
  });

  it('balance fields travel with Sport states only (Phase 8)', () => {
    const file = (over: Partial<SimState>): ReplayFile => {
      const rec = new ReplayRecorder({ ...baseHeader, profileId: 'sport' });
      for (let t = 0; t <= 120; t += 60) rec.tick(mkState(t, 'inrun', over));
      return rec.finish({ distanceM: 0, outcome: 'fall' });
    };
    const plain = encodeReplay(file({}));
    expect(plain).not.toContain('balanceDeg');
    const sport = encodeReplay(file({ balanceDeg: -3.5, balanceRateDegS: 12, tumble: -1 }));
    const back = decodeReplay(sport);
    expect(back.snapshots[1]).toMatchObject({ balanceDeg: -3.5, balanceRateDegS: 12, tumble: -1 });
    expect(encodeReplay(back)).toBe(sport);
    expect(stateAtTick(back, 90).tumble).toBe(-1);
    expect(() => encodeReplay(file({ balanceDeg: Number.NaN }))).toThrow(/balanceDeg/);
  });

  it('playback: exact at snapshots, interpolated inside same-phase gaps', () => {
    const { file } = recordPilotJump();
    for (const snap of file.snapshots) {
      expect(stateAtTick(file, snap.tick)).toEqual(snap);
    }
    // Find a same-phase gap and check the midpoint interpolates honestly.
    let checked = false;
    for (let i = 0; i < file.snapshots.length - 1; i++) {
      const a = file.snapshots[i]!;
      const b = file.snapshots[i + 1]!;
      if (a.phase !== b.phase) continue;
      const mid = stateAtTick(file, a.tick + 30);
      expect(mid.x).toBeGreaterThan(Math.min(a.x, b.x) - 1e-9);
      expect(mid.x).toBeLessThan(Math.max(a.x, b.x) + 1e-9);
      expect(Number.isFinite(mid.timeS)).toBe(true);
      expect(mid.tick).toBe(a.tick + 30);
      checked = true;
      break;
    }
    expect(checked, 'pilot jump never produced a same-phase snapshot pair').toBe(true);
  });

  it('playback: a recording captured mid-jump holds the first state before tick 0', () => {
    // The engine joins the inrun ~3.5 s before the gate: snapshots legitimately
    // start mid-timeline, and playback must never extrapolate backwards.
    const file: ReplayFile = {
      header: { format: REPLAY_FORMAT_V1, ...baseHeader, distanceM: 0, outcome: 'unknown' },
      commands: [{ startTick: 1560, command: { crouch: true } }],
      snapshots: [mkState(1560, 'inrun', { trackS: 80 }), mkState(1620, 'inrun', { trackS: 90 })],
      events: [],
      totalTicks: 1620,
    };
    const early = stateAtTick(file, 100);
    expect(early.trackS).toBe(80); // held, not extrapolated negative
    expect(early.tick).toBe(100);
    expect(commandAtTick(file, 1559)).toEqual({});
    expect(commandAtTick(file, 1560).crouch).toBe(true);
  });

  it('playback: a phase boundary inside a gap holds the earlier state, never mixes', () => {
    const file: ReplayFile = {
      header: { format: REPLAY_FORMAT_V1, ...baseHeader, distanceM: 90, outcome: 'telemark' },
      commands: [{ startTick: 1, command: { crouch: true } }],
      snapshots: [mkState(0, 'inrun'), mkState(60, 'inrun'), mkState(120, 'flight', { x: 400 })],
      events: [],
      totalTicks: 120,
    };
    const held = stateAtTick(file, 90);
    expect(held.phase).toBe('inrun');
    expect(held.x).toBe(60); // snapshot 60's x — not mixed toward flight
    expect(held.tick).toBe(90);
    expect(stateAtTick(file, 130).phase).toBe('flight'); // clamps to tail
  });

  it('command stream: RLE runs reproduce the tick-stamped inputs', () => {
    const { file, takeoffTick } = recordPilotJump();
    expect(commandAtTick(file, 5).crouch).toBe(true);
    expect(commandAtTick(file, 5).takeoff).toBeUndefined();
    const atTakeoff = commandAtTick(file, takeoffTick);
    expect(atTakeoff.takeoff).toBe(true);
    // the open last run extends to the end of the jump
    expect(commandAtTick(file, file.totalTicks)).toBeDefined();
  });

  it('decode rejects hostile files loudly, never silently', () => {
    const { file } = recordPilotJump();
    const json = encodeReplay(file);
    const tamper = (mut: (raw: Record<string, unknown>) => void): string => {
      const raw = JSON.parse(json) as Record<string, unknown>;
      mut(raw);
      return JSON.stringify(raw);
    };
    expect(() =>
      decodeReplay(tamper((r) => ((r.header as Record<string, unknown>).format = 'v2'))),
    ).toThrow(/unsupported format/);
    expect(() => decodeReplay(tamper((r) => (r.events = undefined)))).toThrow(/events/);
    expect(() =>
      decodeReplay(tamper((r) => ((r as { totalTicks: number }).totalTicks = 99_999_999))),
    ).toThrow(/last snapshot/);
    expect(() =>
      decodeReplay(tamper((r) => (r.commands = [{ startTick: 7 }, { startTick: 3 }]) as never)),
    ).toThrow(/strictly increasing/);
    // NaN state at the encode boundary (invariant 4)
    const nanFile: ReplayFile = {
      header: { format: REPLAY_FORMAT_V1, ...baseHeader, distanceM: 0, outcome: 'crash' },
      commands: [],
      snapshots: [mkState(0, 'inrun', { x: Number.NaN })],
      events: [],
      totalTicks: 0,
    };
    expect(() => encodeReplay(nanFile)).toThrow(/non-finite/);
  });
});
