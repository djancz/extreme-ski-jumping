import { getHill, HILL_CATALOG } from '@esj/hills';
import { ReplayRecorder, type CommandRun, type ReplayFile, type ReplayHeader } from '@esj/replay';
import { runResim } from '@esj/resim';
import { computeJumpScore, type ScoredOutcome } from '@esj/scoring';
import { createRng, hashString } from '@esj/shared';
import type { PlayerCommand } from '@esj/sim';
import { hillGroup } from './hillgroups.ts';
import { gateInput, scoreParams } from './start-gate.ts';
import { WEATHER_IDS, type WeatherId } from './weather.ts';

/**
 * Daily challenge (Phase 20, ADR-0022): one hill, one wind and one start gate for
 * everybody on the same date, three attempts, the best one counts. Jumpers fly without
 * abilities and without assist. A result travels to friends as a small file holding
 * what the player did; whoever opens it has the jump flown again by the simulation,
 * so nothing in it has to be believed.
 */
export const DAILY_ATTEMPTS = 3;

export interface Daily {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  hillId: string;
  windSeed: number;
  judgeSeed: number;
  weather: WeatherId;
  /** Start gates below the top one. */
  gate: number;
}

export const isDate = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^20\d\d-\d\d-\d\d$/.test(v) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** The date on the player's own calendar. */
export function dateOf(now: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const dayNumber = (date: string): number =>
  Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
export const dateAfter = (date: string, days: number): string =>
  new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);

const HILLS: readonly string[] = Object.values(HILL_CATALOG)
  .filter((h) => hillGroup(h) === 'real')
  .map((h) => h.id)
  .sort();

/** Every real hill once in a block of days, in another order each time. */
function hillOn(day: number): string {
  const n = HILLS.length;
  const order = (block: number): string[] => {
    const list = [...HILLS];
    const rng = createRng(hashString(`daily-hills:${block}`));
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return list;
  };
  const block = Math.floor(day / n);
  const now = order(block);
  // Never the same hill on two days running, across blocks either.
  if (order(block - 1)[n - 1] === now[0]) [now[0], now[1]] = [now[1]!, now[0]!];
  return now[day % n]!;
}

export function dailyFor(date: string): Daily {
  const rng = createRng(hashString(`daily:${date}`));
  const hillId = hillOn(dayNumber(date));
  return {
    date,
    hillId,
    windSeed: Math.floor(rng.next() * 0x7fffffff),
    judgeSeed: Math.floor(rng.next() * 0x7fffffff),
    weather: WEATHER_IDS[Math.floor(rng.next() * WEATHER_IDS.length)]!,
    gate: Math.floor(rng.next() * 4),
  };
}

// ── results ────────────────────────────────────────────────────────────────

export interface DailyJump {
  distanceM: number;
  points: number;
  outcome: string;
}

/** A friend's best jump, proven by the simulation. */
export interface DailyFriend extends DailyJump {
  name: string;
  nation: string;
  /** The shared file as it came, for the ghost. */
  shared: string;
}

export interface DailyDay {
  /** One entry per attempt begun; null for one that has no result (yet). */
  attempts: (DailyJump | null)[];
  /** The day it was really played on: a day caught up later does not count in a row. */
  playedOn: string;
  /** Shared file of the best attempt. */
  best: string | null;
  friends: DailyFriend[];
}

/** Points of the first version were given by the published wind factors (ADR-0024). */
const BOOK_VERSION = 2;

export interface DailyBook {
  v: typeof BOOK_VERSION;
  days: Record<string, DailyDay>;
}

export const emptyBook = (): DailyBook => ({ v: BOOK_VERSION, days: {} });
const FRIENDS_MAX = 20;
/** Days that keep their recordings; older ones keep the numbers. */
const KEEP_FILES_DAYS = 10;

export const dayOf = (b: DailyBook, date: string): DailyDay =>
  b.days[date] ?? { attempts: [], playedOn: '', best: null, friends: [] };

export const attemptsLeft = (d: DailyDay): number =>
  Math.max(0, DAILY_ATTEMPTS - d.attempts.length);

export function bestOf(d: DailyDay): DailyJump | null {
  let best: DailyJump | null = null;
  for (const a of d.attempts) if (a && (!best || a.points > best.points)) best = a;
  return best;
}

