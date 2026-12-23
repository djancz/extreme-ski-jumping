import { describe, expect, it } from 'vitest';
import { proto100 } from '@esj/hills';
import {
  abilityTag,
  applyAbilities,
  isPlain,
  NO_ABILITIES,
  readAbilities,
  type Abilities,
} from './abilities.ts';
import { createSimulation } from './sim.ts';
import { PROFILES, SPORT } from './tuning.ts';

const pushy: Abilities = { push: 2, glide: 0, balance: -1, landing: -1 };

function fly(abilities?: Abilities): string {
  const sim = createSimulation({ hill: proto100, profileId: 'sport', windSeed: 9, abilities });
  const edge = 70;
  for (let i = 0; i < 240 * 20; i++) {
    const s = sim.getState();
    sim.pushCommand(sim.tick, { crouch: true, vOpen: 1, takeoff: s.trackS > edge });
    sim.step(1);
  }
  return JSON.stringify(sim.getState());
}

describe('abilities', () => {
  it('accept whole, bounded, zero-sum traits only', () => {
    expect(readAbilities(pushy)).toEqual(pushy);
    expect(readAbilities({ ...pushy, extra: 1 })).toEqual(pushy);
    for (const bad of [
      null,
      7,
      {},
      { ...pushy, push: 3, glide: -1 },
      { ...pushy, push: 1 },
      { push: 0.5, glide: -0.5, balance: 0, landing: 0 },
      { ...pushy, push: '2' },
      { push: Number.NaN, glide: 0, balance: 0, landing: 0 },
    ])
      expect(readAbilities(bad)).toBeNull();
    expect(Object.is(readAbilities({ ...NO_ABILITIES, push: -0 })!.push, 0)).toBe(true);
  });

  it('leave the plain jumper bit for bit as before', () => {
    expect(applyAbilities(SPORT, NO_ABILITIES)).toBe(SPORT);
    expect(applyAbilities(SPORT, undefined)).toBe(SPORT);
    expect(fly(NO_ABILITIES)).toBe(fly());
    expect(isPlain(NO_ABILITIES)).toBe(true);
    expect(abilityTag(NO_ABILITIES)).toBe('');
    expect(abilityTag(pushy)).toBe('2,0,-1,-1');
  });

  it('change the flight in the named direction and never the shared profile', () => {
    const before = JSON.stringify(PROFILES);
    const p = applyAbilities(SPORT, { push: 1, glide: 1, balance: -1, landing: -1 });
    expect(p.takeoff.impulseMs).toBeGreaterThan(SPORT.takeoff.impulseMs);
    expect(p.dragScale).toBeLessThan(SPORT.dragScale);
    expect(p.balance!.gustTorqueDegS2).toBeGreaterThan(SPORT.balance!.gustTorqueDegS2);
    expect(p.landing.telemarkWindowS).toBeLessThan(SPORT.landing.telemarkWindowS);
    expect(fly(pushy)).not.toBe(fly());
    expect(JSON.stringify(PROFILES)).toBe(before);
    // Profiles without balance dynamics still tell a steady jumper from a shaky one.
    const steady = applyAbilities(PROFILES.realistic, { ...NO_ABILITIES, balance: 2, push: -2 });
    expect(steady.stability.growthPerS).toBeLessThan(PROFILES.realistic.stability.growthPerS);
  });
});
