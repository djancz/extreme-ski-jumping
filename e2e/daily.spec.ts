import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/** The daily challenge (Phase 20, ADR-0022) between two players on two computers. */

type EsjWindow = {
  __esj?: {
    probe(): {
      phase: string;
      trackS: number;
      tableEdgeS: number;
      speedMs: number;
      hillId: string;
      ghost: { player: string } | null;
    };
    setJumper(p: { name?: string; nation?: string }): void;
    scene: { skipIntro(): void };
  };
};

const probe = (page: Page) => page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function player(browser: Browser, name: string, query = ''): Promise<Page> {
  const context = await browser.newContext({ storageState: FIRST_VISIT, acceptDownloads: true });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 24, 10, 0));
  await page.goto(`/${query}`);
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  await page.evaluate(
    (n) => (window as unknown as EsjWindow).__esj!.setJumper({ name: n, nation: 'CZE' }),
    name,
  );
  return page;
}

/** By the keys alone: the file carries what the player pressed, nothing else counts. */
async function jump(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as EsjWindow).__esj!.scene.skipIntro());
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => {
      const p = (window as unknown as EsjWindow).__esj!.probe();
      return p.phase === 'inrun' && p.trackS > p.tableEdgeS - 8;
    },
    null,
    { timeout: 90_000, polling: 'raf' },
  );
  await page.keyboard.press('Space');
  await expect.poll(async () => (await probe(page)).phase, { timeout: 120_000 }).toBe('stopped');
}

test('one jump of the day travels to a friend, who can fly against it', async ({ browser }) => {
  test.setTimeout(360_000);
  const jana = await player(browser, 'Jana');
  await jana.getByTestId('hud-mode-select').selectOption('daily');
  expect((await probe(jana)).hillId).toBe('oberstdorf-137');
  for (const id of ['hud-hill-select', 'hud-profile-select', 'hud-assist-select'])
    await expect(jana.getByTestId(id)).toBeDisabled();
  await expect(jana.getByTestId('hud-daily-left')).toContainText('3 attempts left');
  await expect(jana.getByTestId('hud-daily-share')).toBeDisabled();
  await jump(jana);
  const mine = jana.getByTestId('hud-daily-table').locator('li');
  await expect(mine).toHaveCount(1);
  const points = (await mine.innerText()).match(/-?\d+\.\d/)![0];

  // Nothing of it reaches the record boards.
  expect(await jana.evaluate(() => localStorage.getItem('esj.records.v1'))).toBeNull();

  const [download] = await Promise.all([
    jana.waitForEvent('download'),
    jana.getByTestId('hud-daily-share').click(),
  ]);
  expect(download.suggestedFilename()).toBe('esj-2026-12-24.esjday');
  const path = await download.path();
  const file = readFileSync(path, 'utf8');
  expect(file.length).toBeLessThan(120_000);

  const petr = await player(browser, 'Petr', '?daily=2026-12-24');
  await expect(petr.getByTestId('hud-daily')).toBeVisible();
  // A changed file does not get through, the real one does, with the same points.
  await petr
    .getByTestId('hud-daily-file')
    .setInputFiles({ name: 'x.esjday', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(petr.getByTestId('hud-daily-note')).toContainText('not a result');
  await petr.getByTestId('hud-daily-file').setInputFiles({
    name: 'jana.esjday',
    mimeType: 'application/json',
    buffer: Buffer.from(file),
  });
  await expect(petr.getByTestId('hud-daily-note')).toContainText('Flown again and confirmed', {
    timeout: 30_000,
  });
  const row = petr.getByTestId('hud-daily-table').locator('li');
  await expect(row).toContainText('Jana');
  await expect(row).toContainText(points);
  await row.getByRole('button').click();
  expect((await probe(petr)).ghost!.player).toBe('Jana');
  await jana.context().close();
  await petr.context().close();
});

test('an attempt left on the way counts as spent, and the choices come back', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const page = await player(browser, 'Jana');
  await page.getByTestId('hud-hill-select').selectOption('planica-240');
  await page.getByTestId('hud-assist-select').selectOption('standard');
  await page.getByTestId('hud-mode-select').selectOption('daily');
  await page.evaluate(() => (window as unknown as EsjWindow).__esj!.scene.skipIntro());
  await page.keyboard.press('Space');
  await expect.poll(async () => (await probe(page)).speedMs).toBeGreaterThan(1);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj);
  await page.getByTestId('hud-mode-select').selectOption('daily');
  await expect(page.getByTestId('hud-daily-left')).toContainText('2 attempts left');
  await expect(page.getByTestId('hud-daily-tries')).toContainText('no result');
  await page.getByTestId('hud-mode-select').selectOption('quick');
  await expect(page.getByTestId('hud-assist-select')).toHaveValue('standard');
  await page.context().close();
});
