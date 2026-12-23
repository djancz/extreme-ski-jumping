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

/**
 * A roster entry. Players carry a SESSION-STABLE id (their seat): standings,
 * turn assignment and readiness follow the seat, not the socket, so a pilot
 * who drops and rejoins with the session token lands back in the match with
 * their entries intact (M32). Spectators are ephemeral and keyed by
 * connection id. `connected` is false while the seat's socket is gone — the
 * match keeps moving past a missing jumper instead of stalling.
 */
export interface MpPlayer {
  id: string;
  name: string;
  connected?: boolean;
  /** How this pilot's jumper looks to the others (Phase 13). */
  jumper?: MpJumper;
}

/** Looks on the wire: flat data, only its shape is checked here. The client
 *  reads it field by field with `@esj/athletes`; it never touches a result. */
export interface MpJumper {
  /** Three-letter code, or empty. */
  nation: string;
  look: Record<string, string | number>;
}

// ── match views (M30 rounds & submissions) ─────────────────────────────────

/** One completed jump in a round column. */
export interface MatchEntryCell {
  distanceM: number;
  points: number;
  outcome: string;
}

export interface MatchRow {
  playerId: string;
  name: string;
  /** One cell per round; null = not jumped (yet). */
  entries: (MatchEntryCell | null)[];
  /** Sum of server-recomputed points. */
  total: number;
  /** False while this pilot's seat holds no live connection (M32). */
  connected?: boolean;
}

export interface MatchView {
  phase: 'waiting' | 'round' | 'final';
  /** 1-based current round for display. */
  round: number;
  rounds: number;
  /** Whose jump the room is waiting for (null between rounds/at end). */
  turnId: string | null;
  /** Player ids that pressed Ready (waiting phase). */
  ready: string[];
  rows: MatchRow[];
}

export type MpErrorCode =
  | 'bad-message'
  | 'unknown-room'
  | 'room-full'
  | 'already-in-room'
  | 'offline'
  // M30 match play:
  | 'not-your-turn'
  | 'not-in-match'
  | 'bad-replay'
  | 'unknown-hill'
  | 'not-in-room'
  // M31 re-sim validation:
  | 'bad-config'
  | 'resim-mismatch'
  // M32 reconnects:
  | 'bad-session'
  | 'seat-taken';

/** What the client says it flew with; the config hash of the replay proves it. */
export interface SubmitPhysics {
  assist: string;
  /** push, glide, balance, landing; absent = the plain jumper. */
  abilities?: number[];
}

// ── client → server ─────────────────────────────────────────────────────────

/** The exact observables the client's score was computed from (M30): the
 *  server recomputes the FIS total itself — same pure ruleset, same numbers —
 *  instead of trusting a points figure. Physics-origin re-sim is M31. */
export interface ScoreClaim {
  distanceM: number;
  outcome: string;
  telemarkQuality: number;
  /** Flight-phase style samples, as recorded by the scoring client. */
  flight: { alphaDeg: number; wobble: number; vOpen: number }[];
  /** Tick-averaged along-hill wind during flight (m/s, + headwind). */
  avgWindMs: number;
  /** Judge panel seed — same seed → same five judges, reproducibly. */
  seed: number;
}

export type ClientMsg =
  /** `traits`: jumpers in this room keep their abilities; off by default. */
  | { t: 'create'; name: string; rounds?: number; traits?: boolean; jumper?: MpJumper }
  /** `session` (M32) reclaims the seat a previous connection held in this
   *  room — standings and identity survive the dropout. It is an opaque
   *  server-issued token; shape is validated here, ownership by the domain. */
  | { t: 'join'; code: string; name: string; session?: string; jumper?: MpJumper }
  /** Dressed differently while in the room. */
  | { t: 'jumper'; jumper: MpJumper }
  | { t: 'leave' }
  | { t: 'ready' }
  | { t: 'rematch' }
  | { t: 'submit'; replay: string; score: ScoreClaim; physics: SubmitPhysics }
  /** Live spectating (M33): the current jumper streams its own sim state so
   *  watchers can follow the flight in 3-D. Ephemeral by design — the server
   *  relays it to the room and drops it from anyone not on turn; no frame
   *  here can influence anyone's simulation, it is pure observation. */
  | { t: 'pose'; hillId: string; phase: PhaseWireId; s: number[] }
  /** Hill records + recent finished matches (M34), read from the server's
   *  persistent store. Pure query: the answer is server-verified history,
   *  never an input to anything. */
  | { t: 'records'; hill: string };

/** Wire order of `pose.s` — keep in sync with the engine's encoder. Booleans
 *  ride as 0/1; the watcher's clock supplies `tick`. */
