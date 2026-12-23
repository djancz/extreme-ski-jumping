import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CLASSIC_LIGHT } from './storage.ts';

/**
 * M38 ghost-field E2E (ADR-0015): verified multiplayer jumps become GUEST
 * entries on tournament/career boards. Nothing is invented here either:
 * a dedicated mp server on a spare port writes a REAL server-validated
 * match (ADR-0014 pipeline, same pattern as the M34 records E2E) to a
 * scratch SQLite file, and the solo boards must then show exactly those
 * stored jumps — labelled as guests that cannot qualify. The career
 * booking of a ghost-loaded weekend records `beatGhost` as the true
 * comparison against those ledger rows (cross-checked from the raw cells
 * and the client's own hillTops answer, never assumed). A long-lived
 * server on :8787 and its ledger stay untouched.
 */

interface MpState {
  code: string | null;
  players: { id: string }[];
  match: { phase: string } | null;
  hillTops: Record<string, { pilot: string; points: number }[]>;
}

interface TourState {
  seed: number;
  phase: string;
  stageIdx: number;
  athletes: { name: string; isPlayer: boolean }[];
  qualifiedNames: string[] | null;
  cells: ({ distanceM: number; points: number; outcome: string } | null)[][];
  bibs: number[][];
}

interface CareerState {
  v: number;
  seasons: {
    weekends: { cupFinish: number | null; beatGhost: boolean | null }[];
  }[];
}

type EsjWindow = {
  __esj?: {
    mpState(): MpState;
    probe(): { phase: string };
    tourState(): TourState | null;
    careerState(): CareerState | null;
  };
};

const mp = (page: Page): Promise<MpState | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.mpState());

const probe = (page: Page): Promise<{ phase: string } | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

const tour = (page: Page): Promise<TourState | null | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.tourState() ?? null);

const career = (page: Page): Promise<CareerState | null | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.careerState() ?? null);

const ghostBlock = (page: Page): Locator => page.getByTestId('hud-tour-ghosts');

async function boot(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  await page.getByTestId('hud-quality-select').selectOption('low');
}

test.describe('ghost fields from the verified ledger (M38)', { tag: '@heavy' }, () => {
  test.use({ storageState: CLASSIC_LIGHT });
  test('a server-validated match enters the cup hill boards as labelled guests', async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const PORT = 8798; // spare: never the default server
    const MP = `mpserver=localhost:${PORT}`;
    const dir = mkdtempSync(`${tmpdir()}/esj-m38-`);
    const env = { ...process.env, ESJ_PORT: String(PORT), ESJ_DB: `${dir}/ghosts.db` };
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
    const killChild = (): void => {
      child?.kill('SIGKILL'); // closure: sees the declared type, not the stale narrowing
    };
    const a = await browser.newPage();
    const b = await browser.newPage();
    try {
      expect(await healthyNow(), `spare port ${PORT} must be free`).toBe(false);
      spawnServer();
      await expect.poll(healthyNow, { timeout: 30_000, message: 'mp server healthy' }).toBe(true);

      // A real match on a CUP hill — both pilots on Oberstdorf (HS137), one
      // round, jumps auto-submitted, server re-sim-validated (M31 path).
      // Passive hops are fine: a verified fall is still a verified jump —
      // exactly what makes the ledger honest ghost material.
      await boot(a, `/?${MP}`);
      await a.getByTestId('hud-hill-select').selectOption('oberstdorf-137');
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-name').fill('Ada');
      await a.getByTestId('hud-mp-rounds').fill('1');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;
      await boot(b, `/?${MP}&room=${code}`);
      await b.getByTestId('hud-hill-select').selectOption('oberstdorf-137');
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      await a.getByTestId('hud-mp-ready').click();
      await b.getByTestId('hud-mp-ready').click();
      await expect
        .poll(async () => (await mp(a))?.match?.phase, { timeout: 240_000, message: 'FINAL' })
        .toBe('final');

      // The FINAL-triggered history query must fill the client's per-hill
      // store (M38 ghost material) with the two verified HS137 jumps.
      await expect
        .poll(async () => (await mp(a))?.hillTops['oberstdorf-137']?.length ?? 0, {
          timeout: 30_000,
          message: 'HS137 ghosts loaded',
        })
        .toBeGreaterThanOrEqual(2);
      const tops = (await mp(a))!.hillTops['oberstdorf-137']!;
      expect(new Set(tops.map((t) => t.pilot))).toEqual(new Set(['Ada', 'Pilot']));

      // Tournament boards on that server show them as labelled guests —
      // and never as field rows: the event stays 40 AI + you.
      await a.getByTestId('hud-mode-select').selectOption('tournament');
      await expect
        .poll(async () => (await tour(a))?.phase ?? 'none', { timeout: 30_000 })
        .toBe('playing');
      await expect(ghostBlock(a)).toContainText('Ada');
      await expect(ghostBlock(a)).toContainText('Pilot');
      await expect(ghostBlock(a)).toContainText('cannot qualify');
      const t = (await tour(a))!;
      expect(t.athletes).toHaveLength(41);
      expect(t.athletes.filter((x) => x.name === 'Ada')).toHaveLength(0);

      // Career: one passive qualification jump. Whatever the event decides is
      // the honest verdict — a DNQ books the weekend immediately, a made cut
      // leaves it unbooked. Either way NO ghost arithmetic may be assumed.
      await a.getByTestId('hud-mode-select').selectOption('career');
      await expect
        .poll(async () => (await tour(a))?.phase ?? 'none', { timeout: 30_000 })
        .toBe('playing');
      await expect.poll(async () => (await probe(a))?.phase, { timeout: 120_000 }).toBe('inrun');
      await expect
        .poll(async () => (await probe(a))?.phase, { timeout: 120_000, message: 'jump lands' })
        .toBe('stopped');
      await expect
        .poll(async () => (await tour(a))?.cells[0]?.[40]?.points ?? null, { timeout: 15_000 })
        .not.toBeNull();
      const decided = (await tour(a))!;
      const mine = decided.cells[0]![40]!.points;
      const best = Math.max(...tops.map((x) => x.points));
      const expected = mine > best;
      if (decided.phase === 'eliminated') {
        await expect
          .poll(async () => (await career(a))?.seasons[0]?.weekends.length ?? 0, {
            timeout: 15_000,
          })
          .toBe(1);
        const booked = (await career(a))!.seasons[0]!.weekends[0]!;
        expect(booked.cupFinish).toBeNull();
        expect(
          booked.beatGhost,
          `qual ${mine.toFixed(1)} vs verified best ${best.toFixed(1)}`,
        ).toBe(expected);
        await expect(a.getByTestId('hud-career-ach-ghost-breaker')).toContainText(
          expected ? '✓' : '·',
        );
      } else {
        // Made the Club cut with a hop — the weekend owes its cup rounds, so
        // nothing may be booked yet, ghost comparison included.
        expect(decided.phase).toBe('playing');
        expect((await career(a))!.seasons[0]!.weekends).toHaveLength(0);
      }
    } finally {
      killChild();
      await a.close().catch(() => undefined);
      await b.close().catch(() => undefined);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
