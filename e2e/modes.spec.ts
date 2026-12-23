import { expect, test, type Page } from '@playwright/test';

/**
 * M27 acceptance E2E: Extreme Challenge & Sandbox modes. Both modes are
 * playable, and the record quarantine is proven live: sandbox/extreme jumps
 * are tagged and never ranked, while the next ordinary jump competes again.
 * Physics *effects* of the knobs are covered deterministically in the headless
 * suite; here we assert the wiring through the production UI paths.
 */

interface Probe {
  phase: string;
  hillId?: string;
  mode: string;
  sandbox: { gravityScale: number; airDensityScale: number; massKg: number; headwindMs: number };
  challenge: { rivalName: string; targetM: number; passed: boolean | null } | null;
  lastEntry: { mode: string; tags: string[]; ranked: boolean; distanceM: number } | null;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    setMode(v: string): void;
    setSandbox(patch: { gravityScale?: number }): void;
  };
};

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 30_000,
  });
}

/** Let the passive jump finish and return the scored entry view. */
async function waitEntry(page: Page): Promise<Probe['lastEntry']> {
  await page.waitForFunction(
    () => (window as unknown as EsjWindow).__esj?.probe().lastEntry !== null,
    null,
    { timeout: 40_000 },
  );
  return (await probe(page))!.lastEntry;
}

test.describe('extreme & sandbox modes (M27)', () => {
  test('extreme mode: ladder hill auto-selected, challenge bar shown', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('hud-mode-select').selectOption('extreme');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('extreme');
    const p = await probe(page);
    // The ladder starts at the smallest flying hill — the ordinary default
    // hill can never stay selected in extreme mode.
    expect(p!.challenge, 'challenge bar must be live').not.toBeNull();
    expect(p!.challenge!.targetM).toBeGreaterThan(0);
    const hillId = await page.evaluate(
      () => document.querySelector<HTMLSelectElement>('[data-testid="hud-hill-select"]')!.value,
    );
    const ladder = [
      'harrachov-210',
      'klopfer-235',
      'kulm-235',
      'planica-240',
      'vikersund-240',
      'kilometer-1000',
      'montblanc-2000',
      'k2-3200',
      'abyss-5000',
      'everest-8849',
    ];
    expect(ladder).toContain(hillId);
    // The hill picker offers the ladder only.
    const options = await page.evaluate(
      () => document.querySelectorAll('[data-testid="hud-hill-select"] option').length,
    );
    expect(options).toBe(ladder.length);
    // The scoreboard says the truth about records here.
    await expect(page.getByTestId('hud-info')).toContainText('records quarantined');
    await page.screenshot({ path: '/tmp/esj/m5-shots/37-extreme.png' });
  });

  test('sandbox: knobs clamp + persist, jump is quarantined, quick mode competes again', async ({
    page,
  }) => {
    await openGame(page);
    await page.evaluate(() =>
      (window as unknown as EsjWindow).__esj?.setSandbox({ gravityScale: 0.3 }),
    );
    await page.getByTestId('hud-mode-select').selectOption('sandbox');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('sandbox');
    expect((await probe(page))!.sandbox.gravityScale).toBe(0.3);

    const sbEntry = await waitEntry(page);
    expect(sbEntry!.mode).toBe('sandbox');
    expect(sbEntry!.tags, 'entry must honestly say sandbox').toContain('sandbox');
    expect(sbEntry!.ranked, 'quarantined jumps never rank').toBe(false);

    // Knobs survive a reload (persisted), while the mode stays ordinary.
    await openGame(page);
    expect((await probe(page))!.sandbox.gravityScale).toBe(0.3);

    // And honesty runs both ways: the next ordinary jump competes again.
    const quickEntry = await waitEntry(page);
    expect(quickEntry!.mode).toBe('quick');
    expect(quickEntry!.ranked, 'first clean quick jump must rank').toBe(true);
    // Only the physics profile: these suites fly realistic, the default is Sport.
    expect(quickEntry!.tags).toEqual(['realistic']);
    await page.screenshot({ path: '/tmp/esj/m5-shots/37-sandbox.png' });
  });

  test('sandbox slider drives the engine through the production path', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('hud-mode-select').selectOption('sandbox');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('sandbox');
    const slider = page.getByTestId('hud-sandbox-gravityScale');
    await expect(slider).toBeVisible();
    await slider.evaluate((el: HTMLInputElement) => {
      // React controlled inputs ignore assigned .value unless it goes through
      // the native setter (React's value tracker dedupes otherwise).
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, '0.16');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect
      .poll(async () => (await probe(page))?.sandbox.gravityScale, { timeout: 8_000 })
      .toBe(0.16);
  });
});
