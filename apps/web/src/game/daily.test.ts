import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import { runJumpOnHill } from '@esj/headless';
import { configHashString, ReplayRecorder, type ReplayFile } from '@esj/replay';
import { hashString } from '@esj/shared';
import { startTag } from '@esj/sim';
import {
  addFriend,
  attachBest,
  attemptsLeft,
  bestOf,
  checkShared,
  DAILY_ATTEMPTS,
  dailyFor,
  dateAfter,
  dateOf,
  dayOf,
  decodeBook,
  emptyBook,
  encodeBook,
  isDate,
  isSharedJump,
  settleAttempt,
  shareJump,
  spendAttempt,
  streak,
  type DailyJump,
} from './daily.ts';

const DATE = '2026-12-24';
const jump = (points: number): DailyJump => ({ distanceM: 120, points, outcome: 'telemark' });

/** A real jump of the day, recorded the way the game records one. */
function fly(date: string, seed = 3, assist = 'off'): ReplayFile {
  const day = dailyFor(date);
  const hill = getHill(day.hillId);
  const start = { gate: day.gate, waitTicks: 0 };
  const rec = new ReplayRecorder({
    hillId: hill.id,
    profileId: 'sport',
    tickRateHz: 240,
    snapshotEveryTicks: 60,
    windSeed: day.windSeed,
    player: 'Jana',
    nation: 'CZE',
    configHash: hashString(
      configHashString({
        hillId: hill.id,
        profileId: 'sport',
        tickRateHz: 240,
        windSeed: day.windSeed,
        assist,
        start: startTag(start),
      }),
    ),
  });
  const r = runJumpOnHill(hill, {
    hillId: hill.id,
    profileId: 'sport',
    windSeed: day.windSeed,
    seed,
    start,
    observer: rec,
  });
  return rec.finish({ distanceM: r.distanceM, outcome: r.outcome });
}

describe('the day', () => {
  it('is the same for everybody and another one tomorrow', () => {
    expect(dailyFor(DATE)).toEqual(dailyFor(DATE));
    expect(dailyFor(DATE).windSeed).not.toBe(dailyFor(dateAfter(DATE, 1)).windSeed);
    expect(getHill(dailyFor(DATE).hillId).category).toMatch(/normal|large|flying/);
  });

  it('visits every real hill in turn and never the same one two days running', () => {
    const days = Array.from({ length: 400 }, (_, i) => dailyFor(dateAfter(DATE, i)));
    expect(new Set(days.map((d) => d.hillId)).size).toBe(20);
    days.forEach((d, i) => i > 0 && expect(d.hillId).not.toBe(days[i - 1]!.hillId));
    expect(Math.max(...days.map((d) => d.gate))).toBe(3);
  });

  it('follows the calendar on the wall', () => {
    expect(dateOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dateAfter('2026-12-31', 1)).toBe('2027-01-01');
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('yesterday')).toBe(false);
  });
});

