import { expect, test, type Page } from '@playwright/test';
import { ON_AIR } from './storage.ts';

/** Phase 14: rivals on the air, the line to beat, and the World Cup season. */
interface Show {
  view: {
    kind: 'jump' | 'highlight';
    name: string;
    index: number;
    of: number;
    speed: number;
    result: { distanceM: number; rank: number } | null;
  } | null;
  due: boolean;
  unseen: number;
  leadM: number | null;
}
type EsjWindow = {
  __esj?: {
    showState(): Show;
    seasonState(): { results: { hillId: string; board: { key: string }[] }[] } | null;
  };
};

const show = (page: Page): Promise<Show> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.showState());
const booked = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.seasonState()?.results.length ?? -1);

/** A season with one win behind the player: they start last of fifty in Ruka. */
const LEADER = JSON.stringify({
  v: 1,
  seed: 5,
  women: false,
  difficulty: 'world-cup',
  pick: null,
  results: [
    {
      hillId: 'lillehammer-140',
      board: ['you', ...Array.from({ length: 49 }, (_, i) => `m${String(i + 1).padStart(2, '0')}`)]
        // Fifty starters: the player and forty-nine others.
        .map((key, i) => ({ key, total: 300 - i })),
    },
  ],
});

async function openSeason(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
  await page.getByTestId('hud-mode-select').selectOption('season');
}

test.use({ storageState: ON_AIR });
test.beforeEach(async ({ page }) => {
  await page.addInitScript((season) => {
    if (!localStorage.getItem('esj-season')) localStorage.setItem('esj-season', season);
  }, LEADER);
});

test('rivals jump one after the other and give nothing away', async ({ page }) => {
  await openSeason(page);
  await expect(page.getByTestId('tv-lower')).toBeVisible();
  let s = await show(page);
  expect(s.view).toMatchObject({ kind: 'jump', index: 1, of: 49, result: null });
  expect(s.unseen).toBe(49);
  await expect(page.getByTestId('tv-board')).toHaveCount(0); // nobody has a result yet

  await page.getByTestId('tv-speed-4').click();
  await expect(page.getByTestId('tv-result')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('tv-board').locator('li')).toHaveCount(1);

  await page.keyboard.press('Space'); // on to the next one, not a push off the bar
  await expect.poll(async () => (await show(page)).view?.index).toBe(2);
  s = await show(page);
  expect(s.view!.speed).toBe(4);
  expect(s.unseen).toBe(48);

  await page.keyboard.press('r'); // straight to my turn
  await expect(page.getByTestId('tv-lower')).toHaveCount(0);
  await expect(page.getByTestId('hud-start-card')).toBeVisible();
  s = await show(page);
  expect(s).toMatchObject({ view: null, unseen: 0 });
  await expect(page.getByTestId('hud-lead')).toBeVisible();
  await expect(page.getByTestId('hud-season')).toContainText('1/20');
  // The season belongs to the jumper it was begun with.
  await page.getByTestId('hud-jumper-toggle').click();
  await expect(page.getByTestId('je-pick')).toBeDisabled();
  await page.getByTestId('hud-jumper-toggle').click();

  // Without the broadcast the event goes straight to the player.
  await page.getByTestId('hud-show-select').selectOption('off');
  await openSeasonAgain(page);
  expect((await show(page)).view).toBeNull();
  await expect(page.getByTestId('hud-start-card')).toBeVisible();
});

async function openSeasonAgain(page: Page): Promise<void> {
  await page.reload();
  await openSeason(page);
}

test('a jump of mine is shown again slowly, and the season remembers the event', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openSeason(page);
  await expect(page.getByTestId('tv-lower')).toBeVisible();
  await page.keyboard.press('r');
  await expect(page.getByTestId('hud-start-card')).toBeVisible();
  // No takeoff at all: a jump that surely misses the second round.
  await page.keyboard.press('Space');
  await expect
    .poll(async () => (await show(page)).view?.kind ?? null, { timeout: 200_000, intervals: [100] })
    .toBe('highlight');
  await expect(page.getByTestId('tv-lower')).toBeVisible();
  expect(await booked(page)).toBe(2);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('hud-season')).toContainText('2/20');

  await openSeasonAgain(page);
  expect(await booked(page)).toBe(2);
  await expect(page.getByTestId('tv-lower')).toBeVisible(); // the next event, on the air
  await page.keyboard.press('r');
  await expect(page.getByTestId('hud-hill-select')).toHaveValue('wisla-134');
});
