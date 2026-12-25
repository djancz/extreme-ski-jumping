import { describe, expect, it } from 'vitest';
import { crowdTension, landingReaction, standGain } from './crowd-audio.ts';

describe('what the stands sound like', () => {
  it('fades with the distance to the camera and never disappears', () => {
    expect(standGain(0)).toBe(1);
    expect(standGain(40)).toBeGreaterThan(0.85);
    expect(standGain(170)).toBeCloseTo(0.65, 5);
    expect(standGain(500)).toBeLessThan(0.45);
    expect(standGain(1e5)).toBeCloseTo(0.3, 2);
  });

  it('holds its breath more, the further a jumper flies', () => {
    const at = (flownM: number): number => crowdTension({ phase: 'flight', flownM, kM: 120 });
    expect(crowdTension({ phase: 'stopped', flownM: 0, kM: 120 })).toBe(0);
    expect(at(0)).toBeGreaterThan(crowdTension({ phase: 'inrun', flownM: 0, kM: 120 }));
    expect(at(60)).toBeGreaterThan(at(20));
    expect(at(150)).toBeGreaterThan(at(100));
    expect(at(400)).toBeLessThanOrEqual(1);
  });

  it('gasps at a fall and roars only at a jump worth it', () => {
    const land = (cheer: number, outcome = 'telemark', lead = false, home = false) =>
      landingReaction({ cheer, outcome, lead, home });
    expect(land(0, 'fall')).toMatchObject({ roar: 0, gasp: 1, horns: 0 });
    expect(land(0.3, 'landed')).toMatchObject({ roar: 0, gasp: 0, horns: 0 });
    expect(land(0.3, 'landed').applause).toBeGreaterThan(0);
    expect(land(1).roar).toBeCloseTo(1, 5);
    expect(land(1).applauseS).toBeGreaterThan(land(0.4).applauseS);
    // The lead and a home jumper lift it; nothing goes past full voice.
    expect(land(0.6, 'landed', true).roar).toBeGreaterThan(land(0.6, 'landed').roar);
    expect(land(0.6, 'landed', false, true).roar).toBeGreaterThan(land(0.6, 'landed').roar);
    expect(land(1, 'telemark', true, true).roar).toBeLessThanOrEqual(1);
  });
});
