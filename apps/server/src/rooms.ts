/**
 * Room book — the pure heart of the server (ADR-0014). No sockets, no time,
 * no randomness: every mutation returns what the transport layer must react
 * to, and main.ts is responsible for broadcasting fresh snapshots to exactly
 * those rooms. Fully unit-testable.
 *
 * Seat identity (M32 reconnects): a pilot's roster id is a SESSION token, not
 * a connection id. A socket close marks the seat disconnected but keeps the
 * player in the room — entries, order and readiness belong to the seat. The
 * pilot reclaims it by presenting the token in a new `join`; an explicit
 * `leave` releases it forever. Spectators are ephemeral (connection ids): a
 * watcher who drops simply watches again.
 */
import { isRoomCode, type MpErrorCode, type MpJumper, type MpPlayer } from '@esj/net';

export const MAX_PLAYERS = 8;
export const MAX_SPECTATORS = 32;

export interface Room {
  code: string;
  /** Join order — stable rosters, no churn on updates. Id = seat token. */
  players: MpPlayer[];
  /** Ephemeral watchers. Id = connection id. */
  spectators: MpPlayer[];
  /** Abilities count here; the host decides when creating the room. */
  traits: boolean;
}

export type JoinResult = { ok: true; code: string } | { ok: false; error: MpErrorCode };

/** Result of reclaiming a seat with a session token. `evicted` are connections
 *  that still held the seat (same token joined twice — newest wins). */
export type ReclaimResult =
  { ok: true; code: string; evicted: string[] } | { ok: false; error: MpErrorCode };

/** One live connection in a room, for per-connection broadcasts. */
export interface ConnView {
  connId: string;
  /** What this connection sees as `youId`: seat id for pilots. */
  youId: string;
  /** Session token for pilots (echoed so the client can (re)store it). */
  session: string | null;
}

interface Membership {
  code: string;
  /** Seat id for pilots, connection id for spectators. */
  seat: string;
  player: boolean;
}

export class RoomBook {
  private readonly rooms = new Map<string, Room>();
  /** connId → where it sits right now. */
  private readonly membership = new Map<string, Membership>();
  /** session token → room code, while the seat is (possibly offline) in a room. */
  private readonly sessions = new Map<string, string>();

