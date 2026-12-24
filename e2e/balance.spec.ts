import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/**
 * Sport, the default game since Phase 8 (ADR-0017): the balance gauge, tipping
 * over, the explanation, and the controls of a profile with balance. Real key
 * events; software rendering draws a few frames per second, far too few to
 * balance by hand, so the standing jump flies with the Beginner assist and the
 * physics itself is covered headless.
 */
interface Probe {
  phase: string;
  atStart: boolean;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  speedMs: number;
  takeoffAgeS: number | null;
  outcome: string | null;
  balance: { devDeg: number; rateDegS: number; tumble: number } | null;
}
interface Esj {
  probe(): Probe;
  setAssist(level: string): void;
  queueTakeoffAt(s: number): void;
}
type EsjWindow = { __esj?: Esj };

const probe = (page: Page): Promise<Probe> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function boot(page: Page, assist: string): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
  await page.evaluate((a) => (window as unknown as EsjWindow).__esj!.setAssist(a), assist);
  expect((await probe(page)).atStart).toBe(true);
}

/** Push off with Space and schedule the press at tick accuracy. */
async function takeOff(page: Page): Promise<void> {
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const esj = (window as unknown as EsjWindow).__esj!;
    const p = esj.probe();
    if (p.phase !== 'inrun' || p.atStart || p.speedMs < 5) return p.phase === 'flight';
    const gate = p.tableEdgeS - p.idealLeadM;
    if ((gate - p.trackS) / p.speedMs > 0.9) return false;
    esj.queueTakeoffAt(gate);
    return true;
  });
}

test.use({ storageState: FIRST_VISIT });

test.describe('Sport balance (Phase 8)', () => {
  test('is the default game: gauge in flight, Beginner holds the balance', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, 'beginner');
    await expect(page.getByTestId('hud-profile-select')).toHaveValue('sport');
    await expect(page.getByTestId('hud-control-hint')).toContainText('leans forward');
    await expect(page.getByTestId('hud-start-card')).toContainText('keep your balance');
    // Watched from inside the page, frame by frame: a loaded host polls so
    // rarely from outside that it can miss a four-second flight altogether.
    await page.evaluate(() => {
      const w = window as unknown as EsjWindow & { __seen: { gauge: number; alpha: number } };
      w.__seen = { gauge: 0, alpha: 0 };
      const step = (): void => {
        const g = document.querySelector<HTMLElement>('[data-testid="hud-balance"]');
        if (g && g.style.display !== 'none') w.__seen.gauge++;
        if (document.querySelector('[data-testid="hud-alpha"]')) w.__seen.alpha++;
        if (w.__esj!.probe().phase !== 'stopped') requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await takeOff(page);
    await expect(page.getByTestId('hud-outcome')).toHaveText(/TELEMARK|LANDED|JUMP-OUT/, {
      timeout: 60_000,
    });
    const seen = await page.evaluate(
      () => (window as unknown as { __seen: { gauge: number; alpha: number } }).__seen,
    );
    expect(seen.gauge, 'balance gauge drawn in flight').toBeGreaterThan(0);
    expect(seen.alpha, 'one gauge, not two').toBe(0);
    await expect(page.getByTestId('hud-balance')).toBeHidden();
  });

  test('leaning too far tips the jumper over, and the result says so', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, 'off');
    await takeOff(page);
    await page.waitForFunction(
      () => ((window as unknown as EsjWindow).__esj!.probe().takeoffAgeS ?? 0) > 0.3,
    );
    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => (await probe(page)).balance?.tumble, { timeout: 30_000 }).toBe(1);
    await page.keyboard.up('ArrowUp');
    await expect(page.getByTestId('hud-outcome')).toHaveText('FALL', { timeout: 60_000 });
    await expect(page.getByTestId('hud-balance-note')).toContainText('backwards');
  });

  test('controls and physics choices survive a reload; older profiles keep their own', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await boot(page, 'off');
    await page.getByTestId('hud-balance-select').selectOption('mouse');
    await expect(page.getByTestId('hud-control-hint')).toContainText('Cursor up leans back');
    await page.reload();
    await expect(page.getByTestId('hud-balance-select')).toHaveValue('mouse', { timeout: 60_000 });
    await page.getByTestId('hud-profile-select').selectOption('realistic');
    await expect(page.getByTestId('hud-balance-select')).toHaveCount(0);
    await expect(page.getByTestId('hud-control-select')).toHaveValue('hold');
    expect((await probe(page)).balance).toBeNull();
    await page.reload();
    await expect(page.getByTestId('hud-profile-select')).toHaveValue('realistic', {
      timeout: 60_000,
    });
  });

  test('hills are grouped, fictional places are marked, and G hides the ribbon', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await boot(page, 'off');
    const groups = page.getByTestId('hud-hill-select').locator('optgroup');
    await expect(groups).toHaveCount(4);
    expect(await groups.evaluateAll((g) => g.map((o) => (o as HTMLOptGroupElement).label))).toEqual(
      ['Training', 'Real hills', '✦ Fictional places', '✦ Giants'],
    );
    await expect(page.getByTestId('hud-hill-badge')).toHaveCount(0);
    await page.getByTestId('hud-hill-select').selectOption('moon-60');
    await expect(page.getByTestId('hud-hill-badge')).toContainText('Fictional');
    await expect(page.getByTestId('hud-info')).toContainText('gravity ×0.35');
    await page.getByTestId('hud-hill-select').selectOption('harrachov-210');
    await expect(page.getByTestId('hud-start-card')).toContainText('Harrachov');
    await expect(page.getByTestId('hud-hill-badge')).toHaveCount(0);
    await page.keyboard.press('KeyG');
    await expect(page.getByTestId('hud-graphics-custom')).toContainText('ribbon hidden');
  });
});
