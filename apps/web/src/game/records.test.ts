import { describe, expect, it } from 'vitest';
import { bestFor, isRecord, type JumpRecordEntry } from './records.ts';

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
});
