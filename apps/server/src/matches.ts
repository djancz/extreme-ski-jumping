/**
 * Match engine (ADR-0014, M30 rounds & submissions, M32 reconnects): the pure
 * round/turn/standings machine that rides on top of the RoomBook rosters. The
 * transport layer calls `sync` on every roster change and mirrors every phase
 * change to the room as one `match` message. No sockets, no time, no
 * randomness — unit-testable.
 *
 * Fairness: turn order is the match roster order rotated by the round index,
 * so nobody always jumps first. A round completes when every CONNECTED player
 * has submitted; the match ends after `rounds` rounds. A lone pilot may play
 * a solo match (honest practice, no opponents to beat).
 *
 * Disconnect honesty (M32): entries belong to the seat, so a dropped pilot
 * keeps their standing on the board. Turns skip disconnected seats — a
 * missing jumper yields their turn instead of stalling the comp (like a real
 * missed call), and reclaiming the seat mid-match puts them back in rotation.
 * If nobody is connected the round stays open rather than being silently
 * burned.
 */
import type { MatchEntryCell, MatchRow, MatchView, MpPlayer, MpErrorCode } from '@esj/net';

export const MAX_ROUNDS = 5;

interface MatchState {
  phase: 'waiting' | 'round' | 'final';
  rounds: number;
  /** 0-based completed/current round index. */
  roundIdx: number;
  /** Seat ids in match order; joiners append, leavers vanish. */
  order: string[];
  /** Seat ids with a live connection — maintained by `sync`. */
  online: Set<string>;
  ready: Set<string>;
  /** seat id → round index → scored jump. Keyed by round (not submission
   *  order) because disconnected pilots skip rounds and joiners arrive
   *  mid-match — every cell must sit in its true round column. */
  entries: Map<string, Map<number, ScoredCell>>;
  turnId: string | null;
}

/** A scored cell plus the hill it was jumped on — the extra field lives only
 *  inside the server (the match view ships plain cells); persistence (M34)
 *  needs it to file each jump under the right hill. */
export type ScoredCell = MatchEntryCell & { hillId: string };

