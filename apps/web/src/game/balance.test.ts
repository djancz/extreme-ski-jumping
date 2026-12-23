import { describe, expect, it } from 'vitest';
import { buildHill, getHill } from '@esj/hills';
import { createSimulation, SPORT, type SimState } from '@esj/sim';
import {
  balanceControlHint,
  BALANCE_CONTROLS,
  gustWarning,
  GUST_WARN_MIN_MS,
  isBalanceControl,
  keyShift,
  mouseShift,
  readBalance,
  tumbleReason,
  unsettledNote,
} from './balance.ts';

const B = SPORT.balance!;
const DT = 1 / 240;

describe('weight shift input', () => {
  it('a tap shifts a little, a hold a lot, and release settles at exactly zero', () => {
    let u = 0;
    for (let i = 0; i < 12; i++) u = keyShift(u, true, false, DT); // 50 ms
    expect(u).toBeGreaterThan(0.2);
    expect(u).toBeLessThan(0.6);
    for (let i = 0; i < 120; i++) u = keyShift(u, true, false, DT);
    expect(u).toBe(1);
    for (let i = 0; i < 120; i++) u = keyShift(u, false, false, DT);
    expect(u).toBe(0);
    expect(keyShift(0, true, true, DT)).toBe(0); // both keys cancel
  });

  it('cursor up leans back, the middle rests, and the reflex slows a rotation', () => {
    expect(mouseShift(0.5, 0)).toBeCloseTo(0, 9);
    expect(mouseShift(0.1, 0)).toBe(1);
    expect(mouseShift(0.9, 0)).toBe(-1);
    expect(mouseShift(0.4, 0)).toBeGreaterThan(mouseShift(0.45, 0));
    expect(mouseShift(0.5, 20)).toBeLessThan(0);
    for (const ny of [-3, 0, 1, 7]) expect(Math.abs(mouseShift(ny, 500))).toBeLessThanOrEqual(1);
  });

  it('hints name the live keys only where keys steer', () => {
    expect(balanceControlHint('keys', 'I', 'K')).toMatch(/K leans forward, I leans back/);
    expect(balanceControlHint('mouse', '<up>', '<down>')).not.toMatch(/<up>|<down>/);
    for (const c of BALANCE_CONTROLS) expect(isBalanceControl(c)).toBe(true);
    expect(isBalanceControl('hold')).toBe(false);
  });
});

/** A person at the controls: sees the state `delayS` late, at 60 Hz. */
function humanFlight(
  hillId: string,
  windSeed: number,
  scheme: 'keys' | 'mouse',
  delayS = 0.22,
): { tumbled: boolean; meanAbs: number } {
  const hill = getHill(hillId);
  const sim = createSimulation({ hill, profileId: 'sport', windSeed });
  const pressS = buildHill(hill).poly.marks.tableEdgeS - SPORT.takeoff.idealLeadM;
  const hist: SimState[] = [];
  let pressed = false;
  let shift = 0;
  let up = false;
  let down = false;
  let ny = 0.5;
  let sum = 0;
  for (let i = 0; i < 240 * 40; i++) {
    const s = sim.getState();
    if (s.phase === 'inrun') sim.pushCommand(sim.tick, { crouch: true });
    if (!pressed && s.trackS >= pressS) {
      sim.pushCommand(sim.tick, { takeoff: true });
      pressed = true;
    }
    if (s.phase === 'flight' && !s.takeoffPending) {
      hist.push(s);
      sum += Math.abs(s.balanceDeg!);
      const seen = hist[hist.length - 1 - Math.round(delayS * 240)];
      if (seen && i % 4 === 0) {
        const p = seen.balanceDeg! + seen.balanceRateDegS! * 0.32;
        up = p < -3;
        down = p > 3;
        // The mouse hand moves toward its aim, it does not teleport.
        const aim = 0.5 + Math.max(-0.28, Math.min(0.28, p * 0.022));
        ny += (aim - ny) * 0.35;
      }
      shift = keyShift(shift, up, down, DT);
      const pitch = scheme === 'keys' ? shift : mouseShift(ny, s.balanceRateDegS!);
      sim.pushCommand(sim.tick, { pitch, vOpen: 1 });
    }
    sim.step(1);
    if (sim.drainEvents().some((e) => e.kind === 'tumble')) return { tumbled: true, meanAbs: 99 };
    if (sim.getState().phase === 'outrun') break;
  }
  return { tumbled: false, meanAbs: sum / Math.max(1, hist.length) };
}

