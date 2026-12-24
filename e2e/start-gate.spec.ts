import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/** Start gates and the traffic light (Phase 18, ADR-0021), played with the default keys. */

interface Probe {
  phase: string;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  speedMs: number;
  atStart: boolean;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    queueTakeoffAt(s: number): void;
    setHill(id: string): void;
    exportReplay(): string | null;
    scene: { skipIntro(): void };
  };
};

const probe = (page: Page): Promise<Probe> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function boot(page: Page, mode: string): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  await page.getByTestId('hud-mode-select').selectOption(mode);
  await page.keyboard.press('Escape'); // the menu holds the green while it is open
  await page.evaluate(() => (window as unknown as EsjWindow).__esj!.scene.skipIntro());
}

/** Ride down, take off at the right spot, and wait for the skis to stop. */
async function finishJump(page: Page): Promise<{ header: Record<string, unknown> }> {
  await expect
    .poll(async () => (await probe(page)).speedMs, { timeout: 60_000 })
    .toBeGreaterThan(3);
  await page.evaluate(() => {
    const e = (window as unknown as EsjWindow).__esj!;
    const p = e.probe();
    e.queueTakeoffAt(p.tableEdgeS - p.idealLeadM);
  });
  await expect.poll(async () => (await probe(page)).phase, { timeout: 90_000 }).toBe('stopped');
  const json = await page.evaluate(() => (window as unknown as EsjWindow).__esj!.exportReplay());
  return JSON.parse(json!) as { header: Record<string, unknown> };
}

test.describe('start gate', () => {
  test.use({ storageState: FIRST_VISIT });

  test('in a competition the jumper goes on green, from the gate asked for', async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, 'tournament');
    const light = page.getByTestId('hud-start-light');
    await expect(light).toBeVisible();
    const jury = Number(
      (await page.getByTestId('hud-start-gate-value').innerText()).replace('−', ''),
    );
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('hud-start-gate-value')).toHaveText(`−${jury + 2}`);
    await expect(page.getByTestId('hud-start-gate-note')).toContainText('Your lower gate');
    // Pressed while the light is not green yet: remembered, not obeyed.
    if ((await light.getAttribute('data-light')) !== 'green') {
      await page.keyboard.press('Space');
      expect((await probe(page)).atStart).toBe(true);
    }
    await expect(light).toHaveCount(0, { timeout: 60_000 }); // off it went, on green
    const { header } = await finishJump(page);
    const start = header['start'] as number[];
    expect(start[0]).toBe(jury + 2);
    expect(start[1]).toBeGreaterThan(400); // the yellow takes 2.5 s
    await expect(page.getByTestId('hud-points')).toContainText(jury > 0 ? 'GATE +' : 'pts');
  });

  test('outside competitions a lower gate is a free choice with a board of its own', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await boot(page, 'quick');
    await expect(page.getByTestId('hud-start-light')).toHaveCount(0);
    for (let i = 0; i < 3; i++) await page.getByTestId('hud-gate-lower').click();
    await expect(page.getByTestId('hud-start-gate-value')).toHaveText('−3');
    await page.getByTestId('hud-gate-raise').click();
    await page.keyboard.press('Space');
    const { header } = await finishJump(page);
    expect(header['start']).toEqual([2, 0, 0]);
    const entry = await page.evaluate(() =>
      (JSON.parse(localStorage.getItem('esj.records.v1')!) as { gate?: number }[]).at(-1)!,
    );
    expect(entry.gate).toBe(2);
  });

  test('the option takes gates and light away', async ({ page }) => {
    await boot(page, 'meet');
    await expect(page.getByTestId('hud-start-light')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTestId('hud-gates-select').selectOption('off');
    await expect(page.getByTestId('hud-start-gate')).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await probe(page)).atStart).toBe(false);
  });
});