export const POSE_FIELDS = [
  'x',
  'y',
  'vx',
  'vy',
  'speed',
  'trackS',
  'alphaRad',
  'chordRad',
  'vOpen',
  'wobble',
  'charge',
  'timeS',
  'telemarkStance',
  'crashed',
] as const;
export const POSE_WIRE_PHASES = ['inrun', 'flight', 'outrun', 'stopped'] as const;
export type PhaseWireId = (typeof POSE_WIRE_PHASES)[number];

// ── server → client ─────────────────────────────────────────────────────────

export type ServerMsg =
  | {
      t: 'welcome';
      id: string;
      /** Process-lifetime boot id. Rooms and seats live only as long as the
       *  server process (M34 note); a client that remembers this id AND a room
       *  code notices an honest "the server restarted" instead of a bare
       *  "no such room" when the code cannot be found after a restart. */
      boot?: string;
    }
  | {
      t: 'room';
      code: string;
      /** Your player id — the SEAT id for pilots (stable across reconnects),
       *  the connection id for spectators, so `match.turnId === youId` works
       *  for the whole match. */
      youId: string;
      /** Your room's session token (pilots only): store it and send it in a
       *  later `join` to reclaim this seat after a dropout (M32). */
      session?: string;
      /** Abilities count in this room. */
      traits?: boolean;
      players: MpPlayer[];
      spectators: MpPlayer[];
    }
  | { t: 'left' }
  | { t: 'match'; code: string; match: MatchView }
  /** Relayed live-spectating frame (M33): `from` is the jumper's seat id. */
  | { t: 'pose'; code: string; from: string; hillId: string; phase: PhaseWireId; s: number[] }
  /** Answer to a records query (M34): top jumps on one hill (all times,
   *  server-validated, completed matches only) and recent finished matches. */
  | { t: 'records'; hill: string; top: RecordCell[]; recent: MatchRecord[] }
  | { t: 'error'; code: MpErrorCode; message: string };

/** One leaderboard row — every cell was server-recomputed (M31 gate). */
export interface RecordCell {
  pilot: string;
  distanceM: number;
  points: number;
  outcome: string;
  /** ISO-8601 UTC instant the match finished (server clock). */
  finishedAt: string;
}

/** One finished match as history: standings snapshots only, no re-sim data. */
export interface MatchRecord {
  code: string;
  rounds: number;
  finishedAt: string;
  standings: { name: string; total: number }[];
}

/** Trim, cap and sanitize a display name; fallback when nothing usable remains. */
export function sanitizeName(raw: unknown, fallback = 'Pilot'): string {
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex -- stripping control chars is the point
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (clean.length === 0) return fallback;
  return clean.slice(0, NAME_MAX);
}

function parseJumper(v: unknown): MpJumper | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const nation = o['nation'];
  const raw = o['look'];
  if (!str(nation) || !/^([A-Z]{3})?$/.test(nation)) return null;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > 24) return null;
  const look: MpJumper['look'] = {};
  for (const [k, x] of entries) {
    if (!/^[a-zA-Z0-9]{1,24}$/.test(k)) return null;
    if (!num(x) && !(str(x) && x.length <= 24)) return null;
    look[k] = x;
  }
  return { nation, look };
}

export function isRoomCode(v: unknown): v is string {
  return typeof v === 'string' && ROOM_CODE_RE.test(v.toUpperCase());
}

function str(v: unknown): v is string {
  return typeof v === 'string';
}

function num(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

const SUBMIT_MAX_REPLAY_CHARS = 2_500_000;
const SUBMIT_MAX_FLIGHT_SAMPLES = 500_000;

function parseScoreClaim(v: unknown): ScoreClaim | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!num(o['distanceM']) || !str(o['outcome']) || !num(o['telemarkQuality'])) return null;
  if (!num(o['avgWindMs']) || !num(o['seed'])) return null;
  if (!Array.isArray(o['flight']) || o['flight'].length > SUBMIT_MAX_FLIGHT_SAMPLES) return null;
  const flight: ScoreClaim['flight'] = [];
  for (const s of o['flight']) {
    if (typeof s !== 'object' || s === null) return null;
    const q = s as Record<string, unknown>;
    if (!num(q['alphaDeg']) || !num(q['wobble']) || !num(q['vOpen'])) return null;
    flight.push({ alphaDeg: q['alphaDeg'], wobble: q['wobble'], vOpen: q['vOpen'] });
  }
  return {
    distanceM: o['distanceM'],
    outcome: o['outcome'],
    telemarkQuality: o['telemarkQuality'],
    flight,
    avgWindMs: o['avgWindMs'],
    seed: Math.round(o['seed']),
  };
}

