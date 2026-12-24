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
    probe(): { hillId: string };
    tourState(): { seed: number; stageIdx: number } | null;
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