export type SubmitResult = { ok: true; justFinished: boolean } | { ok: false; error: MpErrorCode };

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
        online: new Set(),
        ready: new Set(),
        entries: new Map(),
        turnId: null,
      };
      this.matches.set(code, m);
    }
    const ids = new Set(players.map((p) => p.id));
    m.online = new Set(players.filter((p) => p.connected !== false).map((p) => p.id));
    m.order = m.order.filter((id) => ids.has(id));
    for (const p of players) if (!m.order.includes(p.id)) m.order.push(p.id);
    for (const id of m.ready) if (!ids.has(id)) m.ready.delete(id);
    // A disconnect during someone's turn hands it over; their round is skipped
    // and their board survives.
    if (m.phase === 'round' && m.turnId !== null && !m.online.has(m.turnId)) this.advance(m);
  }

  setRounds(code: string, rounds: number): void {
    const m = this.matches.get(code);
    if (m && m.phase === 'waiting')
      m.rounds = Math.max(1, Math.min(MAX_ROUNDS, Math.round(rounds)));
  }

  /** Whose jump the room is waiting for (live-feed gate, M33) — O(1), no view build. */
  turnOf(code: string): string | null {
    const m = this.matches.get(code);
    return m && m.phase === 'round' ? m.turnId : null;
  }

  /** Record readiness; when every connected pilot is ready, the match starts.
   *  A match PAUSED by total dropout resumes on the same round: only `rematch`
   *  rewinds rounds, so the round counter belongs to the match, not the phase. */
  ready(code: string, playerId: string): void {
    const m = this.matches.get(code);
    if (!m || m.phase !== 'waiting' || !m.order.includes(playerId)) return;
    m.ready.add(playerId);
    if (this.canStart(m)) {
      m.phase = 'round';
      m.turnId = this.nextTurn(m);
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

  submit(code: string, playerId: string, cell: ScoredCell): SubmitResult {
    const m = this.matches.get(code);
    if (!m || m.phase !== 'round' || m.turnId === null) return { ok: false, error: 'not-in-match' };
    if (m.turnId !== playerId) return { ok: false, error: 'not-your-turn' };
    const rounds = m.entries.get(playerId) ?? new Map<number, ScoredCell>();
    rounds.set(m.roundIdx, cell);
    m.entries.set(playerId, rounds);
    m.turnId = null;
    return { ok: true, justFinished: this.advance(m) === 'final' };
  }

  /** Everything the persistent history (M34) keeps about a finished match:
   *  standings in display order, and every scored jump with its hill. The
   *  caller (transport glue) supplies the live roster for names, exactly as
   *  `view` does; the timestamp is the server clock at the caller's boundary. */
  recordData(
    code: string,
    players: MpPlayer[],
  ): {
    rounds: number;
    standings: { name: string; total: number }[];
    jumps: { pilot: string; hillId: string; distanceM: number; points: number; outcome: string }[];
  } | null {
    const m = this.matches.get(code);
    if (!m) return null;
    const nameOf = new Map(players.map((p) => [p.id, p.name]));
    const standings: { name: string; total: number }[] = [];
    const jumps: {
      pilot: string;
      hillId: string;
      distanceM: number;
      points: number;
      outcome: string;
    }[] = [];
    for (const id of m.order) {
      const name = nameOf.get(id);
      if (!name) continue; // seat released — history keeps the pilots of the board
      const rounds = m.entries.get(id);
      if (!rounds) continue;
      let total = 0;
      for (const e of rounds.values()) {
        total += e.points;
        jumps.push({
          pilot: name,
          hillId: e.hillId,
          distanceM: e.distanceM,
          points: e.points,
          outcome: e.outcome,
        });
      }
      standings.push({ name, total });
    }
    standings.sort((a, b) => b.total - a.total); // same rule the board shows
    return { rounds: m.rounds, standings, jumps };
  }

  view(code: string, players: MpPlayer[]): MatchView | null {
    const m = this.matches.get(code);
    if (!m) return null;
    const nameOf = new Map(players.map((p) => [p.id, p.name]));
    const connectedOf = new Map(players.map((p) => [p.id, p.connected !== false]));
    const columns = m.phase === 'final' ? m.rounds : Math.max(1, m.roundIdx + 1);
    const rows: MatchRow[] = m.order
      .filter((id) => nameOf.has(id))
      .map((id) => {
        const rounds = m.entries.get(id);
        const cells: (MatchEntryCell | null)[] = [];
        for (let i = 0; i < columns; i++) {
          const c = rounds?.get(i);
          // Internal cells carry `hillId` for persistence; the wire cell
          // (M30 format) does not — strip it here.
          cells.push(c ? { distanceM: c.distanceM, points: c.points, outcome: c.outcome } : null);
        }
        let total = 0;
        for (const e of rounds?.values() ?? []) total += e.points;
        return {
          playerId: id,
          name: nameOf.get(id) ?? '?',
          entries: cells,
          total,
          ...(connectedOf.get(id) === false ? { connected: false } : {}),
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

  /** A match starts once at least one pilot is connected and all of those
   *  connected are ready — a disconnected seat cannot hold the lobby hostage. */
  private canStart(m: MatchState): boolean {
    if (m.online.size === 0) return false;
    for (const id of m.order) if (m.online.has(id) && !m.ready.has(id)) return false;
    return true;
  }

  /** First CONNECTED player (rotation by round) without an entry for the round. */
  private nextTurn(m: MatchState): string | null {
    const n = m.order.length;
    for (let k = 0; k < n; k++) {
      const id = m.order[(k + m.roundIdx) % n]!;
      if (!m.online.has(id)) continue;
      if (m.entries.get(id)?.has(m.roundIdx)) continue;
      return id;
    }
    return null;
  }

  /** Places the match state; returns the resulting phase (submit uses it to
   *  spot the FINAL transition — the narrowing before the call cannot see
   *  the mutation, so the truth travels through the return value). */
  private advance(m: MatchState): MatchState['phase'] {
    m.turnId = this.nextTurn(m);
    if (m.turnId !== null) return m.phase;
    if (m.online.size === 0) {
      // Nobody to jump: hold the current round open — a dropout must never
      // burn rounds off an absent pilot's board.
      m.phase = 'waiting';
      m.ready.clear();
      return m.phase;
    }
    // Round complete (connected pilots all submitted; absent seats skipped).
    m.roundIdx++;
    if (m.roundIdx >= m.rounds) {
      m.phase = 'final';
      return m.phase;
    }
    m.turnId = this.nextTurn(m);
    if (m.turnId === null && m.phase !== 'final') {
      // Everyone dropped mid-round: wait until someone can jump again.
      m.phase = 'waiting';
      m.ready.clear();
    }
    return m.phase;
  }
}