const put = (b: DailyBook, date: string, d: DailyDay): DailyBook => ({
  ...b,
  days: { ...b.days, [date]: d },
});

/** The jumper lets go of the bar: from here on the attempt is spent. */
export function spendAttempt(b: DailyBook, date: string, today: string): DailyBook {
  const d = dayOf(b, date);
  if (attemptsLeft(d) === 0) return b;
  return put(b, date, {
    ...d,
    attempts: [...d.attempts, null],
    playedOn: d.playedOn || today,
  });
}

/** The attempt under way has a result. Its file follows (`attachBest`), once the skis
 *  stand still; until then a new best one has none. */
export function settleAttempt(b: DailyBook, date: string, jump: DailyJump): DailyBook {
  const d = dayOf(b, date);
  const at = d.attempts.length - 1;
  if (at < 0 || d.attempts[at] !== null) return b;
  const before = bestOf(d);
  const attempts = d.attempts.map((a, i) => (i === at ? jump : a));
  const better = !before || jump.points > before.points;
  return put(b, date, { ...d, attempts, best: better ? null : d.best });
}

/** The recording of the attempt just settled; kept when it is the best one. */
export function attachBest(b: DailyBook, date: string, shared: string): DailyBook {
  const d = dayOf(b, date);
  const last = d.attempts.at(-1);
  return last && last === bestOf(d) ? put(b, date, { ...d, best: shared }) : b;
}

/** A friend's result; a second file of the same friend counts only when it is better. */
export function addFriend(b: DailyBook, date: string, f: DailyFriend): DailyBook {
  const d = dayOf(b, date);
  const old = d.friends.find((q) => q.name === f.name && q.nation === f.nation);
  if (old && old.points >= f.points) return b;
  const friends = [...d.friends.filter((q) => q !== old), f]
    .sort((x, y) => y.points - x.points)
    .slice(0, FRIENDS_MAX);
  return put(b, date, { ...d, friends });
}

/** Days in a row up to today (or yesterday, while today is still open). */
export function streak(b: DailyBook, today: string): number {
  const played = (date: string): boolean => b.days[date]?.playedOn === date;
  let n = 0;
  for (let d = played(today) ? today : dateAfter(today, -1); played(d); d = dateAfter(d, -1)) n++;
  return n;
}

export const DAILY_KEY = 'esj-daily';

export function encodeBook(b: DailyBook, today: string): string {
  const oldest = dateAfter(today, -KEEP_FILES_DAYS);
  const days = Object.fromEntries(
    Object.entries(b.days).map(([date, d]) =>
      date >= oldest
        ? [date, d]
        : [date, { ...d, best: null, friends: d.friends.map((f) => ({ ...f, shared: '' })) }],
    ),
  );
  return JSON.stringify({ v: BOOK_VERSION, days });
}

const isJump = (v: unknown): v is DailyJump => {
  const j = v as DailyJump | null;
  return (
    typeof j === 'object' &&
    j !== null &&
    Number.isFinite(j.distanceM) &&
    Number.isFinite(j.points) &&
    typeof j.outcome === 'string'
  );
};

/** Whatever of the stored results makes sense; damaged days are left out. */
export function decodeBook(json: string | null): DailyBook {
  const out = emptyBook();
  let raw: { v?: unknown; days?: unknown } | null;
  try {
    raw = JSON.parse(json ?? 'null') as typeof raw;
  } catch {
    return out;
  }
  if (typeof raw !== 'object' || raw === null || raw.v !== BOOK_VERSION) return out;
  if (typeof raw.days !== 'object' || raw.days === null) return out;
  for (const [date, v] of Object.entries(raw.days as Record<string, DailyDay | null>)) {
    if (!isDate(date) || typeof v !== 'object' || v === null) continue;
    if (!Array.isArray(v.attempts) || v.attempts.length > DAILY_ATTEMPTS) continue;
    if (!v.attempts.every((a) => a === null || isJump(a))) continue;
    out.days[date] = {
      attempts: v.attempts,
      playedOn: isDate(v.playedOn) ? v.playedOn : '',
      best: typeof v.best === 'string' ? v.best : null,
      friends: (Array.isArray(v.friends) ? v.friends : []).filter(
        (f): f is DailyFriend =>
          isJump(f) &&
          typeof f.name === 'string' &&
          typeof f.nation === 'string' &&
          typeof f.shared === 'string',
      ),
    };
  }
  return out;
}

