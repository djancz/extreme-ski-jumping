/**
 * Persistent records (ADR-0014, M34): finished matches and the jump ledger
 * behind hill records, stored in SQLite via Node's built-in driver — no new
 * dependency, and the file survives every server restart by definition.
 *
 * What enters the store is only ever SERVER-VERIFIED history: jumps that
 * passed the full M31 re-sim gate inside a match that reached FINAL, scored
 * by the server's own FIS recomputation. Client claims never reach here.
 *
 * Timestamps are the server wall clock (an operational fact, not sim time —
 * the determinism bubble of `@esj/sim` ends at this process boundary).
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { MatchRecord, RecordCell } from '@esj/net';
import { SCORING_RULES } from '@esj/scoring';

export interface RecordedJump {
  pilot: string;
  hillId: string;
  distanceM: number;
  points: number;
  outcome: string;
}

export interface FinishedMatch {
  code: string;
  rounds: number;
  /** ISO-8601 UTC from the server clock (transport-glue boundary). */
  finishedAt: string;
  standings: { name: string; total: number }[];
  jumps: RecordedJump[];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jumps (
  hill_id     TEXT NOT NULL,
  pilot       TEXT NOT NULL,
  distance_m  REAL NOT NULL,
  points      REAL NOT NULL,
  outcome     TEXT NOT NULL,
  match_code  TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  rules       INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS jumps_hill_points ON jumps(hill_id, points DESC);
CREATE TABLE IF NOT EXISTS finished_matches (
  code        TEXT NOT NULL,
  rounds      INTEGER NOT NULL,
  standings   TEXT NOT NULL,
  finished_at TEXT NOT NULL
);
`;

export class RecordStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    // Stores from before the points had versions: everything in them is version 1.
    const columns = this.db.prepare('PRAGMA table_info(jumps)').all() as { name: string }[];
    if (!columns.some((c) => c.name === 'rules'))
      this.db.exec('ALTER TABLE jumps ADD COLUMN rules INTEGER NOT NULL DEFAULT 1');
  }

  /** One atomic unit of history: a completed match and its scored jumps. */
  recordFinishedMatch(m: FinishedMatch): void {
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO finished_matches(code, rounds, standings, finished_at) VALUES (?,?,?,?)',
        )
        .run(m.code, m.rounds, JSON.stringify(m.standings), m.finishedAt);
      const jump = this.db.prepare(
        'INSERT INTO jumps(hill_id, pilot, distance_m, points, outcome, match_code, finished_at, rules) VALUES (?,?,?,?,?,?,?,?)',
      );
      for (const j of m.jumps)
        jump.run(
          j.hillId,
          j.pilot,
          j.distanceM,
          j.points,
          j.outcome,
          m.code,
          m.finishedAt,
          SCORING_RULES,
        );
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** All-time hill record, server-verified jumps only, best points first. Points given
   *  by older scoring rules stay in the store and out of the list. */
  hillTop(hillId: string, limit = 10): RecordCell[] {
    return this.db
      .prepare(
        `SELECT pilot, distance_m, points, outcome, finished_at FROM jumps
         WHERE hill_id = ? AND rules = ? ORDER BY points DESC, finished_at ASC LIMIT ?`,
      )
      .all(hillId, SCORING_RULES, limit)
      .map((r) => {
        const row = r as Record<string, string | number>;
        return {
          pilot: String(row.pilot),
          distanceM: Number(row.distance_m),
          points: Number(row.points),
          outcome: String(row.outcome),
          finishedAt: String(row.finished_at),
        };
      });
  }

  recentMatches(limit = 10): MatchRecord[] {
    return this.db
      .prepare(
        'SELECT code, rounds, standings, finished_at FROM finished_matches ORDER BY finished_at DESC, rowid DESC LIMIT ?',
      )
      .all(limit)
      .map((r) => {
        const row = r as Record<string, string | number>;
        return {
          code: String(row.code),
          rounds: Number(row.rounds),
          finishedAt: String(row.finished_at),
          standings: JSON.parse(String(row.standings)) as MatchRecord['standings'],
        };
      });
  }

  close(): void {
    this.db.close();
  }
}
