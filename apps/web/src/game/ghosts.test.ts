import { describe, expect, it } from 'vitest';
import type { RecordCell } from '@esj/net';
import { ghostBestPoints, ghostBoardNote, ghostEntries } from './ghosts.ts';

const cell = (pilot: string, points: number, outcome = 'landed'): RecordCell => ({
  pilot,
  distanceM: 130,
  points,
  outcome,
  finishedAt: '2026-12-17T00:00:00.000Z',
});

describe('ghost fields (M38)', () => {
  it('maps the server hillTop answer to guest entries, best first, capped', () => {
    const top = [cell('Ada', 140), cell('Kim', 120), cell('Bo', 100), cell('Cy', 80)];
    const g = ghostEntries(top);
    expect(g).toHaveLength(3); // GUEST_LIMIT — a seasoning band, not a second field
    expect(g[0]).toEqual({ pilot: 'Ada', distanceM: 130, points: 140, outcome: 'landed' });
    expect(ghostEntries(undefined)).toEqual([]);
    expect(ghostEntries([])).toEqual([]);
  });

  it('the benchmark is the best guest points — none loaded means none compared', () => {
    expect(ghostBestPoints(ghostEntries([cell('Ada', 140), cell('Bo', 120)]))).toBe(140);
    expect(ghostBestPoints([])).toBeNull();
    // A fall with better points is still a verified jump — the ledger is honest.
    expect(ghostBestPoints(ghostEntries([cell('Ada', 62, 'fall')]))).toBe(62);
  });

  it('the status line tells the truth about this hill right now', () => {
    const some = ghostEntries([cell('Ada', 140)]);
    expect(ghostBoardNote(some, 'Schattenberg', true, true)).toContain('cannot qualify');
    expect(ghostBoardNote(some, 'Schattenberg', true, false)).toContain('hill record');
    expect(ghostBoardNote([], 'Schattenberg', true, true)).toContain('No verified');
    expect(ghostBoardNote([], 'Schattenberg', false, true)).toContain('offline');
  });
});
