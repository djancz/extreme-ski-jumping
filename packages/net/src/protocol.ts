/**
 * Multiplayer protocol `esj-mp-v1` (ADR-0014). Pure and dependency-free: both
 * the game client and the server validate every inbound message through the
 * same functions, so a malformed or hostile frame can never reach game logic.
 *
 * Wire format: one JSON object per WebSocket text frame, discriminated by `t`.
 * Versioned deliberately — an incompatible server must reject with `proto`,
 * never misinterpret bytes. Room joins arrive as `join`; future rounds will
 * carry `esj-replay-v1` documents as the submission payload.
 */

export const PROTOCOL_ID = 'esj-mp-v1';

/** Room codes: 5 chars from an ambiguity-free alphabet (no I/O/0/1). */
export const ROOM_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/;

export const NAME_MAX = 24;

export interface MpPlayer {
  id: string;
  name: string;
}

export type MpErrorCode =
  'bad-message' | 'unknown-room' | 'room-full' | 'already-in-room' | 'offline';

// ── client → server ─────────────────────────────────────────────────────────

export type ClientMsg =
  { t: 'create'; name: string } | { t: 'join'; code: string; name: string } | { t: 'leave' };

// ── server → client ─────────────────────────────────────────────────────────

export type ServerMsg =
  | { t: 'welcome'; id: string }
  | {
      t: 'room';
      code: string;
      /** Your connection id, so the UI can highlight "you" in the roster. */
      youId: string;
      players: MpPlayer[];
      spectators: MpPlayer[];
    }
  | { t: 'left' }
  | { t: 'error'; code: MpErrorCode; message: string };

/** Trim, cap and sanitize a display name; fallback when nothing usable remains. */
export function sanitizeName(raw: unknown, fallback = 'Pilot'): string {
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex -- stripping control chars is the point
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (clean.length === 0) return fallback;
  return clean.slice(0, NAME_MAX);
}

export function isRoomCode(v: unknown): v is string {
  return typeof v === 'string' && ROOM_CODE_RE.test(v.toUpperCase());
}

function str(v: unknown): v is string {
  return typeof v === 'string';
}

/** Parse one inbound client frame. Null on anything malformed (never throws). */
export function parseClientMessage(raw: string): ClientMsg | null {
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const m = o as Record<string, unknown>;
  switch (m['t']) {
    case 'create':
      return str(m['name']) ? { t: 'create', name: sanitizeName(m['name']) } : null;
    case 'join':
      return str(m['name']) && isRoomCode(m['code'])
        ? { t: 'join', code: (m['code'] as string).toUpperCase(), name: sanitizeName(m['name']) }
        : null;
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}

/** Parse one inbound server frame (client side). Null on anything malformed. */
export function parseServerMessage(raw: string): ServerMsg | null {
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const m = o as Record<string, unknown>;
  switch (m['t']) {
    case 'welcome':
      return str(m['id']) ? { t: 'welcome', id: m['id'] } : null;
    case 'room': {
      const roster = (v: unknown): MpPlayer[] | null => {
        if (!Array.isArray(v)) return null;
        const out: MpPlayer[] = [];
        for (const p of v) {
          if (typeof p !== 'object' || p === null) return null;
          const q = p as Record<string, unknown>;
          if (!str(q['id']) || !str(q['name'])) return null;
          out.push({ id: q['id'], name: q['name'] });
        }
        return out;
      };
      if (!str(m['code']) || !str(m['youId'])) return null;
      const players = roster(m['players']);
      const spectators = roster(m['spectators']);
      if (!players || !spectators) return null;
      return {
        t: 'room',
        code: m['code'],
        youId: m['youId'],
        players,
        spectators,
      };
    }
    case 'left':
      return { t: 'left' };
    case 'error': {
      const codes: MpErrorCode[] = [
        'bad-message',
        'unknown-room',
        'room-full',
        'already-in-room',
        'offline',
      ];
      const code = m['code'];
      return str(code) && (codes as string[]).includes(code)
        ? { t: 'error', code: code as MpErrorCode, message: str(m['message']) ? m['message'] : '' }
        : null;
    }
    default:
      return null;
  }
}
