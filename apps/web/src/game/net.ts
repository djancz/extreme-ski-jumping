/**
 * Multiplayer client (ADR-0014, M29 lobby slice). Presentation-only: like the
 * audio layer, it must never influence the simulation — it only reads intent
 * from the UI and reports presence from the server.
 *
 * Protocol `esj-mp-v1` messages are validated through `@esj/net` on both ends,
 * so a hostile or broken server frame cannot corrupt the UI state. The socket
 * connects lazily on the first create/join (a page without ?room= never opens
 * one), and a dead server degrades to a plain `offline` note, never a crash.
 */
import {
  parseServerMessage,
  type ClientMsg,
  type MatchView,
  type MpErrorCode,
  type MpPlayer,
  type ScoreClaim,
} from '@esj/net';

export interface MpSnapshot {
  connected: boolean;
  /** Room code we are in, or null while solo. */
  code: string | null;
  youId: string | null;
  players: MpPlayer[];
  spectators: MpPlayer[];
  /** M30 match state for the room (rounds, turn, standings). */
  match: MatchView | null;
  error: MpErrorCode | 'connecting' | null;
}

const SOLO: MpSnapshot = {
  connected: false,
  code: null,
  youId: null,
  players: [],
  spectators: [],
  match: null,
  error: null,
};

export class MpClient {
  private ws: WebSocket | null = null;
  private spectate = false;
  private pending: ClientMsg[] = [];
  private snap: MpSnapshot = SOLO;
  private readonly listeners = new Set<() => void>();

  /** React `useSyncExternalStore` pair. */
  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = (): MpSnapshot => this.snap;

  private notify(): void {
    this.snap = { ...this.snap };
    for (const cb of this.listeners) cb();
  }

  private serverUrl(spectate: boolean): string {
    // ?mpserver=host:port overrides the default (LAN/compose); ?room= join
    // links are handled by the engine at boot.
    const params = new URLSearchParams(window.location.search);
    const host = params.get('mpserver') ?? `${window.location.hostname}:8787`;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${host}/mp${spectate ? '?spectate=1' : ''}`;
  }

  private ensureSocket(spectate: boolean): void {
    if (this.ws && this.spectate === spectate) return;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.spectate = spectate;
    this.snap = { ...this.snap, error: 'connecting' };
    this.notify();
    const ws = new WebSocket(this.serverUrl(spectate));
    this.ws = ws;
    ws.onopen = (): void => {
      this.snap = { ...this.snap, connected: true, error: null };
      this.notify();
      for (const msg of this.pending) ws.send(JSON.stringify(msg));
      this.pending = [];
    };
    ws.onmessage = (ev: MessageEvent): void => {
      const msg = parseServerMessage(String(ev.data));
      if (!msg) return; // unknowable frame: stay honest-silent, never trust it
      if (msg.t === 'welcome') this.snap = { ...this.snap, youId: msg.id };
      else if (msg.t === 'room')
        this.snap = {
          ...this.snap,
          code: msg.code,
          youId: msg.youId,
          players: msg.players,
          spectators: msg.spectators,
          error: null,
        };
      else if (msg.t === 'left')
        this.snap = {
          ...this.snap,
          code: null,
          players: [],
          spectators: [],
          match: null,
          error: null,
        };
      else if (msg.t === 'match') this.snap = { ...this.snap, match: msg.match };
      else if (msg.t === 'error') this.snap = { ...this.snap, error: msg.code };
      this.notify();
    };
    ws.onclose = (): void => {
      if (this.ws !== ws) return; // replaced by a reconnect; stay quiet
      this.ws = null;
      this.snap = { ...SOLO, error: 'offline' };
      this.notify();
    };
    ws.onerror = (): void => {
      // onclose follows onerror; nothing extra to say.
    };
  }

  private dispatch(msg: ClientMsg, spectate: boolean): void {
    if (this.snap.code) {
      this.snap = { ...this.snap, error: 'already-in-room' };
      this.notify();
      return;
    }
    this.ensureSocket(spectate);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.pending.push(msg);
  }

  createRoom(name: string, rounds?: number): void {
    this.dispatch({ t: 'create', name, ...(rounds ? { rounds } : {}) }, false);
  }

  joinRoom(code: string, name: string, spectate = false): void {
    this.dispatch({ t: 'join', code, name }, spectate);
  }

  /** Match actions ride the already-open room socket (never connect lazily). */
  private sendInRoom(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.snap.code) this.ws.send(JSON.stringify(msg));
  }

  ready(): void {
    this.sendInRoom({ t: 'ready' });
  }

  rematch(): void {
    this.sendInRoom({ t: 'rematch' });
  }

  /** Auto-called by the engine when my turn's jump finishes. */
  submitJump(replayJson: string, score: ScoreClaim, physics: { assist: string }): void {
    this.sendInRoom({ t: 'submit', replay: replayJson, score, physics });
  }

  leave(): void {
    if (!this.ws || this.snap.code === null) return;
    this.ws.send(JSON.stringify({ t: 'leave' } satisfies ClientMsg));
  }

  dispose(): void {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