describe('attempts', () => {
  it('are spent on leaving the bar, three of them, and the best one counts', () => {
    let b = emptyBook();
    for (const pts of [90, 130, 110]) {
      b = spendAttempt(b, DATE, DATE);
      expect(dayOf(b, DATE).attempts.at(-1)).toBeNull();
      b = attachBest(settleAttempt(b, DATE, jump(pts)), DATE, `file ${pts}`);
    }
    const d = dayOf(b, DATE);
    expect(attemptsLeft(d)).toBe(0);
    expect(bestOf(d)!.points).toBe(130);
    expect(d.best).toBe('file 130');
    expect(spendAttempt(b, DATE, DATE)).toBe(b);
    expect(settleAttempt(b, DATE, jump(999))).toBe(b); // nothing is under way
  });

  it('a closed page has cost one', () => {
    const b = decodeBook(encodeBook(spendAttempt(emptyBook(), DATE, DATE), DATE));
    expect(attemptsLeft(dayOf(b, DATE))).toBe(DAILY_ATTEMPTS - 1);
    expect(bestOf(dayOf(b, DATE))).toBeNull();
  });

  it('days in a row count only when played on the day', () => {
    let b = emptyBook();
    const day = (n: number): string => dateAfter(DATE, n);
    for (const n of [-4, -2, -1]) b = spendAttempt(b, day(n), day(n));
    expect(streak(b, DATE)).toBe(2); // today is still open
    b = spendAttempt(b, day(-3), DATE); // caught up later
    expect(streak(b, DATE)).toBe(2);
    b = spendAttempt(b, DATE, DATE);
    expect(streak(b, DATE)).toBe(3);
  });

  it('old days keep their numbers and drop the files; damage is left out', () => {
    const old = dateAfter(DATE, -30);
    let b = attachBest(
      settleAttempt(spendAttempt(emptyBook(), old, old), old, jump(100)),
      old,
      'f',
    );
    b = addFriend(b, old, { ...jump(90), name: 'Jana', nation: 'CZE', shared: 'theirs' });
    const back = decodeBook(encodeBook(b, DATE));
    expect(bestOf(dayOf(back, old))!.points).toBe(100);
    expect(dayOf(back, old).best).toBeNull();
    expect(dayOf(back, old).friends[0]).toMatchObject({ name: 'Jana', shared: '' });
    expect(decodeBook('{"v":1,"days":{"2026-12-24":{"attempts":[{}]},"x":1}}')).toEqual(
      emptyBook(),
    );
    expect(decodeBook('junk')).toEqual(emptyBook());
  });
});

describe('a shared jump', () => {
  const file = fly(DATE);
  const json = shareJump(DATE, file);

  it('is small, and flying it again gives the very same jump', () => {
    expect(isSharedJump(json)).toBe(true);
    const checked = checkShared(json);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.date).toBe(DATE);
    expect(Math.abs(checked.jump.distanceM - file.header.distanceM!)).toBeLessThanOrEqual(0.25);
    expect(checked.file.header.player).toBe('Jana');
    // Rebuilt whole: the ghost has a trajectory to fly.
    expect(checked.file.snapshots.length).toBe(file.snapshots.length);
    expect(checked.file.totalTicks).toBe(file.totalTicks);
  });

  it('scores what was flown, whatever the file claims', () => {
    const honest = checkShared(json);
    const boast = JSON.parse(json) as { header: { distanceM: number } };
    boast.header.distanceM = 300;
    const checked = checkShared(JSON.stringify(boast));
    expect(honest.ok && checked.ok && checked.jump).toEqual(honest.ok && honest.jump);
  });

  it('of another day, with assist, or not a jump at all is refused', () => {
    const other = JSON.parse(json) as { date: string };
    other.date = '2026-12-25';
    expect(checkShared(JSON.stringify(other))).toEqual({ ok: false, reason: 'other' });
    expect(checkShared(shareJump(DATE, fly(DATE, 3, 'beginner')))).toMatchObject({ ok: false });
    const wild = JSON.parse(json) as { commands: unknown[] };
    wild.commands = [{ startTick: 0, command: { pitch: 9 } }];
    expect(checkShared(JSON.stringify(wild))).toEqual({ ok: false, reason: 'foreign' });
    for (const bad of ['', '{}', 'null', '[]', '{"format":"esj-daily-v1"}'])
      expect(checkShared(bad)).toEqual({ ok: false, reason: 'foreign' });
  });

  it('a friend’s better file replaces the worse one', () => {
    const f = (points: number) => ({ ...jump(points), name: 'Jana', nation: 'CZE', shared: 's' });
    let b = addFriend(emptyBook(), DATE, f(100));
    expect(addFriend(b, DATE, f(90))).toBe(b);
    b = addFriend(b, DATE, f(120));
    b = addFriend(b, DATE, { ...f(110), name: 'Petr' });
    expect(dayOf(b, DATE).friends.map((q) => [q.name, q.points])).toEqual([
      ['Jana', 120],
      ['Petr', 110],
    ]);
  });
});
