/**
 * Multiplayer server entry (ADR-0014; M29 lobby, M30 rounds & submissions,
 * M31 re-sim validation, M32 reconnects). Node-native TypeScript:
 * `pnpm dev:server` → ws://0.0.0.0:8787/mp + GET /healthz.
 *
 * Topology: one HTTP port carries the health probe and the WebSocket upgrade
 * (path `/mp`, optional `?spectate=1`). All state lives in the pure
 * `RoomBook` / `MatchBook`; this file is transport glue only. `ws` is the
 * declared trade-off dependency (minimal, framework-free).
 *
 * Trust story (honest, per ADR-0014): submissions must decode through the
 * strict replay v1 decoder, describe themselves consistently, re-simulate
 * through the production physics within measured tolerances, and their FIS
 * score is RECOMPUTED here with the same pure ruleset the client uses — the
 * re-sim's landing verdict is authoritative, so standings numbers are fair
 * even when a borderline call differs from the jumper's HUD.
 *
 * Reconnect story (M32): pilots play under a SEAT id — a server-issued
 * session token echoed in every `room` frame. A dropped socket marks the
 * seat disconnected (the board survives, the match moves past their turns);
 * a `join` carrying the token reclaims the seat. Explicit `leave` releases
 * the seat forever. Spectators are ephemeral by design.
 */
import { createServer } from 'node:http';
import { randomInt, randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { isRoomCode, parseClientMessage, type ServerMsg } from '@esj/net';
import { RoomBook } from './rooms.ts';
import { MatchBook } from './matches.ts';
import { verifySubmission } from './matchscore.ts';
import { RecordStore } from './records.ts';

const PORT = Number(process.env['ESJ_PORT'] ?? 8787);
const HOST = process.env['ESJ_BIND'] ?? '0.0.0.0';
/** M34 history file (SQLite via `node:sqlite` — zero added deps). Relative
 *  paths resolve against the server's cwd (`apps/server`), which is what
 *  `pnpm dev:server` and the compose image both set. */
const DB_PATH = process.env['ESJ_DB'] ?? 'data/esj-mp.db';
const records = new RecordStore(DB_PATH);
// A 22 s mouse-flown jump is ~400 KB canonical JSON; submissions ride that
// plus flight samples. 4 MB frames keep hostile payloads bounded.
const MAX_FRAME_BYTES = 4_000_000;

// Room-code alphabet must match @esj/net ROOM_CODE_RE (no I/O/0/1).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode(book: RoomBook): string {
  for (let i = 0; i < 20; i++) {
    let code = '';
    for (let j = 0; j < 5; j++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!book.snapshot(code)) return code;
  }
  throw new Error('room code space exhausted (impossible at hobby scale)');
}

const book = new RoomBook();
const matches = new MatchBook();
/** Process-lifetime id (rooms live exactly as long as this process does).
 *  Sent in every `welcome` so a client can tell "wrong code" apart from
 *  "the server restarted and forgot the room" — see @esj/net welcome.boot. */
const BOOT_ID = randomUUID();

const http = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
http.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (url.pathname !== '/mp') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, url.searchParams.has('spectate'));
  });
});

function send(ws: WebSocket, msg: ServerMsg): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

const sockets = new Map<string, WebSocket>();
/** Live-feed pacing guard per connection (transport glue may watch clocks). */
const lastPoseAt = new Map<string, number>();
/** Records-query pacing guard (M34), same reasoning. */
const lastQueryAt = new Map<string, number>();

/** M34: file a completed match in the persistent history. The wall clock and
 *  file IO belong to this transport-glue layer; the DATA is pure server
 *  verdicts — cells that passed the M31 re-sim gate, names from the roster.
 *  A failed write must not kill the live match: log loudly, keep playing. */
function recordFinished(code: string): void {
  const room = book.snapshot(code);
  if (!room) return;
  const data = matches.recordData(code, room.players);
  if (!data) return;
  try {
    records.recordFinishedMatch({ code, finishedAt: new Date().toISOString(), ...data });
    console.log(`[esj-server] history: match ${code} recorded (${data.jumps.length} jumps)`);
  } catch (e) {
    console.error(`[esj-server] history write FAILED for ${code}: ${String(e)}`);
  }
}

