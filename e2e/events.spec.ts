import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/** An event under way keeps its hill and its rivals, whatever else is opened. */

const fixture = readFileSync(
  fileURLToPath(new URL('./fixtures/replay-proto100.json', import.meta.url)),
  'utf8',
);

type EsjWindow = {
  __esj?: {
    theaterLoad(json: string): void;
    theaterState(): { hillId: string } | null;
    probe(): { hillId: string; phase: string };
    tourState(): { seed: number; stageIdx: number; phase: string } | null;
    setHill(id: string): void;
    scene: { skipIntro(): void };
  };
};

const esj = <T>(page: Page, fn: (e: NonNullable<EsjWindow['__esj']>) => T): Promise<T> =>
  page.evaluate(
    (src) => new Function('e', `return (${src})(e)`)((window as unknown as EsjWindow).__esj) as T,
    fn.toString(),
  );

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
}

/** Down the hill without a takeoff: the shortest way to a result. */
async function hop(page: Page): Promise<void> {
  await esj(page, (e) => e.scene.skipIntro());
  await page.keyboard.press('Space'); // off on the next green
  await expect
    .poll(async () => (await esj(page, (e) => e.probe())).phase, { timeout: 150_000 })
    .toBe('stopped');
}

const phase = async (page: Page): Promise<string | undefined> =>
  (await esj(page, (e) => e.tourState()))?.phase;

test.describe('team events and championships (Phase 19)', () => {
  test.use({ storageState: FIRST_VISIT });

  test('twelve nations, one group at a time, and a podium at the end', async ({ page }) => {
    test.setTimeout(300_000);
    await boot(page);
    await esj(page, (e) => e.setHill('frenstat-106'));
    await page.getByTestId('hud-mode-select').selectOption('team');
    await page.getByTestId('hud-team-nation').selectOption('CZE');
    // Without the broadcast the first three groups are over at once.
    expect((await esj(page, (e) => e.tourState()))!.stageIdx).toBe(3);
    const board = page.getByTestId('hud-tour');
    await expect(board).toContainText('group 4/4');
    await expect(board.locator('.to-nation')).toHaveCount(12);
    await expect(board.locator('.me-you')).toContainText('Czechia');

    await page.getByTestId('hud-team-role').selectOption('all');
    expect((await esj(page, (e) => e.tourState()))!.stageIdx).toBe(0);
    await page.getByTestId('hud-team-role').selectOption('one');
    await page.keyboard.press('Escape');
    await hop(page);
    // A hop is not enough for the last eight: the others decide it among themselves.
    expect(await phase(page)).toBe('eliminated');
    await expect(page.getByTestId('hud-podium').locator('li')).toHaveCount(3);
    await expect(page.getByTestId('hud-podium-mine')).toContainText('Your team finished in place');
    await page.keyboard.press('Space');
    await expect.poll(() => phase(page)).toBe('playing');
  });

  test('a championship goes from event to event and outlives a reload', async ({ page }) => {
    test.setTimeout(300_000);
    await boot(page);
    await page.getByTestId('hud-mode-select').selectOption('champ');
    await page.getByTestId('hud-champ-select').selectOption('games');
    await expect(page.getByTestId('hud-hill-select')).toHaveValue('frenstat-106');
    await expect(page.getByTestId('hud-hill-select')).toBeDisabled();
    const champ = page.getByTestId('hud-champ');
    await expect(champ.locator('.champ-events li')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await hop(page);
    await expect(page.getByTestId('hud-podium')).toContainText('Normal hill');
    await expect(champ.locator('.champ-medals tr').first()).toBeVisible();
    await expect(champ.locator('.is-done')).toHaveCount(1);

    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj);
    await page.getByTestId('hud-mode-select').selectOption('champ');
    await expect(champ.locator('.is-done')).toHaveCount(1);
    await expect(champ.locator('.is-now')).toContainText('Mixed team');
    await expect(page.getByTestId('hud-champ-select')).toBeDisabled(); // settled by now
  });
});

test.describe('events under way', () => {
  test.use({ storageState: FIRST_VISIT });

  test('a recording from another hill leaves the tournament where it was', async ({ page }) => {
    await boot(page);
    await page.getByTestId('hud-mode-select').selectOption('tournament');
    const before = (await esj(page, (e) => e.tourState()))!;
    await page.evaluate((j) => (window as unknown as EsjWindow).__esj!.theaterLoad(j), fixture);
    await expect(page.getByTestId('hud-theater')).toBeVisible();
    expect((await esj(page, (e) => e.theaterState()))!.hillId).toBe('proto-100');
    expect((await esj(page, (e) => e.probe())).hillId).toBe('oberstdorf-137');
    await page.getByTestId('theater-close').click();
    await expect(page.getByTestId('hud-hill-select')).toHaveValue('oberstdorf-137');
    expect(await esj(page, (e) => e.tourState())).toMatchObject(before);
  });

  test('a new hill brings a new field to the small meet', async ({ page }) => {
    await boot(page);
    await page.getByTestId('hud-mode-select').selectOption('meet');
    const dists = async (): Promise<number[]> =>
      (await page.locator('[data-testid="hud-meet"] .me-dist').allInnerTexts())
        .map((d) => parseFloat(d))
        .filter((d) => d > 0);
    await page.getByTestId('hud-hill-select').selectOption('frenstat-106');
    expect(Math.max(...(await dists()))).toBeLessThan(150);
    await page.getByTestId('hud-hill-select').selectOption('planica-240');
    await expect.poll(async () => Math.max(...(await dists()))).toBeGreaterThan(170);
  });
});