function parseMatchView(v: unknown): MatchView | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const phase = o['phase'];
  if (phase !== 'waiting' && phase !== 'round' && phase !== 'final') return null;
  if (!num(o['round']) || !num(o['rounds'])) return null;
  if (o['turnId'] !== null && !str(o['turnId'])) return null;
  if (!Array.isArray(o['ready']) || !o['ready'].every(str)) return null;
  if (!Array.isArray(o['rows'])) return null;
  const rows: MatchRow[] = [];
  for (const r of o['rows']) {
    if (typeof r !== 'object' || r === null) return null;
    const q = r as Record<string, unknown>;
    if (!str(q['playerId']) || !str(q['name']) || !num(q['total'])) return null;
    const connected = q['connected'];
    if (connected !== undefined && typeof connected !== 'boolean') return null;
    if (!Array.isArray(q['entries'])) return null;
    const entries: (MatchEntryCell | null)[] = [];
    for (const e of q['entries']) {
      if (e === null) {
        entries.push(null);
        continue;
      }
      if (typeof e !== 'object' || e === null) return null;
      const c = e as Record<string, unknown>;
      if (!num(c['distanceM']) || !num(c['points']) || !str(c['outcome'])) return null;
      entries.push({ distanceM: c['distanceM'], points: c['points'], outcome: c['outcome'] });
    }
    rows.push({
      playerId: q['playerId'],
      name: q['name'],
      entries,
      total: q['total'],
      ...(connected === false ? { connected } : {}),
    });
  }
  return {
    phase,
    round: o['round'],
    rounds: o['rounds'],
    turnId: (o['turnId'] as string) ?? null,
    ready: o['ready'] as string[],
    rows,
  };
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
    case 'create': {
      if (!str(m['name'])) return null;
      const rounds = m['rounds'];
      if (rounds !== undefined && !(num(rounds) && rounds >= 1 && rounds <= 5)) return null;
      const jumper = m['jumper'] === undefined ? undefined : parseJumper(m['jumper']);
      if (jumper === null) return null;
      return {
        t: 'create',
        name: sanitizeName(m['name']),
        ...(rounds ? { rounds } : {}),
        ...(m['traits'] === true ? { traits: true } : {}),
        ...(jumper ? { jumper } : {}),
      };
    }
    case 'join': {
      // A mistyped code is a human/domain mistake, not a protocol violation:
      // hand the string through (capped) so the server can answer honestly
      // with `unknown-room`. Found in a LAN playtest — a typo landing
      // on the confusable-char exclusion (no I/O/0/1) surfaced as
      // `bad-message`, which is misleading and useless to a player.
      if (!str(m['name']) || !str(m['code']) || m['code'].length > 24) return null;
      const session = m['session'];
      if (session !== undefined && !(str(session) && session.length <= 64)) return null;
      const jumper = m['jumper'] === undefined ? undefined : parseJumper(m['jumper']);
      if (jumper === null) return null;
      return {
        t: 'join',
        code: (m['code'] as string).trim().toUpperCase(),
        name: sanitizeName(m['name']),
        ...(session ? { session } : {}),
        ...(jumper ? { jumper } : {}),
      };
    }
    case 'jumper': {
      const jumper = parseJumper(m['jumper']);
      return jumper && { t: 'jumper', jumper };
    }
    case 'leave':
      return { t: 'leave' };
    case 'ready':
      return { t: 'ready' };
    case 'rematch':
      return { t: 'rematch' };
    case 'submit': {
      if (!str(m['replay']) || m['replay'].length > SUBMIT_MAX_REPLAY_CHARS) return null;
      const score = parseScoreClaim(m['score']);
      if (!score) return null;
      // Shape only — whether the assist level exists is server domain logic
      // (the config-hash anchor proves it), same split as join codes.
      const p = m['physics'];
      if (typeof p !== 'object' || p === null) return null;
      const assist = (p as Record<string, unknown>)['assist'];
      if (!str(assist) || assist.length > 16) return null;
      const ab = (p as Record<string, unknown>)['abilities'];
      if (ab !== undefined && !(Array.isArray(ab) && ab.length === 4 && ab.every(num))) return null;
      return {
        t: 'submit',
        replay: m['replay'],
        score,
        physics: { assist, ...(ab ? { abilities: ab as number[] } : {}) },
      };
    }
    case 'pose': {
      const pose = parsePose(m);
      return pose ? { t: 'pose', ...pose } : null;
    }
    case 'records': {
      if (!str(m['hill']) || m['hill'].length > 32) return null;
      return { t: 'records', hill: m['hill'] };
    }
    default:
      return null;
  }
}

