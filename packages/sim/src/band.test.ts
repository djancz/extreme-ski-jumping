import { describe, expect, it } from 'vitest';
import { getHill, type HillDefinition, validateHill } from '@esj/hills';
import { bandCenterDegAt } from './band.ts';
import { createSimulation } from './sim.ts';
import { REALISTIC } from './tuning.ts';

const st = REALISTIC.stability;

describe('style band centre', () => {
  it('climbs evenly from table to HS without glide data', () => {
    expect(bandCenterDegAt(st, 0, 0, 100)).toBe(st.bandStartCenterDeg);
    expect(bandCenterDegAt(st, 50, 0, 100)).toBeCloseTo(31, 9);
    expect(bandCenterDegAt(st, 100, 0, 100)).toBe(st.comfortCenterDeg);
    expect(bandCenterDegAt(st, 900, 0, 100)).toBe(st.comfortCenterDeg);
  });

  it('settles, cruises and flares on a giant hill', () => {
    const glide = { bandDeg: 30, settleM: 200, flareM: 250 };
    const at = (x: number) => bandCenterDegAt(st, x, 0, 4000, glide);
    expect(at(0)).toBe(st.bandStartCenterDeg);
    expect(at(200)).toBe(30);
    expect(at(2000)).toBe(30);
    expect(at(3750)).toBe(30);
    expect(at(3900)).toBeGreaterThan(31);
    expect(at(4000)).toBe(st.comfortCenterDeg);
  });
});

describe('wind zones are hill data', () => {
  const base = getHill('kilometer-1000');
  const hill = (windZones: HillDefinition['windZones']): HillDefinition => ({
    ...base,
    windZones,
    environment: {
      ...base.environment,
      defaultWind: { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0 },
    },
  });
  /** Wind met by an untouched run, as (distance, along, up) samples. */
  function met(windZones: HillDefinition['windZones']): { d: number; a: number; u: number }[] {
    const sim = createSimulation({
      hill: hill(windZones),
      profileId: 'sport',
      windSeed: 1,
      assist: 'beginner',
    });
    const out: { d: number; a: number; u: number }[] = [];
    for (let i = 0; i < 240 * 40; i++) {
      const s = sim.getState();
      if (s.phase === 'flight' && i % 12 === 0) {
        const w = sim.sampleWind();
        out.push({ d: s.trackS, a: w.alongMs, u: w.verticalMs });
      }
      if (s.phase === 'outrun') break;
      sim.pushCommand(sim.tick, { crouch: true, vOpen: 1 });
      sim.step(1);
    }
    return out;
  }

  it('blows only inside the zone, full in the middle, faded at the edges', () => {
    const w = met([{ fromM: 100, toM: 250, upMs: 2 }]);
    expect(Math.max(...w.map((s) => s.u))).toBeCloseTo(2, 1);
    expect(w[0]!.u).toBeCloseTo(0, 6);
    expect(w.at(-1)!.u).toBeCloseTo(0, 6);
    const steps = w.slice(1).map((s, i) => Math.abs(s.u - w[i]!.u));
    expect(Math.max(...steps)).toBeLessThan(0.35); // no wall of wind
  });

  it('a period makes it swing both ways', () => {
    const w = met([{ fromM: 60, toM: 400, alongMs: 2, periodS: 3 }]);
    expect(Math.max(...w.map((s) => s.a))).toBeGreaterThan(1);
    expect(Math.min(...w.map((s) => s.a))).toBeLessThan(-1);
  });

  it('nonsense zones and glides are refused', () => {
    expect(() => validateHill(hill([{ fromM: 300, toM: 200, upMs: 1 }]))).toThrow(/wind zone/);
    expect(() => validateHill(hill([{ fromM: 0, toM: 100, upMs: 40 }]))).toThrow(/strong/);
    expect(() =>
      validateHill({ ...base, glide: { bandDeg: 30, settleM: 700, flareM: 700 } }),
    ).toThrow(/glide/);
  });
});
