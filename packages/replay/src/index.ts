import type { PlayerCommand, SimEvent, SimState } from '@esj/sim';

/**
 * @esj/replay — versioned hybrid replay codec (ADR-0006, architecture §8).
 *
 * Format `esj-replay-v1`: tick-stamped RLE command stream + full state
 * snapshots every N ticks + versioned header. Playback reads snapshots and
 * interpolates — exact, browser-independent, seeking is O(log n) to the
 * nearest snapshot. No re-simulation, so float-transcendental differences
 * between engines cannot drift a replay (ADR-0006).
 *
 * Pure package: no DOM, no clocks. State and commands quantize to 1e-6 and
 * encode rebuilds every object in a fixed key order; decode re-projects to
 * exactly the canonical shape, so decode→re-encode is byte-identical (the CI
 * stability contract) and hostile or foreign-versioned files are rejected
 * instead of silently reshaped.
 *
 * Size reality (measured, proto-100 pilot jump): RLE dedupe collapses
 * repeating inputs (the in-run is one run) but NOT same-phase ramps — a
 * player dragging pitch continuously emits a new run per tick by definition,
 * so a ~22 s jump lands around ~3 600 runs / ~400 KB JSON. If export size
 * ever matters, gzip the canonical JSON.
 */

export const REPLAY_PACKAGE_VERSION = '0.1.0';
export const REPLAY_FORMAT_V1 = 'esj-replay-v1' as const;

/** A jumper's look as flat data; the client knows the fields (`@esj/athletes`). */
export type ReplayLook = Record<string, string | number>;

export interface ReplayHeader {
  format: typeof REPLAY_FORMAT_V1;
  hillId: string;
  profileId: string;
  tickRateHz: number;
  snapshotEveryTicks: number;
  windSeed: number;
  /** FNV-1a of the canonical config string — detects config mismatch. */
  configHash: number;
  rulesetId?: string;
  player?: string;
  /** Result fields are filled by `ReplayRecorder.finish`, not at construction. */
  distanceM?: number;
  outcome?: string;
  /** Derived from the landing event at encode time; never stored raw. */
  telemarkQuality?: number;
  /** Traits the jump was flown with (push, glide, balance, landing); absent =
   *  the plain jumper. Part of the physics, so the config hash covers them. */
  abilities?: number[];
  /** How the run began (gate, ticks waited, wind shift in m/s); absent = the top
   *  gate at once. Part of the physics, covered by the config hash. */
  start?: number[];
  /** Who is seen jumping: presentation only, never checked against anything. */
  nation?: string;
  bib?: number;
  look?: ReplayLook;
}

export interface CommandRun {
  /** First tick this command applies to (inclusive). */
  startTick: number;
  command: PlayerCommand;
}

export interface ReplayFile {
  header: ReplayHeader;
  /** RLE command stream; run N covers [startTick, startTick(N+1)) — last is open. */
  commands: CommandRun[];
  /** Snapshots: the configured cadence outside flight, every tick during
   *  flight (style claims must be provable against the document); last
   *  tick always present. */
  snapshots: SimState[];
  /** Sim events in tick order — timeline marks + result fidelity. */
  events: SimEvent[];
  totalTicks: number;
}

/**
 * Canonical hash input for header.configHash (use shared.hashString).
 * `physicsTag` (M27 sandbox) is appended only when present, so hashes of
 * standard-config jumps are byte-identical to earlier v1 files.
 */
export function configHashString(h: {
  hillId: string;
  profileId: string;
  tickRateHz: number;
  windSeed: number;
  assist?: string;
  massKg?: number;
  physicsTag?: string;
  /** `abilityTag` of the jumper; empty or absent for the plain one. */
  abilities?: string;
  /** `startTag` of the run; empty or absent for the plain start. */
  start?: string;
}): string {
  return `${h.hillId}|${h.profileId}|${h.tickRateHz}|${h.windSeed}|${h.assist ?? 'off'}|${
    h.massKg ?? 73
  }${h.physicsTag ? `|${h.physicsTag}` : ''}${h.abilities ? `|ab:${h.abilities}` : ''}${
    h.start ? `|st:${h.start}` : ''
  }`;
}

// ── canonical projections (byte-stable round-trip) ────────────────────────

const CMD_KEYS = ['crouch', 'takeoff', 'pitch', 'vOpen', 'telemark'] as const;

const STATE_KEYS = [
  'tick',
  'timeS',
  'phase',
  'x',
  'y',
  'speed',
  'vx',
  'vy',
  'alphaRad',
  'styleBandDeg',
  'chordRad',
  'vOpen',
  'wobble',
  'charge',
  'trackS',
  'takeoffPending',
  'heightAboveSurfaceM',
  'telemarkStance',
  'crashed',
  'distanceM',
] as const satisfies readonly (keyof SimState)[];

