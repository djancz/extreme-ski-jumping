import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOLUMES,
  readVolumes,
  ambientWindGain,
  cheerGain,
  crowdGain,
  crowdSizeK,
  gateTone,
  COUNTDOWN_TICKS_S,
  crossedTicks,
  landingThump,
  rumbleCutoffHz,
  rumbleGain,
  takeoffThump,
  takeoffWhoosh,
  weatherMuffle,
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

  it('M28 ambient wind gives the conditions a voice under the ski rumble', () => {
    expect(ambientWindGain(0)).toBe(0);
    expect(ambientWindGain(12)).toBeGreaterThan(ambientWindGain(4));
    expect(ambientWindGain(-12)).toBe(ambientWindGain(12)); // signed, loudness symmetric
    // Never swamps the carving: stays under the rumble's ceiling at any wind.
    expect(ambientWindGain(99)).toBeLessThanOrEqual(rumbleGain(99));
  });

  it('M28 snowfall muffles the air; ordinary weather stays honest-neutral', () => {
    expect(weatherMuffle('snowfall').gainK).toBeLessThan(1);
    expect(weatherMuffle('snowfall').centerK).toBeLessThan(1); // wet flakes eat treble
    expect(weatherMuffle('clear')).toEqual({ gainK: 1, centerK: 1 });
    expect(weatherMuffle('night')).toEqual({ gainK: 1, centerK: 1 });
    expect(weatherMuffle('overcast').gainK).toBeGreaterThan(weatherMuffle('snowfall').gainK);
  });

  it('M28 crowd size scales honestly within the real planner range', () => {
    expect(crowdSizeK(1800)).toBe(1);
    expect(crowdSizeK(1560)).toBeGreaterThan(0.8); // rookie valley ≈ 0.87 — subtle, true
    expect(crowdSizeK(0)).toBe(0.6); // floored: even empty decks room-tone faintly
    expect(crowdSizeK(5000)).toBe(1); // capped: no fake stadiums
    // Cheer carries the venue weight without ever zeroing a telemark reward.
    expect(cheerGain('telemark', 0.8) * crowdSizeK(1560)).toBeGreaterThan(
      cheerGain('landed', 0) * crowdSizeK(1800),
    );
  });

  it('M28 takeoff whoosh grows with push quality', () => {
    expect(takeoffWhoosh(1).gain).toBeGreaterThan(takeoffWhoosh(0.3).gain);
    expect(takeoffWhoosh(1).durS).toBeGreaterThan(takeoffWhoosh(0.3).durS);
    expect(takeoffWhoosh(0.5).centerHz).toBeGreaterThan(1000); // air, not mud
  });
});

describe('takeoff countdown ticks (Phase 7)', () => {
  it('two lead ticks fire once each as the jumper approaches the gate', () => {
    expect(COUNTDOWN_TICKS_S).toEqual([0.9, 0.45]);
    let prev: number | null = 2;
    const fired: number[] = [];
    for (let t = 2; t >= -0.2; t -= 0.017) {
      fired.push(...crossedTicks(prev, t));
      prev = t;
    }
    expect(fired).toEqual([0.9, 0.45]);
  });

  it('a long frame crossing both thresholds fires both; nothing outside the inrun', () => {
    expect(crossedTicks(1.2, 0.1)).toEqual([0.9, 0.45]);
    expect(crossedTicks(null, 0.1)).toEqual([]);
    expect(crossedTicks(0.5, null)).toEqual([]);
    expect(crossedTicks(0.4, 0.3)).toEqual([]);
  });
});

describe('volumes', () => {
  it('come back from storage and survive damage', () => {
    expect(readVolumes(null)).toEqual(DEFAULT_VOLUMES);
    expect(readVolumes('{"crowd":0.3}')).toEqual({ ...DEFAULT_VOLUMES, crowd: 0.3 });
    expect(readVolumes('{"crowd":7,"voice":"loud"}')).toEqual(DEFAULT_VOLUMES);
    expect(readVolumes('nonsense')).toEqual(DEFAULT_VOLUMES);
    expect(readVolumes('null')).toEqual(DEFAULT_VOLUMES);
  });
});