  /** Create a room with its host as first player. `code` and `seatId` are
   *  injected upstream (crypto there, deterministic in tests). */
  create(connId: string, name: string, code: string, seatId: string, traits = false): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    if (!isRoomCode(code) || this.rooms.has(code)) return { ok: false, error: 'room-full' }; // collision: caller regenerates
    const room: Room = {
      code: code.toUpperCase(),
      players: [{ id: seatId, name, connected: true }],
      spectators: [],
      traits,
    };
    this.rooms.set(room.code, room);
    this.membership.set(connId, { code: room.code, seat: seatId, player: true });
    this.sessions.set(seatId, room.code);
    return { ok: true, code: room.code };
  }

  join(connId: string, name: string, code: string, seatId: string): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return { ok: false, error: 'unknown-room' };
    const offline = room.players.filter((p) => p.connected === false).length;
    const slots = MAX_PLAYERS - (room.players.length - offline);
    if (slots > 0) {
      room.players.push({ id: seatId, name, connected: true });
      this.sessions.set(seatId, room.code);
      this.membership.set(connId, { code: room.code, seat: seatId, player: true });
    } else if (room.spectators.length < MAX_SPECTATORS) {
      room.spectators.push({ id: connId, name });
      this.membership.set(connId, { code: room.code, seat: connId, player: false });
    } else {
      return { ok: false, error: 'room-full' };
    }
    return { ok: true, code: room.code };
  }

  /** Remember how a pilot's jumper looks; watchers have none. */
  setJumper(connId: string, jumper: MpJumper): string | null {
    const m = this.membership.get(connId);
    const player = m?.player && this.rooms.get(m.code)?.players.find((p) => p.id === m.seat);
    if (!m || !player) return null;
    player.jumper = jumper;
    return m.code;
  }

  /** Join as spectator even when player slots remain (invite-link spectating). */
  joinSpectator(connId: string, name: string, code: string): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return { ok: false, error: 'unknown-room' };
    if (room.spectators.length >= MAX_SPECTATORS) return { ok: false, error: 'room-full' };
    room.spectators.push({ id: connId, name });
    this.membership.set(connId, { code: room.code, seat: connId, player: false });
    return { ok: true, code: room.code };
  }

  /**
   * Reclaim a seat after a dropout: the session token must name this exact
   * room, and the seat must still be there (never explicitly left). The
   * player returns connected, keeping name, roster position and match id.
   */
  reclaim(connId: string, session: string, code: string): ReclaimResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    const roomCode = this.sessions.get(session);
    const room = roomCode ? this.rooms.get(roomCode) : undefined;
    const player = room?.players.find((p) => p.id === session);
    if (!room || !player || room.code !== code.toUpperCase())
      return { ok: false, error: 'bad-session' };
    const evicted: string[] = [];
    for (const [cid, m] of this.membership)
      if (m.seat === session) {
        evicted.push(cid);
        this.membership.delete(cid);
      }
    player.connected = true;
    this.membership.set(connId, { code: room.code, seat: session, player: true });
    return { ok: true, code: room.code, evicted };
  }

  /**
   * Socket closed without `leave`: pilots KEEP their seat (disconnected),
   * spectators vanish. Returns the affected room code or null.
   */
  markDisconnected(connId: string): string | null {
    const m = this.membership.get(connId);
    if (!m) return null;
    this.membership.delete(connId);
    const room = this.rooms.get(m.code);
    if (!room) return m.code;
    if (m.player) {
      const player = room.players.find((p) => p.id === m.seat);
      if (player) player.connected = false;
    } else {
      room.spectators = room.spectators.filter((p) => p.id !== connId);
    }
    this.deleteIfEmpty(room);
    return m.code;
  }

  /** Explicit departure: the seat is RELEASED — its session token dies with
   *  it, so a later rejoin cannot resurrect a deliberate goodbye. Returns the
   *  affected room code (empty rooms are deleted) or null. */
  leave(connId: string): string | null {
    const m = this.membership.get(connId);
    if (!m) return null;
    this.membership.delete(connId);
    const room = this.rooms.get(m.code);
    if (!room) return m.code;
    if (m.player) {
      room.players = room.players.filter((p) => p.id !== m.seat);
      this.sessions.delete(m.seat);
    } else {
      room.spectators = room.spectators.filter((p) => p.id !== connId);
    }
    this.deleteIfEmpty(room);
    return m.code;
  }

  private deleteIfEmpty(room: Room): void {
    if (room.players.length === 0 && room.spectators.length === 0) {
      this.rooms.delete(room.code);
      for (const [token, code] of this.sessions)
        if (code === room.code) this.sessions.delete(token);
    }
  }

  roomOf(connId: string): string | null {
    return this.membership.get(connId)?.code ?? null;
  }

  /** The seat id this connection plays under (match identity), or null. */
  seatOf(connId: string): string | null {
    return this.membership.get(connId)?.seat ?? null;
  }

  sessionOf(connId: string): string | null {
    const m = this.membership.get(connId);
    return m?.player ? m.seat : null;
  }

  snapshot(code: string): Room | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    return {
      code: room.code,
      players: room.players.map((p) => ({ ...p })),
      spectators: room.spectators.map((p) => ({ ...p })),
      traits: room.traits,
    };
  }

  /** Every LIVE connection in a room with what it must see as itself.
   *  Disconnected seats are intentionally absent — nobody to notify. */
  connections(code: string): ConnView[] {
    const out: ConnView[] = [];
    for (const [connId, m] of this.membership)
      if (m.code === code) out.push({ connId, youId: m.seat, session: m.player ? m.seat : null });
    return out;
  }
}