/** Written only when the state carries them (profiles with balance dynamics),
 *  so files of the other profiles keep their exact bytes. */
const OPTIONAL_STATE_KEYS = [
  'balanceDeg',
  'balanceRateDegS',
  'tumble',
] as const satisfies readonly (keyof SimState)[];

const NUMERIC_STATE_KEYS = STATE_KEYS.filter(
  (k) => k !== 'phase' && k !== 'takeoffPending' && k !== 'telemarkStance' && k !== 'crashed',
) as readonly (keyof SimState)[];

/**
 * Everything a replay reproduces — states and inputs alike — quantizes to
 * 1e-6 (≈0.1 mm / 0.1 µs / 1e-4 deg / 1e-4 rad). Playback replays exactly
 * these values, so replays are frame-identical on every engine: the format's
 * stability contract rests on file content, never on float-transcendental
 * agreement (Math.hypot/sin alone diverge by ULPs between Node and
 * Chromium). Inputs are only felt at the sim's 240 Hz resolution anyway, so
 * the quantum cannot change behavior a replay could have shown.
 */
const STATE_Q = 1e6;

/**
 * The command exactly as a replay stores it. Feed the simulation THIS, not the
 * raw input: balance dynamics (ADR-0017) are unstable, so a 1e-6 difference
 * between the flown and the recorded command grows ~10⁵× over a ski-flying
 * jump and the server's re-simulation would land somewhere else.
 */
export function quantizeCommand(cmd: PlayerCommand): PlayerCommand {
  const out: Record<string, unknown> = {};
  for (const k of CMD_KEYS) {
    const v = cmd[k];
    if (v !== undefined) out[k] = typeof v === 'number' ? Math.round(v * STATE_Q) / STATE_Q : v;
  }
  return out as PlayerCommand;
}

function quantizeState(s: SimState): SimState {
  const out: Record<string, unknown> = {};
  for (const k of STATE_KEYS) {
    const v = s[k];
    out[k] = typeof v === 'number' ? Math.round(v * STATE_Q) / STATE_Q : v;
  }
  for (const k of OPTIONAL_STATE_KEYS) {
    const v = s[k];
    if (v !== undefined) out[k] = Math.round(v * STATE_Q) / STATE_Q;
  }
  return out as unknown as SimState;
}

function canonicalEvent(e: SimEvent): SimEvent {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(e).sort()) out[k] = (e as Record<string, unknown>)[k];
  return out as SimEvent;
}

function assertFiniteState(s: SimState, where: string): void {
  for (const k of NUMERIC_STATE_KEYS) {
    if (!Number.isFinite(s[k] as number)) throw new Error(`replay: non-finite ${k} in ${where}`);
  }
  for (const k of OPTIONAL_STATE_KEYS) {
    if (s[k] !== undefined && !Number.isFinite(s[k]))
      throw new Error(`replay: non-finite ${k} in ${where}`);
  }
}

// ── recording ─────────────────────────────────────────────────────────────

/**
 * Streaming recorder: feed it commands at their apply-tick and states per
 * tick; it keeps only what the format needs (change-runs + every Nth state).
 * Callers may reuse/mutate the command object (the engine does), so the
 * recorder always stores its own quantized projection.
 */
export class ReplayRecorder {
  private commands: CommandRun[] = [];
  private lastCmdKey = '';
  private snapshots: SimState[] = [];
  private events: SimEvent[] = [];
  private lastState: SimState | null = null;
  private header: Omit<ReplayHeader, 'format' | 'distanceM' | 'outcome'>;
  private snapshotEveryTicks: number;

  constructor(
    header: Omit<ReplayHeader, 'format' | 'distanceM' | 'outcome'>,
    snapshotEveryTicks = 60,
  ) {
    this.header = header;
    this.snapshotEveryTicks = snapshotEveryTicks;
  }

  /** Command as pushed to `sim.pushCommand(applyTick, cmd)`. */
  command(applyTick: number, cmd: PlayerCommand): void {
    const stored = quantizeCommand(cmd);
    const key = JSON.stringify(stored);
    if (key === this.lastCmdKey) return;
    this.commands.push({ startTick: applyTick, command: stored });
    this.lastCmdKey = key;
  }

