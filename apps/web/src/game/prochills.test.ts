import { describe, expect, it } from 'vitest';
import { clampSeedInput, nextSeedRoll, parseProcSeed, resolveProcHill } from './prochills.ts';

describe('generated-hill plumbing (M39)', () => {
  it('parses proc ids strictly', () => {
    expect(parseProcSeed('proc:0')).toBe(0);
    expect(parseProcSeed('proc:123456')).toBe(123456);
    expect(parseProcSeed('proc:4294967295')).toBe(4294967295);
    expect(parseProcSeed('oberstdorf-137')).toBeNull();
    expect(parseProcSeed('proc:')).toBeNull();
    expect(parseProcSeed('proc:-1')).toBeNull();
    expect(parseProcSeed('proc:1.5')).toBeNull();
    expect(parseProcSeed('proc:0x10')).toBeNull();
    expect(parseProcSeed('proc:1e9')).toBeNull();
    expect(parseProcSeed('proc:4294967296')).toBeNull(); // > 2^32-1
  });

  it('resolves generated hills; catalog ids resolve to null (not our business)', () => {
    expect(resolveProcHill('proc:42')?.id).toBe('proc:42');
    expect(resolveProcHill('proc:42')?.provenance.geometry).toBe('seed');
    expect(resolveProcHill('rookie-valley')).toBeNull();
    expect(resolveProcHill('proc:junk')).toBeNull();
  });

  it('clamps junk seed input instead of obeying it', () => {
    expect(clampSeedInput(Number.NaN)).toBe(0);
    expect(clampSeedInput(-7)).toBe(0);
    expect(clampSeedInput(2 ** 40)).toBe(0xffffffff);
    expect(clampSeedInput(12.6)).toBe(13);
  });

  it('seed rolls are deterministic 32-bit mixing', () => {
    expect(nextSeedRoll(42)).toBe(nextSeedRoll(42));
    expect(nextSeedRoll(42)).toBe(nextSeedRoll(clampSeedInput(42.4)));
    let s = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      s = nextSeedRoll(s);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(0xffffffff);
      seen.add(s);
    }
    expect(seen.size).toBeGreaterThan(45); // not stuck in a short cycle from 0
  });
});
