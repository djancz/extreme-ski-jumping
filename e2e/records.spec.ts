import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, test, type Page } from '@playwright/test';
import { CLASSIC_LIGHT } from './storage.ts';

/**
 * M34 persistence E2E: the history a match writes is FILE state, not
 * process state. A dedicated mp server runs on a spare port with a scratch
 * SQLite file (a server on :8787 stays untouched); pilots play a
 * real server-scored match; the server process is then KILLED and restarted
 * against the same file; a fresh client page — with no room and no cached
 * state — asks the new process for hill records and gets the old match back,
 * byte for byte, off disk.
 */

interface MpState {
  connected: boolean;
  code: string | null;
  youId: string | null;
  players: { id: string; name: string }[];
  spectators: { id: string; name: string }[];
  match: { phase: string } | null;
  records: {
    hill: string;
    top: { pilot: string; distanceM: number; points: number }[];
    recent: { code: string; standings: { name: string; total: number }[] }[];
  } | null;
  error: string | null;
}

type EsjWindow = { __esj?: { mpState(): MpState; probe(): { phase: string } } };

const PORT = 8799; // spare: never the default server
const MP = `mpserver=localhost:${PORT}`;

const mp = (page: Page): Promise<MpState | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.mpState());

async function boot(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
}

test.describe('persistent history (M34)', { tag: '@heavy' }, () => {
  test.use({ storageState: CLASSIC_LIGHT });
  test('records and match history survive a full server restart', async ({ browser }) => {
    test.setTimeout(360_000);
    const dir = mkdtempSync(`${tmpdir()}/esj-m34-`);
    const env = { ...process.env, ESJ_PORT: String(PORT), ESJ_DB: `${dir}/hist.db` };
    const fd = openSync(`${dir}/server.log`, 'a');
    let child: ChildProcess | null = null;
    const spawnServer = (): void => {
      child = spawn('node', ['src/main.ts'], {
        cwd: 'apps/server',
        env,
        stdio: ['ignore', fd, fd],
      });
    };
    const killChild = (): void => {
      // SIGKILL: an uncompromisable crash — no exit handlers, no SQLite
      // close(), no WAL checkpoint. Durability must live in the file.
      // (Closure so TS sees the declared type, not the stale narrowing.)
      child?.kill('SIGKILL');
    };
    const healthyNow = async (): Promise<boolean> => {
      try {
        return (await (await fetch(`http://localhost:${PORT}/healthz`)).text()) === 'ok';
      } catch {
        return false;
      }
    };
    const waitHealthy = async (): Promise<void> => {
      await expect.poll(healthyNow, { timeout: 30_000, message: 'mp server healthy' }).toBe(true);
    };
    const a = await browser.newPage();
    const b = await browser.newPage();
    try {
      // A leftover server from an aborted run would answer with stale data —
      // fail loudly instead of quietly proving nothing.
      expect(await healthyNow(), `spare port ${PORT} must be free`).toBe(false);
      spawnServer();
      await waitHealthy();

      // A real, fully validated match (same production path as M30/M31 specs).
      await boot(a, `/?${MP}`);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-name').fill('Ada');
      await a.getByTestId('hud-mp-rounds').fill('1');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;
      await boot(b, `/?${MP}&room=${code}`);
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      await a.getByTestId('hud-mp-ready').click();
      await b.getByTestId('hud-mp-ready').click();
      // Both pilots jump; the match completes on the server.
      await expect
        .poll(async () => (await mp(a))?.match?.phase, { timeout: 180_000, message: 'FINAL' })
        .toBe('final');

      // The FINAL-triggered query already filled the HUD from the DB-backed
      // server: Ada's jump is a hill record and the match is in the history.
      await expect
        .poll(async () => (await mp(a))?.records?.recent.some((m) => m.code === code), {
          timeout: 20_000,
          message: 'history served',
        })
        .toBe(true);
      const rec = (await mp(a))!.records!;
      expect(rec.top.length).toBeGreaterThanOrEqual(2); // one jump per pilot
      expect(rec.top[0]!.distanceM).toBeGreaterThan(10);
      await expect(a.getByTestId('hud-mp-records')).toContainText('Hill records');
      await expect(a.getByTestId('hud-mp-recent')).toContainText(code);

      // Catastrophic loss: SIGKILL the server process. No exit handler runs,
      // no database close, no checkpoint — its memory is gone and the WAL
      // journal is mid-flight. Durability now is a property of the file.
      killChild();
      await new Promise<void>((res) => child!.on('exit', () => res()));

      // A fresh process on the same file. Page A reloads as a TOTAL stranger:
      // same server URL, no room, no cached state — only the client's own
      // panel-open asks for history, and the answer can only come from disk.
      spawnServer();
      await waitHealthy();
      await boot(a, `/?${MP}`);
      await a.getByTestId('hud-mp-open').click();
      await expect
        .poll(async () => (await mp(a))?.records?.recent.some((m) => m.code === code), {
          timeout: 30_000,
          message: 'history survived the restart',
        })
        .toBe(true);
      const after = (await mp(a))!.records!;
      expect(after.top.length).toBe(rec.top.length); // nothing gained, nothing lost
      expect(after.top[0]!.pilot).toBe(rec.top[0]!.pilot);
      expect(after.top[0]!.distanceM).toBeCloseTo(rec.top[0]!.distanceM, 6);
      expect(after.top[0]!.points).toBeCloseTo(rec.top[0]!.points, 6);
    } finally {
      killChild();
      await a.close().catch(() => undefined);
      await b.close().catch(() => undefined);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a dead room code after a server restart says the server restarted', async ({ page }) => {
    test.setTimeout(240_000);
    const dir = mkdtempSync(`${tmpdir()}/esj-restart-`);
    const env = { ...process.env, ESJ_PORT: String(PORT), ESJ_DB: `${dir}/hist.db` };
    const fd = openSync(`${dir}/server.log`, 'a');
    let child: ChildProcess | null = null;
    const spawnServer = (): void => {
      child = spawn('node', ['src/main.ts'], {
        cwd: 'apps/server',
        env,
        stdio: ['ignore', fd, fd],
      });
    };
    const healthyNow = async (): Promise<boolean> => {
      try {
        return (await (await fetch(`http://localhost:${PORT}/healthz`)).text()) === 'ok';
      } catch {
        return false;
      }
    };
    const waitHealthy = async (): Promise<void> => {
      await expect.poll(healthyNow, { timeout: 30_000, message: 'mp server healthy' }).toBe(true);
    };
    const killChild = (): void => {
      child?.kill('SIGKILL'); // closure: sees the declared type, not the stale narrowing
    };
    try {
      expect(await healthyNow(), `spare port ${PORT} must be free`).toBe(false);
      spawnServer();
      await waitHealthy();

      // One pilot sits in a real room — the seat this browser stores is now
      // stamped with THIS server's boot id (welcome.boot).
      await boot(page, `/?${MP}`);
      await page.getByTestId('hud-mp-open').click();
      await page.getByTestId('hud-mp-name').fill('Ada');
      await page.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(page))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(page))!.code!;

      // A brand-new process: rooms and seats are process-lifetime, so this
      // code now genuinely does not exist — but memory + boot id changed.
      killChild();
      await new Promise<void>((res) => child!.on('exit', () => res()));
      spawnServer();
      await waitHealthy();

      // Reopen the invite link in the SAME browser profile. The answer must
      // diagnose the restart — "no room with that code" would dare the
      // player to retype the same RIGHT code forever.
      await boot(page, `/?${MP}&room=${code}`);
      await expect
        .poll(async () => (await mp(page))?.error, { timeout: 20_000 })
        .toBe('room-gone-restart');
      await expect(page.getByTestId('hud-mp-error')).toContainText('Server restarted');
      await expect(page.getByTestId('hud-mp-error')).toContainText(`room ${code}`);

      // And the wrong-code path stays honest in the plain sense: a code this
      // browser never sat in gets the classic answer, same restart or not.
      await page.goto(`/?${MP}&room=ZZZZZ`);
      await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
        timeout: 45_000,
      });
      await expect
        .poll(async () => (await mp(page))?.error, { timeout: 20_000 })
        .toBe('unknown-room');
    } finally {
      killChild();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
