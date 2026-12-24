import { describe, expect, it } from 'vitest';
import { buildHill, getHill } from '@esj/hills';
import { createSimulation } from './sim.ts';
import { PLAIN_START, readStart, START_GATE_M, startTag, type StartConditions } from './start.ts';

const hill = getHill('liberec-136');
const fly = (start?: StartConditions, ticks = 3600) => {
  const sim = createSimulation({ hill, profileId: 'sport', windSeed: 7, start });
  sim.pushCommand(0, { crouch: true });
  sim.step(ticks);
  return sim.getState();
};

describe('start conditions', () => {
  it('plain ones are no conditions at all, bit for bit', () => {
    expect(fly(PLAIN_START)).toEqual(fly());
    expect(startTag(PLAIN_START)).toBe('');
    expect(startTag(undefined)).toBe('');
  });

  it('a lower gate begins further down and leaves the table slower', () => {
    const sim = createSimulation({ hill, windSeed: 1, start: { ...PLAIN_START, gate: 6 } });
    const s = sim.getState();
    const bar = buildHill(hill).poly.atS(6 * START_GATE_M);
    expect(s.trackS).toBe(3);
    expect([s.x, s.y]).toEqual([bar.x, bar.y]);
    const edge = buildHill(hill).poly.marks.tableEdgeS;
    const speedAt = (gate: number): number => {
      const run = createSimulation({ hill, windSeed: 1, start: { ...PLAIN_START, gate } });
      run.pushCommand(0, { crouch: true });
      while (run.getState().trackS < edge - 2) run.step(1);
      return run.getState().speed;
    };
    expect(speedAt(6)).toBeLessThan(speedAt(0) - 0.15);
  });

  it('waiting moves the wind on and nothing else', () => {
    const sim = createSimulation({ hill, profileId: 'sport', windSeed: 7 });
    const now = sim.sampleWind().alongMs;
    sim.waitOnBar(2400);
    expect(sim.sampleWind().alongMs).not.toBe(now);
    expect(sim.getState().timeS).toBe(0);
    // Waited live or written into the config: the same run.
    sim.pushCommand(0, { crouch: true });
    sim.step(3600);
    expect(sim.getState()).toEqual(fly({ ...PLAIN_START, waitTicks: 2400 }));
    // Once the run has begun, the clock is the run's.
    sim.waitOnBar(0);
    expect(sim.sampleWind().alongMs).toBe(
      (() => {
        const same = createSimulation({
          hill,
          profileId: 'sport',
          windSeed: 7,
          start: { ...PLAIN_START, waitTicks: 2400 },
        });
        same.pushCommand(0, { crouch: true });
        same.step(3600);
        return same.sampleWind().alongMs;
      })(),
    );
  });

  it('the wind of the day is added to the headwind of the hill', () => {
    const at = (windMs: number): number =>
      createSimulation({ hill, windSeed: 3, start: { ...PLAIN_START, windMs } }).sampleWind()
        .alongMs;
    expect(at(1.5) - at(0)).toBeCloseTo(1.5, 9);
    const sim = createSimulation({ hill, windSeed: 3 });
    const poly = buildHill(hill).poly;
    expect(sim.sampleHillWind(poly.atS(poly.marks.hsPointS).x, 5)).toHaveLength(5);
  });

  it('refuses what no jury would allow', () => {
    expect(readStart({ gate: 3, waitTicks: 100, windMs: 0.123 })).toEqual({
      gate: 3,
      waitTicks: 100,
      windMs: 0.12,
    });
    for (const bad of [
      { gate: -1, waitTicks: 0, windMs: 0 },
      { gate: 1.5, waitTicks: 0, windMs: 0 },
      { gate: 99, waitTicks: 0, windMs: 0 },
      { gate: 0, waitTicks: -3, windMs: 0 },
      { gate: 0, waitTicks: 1e9, windMs: 0 },
      { gate: 0, waitTicks: 0, windMs: 12 },
      { gate: 0, waitTicks: 0, windMs: Number.NaN },
      null,
      7,
    ])
      expect(readStart(bad)).toBeNull();
  });
});
