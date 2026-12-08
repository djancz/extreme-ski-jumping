import { describe, expect, it } from 'vitest';
import { bestFor, isCleanRecord, isRecord, type JumpRecordEntry } from './records.ts';

const e = (hillId: string, profileId: string, points: number, distanceM = 90): JumpRecordEntry => ({
  hillId,
  profileId,
  points,
  distanceM,
  outcome: 'telemark',
  tsMs: 0,
});

describe('hill records', () => {
  it('best per hill+profile pair, distance breaks point ties', () => {
    const entries = [e('proto-100', 'realistic', 240), e('proto-100', 'arcade', 300)];
    expect(bestFor(entries, 'proto-100', 'realistic')!.points).toBe(240);
    expect(bestFor(entries, 'other-hill', 'realistic')).toBeNull();
    const tied = [e('h', 'r', 200, 95), e('h', 'r', 200, 101)];
    expect(bestFor(tied, 'h', 'r')!.distanceM).toBe(101);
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
});
