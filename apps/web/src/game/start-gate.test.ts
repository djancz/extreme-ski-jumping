import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import {
  coachRequest,
  forejumpersM,
  gateInput,
  Jury,
  JURY_MAX,
  LIGHT,
  metresPerGate,
  newLight,
  REQUEST_MAX,
  requestReachM,
  stepLight,
  TOP_GATE,
  type StartLight,
} from './start-gate.ts';

const hill = getHill('liberec-136');

describe('the jury', () => {
  it('opens with the gate the forejumpers call for, within its limits', () => {
    expect(new Jury(hill, 125).now).toBe(0);
    const long = new Jury(hill, 0.97 * hill.hsM + 2 * metresPerGate(hill)).now;
    expect(long).toBe(2);
    expect(new Jury(hill, 200).now).toBe(JURY_MAX);
  });

  it('comes down at once at the hill size, and after three long jumps', () => {
    const jury = new Jury(hill, 125);
    jury.saw(hill.hsM);
    expect(jury.now).toBe(2);
    for (let i = 0; i < 2; i++) jury.saw(0.99 * hill.hsM);
    expect(jury.now).toBe(2);
    jury.saw(0.99 * hill.hsM);
    expect(jury.now).toBe(3);
    for (let i = 0; i < 9; i++) jury.saw(hill.hsM + 5);
    expect(jury.now).toBe(JURY_MAX);
  });

  it('goes back up only after a run of short jumps', () => {
    const jury = new Jury(hill, 125);
    jury.saw(hill.hsM);
    for (let i = 0; i < 5; i++) jury.saw(100);
    expect(jury.now).toBe(2);
    jury.saw(125); // a decent one: the count starts over
    for (let i = 0; i < 5; i++) jury.saw(100);
    expect(jury.now).toBe(2);
    jury.saw(100);
    expect(jury.now).toBe(1);
  });

  it('hears the same forejumpers every time', () => {
    expect(forejumpersM(hill, 'sport', 5)).toBe(forejumpersM(hill, 'sport', 5));
    expect(forejumpersM(hill, 'sport', 5)).toBeGreaterThan(0.85 * hill.hsM);
  });
});

describe('a request', () => {
  it('leaves the rivals a way past the mark, and nobody asks for much', () => {
    const reach = requestReachM(hill);
    expect(reach).toBe(122.5);
    expect(coachRequest(hill, 115)).toBe(0);
    expect(coachRequest(hill, reach + 1)).toBe(0);
    const k = coachRequest(hill, reach + 5);
    expect(k).toBeGreaterThan(0);
    expect(reach + 5 - k * metresPerGate(hill)).toBeGreaterThan(reach + 2);
    expect(coachRequest(hill, 170)).toBeLessThan(REQUEST_MAX);
  });

  it('is told apart from the gate of the jury, and nothing is said about the top gate', () => {
    expect(gateInput(TOP_GATE)).toEqual({});
    expect(gateInput({ jury: 2, request: 3 })).toEqual({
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

  it('stays shut in a wind outside the corridor, but not for ever', () => {
    const log = run(() => false, LIGHT.patienceS + 12);
    const green = log.find((q) => q.l.color === 'green')!.t;
    expect(green).toBeGreaterThan(LIGHT.patienceS);
    expect(green).toBeLessThan(LIGHT.patienceS + LIGHT.redS + LIGHT.yellowS + 1);
  });
});
