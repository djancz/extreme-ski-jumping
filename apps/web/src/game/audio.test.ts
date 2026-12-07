import { describe, expect, it } from 'vitest';
import {
  cheerGain,
  crowdGain,
  gateTone,
  landingThump,
  rumbleCutoffHz,
  rumbleGain,
  takeoffThump,
  windGain,
  windCenterHz,
} from './audio.ts';

describe('atmosphere audio maps', () => {
  it('rumble grows and brightens with speed, silent at standstill', () => {
    expect(rumbleGain(0)).toBe(0);
    expect(rumbleGain(26)).toBeGreaterThan(rumbleGain(12));
    expect(rumbleGain(60)).toBeLessThanOrEqual(0.22); // never swamps the mix
    expect(rumbleCutoffHz(30)).toBeGreaterThan(rumbleCutoffHz(10));
  });

  it('wind bed follows airspeed, wobble harshness, and closing hill', () => {
    expect(windGain(20, 0, 30, false)).toBeLessThan(windGain(30, 0, 30, false));
    expect(windGain(28, 0.8, 30, false)).toBeGreaterThan(windGain(28, 0, 30, false));
    // proximity swell only while the gap is closing:
    const far = windGain(28, 0, 30, true);
    const near = windGain(28, 0, 2, true);
    const opening = windGain(28, 0, 2, false);
    expect(near).toBeGreaterThan(far);
    expect(opening).toBeCloseTo(far, 5);
    expect(windCenterHz(32)).toBeGreaterThan(windCenterHz(20));
  });

  it('crowd swells only when the hill closes in', () => {
    expect(crowdGain(30, true)).toBe(0);
    expect(crowdGain(25, true)).toBe(0);
    expect(crowdGain(5, true)).toBeGreaterThan(crowdGain(15, true));
    expect(crowdGain(5, false)).toBe(0); // gap opening right after takeoff: silence
  });

  it('gate tone rises toward the gate and silences past the window', () => {
    expect(gateTone(15)).toBeNull();
    expect(gateTone(-0.5)).toBeNull();
    const far = gateTone(9)!;
    const near = gateTone(0.5)!;
    expect(near.gain).toBeGreaterThan(far.gain);
    expect(near.freqHz).toBeGreaterThan(far.freqHz);
  });

  it('impacts scale with quality and normal speed; falls hit harder', () => {
    expect(takeoffThump(1).gain).toBeGreaterThan(takeoffThump(0.4).gain);
    const soft = landingThump(2, 'telemark');
    const hard = landingThump(6.5, 'telemark');
    const fall = landingThump(6.5, 'fall');
    expect(hard.gain).toBeGreaterThan(soft.gain);
    expect(fall.gain).toBeGreaterThan(hard.gain);
    expect(fall.durS).toBeGreaterThan(hard.durS);
  });

  it('cheer rewards a stuck telemark, soft applause when landed, silence on falls', () => {
    expect(cheerGain('telemark', 0.9)).toBeGreaterThan(cheerGain('landed', 0));
    expect(cheerGain('fall', 0)).toBe(0);
    expect(cheerGain('crash', 0)).toBe(0);
  });
});
