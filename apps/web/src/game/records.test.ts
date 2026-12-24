import { describe, expect, it } from 'vitest';
import { SCORING_RULES } from '@esj/scoring';
import {
  bestFor,
  isCleanRecord,
  isRecord,
  isStandingRecord,
  type JumpRecordEntry,
} from './records.ts';

const e = (hillId: string, profileId: string, points: number, distanceM = 90): JumpRecordEntry => ({
  hillId,
  profileId,
  points,
  distanceM,
  outcome: 'telemark',
  tsMs: 0,
  rules: SCORING_RULES,
});

describe('hill records', () => {
  it('best per hill+profile pair, distance breaks point ties', () => {
    const entries = [e('proto-100', 'realistic', 240), e('proto-100', 'arcade', 300)];
    expect(bestFor(entries, 'proto-100', 'realistic')!.points).toBe(240);
    expect(bestFor(entries, 'other-hill', 'realistic')).toBeNull();
    const tied = [e('h', 'r', 200, 95), e('h', 'r', 200, 101)];
    expect(bestFor(tied, 'h', 'r')!.distanceM).toBe(101);
  });

  it('every jumper has a personal best; the hill record is the best of them', () => {
    const own = e('h', 'sport', 200);
    const star = { ...e('h', 'sport', 260), jumper: 'm01' };
    const all = [own, star];
    expect(bestFor(all, 'h', 'sport', 'own')).toBe(own); // older entries belong here
    expect(bestFor(all, 'h', 'sport', 'm01')).toBe(star);
    expect(bestFor(all, 'h', 'sport', 'm02')).toBeNull();
    expect(bestFor(all, 'h', 'sport')).toBe(star);
    expect(isRecord(all, e('h', 'sport', 210))).toBe(true);
    expect(isRecord(all, { ...e('h', 'sport', 210), jumper: 'm01' })).toBe(false);
  });

  it('points by older rules are kept, but nothing is measured against them', () => {
    const old = { ...e('h', 'sport', 400), rules: undefined };
    expect(bestFor([old], 'h', 'sport')).toBeNull();
    expect(isRecord([old], e('h', 'sport', 90))).toBe(true);
    expect(bestFor([old, e('h', 'sport', 90)], 'h', 'sport')!.points).toBe(90);
  });

  it('jumps from a lower gate have a board of their own', () => {
    const low = { ...e('h', 'sport', 300), gate: 3 };
    const top = e('h', 'sport', 200);
    expect(bestFor([low, top], 'h', 'sport')).toBe(top);
    expect(bestFor([low, top], 'h', 'sport', null, true)).toBe(low);
    expect(isRecord([low], e('h', 'sport', 210))).toBe(true);
    expect(isRecord([top], { ...e('h', 'sport', 100), gate: 1 })).toBe(true);
  });

  it('a new jump is a record only if strictly better', () => {
    const entries = [e('h', 'r', 250)];
    expect(isRecord(entries, e('h', 'r', 251))).toBe(true);
    expect(isRecord(entries, e('h', 'r', 250))).toBe(false); // same seed replay ≠ record
    expect(isRecord(entries, e('h', 'r', 240))).toBe(false);
    expect(isRecord(entries, e('h', 'arcade', 10))).toBe(true); // other profile = other board
    expect(isRecord([], e('h', 'r', 1))).toBe(true); // first jump ever
  });

  it('assisted jumps stay tagged history — the PB board is clean-only (ADR-0007)', () => {
    const assisted = (points: number): JumpRecordEntry => ({
      ...e('h', 'r', points),
      assist: 'beginner',
    });
    // Legacy entries (no assist field) count as clean records.
    expect(isCleanRecord(e('h', 'r', 200))).toBe(true);
    expect(isCleanRecord(assisted(200))).toBe(false);
    // An assisted monster never becomes the PB, and never beats it either.
    const entries = [e('h', 'r', 250)];
    expect(isRecord(entries, assisted(300))).toBe(false);
    expect(bestFor([...entries, assisted(300)], 'h', 'r')!.points).toBe(250);
    // With only assisted jumps on file, the clean board is empty.
    expect(bestFor([assisted(300)], 'h', 'r')).toBeNull();
    expect(isRecord([assisted(300)], e('h', 'r', 1))).toBe(true);
  });

  it('M27: extreme/sandbox entries are quarantined — kept, never ranked', () => {
    const extreme = (points: number): JumpRecordEntry => ({
      ...e('h', 'r', points),
      mode: 'extreme',
    });
    const sandbox = (points: number): JumpRecordEntry => ({
      ...e('h', 'r', points),
      mode: 'sandbox',
    });
    // A quarantined monster neither becomes nor beats a record.
    const entries = [e('h', 'r', 250)];
    expect(isRecord(entries, extreme(400))).toBe(false);
    expect(isRecord(entries, sandbox(400))).toBe(false);
    expect(bestFor([...entries, extreme(400), sandbox(400)], 'h', 'r')!.points).toBe(250);
    // Legacy entries (no mode field) are ordinary competitive jumps.
    expect(isRecord([], e('h', 'r', 1))).toBe(true);
    // meet/comp/quick modes compete as always.
    expect(isRecord([], { ...e('h', 'r', 1), mode: 'meet' })).toBe(true);
    expect(isRecord([], { ...e('h', 'r', 1), mode: 'training' })).toBe(true); // entries never exist in training, but semantics hold
    // An assisted jump *inside* sandbox fails both honesty gates at once.
    expect(isRecord([], { ...e('h', 'r', 1), mode: 'sandbox', assist: 'standard' })).toBe(false);
  });
});

describe('standing landings only (Phase 7 review P1)', () => {
  it('a fall never becomes a record or PB, even as the first jump ever', () => {
    const fall = { ...e('h', 'r', 40), outcome: 'fall' };
    expect(isRecord([], fall)).toBe(false);
    expect(bestFor([fall], 'h', 'r')).toBeNull();
    expect(isRecord([fall], e('h', 'r', 10))).toBe(true); // the first standing jump ranks
  });

  it('negative points never rank; crashes never rank', () => {
    expect(isRecord([], e('h', 'r', -17.1))).toBe(false);
    expect(isRecord([], { ...e('h', 'r', 80), outcome: 'crash' })).toBe(false);
    expect(isStandingRecord({ ...e('h', 'r', 80), outcome: 'jump-out' })).toBe(true);
    expect(isStandingRecord({ ...e('h', 'r', 80), outcome: 'landed' })).toBe(true);
  });
});