  tick(state: SimState): void {
    this.lastState = state;
    // Flight is the honesty-critical phase: EVERY tick is documented, so a
    // submission's frame-rate style claims (sampled between the configured
    // snapshot points) are provable against the document. A sparse corridor
    // cannot bound fast human control — measured: honest flights were
    // refused because alpha swung >5° between snapshots.
    if (state.phase === 'flight' || state.tick % this.snapshotEveryTicks === 0)
      this.snapshots.push(state);
  }

  event(e: SimEvent): void {
    this.events.push(e);
  }

  finish(result: { distanceM: number; outcome: string; telemarkQuality?: number }): ReplayFile {
    if (!this.lastState) throw new Error('replay: no ticks recorded');
    const snaps = [...this.snapshots];
    const last = this.lastState;
    if (snaps.length === 0 || snaps[snaps.length - 1]!.tick !== last.tick) snaps.push(last);
    return {
      header: { format: REPLAY_FORMAT_V1, ...this.header, ...result },
      commands: this.commands,
      snapshots: snaps,
      events: this.events,
      totalTicks: last.tick,
    };
  }
}

const LOOK_KEYS_MAX = 24;

/** The optional fields about the jumper, checked and in a fixed order. Damaged
 *  ones are left out: a replay stays playable without them. */
function jumperFields(h: Partial<ReplayHeader>): Partial<ReplayHeader> {
  const out: Partial<ReplayHeader> = {};
  if (
    Array.isArray(h.abilities) &&
    h.abilities.length === 4 &&
    h.abilities.every((v) => Number.isInteger(v) && Math.abs(v) <= 9)
  )
    out.abilities = h.abilities.map((v) => v + 0);
  if (Array.isArray(h.start) && h.start.length === 3 && h.start.every((v) => Number.isFinite(v)))
    out.start = h.start.map((v) => v + 0);
  if (typeof h.nation === 'string' && /^[A-Z]{3}$/.test(h.nation)) out.nation = h.nation;
  if (Number.isInteger(h.bib) && h.bib! > 0 && h.bib! < 1000) out.bib = h.bib!;
  if (typeof h.look === 'object' && h.look !== null && !Array.isArray(h.look)) {
    const entries = Object.entries(h.look)
      .filter(
        ([k, v]) =>
          /^[a-zA-Z0-9]{1,24}$/.test(k) &&
          ((typeof v === 'number' && Number.isFinite(v)) ||
            (typeof v === 'string' && v.length <= 24)),
      )
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(0, LOOK_KEYS_MAX);
    if (entries.length > 0) out.look = Object.fromEntries(entries);
  }
  return out;
}

// ── encoding ──────────────────────────────────────────────────────────────

/** Canonical JSON — fixed key order everywhere, so re-encode is byte-identical. */
export function encodeReplay(file: ReplayFile): string {
  for (const s of file.snapshots) assertFiniteState(s, `snapshot tick ${s.tick}`);
  const h = file.header;
  const header: Record<string, unknown> = {
    format: h.format,
    hillId: h.hillId,
    profileId: h.profileId,
    tickRateHz: h.tickRateHz,
    snapshotEveryTicks: h.snapshotEveryTicks,
    windSeed: h.windSeed,
    configHash: h.configHash,
  };
  if (h.rulesetId !== undefined) header.rulesetId = h.rulesetId;
  if (h.player !== undefined) header.player = h.player;
  header.distanceM = h.distanceM ?? 0;
  header.outcome = h.outcome ?? 'unknown';
  Object.assign(header, jumperFields(h));
  return JSON.stringify({
    header,
    commands: file.commands.map((r) => ({
      startTick: r.startTick,
      command: quantizeCommand(r.command),
    })),
    snapshots: file.snapshots.map(quantizeState),
    events: file.events.map(canonicalEvent),
    totalTicks: file.totalTicks,
  });
}

// ── decoding with strict validation ───────────────────────────────────────

function req(cond: boolean, msg: string): asserts cond {
  if (!cond) throw new Error(`replay: invalid file — ${msg}`);
}

