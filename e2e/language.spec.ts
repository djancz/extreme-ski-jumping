import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10: the Czech interface and the balance drill, through the real menu and
 * real keys. The wording itself is covered by `i18n.test.ts`.
 */
interface Probe {
  phase: string;
  atStart: boolean;
  trackS: number;
  tableEdgeS: number;
  speedMs: number;
}
type EsjWindow = { __esj?: { probe(): Probe } };

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
}

const storage = (items: Record<string, string>) => ({
  cookies: [],
  origins: [
    {
      origin: `http://localhost:${Number(process.env['ESJ_E2E_WEB_PORT'] ?? 5173)}`,
      localStorage: Object.entries(items).map(([name, value]) => ({ name, value })),
    },
  ],
});

test.describe('language (Phase 10)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('switches to Czech on the spot and remembers it', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page);
    await expect(page.getByTestId('hud-start-card')).toContainText('push off the bar');
    await page.getByTestId('hud-lang-select').selectOption('cs');
    await expect(page.getByTestId('hud-start-card')).toContainText('odstrčení z lavičky');
    await expect(page.locator('html')).toHaveAttribute('lang', 'cs');
    await page.reload();
    await expect(page.getByTestId('hud-start-card')).toContainText('odstrčení z lavičky', {
      timeout: 60_000,
    });
    await page.getByTestId('hud-lang-select').selectOption('en');
    await expect(page.getByTestId('hud-start-card')).toContainText('push off the bar');
  });
});

test.describe('a Czech browser (Phase 10)', () => {
  test.use({ storageState: { cookies: [], origins: [] }, locale: 'cs-CZ' });

  test('starts in Czech', async ({ page }) => {
    test.setTimeout(100_000);
    await boot(page);
    await expect(page.getByTestId('hud-lang-select')).toHaveValue('cs');
    await expect(page.getByTestId('hud-wind')).toContainText(/Protivítr|Vítr v zádech/);
  });
});

test.describe('balance drill (Phase 10)', () => {
  test.use({
    storageState: storage({
      'esj-quality': 'low',
      'esj-graphics': '{"renderScale":"0.5","dressing":"off"}',
      'esj-assist': 'beginner',
    }),
  });

  test('skips the approach, takes off by itself and grades the balance', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page);
    await page.getByTestId('hud-mode-select').selectOption('training');
    await page.getByTestId('hud-assist-select').selectOption('beginner');
    await page.getByTestId('hud-drill-select').selectOption('balance');
    await expect(page.getByTestId('hud-hill-select')).toHaveValue('planica-240');
    // The menu's lowest row must stay clear of the start card.
    await page.getByTestId('hud-balance-level').selectOption('1');
    await expect(page.getByTestId('hud-balance-goal')).toContainText('Wind 2/5');
    await page.getByTestId('hud-balance-level').click({ trial: true });
    await page.getByTestId('hud-balance-level').blur();

    await page.keyboard.press('Space');
    const p = await page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());
    expect(p.atStart).toBe(false);
    if (p.phase === 'inrun') expect((p.tableEdgeS - p.trackS) / p.speedMs).toBeLessThan(3.2);
    // Not one more key: the takeoff is automatic, Beginner holds the body.
    await expect(page.getByTestId('hud-drill-verdict')).toContainText('PASS', { timeout: 90_000 });
    await expect(page.getByTestId('hud-drill-verdict')).toContainText('in balance');
    await expect(page.getByTestId('hud-balance-goal')).toContainText('1 more in a row');
  });

  test('is not offered on physics without balance', async ({ page }) => {
    test.setTimeout(100_000);
    await boot(page);
    await page.getByTestId('hud-mode-select').selectOption('training');
    await page.getByTestId('hud-drill-select').selectOption('balance');
    await page.getByTestId('hud-profile-select').selectOption('realistic');
    await expect(page.getByTestId('hud-drill-select')).toHaveValue('takeoff-k');
    await expect(page.locator('[data-testid=hud-drill-select] option[value=balance]')).toHaveCount(
      0,
    );
  });
});
