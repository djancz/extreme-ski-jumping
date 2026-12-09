/**
 * Room book — the pure heart of the server (ADR-0014). No sockets, no time,
 * no randomness: every mutation returns the room codes whose rosters changed,
 * and the transport layer in main.ts is responsible for broadcasting fresh
 * snapshots to exactly those rooms. Fully unit-testable.
 *
 * M29 scope: presence only (lobby rosters). Rounds, submissions and re-sim
 * validation attach to this same book in the following milestones.
 */
import { isRoomCode, type MpErrorCode, type MpPlayer } from '@esj/net';

export const MAX_PLAYERS = 8;
export const MAX_SPECTATORS = 32;

export interface Room {
  code: string;
  /** Join order — stable rosters, no churn on updates. */
  players: MpPlayer[];
  spectators: MpPlayer[];
}

export type JoinResult = { ok: true; code: string } | { ok: false; error: MpErrorCode };

export class RoomBook {
  private readonly rooms = new Map<string, Room>();
  /** connId → room code (players and spectators alike). */
  private readonly membership = new Map<string, string>();

  /** Create a room with its host as first player. `code` is injected (crypto
   *  upstream, deterministic in tests) and must satisfy the protocol format. */
  create(connId: string, name: string, code: string): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    if (!isRoomCode(code) || this.rooms.has(code)) return { ok: false, error: 'room-full' }; // collision: caller regenerates
    const room: Room = {
      code: code.toUpperCase(),
      players: [{ id: connId, name }],
      spectators: [],
    };
    this.rooms.set(room.code, room);
    this.membership.set(connId, room.code);
    return { ok: true, code: room.code };
  }

  join(connId: string, name: string, code: string): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return { ok: false, error: 'unknown-room' };
    if (room.players.length < MAX_PLAYERS) {
      room.players.push({ id: connId, name });
    } else if (room.spectators.length < MAX_SPECTATORS) {
      room.spectators.push({ id: connId, name });
    } else {
      return { ok: false, error: 'room-full' };
    }
    this.membership.set(connId, room.code);
    return { ok: true, code: room.code };
  }

  /** Join as spectator even when player slots remain (invite-link spectating). */
  joinSpectator(connId: string, name: string, code: string): JoinResult {
    if (this.membership.has(connId)) return { ok: false, error: 'already-in-room' };
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return { ok: false, error: 'unknown-room' };
    if (room.spectators.length >= MAX_SPECTATORS) return { ok: false, error: 'room-full' };
    room.spectators.push({ id: connId, name });
    this.membership.set(connId, room.code);
    return { ok: true, code: room.code };
  }

  /** Remove a connection; returns the affected room code (empty rooms are
   *  deleted) or null when the connection was not in any room. */
  leave(connId: string): string | null {
    const code = this.membership.get(connId);
    if (!code) return null;
    this.membership.delete(connId);
    const room = this.rooms.get(code);
    if (!room) return code;
    room.players = room.players.filter((p) => p.id !== connId);
    room.spectators = room.spectators.filter((p) => p.id !== connId);
    if (room.players.length === 0 && room.spectators.length === 0) this.rooms.delete(code);
    return code;
  }

  roomOf(connId: string): string | null {
    return this.membership.get(connId) ?? null;
  }

  snapshot(code: string): Room | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    return {
      code: room.code,
      players: [...room.players],
      spectators: [...room.spectators],
    };
  }

  /** Every connection that must hear about this room's changes. */
  members(code: string): MpPlayer[] {
    const room = this.rooms.get(code);
    if (!room) return [];
    return [...room.players, ...room.spectators];
  }
}