describe('both schemes can be flown by a delayed human', () => {
  for (const scheme of BALANCE_CONTROLS)
    it(`${scheme}: holds normal, large and flying hills in most winds`, () => {
      for (const [hillId, allowed] of [
        ['proto-100', 1],
        ['oberstdorf-137', 1],
        ['planica-240', 3],
      ] as const) {
        let falls = 0;
        for (let seed = 1; seed <= 12; seed++)
          if (humanFlight(hillId, seed * 31, scheme).tumbled) falls++;
        expect(falls, `${scheme} ${hillId}`).toBeLessThanOrEqual(allowed);
      }
    });
});

describe('reading the balance', () => {
  it('is settled in the middle and names the way back from either side', () => {
    expect(readBalance(0, 0, 0, B)).toEqual({ pos: 0, zone: 'ok', correct: null });
    expect(readBalance(9, 0, 0, B)).toMatchObject({ zone: 'warn', correct: 'forward' });
    expect(readBalance(-16, 0, 0, B)).toMatchObject({ zone: 'danger', correct: 'back' });
    expect(readBalance(B.backLimitDeg, 0, 0, B).pos).toBe(1);
    expect(readBalance(-B.forwardLimitDeg, 0, 0, B).pos).toBe(-1);
  });

  it('warns about where the body is going, and goes quiet once balance is lost', () => {
    expect(readBalance(3, 40, 0, B).zone).not.toBe('ok');
    expect(readBalance(5, -25, 0, B).correct).toBeNull(); // already coming back
    expect(readBalance(40, 200, 1, B)).toEqual({ pos: 1, zone: 'lost', correct: null });
  });
});

describe('gust warning', () => {
  it('stays quiet for breezes and names the push of a real gust', () => {
    expect(gustWarning(GUST_WARN_MIN_MS - 0.01)).toBeNull();
    expect(gustWarning(1.6)).toMatchObject({ push: 'back' });
    expect(gustWarning(-1.6)).toMatchObject({ push: 'forward' });
    expect(gustWarning(2.4)!.strength).toBeGreaterThan(gustWarning(1.2)!.strength);
    expect(gustWarning(50)!.strength).toBe(1);
  });
});

describe('explaining a fall', () => {
  const base = { direction: 1, takeoffErrMs: 0, ageS: 1.5, gustMs: 0 };
  it('blames the takeoff only when it pushed that way and recently', () => {
    expect(tumbleReason({ ...base, takeoffErrMs: 120 })).toContain('late takeoff');
    expect(tumbleReason({ ...base, takeoffErrMs: -120 })).not.toContain('takeoff');
    expect(tumbleReason({ ...base, takeoffErrMs: 120, ageS: 6 })).not.toContain('takeoff');
    expect(tumbleReason({ ...base, direction: -1, takeoffErrMs: -90 })).toContain('early takeoff');
    expect(tumbleReason({ ...base, takeoffErrMs: null })).toContain('lean forward');
  });

  it('blames a gust only when it pushed that way', () => {
    expect(tumbleReason({ ...base, gustMs: 1.8 })).toContain('gust');
    expect(tumbleReason({ ...base, gustMs: -1.8 })).not.toContain('gust');
  });

  it('explains an unsettled landing', () => {
    expect(unsettledNote(3, 3, B)).toBeNull();
    expect(unsettledNote(9, 9, B)).toMatch(/telemark.*leaning back 9/);
    expect(unsettledNote(-15, 15, B)).toMatch(/out of balance, leaning forward 15/);
  });
});
