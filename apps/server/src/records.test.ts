import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { RecordStore, type FinishedMatch } from './records.ts';

const dir = mkdtempSync(join(tmpdir(), 'esj-records-'));
let n = 0;
const freshPath = () => join(dir, `records-${n++}.db`); // one file per story
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const match = (over: Partial<FinishedMatch> = {}): FinishedMatch => ({
  code: 'ABC23',
  rounds: 2,
  finishedAt: '2026-12-10T12:00:00.000Z',
  standings: [
    { name: 'Ada', total: 250.5 },
    { name: 'Bo', total: 231.0 },
  ],
  jumps: [
    { pilot: 'Ada', hillId: 'proto-100', distanceM: 104.5, points: 133.2, outcome: 'telemark' },
    { pilot: 'Bo', hillId: 'proto-100', distanceM: 99.0, points: 118.0, outcome: 'landed' },
    { pilot: 'Ada', hillId: 'bergisel-128', distanceM: 121.0, points: 121.1, outcome: 'crash' },
  ],
  ...over,
});

describe('persistent record store (M34)', () => {
  it('ranks hill records by server-computed points', () => {
    const s = new RecordStore(freshPath());
    s.recordFinishedMatch(match());
    const top = s.hillTop('proto-100');
    expect(top.map((c) => c.pilot)).toEqual(['Ada', 'Bo']);
    expect(top[0]!.points).toBeCloseTo(133.2);
    expect(top[0]!.distanceM).toBeCloseTo(104.5);
    expect(top[0]!.outcome).toBe('telemark');
    // Other hills stay clean — records are per hill, never mixed.
    expect(s.hillTop('bergisel-128').map((c) => c.pilot)).toEqual(['Ada']);
    s.close();
  });

  it('takes over a store from before the points had versions and ranks only the new ones', () => {
    const path = freshPath();
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE jumps (hill_id TEXT NOT NULL, pilot TEXT NOT NULL, distance_m REAL NOT NULL,
      points REAL NOT NULL, outcome TEXT NOT NULL, match_code TEXT NOT NULL, finished_at TEXT NOT NULL);
      INSERT INTO jumps VALUES ('proto-100', 'Old', 101, 999, 'telemark', 'OLD11', '2026-12-01T00:00:00Z')`);
    old.close();
    for (let i = 0; i < 2; i++) new RecordStore(path).close(); // opening twice changes nothing
    const s = new RecordStore(path);
    expect(s.hillTop('proto-100')).toEqual([]);
    s.recordFinishedMatch(match());
    expect(s.hillTop('proto-100').map((c) => c.pilot)).toEqual(['Ada', 'Bo']);
    s.close();
    const kept = new DatabaseSync(path);
    expect(kept.prepare('SELECT pilot FROM jumps WHERE rules = 1').all()).toEqual([
      { pilot: 'Old' },
    ]);
    kept.close();
  });

  it('history lists finished matches newest first, standings intact', () => {
    const s = new RecordStore(freshPath());
    s.recordFinishedMatch(match());
    s.recordFinishedMatch(
      match({
        code: 'ZZZ99',
        finishedAt: '2026-12-11T09:00:00.000Z',
        standings: [{ name: 'Cy', total: 300 }],
      }),
    );
    const recent = s.recentMatches();
    expect(recent[0]!.code).toBe('ZZZ99');
    expect(recent[0]!.standings[0]!.name).toBe('Cy');
    expect(recent[1]!.code).toBe('ABC23');
    expect(recent[1]!.rounds).toBe(2);
    s.close();
  });

  it('the file survives a reopen — the restart proof', () => {
    const path = freshPath();
    const first = new RecordStore(path);
    first.recordFinishedMatch(match());
    first.close(); // process death: the only state left is the file
    // A fresh handle to the same path is exactly what a server restart does.
    const reopened = new RecordStore(path);
    expect(reopened.hillTop('proto-100').map((c) => c.pilot)).toEqual(['Ada', 'Bo']);
    expect(reopened.recentMatches()[0]!.code).toBe('ABC23');
    reopened.close();
  });

  it('rematches add history rows instead of overwriting', () => {
    const s = new RecordStore(freshPath());
    s.recordFinishedMatch(match());
    s.recordFinishedMatch(match({ finishedAt: '2026-12-12T09:00:00.000Z' }));
    expect(s.recentMatches().filter((m) => m.code === 'ABC23').length).toBe(2);
    s.close();
  });
});