// ── the file friends exchange ───────────────────────────────────────────────

const FORMAT = 'esj-daily-v1';
const RUNS_MAX = 30_000;
const TICKS_MAX = 120 * 240;

interface SharedJump {
  format: typeof FORMAT;
  date: string;
  header: ReplayHeader;
  commands: CommandRun[];
  totalTicks: number;
}

/** What the player did, without the trajectory: that one can be computed. */
export function shareJump(date: string, file: ReplayFile): string {
  const { header, commands, totalTicks } = file;
  return JSON.stringify({
    format: FORMAT,
    date,
    header,
    commands,
    totalTicks,
  } satisfies SharedJump);
}

export const isSharedJump = (json: string): boolean => json.slice(0, 200).includes(`"${FORMAT}"`);

const COMMAND_CHECKS: Record<keyof PlayerCommand, (v: unknown) => boolean> = {
  crouch: (v) => typeof v === 'boolean',
  takeoff: (v) => typeof v === 'boolean',
  telemark: (v) => typeof v === 'boolean',
  pitch: (v) => typeof v === 'number' && Math.abs(v) <= 1,
  vOpen: (v) => typeof v === 'number' && v >= 0 && v <= 1,
};

function readShared(json: string): SharedJump | null {
  let s: SharedJump;
  try {
    s = JSON.parse(json) as SharedJump;
  } catch {
    return null;
  }
  if (typeof s !== 'object' || s === null || s.format !== FORMAT || !isDate(s.date)) return null;
  if (typeof s.header !== 'object' || s.header === null) return null;
  if (!Number.isInteger(s.totalTicks) || s.totalTicks < 1 || s.totalTicks > TICKS_MAX) return null;
  if (!Array.isArray(s.commands) || s.commands.length > RUNS_MAX) return null;
  let last = -1;
  for (const run of s.commands) {
    if (!Number.isInteger(run?.startTick) || run.startTick <= last) return null;
    last = run.startTick;
    const c = run.command as Record<string, unknown> | null;
    if (typeof c !== 'object' || c === null) return null;
    for (const [k, v] of Object.entries(c)) {
      if (!Object.hasOwn(COMMAND_CHECKS, k)) return null;
      if (!COMMAND_CHECKS[k as keyof PlayerCommand](v)) return null;
    }
  }
  return s;
}

export type CheckedJump =
  | { ok: true; date: string; jump: DailyJump; file: ReplayFile }
  /** `foreign`: not such a file; `other`: flown under other conditions; `broken`: the
   *  recorded commands do not lead to a landing. */
  | { ok: false; reason: 'foreign' | 'other' | 'broken' };

/** Fly a shared jump again under the conditions of its day; its score is what comes out. */
export function checkShared(json: string): CheckedJump {
  const s = readShared(json);
  if (!s) return { ok: false, reason: 'foreign' };
  const day = dailyFor(s.date);
  const h = s.header;
  if (
    h.hillId !== day.hillId ||
    h.windSeed !== day.windSeed ||
    h.profileId !== 'sport' ||
    h.tickRateHz !== 240
  )
    return { ok: false, reason: 'other' };
  const start = { gate: day.gate, waitTicks: 0 };
  const rec = new ReplayRecorder({ ...h, snapshotEveryTicks: 60 }, 60);
  // The hash in the header covers abilities and assist: anything but none fails here.
  const run = runResim(
    { header: h, commands: s.commands, totalTicks: s.totalTicks },
    { assist: 'off', start },
    { observer: rec, toStop: true, sampleEvery: 8 },
  );
  if (!run.ok) return { ok: false, reason: 'other' };
  if (!run.landing) return { ok: false, reason: 'broken' };
  const { distanceM, outcome, telemarkQuality } = run.landing;
  const score = computeJumpScore(scoreParams(getHill(day.hillId)), {
    ...gateInput({ jury: day.gate, request: 0 }),
    distanceM,
    outcome: outcome as ScoredOutcome,
    telemarkQuality,
    flight: run.flight,
    avgWindMs: run.avgWindMs,
    seed: day.judgeSeed,
  });
  return {
    ok: true,
    date: s.date,
    jump: { distanceM: score.distanceM, points: score.totalPoints, outcome },
    file: rec.finish({ distanceM, outcome }),
  };
}
