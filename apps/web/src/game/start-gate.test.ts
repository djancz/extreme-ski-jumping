import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import {
  coachRequest,
  gateInput,
  Jury,
  JURY_MAX,
  LIGHT,
  metresPerGate,
  newLight,
  PLAIN_SLOT,
  REQUEST_MAX,
  requestReachM,
  stepLight,
  type StartLight,
} from './start-gate.ts';

const hill = getHill('liberec-136');

describe('the jury', () => {
  const round = (seed: number, landings: (n: number) => number = () => 120) => {
    const jury = new Jury(hill, seed);
    return Array.from({ length: 50 }, (_, n) => {
      const slot = jury.next();
      jury.saw(landings(n));
      return slot;
    });
  };

  it('decides the same way for the same event, within its limits', () => {
    expect(round(5)).toEqual(round(5));
    expect(round(5)).not.toEqual(round(6));
    for (let seed = 0; seed < 40; seed++)
      for (const s of round(seed)) {
        expect(s.gate).toBeGreaterThanOrEqual(0);
        expect(s.gate).toBeLessThanOrEqual(JURY_MAX);
        expect(Math.abs(s.windMs)).toBeLessThan(2);
      }
  });

  it('goes down in a lasting headwind and does not fidget', () => {
    let changes = 0;
    let lowInHeadwind = 0;
    let lowInTailwind = 0;
    for (let seed = 0; seed < 40; seed++) {
      const slots = round(seed);
      slots.forEach((s, i) => {
        if (i > 0 && s.gate !== slots[i - 1]!.gate) changes++;
        if (s.windMs > 0.6 && s.gate > 0) lowInHeadwind++;
        if (s.windMs < -0.4 && s.gate > 2) lowInTailwind++;
      });
    }
    expect(changes / 40).toBeGreaterThan(0.5);
    expect(changes / 40).toBeLessThan(8);
    expect(lowInHeadwind).toBeGreaterThan(20);
    expect(lowInTailwind).toBeLessThan(lowInHeadwind / 4);
  });

  it('comes down at once when somebody reaches the hill size', () => {
    const calm = round(3).findIndex((s, i, all) => i > 5 && s.gate + 2 <= JURY_MAX && all[i + 1]);
    const slots = round(3, (n) => (n === calm ? hill.hsM : 120));
    expect(slots[calm + 1]!.gate).toBeGreaterThan(slots[calm]!.gate);
  });
});

describe('a request', () => {
  it('leaves a way past 95 % of the hill size', () => {
    const reach = requestReachM(hill);
    expect(reach).toBe(129.5);
    expect(coachRequest(hill, 120)).toBe(0);
    expect(coachRequest(hill, reach + 2)).toBe(0);
    const k = coachRequest(hill, reach + 5);
    expect(k).toBeGreaterThan(0);
    expect(reach + 5 - k * metresPerGate(hill)).toBeGreaterThanOrEqual(reach + 3);
    expect(coachRequest(hill, 170)).toBe(REQUEST_MAX);
  });

  it('is told apart from the gate of the jury, and nothing is said about the top gate', () => {
    expect(gateInput(PLAIN_SLOT, 0)).toEqual({});
    expect(gateInput({ gate: 2, windMs: 0 }, 3)).toEqual({
      startGate: { juryM: 1, requestedM: 1.5 },
    });
  });
});

describe('the light', () => {
  const run = (wind: (tS: number) => boolean, forS: number): { t: number; l: StartLight }[] => {
    let l = newLight();
    const out = [];
    for (let t = 0; t < forS; t += 0.05) out.push({ t, l: (l = stepLight(l, wind(t), 0.05)) });
    return out;
  };

  it('is yellow, then green for ten seconds, then the jumper goes', () => {
    const log = run(() => true, 14);
    const green = log.find((q) => q.l.color === 'green')!.t;
    expect(green).toBeCloseTo(LIGHT.yellowS, 0);
    expect(log.find((q) => q.l.over)!.t - green).toBeCloseTo(LIGHT.greenS, 0);
  });

  it('turns red in a lasting gust and starts over, but bears a short one', () => {
    const short = run((t) => !(t > 4 && t < 4.5), 8);
    expect(short.some((q) => q.l.color === 'red')).toBe(false);
    const long = run((t) => !(t > 4 && t < 7), 16);
    const red = long.find((q) => q.l.color === 'red')!.t;
    expect(red).toBeGreaterThan(4 + LIGHT.graceS - 0.1);
    const again = long.filter((q) => q.t > red && q.l.color === 'green')[0]!.t;
    expect(again).toBeGreaterThan(red + LIGHT.redS + LIGHT.yellowS - 0.2);
  });

  it('never opens while the wind stays outside', () => {
    expect(run(() => false, 30).some((q) => q.l.color === 'green')).toBe(false);
  });
});
