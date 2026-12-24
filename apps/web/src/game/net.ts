/**
 * Multiplayer client (ADR-0014, M29 lobby, M30 matches, M32 reconnects).
 * Presentation-only: like the audio layer, it must never influence the
 * simulation — it only reads intent from the UI and reports presence from the
 * server.
 *
 * Protocol `esj-mp-v1` messages are validated through `@esj/net` on both ends,
 * so a hostile or broken server frame cannot corrupt the UI state. The socket
 * connects lazily on the first create/join (a page without ?room= never opens
 * one), and a dead server degrades to a plain `offline` note, never a crash.
 *
 * Reconnect story: every pilot seat has a session token the server echoes in
 * `room` frames; we persist it per room code in localStorage. If the socket
 * dies mid-room we retry with backoff and rejoin with the token — the server
 * hands back the same seat, id and standings. An explicit Leave releases the
 * seat and stops all retrying; a `bad-session` answer (server restarted)
 * silently rejoins fresh rather than leaving the player stuck. Rooms
 * themselves are process-lifetime: each seat remembers the server boot that
 * issued it, so an invite link reopened after a restart can tell "typo'd
 * code" apart from an honest "the server restarted — your room is gone,
 * hill records survived".
 */
import {
  parseServerMessage,
  type ClientMsg,
  type MatchRecord,
  type MatchView,
  type MpErrorCode,
  type MpJumper,
  type MpPlayer,
  type PhaseWireId,
  type RecordCell,
  type ScoreClaim,
  type SubmitPhysics,
} from '@esj/net';

/** Server-backed hill history (M34): the answer to our `records` query. */
export interface RecordsView {
  hill: string;
  top: RecordCell[];
  recent: MatchRecord[];
}

export interface MpSnapshot {
  connected: boolean;
  /** Room code we are in, or null while solo. */
  code: string | null;
  youId: string | null;
  players: MpPlayer[];
  spectators: MpPlayer[];
  /** Abilities count in this room. */
  traits: boolean;
  /** M30 match state for the room (rounds, turn, standings). */
  match: MatchView | null;
  /** M34: persistent hill records + recent finished matches (server store),
   *  or null before the first answer. Survives rooms and reconnects. */
  records: RecordsView | null;
  /** M38: the last verified top-jump list the server told us about, per hill
   *  (ghost-field material for tournament/career boards). Accumulated across
   *  queries; an empty array = the server says that hill has no verified
   *  jumps yet. Absent key = never asked or no answer yet. */
  hillTops: Record<string, RecordCell[]>;
  /** `room-gone-restart` is client-local, never a wire code: an unknown-room
   *  answer for a code WE hold a seat token for, after the server's boot id
   *  changed — honest wording for process-lifetime rooms (M34 note). */
  error: MpErrorCode | 'connecting' | 'reconnecting' | 'room-gone-restart' | null;
  /** The server's own words on the last error frame (e.g. WHY a jump
   *  submission was refused) — shown with the code so the player can act. */
  errorNote: string | null;
}

const SOLO: MpSnapshot = {
  connected: false,
  code: null,
  youId: null,
  players: [],
  spectators: [],
  traits: false,
  match: null,
  records: null,
  hillTops: {},
  error: null,
  errorNote: null,
};

/** What we last asked the server for, so a reconnect can ask again. */
type Intent =
  | { t: 'create'; name: string; rounds?: number; traits?: boolean }
  | { t: 'join'; code: string; name: string };

const SEATS_KEY = 'esj-mp-seats';
const MAX_STORED_SEATS = 8;

interface StoredSeat {
  name: string;
  /** Absent once the token dies (`dropSeat`): the fact WE sat in this code
   *  at a known server boot outlives the token — it is the evidence the
   *  restart diagnosis needs. Only entries with a token can reclaim. */
  session?: string;
  /** Boot id of the server that issued this seat (see `welcome.boot`).
   *  Rooms are process-lifetime, so the seat belongs to exactly that boot:
   *  if a later server denying our code runs a different one, the room died
   *  with the old process — the honest "server restarted" story (polish). */
  boot?: string;
}

