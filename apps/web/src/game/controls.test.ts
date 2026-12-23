import { describe, expect, it } from 'vitest';
import {
  AGAIN_AFTER_LANDING_S,
  ATTITUDE_TRIM_RATE_DEG_S,
  AttitudeHold,
  autoV,
  AUTO_V_DELAY_S,
  DEFAULT_CONTROL_PREFS,
  primaryAction,
  readControlPrefs,
  TELEMARK_CUE_TTC_S,
  timeToContactS,
  TIMING_BAR_LEAD_S,
  timingBar,
  writeControlPrefs,
  type PrimaryContext,
} from './controls.ts';

const base: PrimaryContext = {
  phase: 'inrun',
  atStart: false,
  takeoffPending: false,
  landedAgeS: null,
  takeoff: 'press',
};

describe('one-button rhythm (Phase 7)', () => {
  it('go · jump · land · again in the default press scheme', () => {
    expect(primaryAction({ ...base, atStart: true })).toBe('go');
    expect(primaryAction(base)).toBe('takeoff');
    expect(primaryAction({ ...base, phase: 'flight', takeoffPending: true })).toBe('takeoff');
    expect(primaryAction({ ...base, phase: 'flight' })).toBe('telemark');
    expect(primaryAction({ ...base, phase: 'stopped' })).toBe('again');
  });

  it('a late telemark press right after touchdown never restarts the jump', () => {
    const out = { ...base, phase: 'outrun' as const };
    expect(primaryAction({ ...out, landedAgeS: 0.2 })).toBe('none');
    expect(primaryAction({ ...out, landedAgeS: AGAIN_AFTER_LANDING_S })).toBe('again');
    expect(primaryAction({ ...out, landedAgeS: null })).toBe('none');
  });

  it('classic hold scheme: the inrun press is the crouch hold, not the takeoff', () => {
    const hold = { ...base, takeoff: 'hold' as const };
    expect(primaryAction(hold)).toBe('none');
    expect(primaryAction({ ...hold, phase: 'flight', takeoffPending: true })).toBe('none');
    expect(primaryAction({ ...hold, atStart: true })).toBe('go');
    expect(primaryAction({ ...hold, phase: 'flight' })).toBe('telemark');
  });

  it('the start bar outranks every phase', () => {
    for (const phase of ['inrun', 'flight', 'outrun', 'stopped'] as const) {
      expect(primaryAction({ ...base, phase, atStart: true })).toBe('go');
    }
  });
});

describe('control prefs persistence', () => {
  const mem = (): Storage => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    } as Storage;
  };

  it('defaults to press · auto V · start bar on', () => {
    expect(readControlPrefs(mem())).toEqual(DEFAULT_CONTROL_PREFS);
    expect(readControlPrefs(null)).toEqual(DEFAULT_CONTROL_PREFS);
  });

  it('round-trips and rejects junk', () => {
    const s = mem();
    writeControlPrefs(s, { takeoff: 'hold', v: 'manual', startBar: 'off' });
    expect(readControlPrefs(s, true)).toEqual({ takeoff: 'hold', v: 'manual', startBar: 'off' });
    // Players always wait on the bar, whatever an older version stored.
    expect(readControlPrefs(s).startBar).toBe('on');
    s.setItem('esj-takeoff', 'banana');
    s.setItem('esj-vstyle', '');
    expect(readControlPrefs(s).takeoff).toBe('press');
    expect(readControlPrefs(s).v).toBe('auto');
  });

  it('throwing storage degrades to defaults', () => {
    const bad = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(readControlPrefs(bad)).toEqual(DEFAULT_CONTROL_PREFS);
    expect(() => writeControlPrefs(bad, DEFAULT_CONTROL_PREFS)).not.toThrow();
  });
});

describe('auto V', () => {
  it('opens after the headless-runner delay, never on the table', () => {
    expect(autoV(null)).toBe(0);
    expect(autoV(0)).toBe(0);
    expect(autoV(AUTO_V_DELAY_S)).toBe(0);
    expect(autoV(AUTO_V_DELAY_S + 0.01)).toBe(1);
  });
});

describe('takeoff timing bar', () => {
  const edge = 300;
  const lead = 0.9;
  const tau = 0.15;

  it('appears only in the last stretch before the ideal point', () => {
    const v = 25;
    const ideal = edge - lead;
    expect(timingBar(ideal - v * (TIMING_BAR_LEAD_S + 0.1), v, edge, lead, tau)).toBeNull();
    const start = timingBar(ideal - v * TIMING_BAR_LEAD_S, v, edge, lead, tau)!;
    expect(start.progress).toBeCloseTo(0, 6);
    const atIdeal = timingBar(ideal, v, edge, lead, tau)!;
    expect(atIdeal.progress).toBeCloseTo(1, 9);
    expect(atIdeal.toIdealS).toBeCloseTo(0, 9);
    expect(timingBar(ideal + v * 0.5, v, edge, lead, tau)).toBeNull();
  });

  it('progress rises monotonically as the jumper approaches', () => {
    let prev = -1;
    for (let s = edge - lead - 34; s <= edge - lead + 5; s += 0.5) {
      const b = timingBar(s, 25, edge, lead, tau);
      if (!b) continue;
      expect(b.progress).toBeGreaterThanOrEqual(prev);
      prev = b.progress;
    }
    expect(prev).toBeGreaterThan(1);
  });

  it('the good zone is where the sim grades ≥ 60 % quality', () => {
    const b = timingBar(edge - lead, 25, edge, lead, tau)!;
    expect(Math.exp(-((b.zoneHalfS / tau) ** 2))).toBeCloseTo(0.6, 9);
  });
});

describe('telemark cue time-to-contact', () => {
  it('only exists for a closing gap', () => {
    expect(timeToContactS(2, 0)).toBeNull();
    expect(timeToContactS(2, -3)).toBeNull();
    expect(timeToContactS(2, 5)).toBeCloseTo(0.4, 9);
  });

  it('cue threshold leaves a reaction-time margin before the quality peak', () => {
    // Sim quality peaks for a press 0.15 s before contact; humans add ~0.2–0.25 s.
    expect(TELEMARK_CUE_TTC_S - 0.25).toBeGreaterThanOrEqual(0.15);
    expect(TELEMARK_CUE_TTC_S).toBeLessThan(0.45 + 0.05);
  });
});

describe('attitude hold', () => {
  it('starts at the corridor centre and trims at the documented rate', () => {
    const h = new AttitudeHold();
    expect(h.update(true, false, 0.1, 40)).toBeNull(); // not armed before takeoff
    h.begin(26);
    expect(h.target).toBe(26);
    expect(h.update(true, false, 0.5, 40)).toBeCloseTo(26 + ATTITUDE_TRIM_RATE_DEG_S * 0.5, 9);
    expect(h.update(false, true, 0.25, 40)).toBeCloseTo(26 + ATTITUDE_TRIM_RATE_DEG_S * 0.25, 9);
    expect(h.update(true, true, 1, 40)).toBeCloseTo(26 + ATTITUDE_TRIM_RATE_DEG_S * 0.25, 9);
  });

  it('can never be trimmed into the stall', () => {
    const h = new AttitudeHold();
    h.begin(30);
    for (let i = 0; i < 100; i++) h.update(true, false, 0.1, 40);
    expect(h.target!).toBeLessThan(40);
    for (let i = 0; i < 100; i++) h.update(false, true, 0.1, 40);
    expect(h.target!).toBe(0);
    h.reset();
    expect(h.target).toBeNull();
  });
});