/** Push fresh roster + match state to every LIVE connection in a room. */
function broadcast(code: string): void {
  const room = book.snapshot(code);
  if (!room) return;
  matches.sync(code, room.players);
  const match = matches.view(code, room.players);
  for (const c of book.connections(code)) {
    const ws = sockets.get(c.connId);
    if (!ws) continue;
    // Match first: the client's turn-driven auto-restart must never observe
    // a fresh roster alongside a stale match (room-then-match ordering used
    // to reopen the current turn for one frame after its own submission).
    if (match) send(ws, { t: 'match', code: room.code, match });
    send(ws, {
      t: 'room',
      code: room.code,
      youId: c.youId,
      ...(c.session ? { session: c.session } : {}),
      ...(room.traits ? { traits: true } : {}),
      players: room.players,
      spectators: room.spectators,
    });
  }
}

type MpErr = Extract<ServerMsg, { t: 'error' }>['code'];

function fail(ws: WebSocket, code: MpErr, message: string): void {
  console.warn(`[esj-server] refused: ${code}: ${message}`);
  send(ws, { t: 'error', code, message });
}

wss.on('connection', (ws: WebSocket, spectate: boolean) => {
  const id = randomUUID();
  sockets.set(id, ws);
  send(ws, { t: 'welcome', id, boot: BOOT_ID });

  ws.on('message', (data: Buffer | string) => {
    const msg = parseClientMessage(String(data));
    if (!msg) {
      // Log enough to diagnose without dumping payloads (LAN dev tool honesty).
      const raw = String(data);
      console.warn(
        `[esj-server] bad-message from ${id}: ${raw.length} bytes, head: ${raw.slice(0, 120)}`,
      );
      fail(ws, 'bad-message', 'malformed protocol frame');
      return;
    }
    switch (msg.t) {
      case 'create': {
        const r = book.create(id, msg.name, newCode(book), randomUUID(), msg.traits);
        if (!r.ok) return fail(ws, r.error, 'cannot create room');
        if (msg.jumper) book.setJumper(id, msg.jumper);
        console.log(`[esj-server] room ${r.code} created by ${msg.name}`);
        // Match state exists only after a sync; rounds are the host's wish.
        const room = book.snapshot(r.code);
        if (room) matches.sync(room.code, room.players);
        if (msg.rounds) matches.setRounds(r.code, msg.rounds);
        broadcast(r.code);
        break;
      }
      case 'join': {
        // Well-formed protocol, nonsense alphabet → honest room-not-found,
        // never the protocol-error red herring.
        if (!isRoomCode(msg.code))
          return fail(
            ws,
            'unknown-room',
            `no room ${msg.code} — codes are 5 chars without I/O/0/1`,
          );
        if (msg.session && !spectate) {
          // M32 seat reclaim: the token must name this room and the seat must
          // still exist. A stale token (released by leave, lost with a server
          // restart) answers honestly so the client can rejoin as new.
          const r = book.reclaim(id, msg.session, msg.code);
          if (!r.ok)
            return fail(
              ws,
              r.error,
              r.error === 'bad-session'
                ? `no seat to reclaim in ${msg.code} — join fresh and lose nothing but an old badge`
                : r.error,
            );
          for (const evicted of r.evicted) {
            const old = sockets.get(evicted);
            if (!old) continue;
            send(old, {
              t: 'error',
              code: 'seat-taken',
              message: 'a newer connection took this seat',
            });
            sockets.delete(evicted);
            old.close();
          }
          if (msg.jumper) book.setJumper(id, msg.jumper);
          console.log(`[esj-server] ${msg.name} reclaimed their seat in ${r.code}`);
          broadcast(r.code);
          break;
        }
        const r = spectate
          ? book.joinSpectator(id, msg.name, msg.code)
          : book.join(id, msg.name, msg.code, randomUUID());
        if (!r.ok)
          return fail(
            ws,
            r.error,
            r.error === 'unknown-room' ? `no room ${msg.code} on this server` : r.error,
          );
        if (msg.jumper) book.setJumper(id, msg.jumper);
        console.log(
          `[esj-server] ${msg.name} joined ${r.code} as ${spectate ? 'spectator' : 'player'}`,
        );
        broadcast(r.code);
        break;
      }
      case 'jumper': {
        const code = book.setJumper(id, msg.jumper);
        if (code) broadcast(code);
        break;
      }
      case 'ready': {
        const code = book.roomOf(id);
        const seat = book.seatOf(id);
        if (!code || !seat) return fail(ws, 'not-in-room', 'join a room first');
        matches.ready(code, seat);
        broadcast(code);
        break;
      }
      case 'rematch': {
        const code = book.roomOf(id);
        if (!code) return fail(ws, 'not-in-room', 'join a room first');
        matches.rematch(code);
        broadcast(code);
        break;
      }
      case 'submit': {
        const code = book.roomOf(id);
        const seat = book.seatOf(id);
        if (!code || !seat) return fail(ws, 'not-in-room', 'join a room first');
        const traits = book.snapshot(code)?.traits ?? false;
        const scored = verifySubmission(msg.replay, msg.score, msg.physics, traits);
        if (!scored.ok)
          return fail(
            ws,
            scored.error,
            `${'detail' in scored && scored.detail ? scored.detail : 'submission rejected'} (room ${code})`,
          );
        const accepted = matches.submit(code, seat, scored.entry);
        if (!accepted.ok) return fail(ws, accepted.error, 'submission refused');
        if (accepted.justFinished) recordFinished(code);
        broadcast(code);
        break;
      }
      case 'leave': {
        const code = book.leave(id);
        send(ws, { t: 'left' });
        if (code) broadcast(code);
        break;
      }
      case 'records': {
        // M34 history query: read-only, from the persistent store. Answered
        // for any connection (a solo pilot may browse hill records without
        // a room); throttled so a spammer cannot make SQLite a hotspot.
        const now = Date.now();
        const last = lastQueryAt.get(id);
        if (last !== undefined && now - last < 250) break;
        lastQueryAt.set(id, now);
        send(ws, {
          t: 'records',
          hill: msg.hill,
          top: records.hillTop(msg.hill),
          recent: records.recentMatches(),
        });
        break;
      }
      case 'pose': {
        // Live spectating (M33): ephemeral relay. Silent drops by design —
        // a pose from anyone not on turn, or between rooms, is worthless
        // chatter, not a rule violation worth an error frame.
        const code = book.roomOf(id);
        const seat = book.seatOf(id);
        if (!code || !seat) break;
        const now = Date.now();
        const last = lastPoseAt.get(id);
        if (last !== undefined && now - last < 40) break; // ≤25 frames/s per connection
        lastPoseAt.set(id, now);
        if (matches.turnOf(code) !== seat) break; // only the current jumper streams
        const frame = JSON.stringify({
          t: 'pose',
          code,
          from: seat,
          hillId: msg.hillId,
          phase: msg.phase,
          s: msg.s,
        } satisfies ServerMsg);
        for (const c of book.connections(code)) {
          if (c.connId === id) continue;
          const peer = sockets.get(c.connId);
          if (peer?.readyState === WebSocket.OPEN) peer.send(frame);
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    sockets.delete(id);
    lastPoseAt.delete(id);
    lastQueryAt.delete(id);
    // Pilots keep their seat (disconnected, board intact, turns skipped);
    // spectators are simply gone.
    const code = book.markDisconnected(id);
    if (code) broadcast(code);
  });
});

http.listen(PORT, HOST, () => {
  console.log(
    `[esj-server] esj-mp-v1 on ws://${HOST}:${PORT}/mp · health http://${HOST}:${PORT}/healthz`,
  );
  console.log(`[esj-server] history store: ${DB_PATH} · boot ${BOOT_ID}`);
});
