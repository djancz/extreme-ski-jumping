import { describe, expect, it } from 'vitest';
import { buildHill, getHill, proto100 } from '@esj/hills';
import { steadyOutcome, unsteadinessDeg } from './landing.ts';
import { createSimulation, type Simulation } from './sim.ts';
import { isProfileId, PROFILE_IDS, PROFILES, SPORT, tuningLabels } from './tuning.ts';
import type { PlayerCommand, SimConfig, SimEvent, SimState } from './types.ts';

const B = SPORT.balance!;

/** Ride the inrun in the crouch, press at `offsetM` from the ideal point, then
 *  hand every flight tick to `fly`. */
function run(
  cfg: Partial<SimConfig>,
  offsetM: number | null,
  fly: (s: SimState) => PlayerCommand = () => ({}),
): { events: SimEvent[]; flight: SimState[]; sim: Simulation } {
  const hill = cfg.hill ?? proto100;
  const profileId = cfg.profileId ?? 'sport';
  const sim = createSimulation({ hill, profileId, windSeed: 5, ...cfg });
  const pressS =
    buildHill(hill).poly.marks.tableEdgeS -
    PROFILES[profileId].takeoff.idealLeadM +
    (offsetM ?? 1e9);
  const events: SimEvent[] = [];
  const flight: SimState[] = [];
  let pressed = false;
  for (let i = 0; i < 240 * 60; i++) {
    const s = sim.getState();
    if (s.phase === 'inrun') sim.pushCommand(sim.tick, { crouch: true });
    if (!pressed && s.trackS >= pressS && (s.phase === 'inrun' || s.takeoffPending)) {
      sim.pushCommand(sim.tick, { takeoff: true });
      pressed = true;
    }
    if (s.phase === 'flight') {
      flight.push(s);
      sim.pushCommand(sim.tick, { vOpen: 1, ...fly(s) });
    }
    if (s.phase === 'outrun' || s.phase === 'stopped') break;
    sim.step(1);
    events.push(...sim.drainEvents());
  }
  return { events, flight, sim };
}

const calm = { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0 };
const hold = (s: SimState): PlayerCommand => ({
  pitch: Math.max(-1, Math.min(1, -(s.balanceDeg! + 0.3 * s.balanceRateDegS!) / 6)),
});
const tumbles = (e: SimEvent[]) => e.filter((x) => x.kind === 'tumble');

