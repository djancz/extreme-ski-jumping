/**
 * Match engine (ADR-0014, M30): the pure round/turn/standings machine that
 * rides on top of the RoomBook rosters. The transport layer calls `sync` on
 * every roster change and mirrors every phase change to the room as one
 * `match` message. No sockets, no time, no randomness — unit-testable.
 *
 * Fairness: turn order is the match roster order rotated by the round index,
 * so nobody always jumps first. A round completes when every current player
 * has submitted; the match ends after `rounds` rounds. A lone pilot may play
 * a solo match (honest practice, no opponents to beat).
 */
import type { MatchEntryCell, MatchRow, MatchView, MpPlayer, MpErrorCode } from '@esj/net';

export const MAX_ROUNDS = 5;

interface MatchState {
  phase: 'waiting' | 'round' | 'final';
  rounds: number;
  /** 0-based completed/current round index. */
  roundIdx: number;
  /** Player ids in match order; joiners append, leavers vanish. */
  order: string[];
  ready: Set<string>;
  entries: Map<string, MatchEntryCell[]>;
  turnId: string | null;
}

export type SubmitResult = { ok: true } | { ok: false; error: MpErrorCode };

export class MatchBook {
  private readonly matches = new Map<string, MatchState>();

  /** Keep a match alongside each non-empty room and reflect roster churn. */
  sync(code: string, players: MpPlayer[]): void {
    if (players.length === 0) {
      this.matches.delete(code);
      return;
    }
    let m = this.matches.get(code);
    if (!m) {
      m = {
        phase: 'waiting',
        rounds: 3,
        roundIdx: 0,
        order: [],
        ready: new Set(),
        entries: new Map(),
        turnId: null,
      };
      this.matches.set(code, m);
    }
    const ids = new Set(players.map((p) => p.id));
    m.order = m.order.filter((id) => ids.has(id));
    for (const p of players) if (!m.order.includes(p.id)) m.order.push(p.id);
    for (const id of m.ready) if (!ids.has(id)) m.ready.delete(id);
    // A match always reflects the room's configured length while waiting.
    if (m.phase !== 'waiting' && m.turnId !== null && !ids.has(m.turnId)) {
      m.turnId = this.nextTurn(m, ids);
      if (m.turnId === null) this.advance(m, ids);
    }
  }

  setRounds(code: string, rounds: number): void {
    const m = this.matches.get(code);
    if (m && m.phase === 'waiting')
      m.rounds = Math.max(1, Math.min(MAX_ROUNDS, Math.round(rounds)));
  }

  /** Record readiness; when the whole roster is ready, the match starts. */
  ready(code: string, playerId: string): void {
    const m = this.matches.get(code);
    if (!m || m.phase !== 'waiting' || !m.order.includes(playerId)) return;
    m.ready.add(playerId);
    if (m.ready.size >= m.order.length) {
      m.phase = 'round';
      m.roundIdx = 0;
      m.turnId = this.nextTurn(m, new Set(m.order));
    }
  }

  /** Reset to the waiting phase keeping the roster (play again). */
  rematch(code: string): void {
    const m = this.matches.get(code);
    if (!m) return;
    m.phase = 'waiting';
    m.roundIdx = 0;
    m.turnId = null;
    m.ready.clear();
    m.entries.clear();
  }

  submit(code: string, playerId: string, cell: MatchEntryCell): SubmitResult {
    const m = this.matches.get(code);
    if (!m || m.phase !== 'round' || m.turnId === null) return { ok: false, error: 'not-in-match' };
    if (m.turnId !== playerId) return { ok: false, error: 'not-your-turn' };
    const list = m.entries.get(playerId) ?? [];
    list.push(cell);
    m.entries.set(playerId, list);
    m.turnId = null;
    this.advance(m, new Set(m.order));
    return { ok: true };
  }

  view(code: string, players: MpPlayer[]): MatchView | null {
    const m = this.matches.get(code);
    if (!m) return null;
    const nameOf = new Map(players.map((p) => [p.id, p.name]));
    const columns = m.phase === 'final' ? m.rounds : Math.max(1, m.roundIdx + 1);
    const rows: MatchRow[] = m.order
      .filter((id) => nameOf.has(id))
      .map((id) => {
        const entries = m.entries.get(id) ?? [];
        const cells: (MatchEntryCell | null)[] = [];
        for (let i = 0; i < columns; i++) cells.push(entries[i] ?? null);
        return {
          playerId: id,
          name: nameOf.get(id) ?? '?',
          entries: cells,
          total: entries.reduce((s, e) => s + e.points, 0),
        };
      });
    // Standings: server-recomputed points, ties keep match order.
    rows.sort((a, b) => b.total - a.total);
    return {
      phase: m.phase,
      round: Math.min(m.roundIdx + 1, m.rounds),
      rounds: m.rounds,
      turnId: m.turnId,
      ready: [...m.ready],
      rows,
    };
  }

  /** First player (rotation by round) without an entry for the current round. */
  private nextTurn(m: MatchState, roster: Set<string>): string | null {
    const n = m.order.length;
    for (let k = 0; k < n; k++) {
      const id = m.order[(k + m.roundIdx) % n]!;
      if (!roster.has(id)) continue;
      const played = (m.entries.get(id) ?? []).length;
      if (played > m.roundIdx) continue;
      return id;
    }
    return null;
  }

  private advance(m: MatchState, roster: Set<string>): void {
    m.turnId = this.nextTurn(m, roster);
    if (m.turnId !== null) return;
    // Round complete.
    m.roundIdx++;
    if (m.roundIdx >= m.rounds) {
      m.phase = 'final';
      return;
    }
    m.turnId = this.nextTurn(m, roster);
    if (m.turnId === null && m.phase !== 'final') {
      // Empty roster mid-match: wait until someone can jump again.
      m.phase = 'waiting';
      m.ready.clear();
    }
  }
}