export function decodeReplay(json: string): ReplayFile {
  const raw = JSON.parse(json) as Partial<ReplayFile>;
  const h = raw.header;
  req(!!h, 'missing header');
  req(h!.format === REPLAY_FORMAT_V1, `unsupported format '${String(h!.format)}'`);
  req(typeof h!.hillId === 'string' && h!.hillId.length > 0, 'hillId');
  req(typeof h!.tickRateHz === 'number' && h!.tickRateHz > 0, 'tickRateHz');
  req(
    typeof h!.snapshotEveryTicks === 'number' && h!.snapshotEveryTicks >= 1,
    'snapshotEveryTicks',
  );
  req(typeof h!.distanceM === 'number', 'distanceM');
  req(typeof h!.outcome === 'string', 'outcome');
  req(Array.isArray(raw.commands), 'commands');
  req(Array.isArray(raw.snapshots) && raw.snapshots.length > 0, 'snapshots');
  req(Array.isArray(raw.events), 'events (empty array allowed, absent is not)');
  // typeof narrows through the assertion; Number.isFinite rejects NaN/Inf.
  req(typeof raw.totalTicks === 'number' && Number.isFinite(raw.totalTicks), 'totalTicks');

  const file: ReplayFile = {
    // Built key-by-key (not spread): key order must match recorder output so
    // the round-trip is byte-stable regardless of a file's key order.
    header: {
      format: h!.format,
      hillId: h!.hillId,
      profileId: h!.profileId,
      tickRateHz: h!.tickRateHz,
      snapshotEveryTicks: h!.snapshotEveryTicks,
      windSeed: h!.windSeed,
      configHash: h!.configHash,
      ...(h!.rulesetId !== undefined ? { rulesetId: h!.rulesetId } : {}),
      ...(h!.player !== undefined ? { player: h!.player } : {}),
      distanceM: h!.distanceM,
      outcome: h!.outcome,
      ...jumperFields(h!),
      telemarkQuality: (() => {
        const landing = (raw.events as SimEvent[]).find((e) => e.kind === 'landing');
        return landing && landing.kind === 'landing' ? landing.telemarkQuality : undefined;
      })(),
    },
    commands: (raw.commands as CommandRun[]).map((r) => ({
      startTick: r.startTick,
      command: quantizeCommand(r.command ?? {}),
    })),
    snapshots: (raw.snapshots as SimState[]).map((s) => {
      assertFiniteState(s, `snapshot tick ${String(s.tick)}`);
      return quantizeState(s);
    }),
    events: (raw.events as SimEvent[]).map(canonicalEvent),
    totalTicks: raw.totalTicks,
  };
  let prevTick = -1;
  for (const r of file.commands) {
    req(r.startTick > prevTick, 'command runs must start strictly increasing');
    prevTick = r.startTick;
  }
  prevTick = -1;
  for (const s of file.snapshots) {
    req(s.tick > prevTick, 'snapshot ticks must strictly increase');
    req(s.tick <= file.totalTicks, `snapshot tick ${s.tick} beyond totalTicks`);
    prevTick = s.tick;
  }
  req(
    file.snapshots[file.snapshots.length - 1]!.tick === file.totalTicks,
    'last snapshot must be totalTicks',
  );
  return file;
}

// ── playback ──────────────────────────────────────────────────────────────

/** Command in effect at `tick` (the open last run extends to the end). */
export function commandAtTick(file: ReplayFile, tick: number): PlayerCommand {
  let lo = 0;
  let hi = file.commands.length - 1;
  let best: PlayerCommand = {};
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (file.commands[mid]!.startTick <= tick) {
      best = file.commands[mid]!.command;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * State at `tick`: nearest snapshot pair; numeric fields interpolate (through
 * the same quantization) when both endpoints share a phase, otherwise hold
 * the earlier snapshot — a phase boundary inside a gap renders the last true
 * state, never a mix of phases.
 */
export function stateAtTick(file: ReplayFile, tick: number): SimState {
  const clamped = Math.max(0, Math.min(tick, file.totalTicks));
  const snaps = file.snapshots;
  let lo = 0;
  let hi = snaps.length - 1;
  let i = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (snaps[mid]!.tick <= clamped) {
      i = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const prev = snaps[i]!;
  if (prev.tick === clamped) return prev;
  // Recording can start mid-jump (the engine joins the inrun late): before the
  // first snapshot hold the earliest true state instead of extrapolating.
  if (clamped < prev.tick) return { ...prev, tick: clamped };
  const next = snaps[i + 1];
  if (!next || next.tick === prev.tick || prev.phase !== next.phase) {
    return { ...prev, tick: clamped };
  }
  const t = (clamped - prev.tick) / (next.tick - prev.tick);
  const out: Record<string, unknown> = {};
  for (const k of STATE_KEYS) {
    const pv = prev[k];
    const nv = next[k];
    out[k] =
      typeof pv === 'number' && typeof nv === 'number' && k !== 'tick'
        ? Math.round(lerp(pv, nv, t) * STATE_Q) / STATE_Q
        : pv;
  }
  for (const k of OPTIONAL_STATE_KEYS) {
    const pv = prev[k];
    const nv = next[k];
    if (pv !== undefined) out[k] = nv === undefined || k === 'tumble' ? pv : lerp(pv, nv, t);
  }
  out.tick = clamped;
  return out as unknown as SimState;
}
