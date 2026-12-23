import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/** Phase 11: dressing the jumper in the menu, through the real controls. */
interface Jumper {
  name: string;
  nation: string;
  look: { suit: number; suit2: number; hair: string; pattern: string };
  preview: boolean;
}
type EsjWindow = {
  __esj?: { jumperState(): Jumper; probe(): { phase: string; atStart: boolean; speedMs: number } };
};

const state = (page: Page): Promise<Jumper> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.jumperState());
const probe = (page: Page) => page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function boot(page: Page): Promise<void> {
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
}

test.use({ storageState: FIRST_VISIT });

test('the player dresses a jumper, sees them, and finds them again', async ({ page }) => {
  await page.goto('/');
  await boot(page);
  await expect(page.getByTestId('hud-start-card')).toBeVisible();
  await page.getByTestId('hud-jumper-toggle').click();
  expect((await state(page)).preview).toBe(true);
  await expect(page.getByTestId('hud-start-card')).toHaveCount(0); // nothing covers the jumper

  // Letters of the name are text, not game keys (R restarts, V, C, T, M …).
  await page.getByTestId('je-name').fill('');
  await page.getByTestId('je-name').pressSequentially('Vrtmc');
  expect((await probe(page)).atStart).toBe(true);
  await expect(page.getByTestId('je-kit')).toBeDisabled(); // no nation, no team colours
  await page.getByTestId('je-nation').selectOption('POL');
  await page.getByTestId('je-kit').click();
  await page.getByTestId('je-hair').selectOption('braid');
  await page.getByTestId('je-pattern').selectOption('yoke');
  await page.getByTestId('je-suit2').fill('#123456');

  const mine = await state(page);
  expect(mine).toMatchObject({ name: 'Vrtmc', nation: 'POL' });
  expect(mine.look).toMatchObject({ suit: 0xffffff, suit2: 0x123456, hair: 'braid' });

  await page.reload();
  await boot(page);
  const back = await state(page);
  expect(back.name).toBe('Vrtmc');
  expect(back.look).toEqual(mine.look);
  expect(back.preview).toBe(false);

  await page.getByTestId('hud-jumper-toggle').click();
  await page.getByTestId('je-random').click();
  expect((await state(page)).look).not.toEqual(mine.look);
  await page.getByTestId('je-reset').click();
  expect((await state(page)).look.hair).toBe('short');
});

test('starting a jump ends the fitting', async ({ page }) => {
  await page.goto('/');
  await boot(page);
  await page.getByTestId('hud-jumper-toggle').click();
  expect((await state(page)).preview).toBe(true);
  await page.keyboard.press('Escape'); // give the keyboard back to the game
  await page.keyboard.press('Space');
  await expect
    .poll(async () => (await probe(page)).speedMs, { timeout: 30_000 })
    .toBeGreaterThan(1);
  expect((await state(page)).preview).toBe(false);
});