/** localStorage is best-effort: private mode must never break multiplayer. */
function readSeats(): Record<string, StoredSeat> {
  try {
    const raw = localStorage.getItem(SEATS_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, StoredSeat>;
    if (typeof o !== 'object' || o === null) return {};
    return o;
  } catch {
    return {};
  }
}

function storeSeat(code: string, seat: StoredSeat): void {
  try {
    const seats = readSeats();
    delete seats[code]; // keep insertion order for the cap
    seats[code] = seat;
    for (const old of Object.keys(seats).slice(
      0,
      Math.max(0, Object.keys(seats).length - MAX_STORED_SEATS),
    ))
      delete seats[old];
    localStorage.setItem(SEATS_KEY, JSON.stringify(seats));
  } catch {
    /* private mode: reconnect is unavailable, play is not */
  }
}

function dropSeat(code: string): void {
  try {
    const seats = readSeats();
    const seat = seats[code];
    if (seat) {
      if (seat.boot)
        seats[code] = { name: seat.name, boot: seat.boot }; // token
      // dies, the sat-there-at-boot memory stays: a boot-Stamped seat denied
      // later is what tells a forgotten room apart from a typo'd code
      else delete seats[code];
      localStorage.setItem(SEATS_KEY, JSON.stringify(seats));
    }
  } catch {
    /* nothing stored anyway */
  }
}

/**
 * Diagnosis of an `unknown-room` answer — the single place the decision
 * lives. If this browser remembers a seat for exactly the code the server
 * now denies, and that seat was issued by a different server boot than the
 * one answering, the truthful story is not "wrong code" but "the server
 * restarted and forgot the room" (rooms are process-lifetime; only history
 * survives — M34). The comparison lives per seat on purpose: a global
 * "last boot seen" would be erased by any reconnect to the new server
 * before the dead code is ever retried. Anything else keeps the plain
 * answer. Client-local diagnosis, never a wire code.
 */
export function deadRoomDiagnosis(
  hadSeatForCode: boolean,
  seatBootDiffersFromServer: boolean,
): 'room-gone-restart' | 'unknown-room' {
  return hadSeatForCode && seatBootDiffersFromServer ? 'room-gone-restart' : 'unknown-room';
}

const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 15_000;

export class MpClient {
  private ws: WebSocket | null = null;
  private spectate = false;
  /** M34: newest history query asked while offline — flushed on connect. */
  private recordsWant: string | null = null;
  private pending: ClientMsg[] = [];
  private snap: MpSnapshot = SOLO;
  private readonly listeners = new Set<() => void>();
  /** Live-spectating pose listeners: deliberately NOT snapshot listeners —
   *  pose frames arrive ~25/s and must never thrash the React tree. */
  private readonly poseListeners = new Set<
    (from: string, hillId: string, phase: PhaseWireId, s: readonly number[]) => void
  >();
  /** Last create/join intent + our current name, replayed on every (re)connect. */
  private intent: Intent | null = null;
  private myName = 'Pilot';
  private retryMs = RETRY_BASE_MS;
  private retryTimer: number | null = null;
  /** Guards the one-shot automatic retry after a `bad-session` answer. */
  private sessionDeniedOnce = false;
  /** Boot id of the server we are talking to right now (`welcome.boot`).
   *  Seats remember the boot that issued them; a mismatch is a restart. */
  private serverBoot: string | null = null;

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
    // VITE_ESJ_MP_PORT (dev/E2E) moves the default port, e.g. to a fresh
    // test server while a long-lived playtest server keeps :8787.
    const port = (import.meta.env['VITE_ESJ_MP_PORT'] as string | undefined) ?? '8787';
    const host = params.get('mpserver') ?? `${window.location.hostname}:${port}`;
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
      this.sendIntent();
      // M34: a history query asked while offline rides the fresh socket.
      if (this.recordsWant) this.sendRecords(this.recordsWant);
    };
    ws.onmessage = (ev: MessageEvent): void => {
      const msg = parseServerMessage(String(ev.data));
      if (!msg) return; // unknowable frame: stay honest-silent, never trust it
      if (msg.t === 'welcome') {
        this.snap = { ...this.snap, youId: msg.id };
        if (msg.boot) this.serverBoot = msg.boot; // always first frame: set
        // before any join answer can arrive on this socket
      } else if (msg.t === 'room') {
        this.snap = {
          ...this.snap,
          code: msg.code,
          youId: msg.youId,
          players: msg.players,
          spectators: msg.spectators,
          traits: msg.traits === true,
          error: null,
          errorNote: null, // a served room answers every past refusal
        };
        if (msg.session) {
          storeSeat(msg.code, {
            name: this.myName,
            session: msg.session,
            ...(this.serverBoot ? { boot: this.serverBoot } : {}),
          });
          this.retryMs = RETRY_BASE_MS; // a served room = healthy connection
        }
      } else if (msg.t === 'left')
        this.snap = {
          ...this.snap,
          code: null,
          players: [],
          spectators: [],
          traits: false,
          match: null,
          error: null,
        };
      else if (msg.t === 'match') this.snap = { ...this.snap, match: msg.match };
      else if (msg.t === 'records')
        this.snap = {
          ...this.snap,
          records: { hill: msg.hill, top: msg.top, recent: msg.recent },
          hillTops: { ...this.snap.hillTops, [msg.hill]: msg.top },
        };
      else if (msg.t === 'pose') {
        // Raw observer path: no snapshot update, no notify — the engine's
        // render loop consumes poses directly.
        for (const l of this.poseListeners) l(msg.from, msg.hillId, msg.phase, msg.s);
        return;
      } else if (msg.t === 'error') {
        this.handleServerError(msg.code, msg.message);
        if (this.snap.error !== msg.code) return; // recovered invisibly
      }
      this.notify();
    };
    ws.onclose = (): void => {
      if (this.ws !== ws) return; // replaced by a reconnect; stay quiet
      this.ws = null;
      if (this.intent && this.snap.code) {
        // Mid-room dropout (M32): keep the last known room on screen, say
        // what is happening, and keep trying to reclaim our seat.
        this.snap = { ...this.snap, connected: false, error: 'reconnecting' };
        this.notify();
        this.scheduleRetry();
        return;
      }
      this.snap = {
        ...SOLO,
        // A withdrawn seat says so; it is not a dead server.
        error: this.snap.error === 'seat-taken' ? 'seat-taken' : 'offline',
      };
      this.notify();
    };
    ws.onerror = (): void => {
      // onclose follows onerror; nothing extra to say.
    };
  }

  private handleServerError(code: MpErrorCode, message: string): void {
    if (code === 'bad-session' && this.intent?.t === 'join' && !this.sessionDeniedOnce) {
      // The token names no seat (server restarted, seat released while we
      // were away): silently rejoin as a fresh player — the alternative is a
      // red error nobody can act on. dropSeat keeps the boot stamp, so if the
      // token died with an old process the follow-up unknown-room still gets
      // the honest restart wording instead of blaming the player's typing.
      this.sessionDeniedOnce = true;
      dropSeat(this.intent.code);
      this.sendIntent();
      return;
    }
    if (code === 'unknown-room') {
      // A code this browser holds a seat for, denied by a server running a
      // different boot than the one that issued that seat, is a room the
      // restart forgot — not a typo. The player can act on that (get a new
      // code); "no room with that code" would leave them re-typing the
      // right one forever.
      const wanted = this.intent?.t === 'join' ? this.intent.code : this.snap.code;
      const seat = wanted ? readSeats()[wanted] : undefined;
      if (
        seat &&
        deadRoomDiagnosis(
          true,
          Boolean(seat.boot && this.serverBoot && seat.boot !== this.serverBoot),
        ) === 'room-gone-restart'
      ) {
        this.snap = { ...this.snap, error: 'room-gone-restart' };
        this.notify(); // differs from the wire code: the caller skips its notify
        return;
      }
    }
    if (code === 'seat-taken') {
      // Same seat claimed by a newer connection (same browser profile twice).
      // Withdraw quietly and stop retrying — never fight over a seat.
      this.intent = null;
      if (this.snap.code) dropSeat(this.snap.code);
      this.snap = { ...SOLO, error: 'seat-taken' };
    }
    this.snap = { ...this.snap, error: code, errorNote: message || null };
  }

  /** (Re)send what we want from the server, with our seat token if we have one. */
  private sendIntent(): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (this.intent) {
      if (this.intent.t === 'join') {
        const seat = readSeats()[this.intent.code];
        ws.send(
          JSON.stringify({
            t: 'join',
            code: this.intent.code,
            name: this.intent.name,
            // memory-only seats (boot stamp, dead token) cannot reclaim
            ...(seat?.session ? { session: seat.session } : {}),
            ...(this.jumper ? { jumper: this.jumper } : {}),
          } satisfies ClientMsg),
        );
      } else {
        // A created room whose code we stored (reclaiming our own host seat
        // beats opening a duplicate room).
        const code = this.snap.code;
        const seat = code ? readSeats()[code] : undefined;
        if (seat?.session && code)
          ws.send(
            JSON.stringify({
              t: 'join',
              code,
              name: seat.name,
              session: seat.session,
              ...(this.jumper ? { jumper: this.jumper } : {}),
            } satisfies ClientMsg),
          );
        else
          ws.send(
            JSON.stringify({
              ...this.intent,
              ...(this.jumper ? { jumper: this.jumper } : {}),
            } satisfies ClientMsg),
          );
      }
    }
    for (const msg of this.pending) ws.send(JSON.stringify(msg));
    this.pending = [];
  }

  private scheduleRetry(): void {
    if (this.retryTimer !== null) return;
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      if (!this.intent) return;
      this.ensureSocket(this.spectate);
      this.sendIntent();
    }, wait);
  }

  private dispatch(msg: Intent, spectate: boolean): void {
    if (this.snap.code) {
      this.snap = { ...this.snap, error: 'already-in-room' };
      this.notify();
      return;
    }
    this.intent = msg;
    this.pending = [];
    this.sessionDeniedOnce = false;
    this.retryMs = RETRY_BASE_MS;
    this.ensureSocket(spectate);
    this.sendIntent();
  }

  /** `traits`: jumpers keep their abilities in this room. */
  createRoom(name: string, rounds?: number, traits = false): void {
    this.myName = name;
    this.dispatch(
      { t: 'create', name, ...(rounds ? { rounds } : {}), ...(traits ? { traits } : {}) },
      false,
    );
  }

  /** How the others see my jumper; told to the room at once when in one. */
  private jumper: MpJumper | null = null;
  private jumperTimer: number | null = null;
  setJumper(jumper: MpJumper): void {
    this.jumper = jumper;
    // Dragging through colours changes the look many times a second.
    if (this.jumperTimer !== null || !this.snap.code) return;
    this.jumperTimer = window.setTimeout(() => {
      this.jumperTimer = null;
      if (this.jumper) this.sendInRoom({ t: 'jumper', jumper: this.jumper });
    }, 500);
  }

  joinRoom(code: string, name: string, spectate = false): void {
    this.myName = name;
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

  /**
   * Auto-called by the engine when my turn's jump finishes. During a dropout
   * the finished jump is EXACTLY one turn's submission, so it queues (latest
   * wins) and rides the reconnected socket right after the seat reclaim —
   * otherwise a landing between the last frame and the reclaim would be
   * silently thrown away. If the server already passed the turn it refuses
   * honestly, and the flight stands only on the local score card.
   */
  submitJump(replayJson: string, score: ScoreClaim, physics: SubmitPhysics): void {
    if (!this.snap.code) return;
    const msg = { t: 'submit', replay: replayJson, score, physics } satisfies ClientMsg;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.pending = [msg];
  }

  /** Live spectating (M33): the jumper's engine streams its pose ~12/s.
   *  Fire-and-forget observation — never queued, never influences play. */
  sendPose(hillId: string, phase: PhaseWireId, s: readonly number[]): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.snap.code)
      this.ws.send(JSON.stringify({ t: 'pose', hillId, phase, s: [...s] } satisfies ClientMsg));
  }

  /** Hill history (M34): ask the server's persistent store about one hill.
   *  Sends at once when a socket exists, otherwise queues the newest hill
   *  for the next connect. Never opens a socket on its own — a page that
   *  never touched multiplayer stays silent (M29 laziness). */
  fetchRecords(hill: string): void {
    this.recordsWant = hill;
    if (this.ws?.readyState === WebSocket.OPEN) this.sendRecords(hill);
  }

  /** Deliberate multiplayer action (opening the panel): queue the history
   *  query AND make sure a socket exists to carry it — same lazy-intent
   *  spirit as create/join, which also connect only once the player acts. */
  browseRecords(hill: string): void {
    this.fetchRecords(hill);
    if (!this.ws) this.ensureSocket(this.spectate);
  }

  private sendRecords(hill: string): void {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify({ t: 'records', hill } satisfies ClientMsg));
  }

  /** Watcher side: subscribe to relayed poses. Returns an unsubscribe. */
  onPose(
    cb: (from: string, hillId: string, phase: PhaseWireId, s: readonly number[]) => void,
  ): () => void {
    this.poseListeners.add(cb);
    return () => this.poseListeners.delete(cb);
  }

  leave(): void {
    if (!this.ws || this.snap.code === null) return;
    // Deliberate goodbye: release the seat, drop any queued jump and stop
    // all reconnecting.
    dropSeat(this.snap.code);
    this.intent = null;
    this.pending = [];
    this.ws.send(JSON.stringify({ t: 'leave' } satisfies ClientMsg));
  }

  dispose(): void {
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    if (this.jumperTimer !== null) window.clearTimeout(this.jumperTimer);
    this.retryTimer = null;
    this.intent = null;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