/** Shared shape check for live-spectating payloads (both directions). */
function parsePose(
  m: Record<string, unknown>,
): { hillId: string; phase: PhaseWireId; s: number[] } | null {
  if (!str(m['hillId']) || m['hillId'].length > 32) return null;
  const phase = m['phase'];
  if (!(POSE_WIRE_PHASES as readonly unknown[]).includes(phase)) return null;
  const s = m['s'];
  if (!Array.isArray(s) || s.length !== POSE_FIELDS.length) return null;
  for (const v of s) if (!num(v) || Math.abs(v) > 5000) return null;
  return { hillId: m['hillId'], phase: phase as PhaseWireId, s: s as number[] };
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
    case 'welcome': {
      if (!str(m['id'])) return null;
      const boot = m['boot'];
      if (boot !== undefined && !(str(boot) && boot.length <= 64)) return null;
      return { t: 'welcome', id: m['id'], ...(boot ? { boot } : {}) };
    }
    case 'room': {
      const roster = (v: unknown): MpPlayer[] | null => {
        if (!Array.isArray(v)) return null;
        const out: MpPlayer[] = [];
        for (const p of v) {
          if (typeof p !== 'object' || p === null) return null;
          const q = p as Record<string, unknown>;
          if (!str(q['id']) || !str(q['name'])) return null;
          const connected = q['connected'];
          if (connected !== undefined && typeof connected !== 'boolean') return null;
          // A look this client cannot read is no reason to lose the room.
          const jumper = q['jumper'] === undefined ? null : parseJumper(q['jumper']);
          out.push({
            id: q['id'],
            name: q['name'],
            ...(connected === false ? { connected } : {}),
            ...(jumper ? { jumper } : {}),
          });
        }
        return out;
      };
      if (!str(m['code']) || !str(m['youId'])) return null;
      const session = m['session'];
      if (session !== undefined && !(str(session) && session.length <= 64)) return null;
      const players = roster(m['players']);
      const spectators = roster(m['spectators']);
      if (!players || !spectators) return null;
      return {
        t: 'room',
        code: m['code'],
        youId: m['youId'],
        ...(session ? { session } : {}),
        ...(m['traits'] === true ? { traits: true } : {}),
        players,
        spectators,
      };
    }
    case 'left':
      return { t: 'left' };
    case 'match': {
      if (!str(m['code'])) return null;
      const match = parseMatchView(m['match']);
      return match ? { t: 'match', code: m['code'], match } : null;
    }
    case 'pose': {
      if (!str(m['code']) || !str(m['from'])) return null;
      const pose = parsePose(m);
      return pose ? { t: 'pose', code: m['code'], from: m['from'], ...pose } : null;
    }
    case 'records': {
      if (!str(m['hill']) || m['hill'].length > 32) return null;
      const top = m['top'];
      if (!Array.isArray(top) || top.length > 25) return null;
      const cells: RecordCell[] = [];
      for (const e of top) {
        if (typeof e !== 'object' || e === null) return null;
        const c = e as Record<string, unknown>;
        if (!str(c['pilot']) || !str(c['outcome']) || !str(c['finishedAt'])) return null;
        if (
          !num(c['distanceM']) ||
          Math.abs(c['distanceM']) > 5000 ||
          !num(c['points']) ||
          Math.abs(c['points']) > 5000
        )
          return null;
        cells.push({
          pilot: c['pilot'],
          distanceM: c['distanceM'],
          points: c['points'],
          outcome: c['outcome'],
          finishedAt: c['finishedAt'],
        });
      }
      const recent = m['recent'];
      if (!Array.isArray(recent) || recent.length > 10) return null;
      const matches: MatchRecord[] = [];
      for (const e of recent) {
        if (typeof e !== 'object' || e === null) return null;
        const r = e as Record<string, unknown>;
        if (!str(r['code']) || !str(r['finishedAt']) || !num(r['rounds'])) return null;
        if (!Array.isArray(r['standings']) || r['standings'].length > 8) return null;
        const standings: { name: string; total: number }[] = [];
        for (const s of r['standings']) {
          if (typeof s !== 'object' || s === null) return null;
          const row = s as Record<string, unknown>;
          if (!str(row['name']) || !num(row['total']) || Math.abs(row['total']) > 5000) return null;
          standings.push({ name: row['name'], total: row['total'] });
        }
        matches.push({
          code: r['code'],
          rounds: r['rounds'],
          finishedAt: r['finishedAt'],
          standings,
        });
      }
      return { t: 'records', hill: m['hill'], top: cells, recent: matches };
    }
    case 'error': {
      const codes: MpErrorCode[] = [
        'bad-message',
        'unknown-room',
        'room-full',
        'already-in-room',
        'offline',
        'not-your-turn',
        'not-in-match',
        'bad-replay',
        'unknown-hill',
        'not-in-room',
        'bad-config',
        'resim-mismatch',
        'bad-session',
        'seat-taken',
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
