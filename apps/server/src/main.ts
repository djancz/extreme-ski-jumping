/**
 * Multiplayer server entry (ADR-0014, M29 slice: rooms + lobbies).
 * Node-native TypeScript: `pnpm dev:server` → ws://0.0.0.0:8787/mp + GET /healthz.
 *
 * Topology: one HTTP port carries the health probe and the WebSocket upgrade
 * (path `/mp`, optional `?spectate=1`). All game logic lives in the pure
 * `RoomBook`; this file is transport glue only. `ws` is a declared trade-off
 * dependency (minimal, framework-free). No simulation runs here yet — re-sim
 * validation lands in the next milestone; M29 moves presence only, so nothing
 * on this socket is competition-relevant data yet.
 */
import { createServer } from 'node:http';
import { randomInt, randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { parseClientMessage, type ServerMsg } from '@esj/net';
import { RoomBook } from './rooms.ts';

const PORT = Number(process.env['ESJ_PORT'] ?? 8787);
const HOST = process.env['ESJ_BIND'] ?? '0.0.0.0';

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

const http = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ noServer: true });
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

function broadcast(code: string): void {
  const room = book.snapshot(code);
  if (!room) return;
  for (const m of book.members(code)) {
    const ws = sockets.get(m.id);
    if (ws)
      send(ws, {
        t: 'room',
        code: room.code,
        youId: m.id,
        players: room.players,
        spectators: room.spectators,
      });
  }
}

wss.on('connection', (ws: WebSocket, spectate: boolean) => {
  const id = randomUUID();
  sockets.set(id, ws);
  send(ws, { t: 'welcome', id });

  ws.on('message', (data: Buffer | string) => {
    const msg = parseClientMessage(String(data));
    if (!msg) {
      send(ws, { t: 'error', code: 'bad-message', message: 'malformed protocol frame' });
      return;
    }
    if (msg.t === 'create') {
      const r = book.create(id, msg.name, newCode(book));
      if (r.ok) broadcast(r.code);
      else send(ws, { t: 'error', code: r.error, message: 'cannot create room' });
    } else if (msg.t === 'join') {
      const r = spectate
        ? book.joinSpectator(id, msg.name, msg.code)
        : book.join(id, msg.name, msg.code);
      if (r.ok) broadcast(r.code);
      else
        send(ws, {
          t: 'error',
          code: r.error,
          message: r.error === 'unknown-room' ? `no room ${msg.code} on this server` : r.error,
        });
    } else {
      const code = book.leave(id);
      send(ws, { t: 'left' });
      if (code) broadcast(code);
    }
  });

  ws.on('close', () => {
    sockets.delete(id);
    const code = book.leave(id);
    if (code) broadcast(code);
  });
});

http.listen(PORT, HOST, () => {
  console.log(
    `[esj-server] esj-mp-v1 on ws://${HOST}:${PORT}/mp · health http://${HOST}:${PORT}/healthz`,
  );
});