describe('balance dynamics (ADR-0017)', () => {
  it('only the Sport profile carries them; other states keep their old shape', () => {
    for (const id of PROFILE_IDS) {
      const s = createSimulation({ hill: proto100, profileId: id, windSeed: 1 }).getState();
      expect('balanceDeg' in s, id).toBe(id === 'sport');
      expect(Boolean(PROFILES[id].balance), id).toBe(id === 'sport');
    }
  });

  it('outside the settled zone a deviation grows until the jumper tumbles, unless held', () => {
    // About 100 ms late: enough rotation to leave the settled zone in still air.
    const drop = run({ windOverride: calm, hill: getHill('planica-240') }, 2.6);
    expect(tumbles(drop.events)).toHaveLength(1);
    const held = run({ windOverride: calm, hill: getHill('planica-240') }, 2.6, hold);
    expect(tumbles(held.events)).toHaveLength(0);
    expect(Math.abs(held.flight.at(-1)!.balanceDeg!)).toBeLessThan(2);
  });

  it('near the trim the body holds itself: a nudge fades instead of growing', () => {
    const r = run({ windOverride: calm, hill: getHill('planica-240') }, 1.2);
    expect(tumbles(r.events)).toHaveLength(0);
    const free = r.flight.filter((s) => !s.takeoffPending);
    const peak = Math.max(...free.map((s) => Math.abs(s.balanceDeg!)));
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThan(B.settledDeg);
    expect(Math.abs(free.at(-1)!.balanceDeg!)).toBeLessThan(peak / 4);
  });

  it('turbulence does not rattle the skis: the ski line turns smoothly in a settled flight', () => {
    const f = run({ hill: getHill('planica-240'), windSeed: 3 }, 0, hold).flight;
    const line = f
      .filter((s) => !s.takeoffPending)
      .slice(240)
      .map((s) => s.chordRad * 57.2958);
    let turns = 0;
    let last = 0;
    let from = line[0]!;
    for (const v of line) {
      // Count direction changes bigger than half a degree: visible twitches.
      if (Math.abs(v - from) < 0.5) continue;
      const d = Math.sign(v - from);
      if (d !== last) turns++;
      last = d;
      from = v;
    }
    expect(turns / (line.length / 240)).toBeLessThan(1.2);
  });

  it('an early push throws the jumper forward, a late one back', () => {
    const after = (offsetM: number) =>
      run({ windOverride: calm }, offsetM).flight.find((s) => !s.takeoffPending && s.vOpen > 0.3)!;
    expect(after(-2.5).balanceDeg!).toBeLessThan(-1);
    expect(after(2.5).balanceDeg!).toBeGreaterThan(1);
    expect(Math.abs(after(0).balanceDeg!)).toBeLessThan(0.6);
  });

  it('losing balance ends every attempt on the snow, in the direction it went', () => {
    for (const [pitch, dir] of [
      [1, 1],
      [-1, -1],
    ] as const) {
      const r = run({}, 0, () => ({ pitch }));
      const t = tumbles(r.events)[0]!;
      expect(t.kind === 'tumble' && t.direction).toBe(dir);
      // Control is gone: the opposite key no longer does anything.
      const rate = r.flight.filter((s) => s.tumble !== 0).map((s) => s.balanceRateDegS!);
      expect(Math.sign(rate.at(-1)!)).toBe(dir);
      const land = r.events.find((e) => e.kind === 'landing');
      expect(land?.kind === 'landing' && land.outcome).toBe('fall');
    }
  });

  it('Beginner assist holds the balance for the player, Standard makes it easier', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = run({ assist: 'beginner', windSeed: seed, hill: getHill('planica-240') }, 1.5);
      expect(tumbles(r.events), `seed ${seed}`).toHaveLength(0);
    }
    const worst = (assist: 'off' | 'standard') =>
      Math.max(
        ...run({ assist, windOverride: calm }, 1)
          .flight.slice(0, 480)
          .map((s) => Math.abs(s.balanceDeg!)),
      );
    expect(worst('standard')).toBeLessThan(worst('off'));
  });

  it('gusts push the body, and the look-ahead names the gust that then arrives', () => {
    const sim = createSimulation({
      hill: getHill('planica-240'),
      profileId: 'sport',
      windSeed: 11,
    });
    const pressS = buildHill(getHill('planica-240')).poly.marks.tableEdgeS - 2.4;
    let checked = 0;
    let pressed = false;
    const pending: { tick: number; gust: number }[] = [];
    for (let i = 0; i < 240 * 20; i++) {
      const s = sim.getState();
      if (s.phase === 'inrun') sim.pushCommand(sim.tick, { crouch: true });
      if (!pressed && s.trackS >= pressS) {
        sim.pushCommand(sim.tick, { takeoff: true });
        pressed = true;
      }
      if (s.phase === 'flight' && !s.takeoffPending) {
        sim.pushCommand(sim.tick, hold(s));
        if (i % 24 === 0) pending.push({ tick: s.tick + 48, gust: sim.sampleGustAhead(48 / 240) });
        const due = pending.find((p) => p.tick === s.tick);
        if (due) {
          expect(Math.abs(sim.sampleGustAhead(0) - due.gust)).toBeLessThan(0.2);
          checked++;
        }
      }
      if (s.phase === 'outrun') break;
      sim.step(1);
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('is deterministic, and looking ahead never changes the jump', () => {
    const a = run({}, 0.5, hold).flight.at(-1)!;
    const peek = createSimulation({ hill: proto100, profileId: 'sport', windSeed: 5 });
    const b = run({}, 0.5, (s) => {
      peek.sampleGustAhead(1);
      return hold(s);
    }).flight.at(-1)!;
    expect(b).toEqual(a);
  });
});

describe('landing steadiness', () => {
  it('a settled body keeps the verdict, an unsettled one loses the telemark, then falls', () => {
    expect(steadyOutcome('telemark', B.steadyDeg, B)).toBe('telemark');
    expect(steadyOutcome('telemark', B.steadyDeg + 0.1, B)).toBe('landed');
    expect(steadyOutcome('landed', B.steadyDeg + 0.1, B)).toBe('landed');
    expect(steadyOutcome('telemark', B.unsteadyFallDeg, B)).toBe('fall');
    expect(steadyOutcome('jump-out', B.unsteadyFallDeg, B)).toBe('fall');
    expect(steadyOutcome('crash', 0, B)).toBe('crash');
  });

  it('rotation counts: turning back toward trim is steadier than turning away', () => {
    expect(unsteadinessDeg(6, -20, B)).toBeLessThan(unsteadinessDeg(6, 0, B));
    expect(unsteadinessDeg(6, 20, B)).toBeGreaterThan(unsteadinessDeg(6, 0, B));
    expect(unsteadinessDeg(-6, -20, B)).toBe(unsteadinessDeg(6, 20, B));
  });
});

describe('profile ids', () => {
  it('Sport is a reference of its own: no deviation warnings, unlike arcade', () => {
    expect(tuningLabels(SPORT)).toHaveLength(0);
    expect(tuningLabels(SPORT, { gravityScale: 0.5 })).toHaveLength(1);
    expect(tuningLabels(PROFILES.arcade).length).toBeGreaterThan(3);
  });

  it('isProfileId accepts exactly the shipped profiles', () => {
    expect(PROFILE_IDS).toEqual(['sport', 'realistic', 'arcade', 'extreme']);
    for (const id of PROFILE_IDS) expect(isProfileId(id)).toBe(true);
    for (const junk of ['', 'Sport', 'toString', null, 7]) expect(isProfileId(junk)).toBe(false);
  });
});
