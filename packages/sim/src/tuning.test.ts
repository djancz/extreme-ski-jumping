import { describe, expect, it } from 'vitest';
import { ARCADE, cloneProfile, EXTREME, PROFILES, REALISTIC, tuningLabels } from './tuning.ts';

describe('tuning profiles as data (ADR-0007)', () => {
  it('extreme baseline equals realistic — deviations must come from labeled switches', () => {
    expect(cloneProfile(EXTREME)).toEqual({ ...cloneProfile(REALISTIC), id: 'extreme' });
    expect(tuningLabels(PROFILES.extreme!)).toHaveLength(0);
  });

  it('realistic has no deviation labels (record-legal)', () => {
    expect(tuningLabels(REALISTIC)).toHaveLength(0);
  });

  it('arcade deviations are all named', () => {
    const labels = tuningLabels(ARCADE);
    expect(labels.some((l) => l.startsWith('lift ×'))).toBe(true);
    expect(labels.some((l) => l.startsWith('drag ×'))).toBe(true);
    expect(labels.some((l) => l.startsWith('gusts ×'))).toBe(true);
    expect(labels.length).toBeGreaterThanOrEqual(4); // + takeoff window, landing forgiveness
  });

  it('explicit physics switches are labeled as not record-legal', () => {
    const labels = tuningLabels(REALISTIC, { gravityScale: 0.3, airDensityScale: 1.5 });
    expect(labels).toHaveLength(2);
    for (const l of labels) expect(l).toContain('not record-legal');
    expect(tuningLabels(REALISTIC, { gravityScale: 1 })).toHaveLength(0);
  });
});
