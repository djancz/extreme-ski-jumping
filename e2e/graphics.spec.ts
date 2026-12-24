import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CLASSIC_FULL } from './storage.ts';

test.use({ storageState: CLASSIC_FULL });

/**
 * M41 advanced graphics: granular overrides live on top of the tier preset,
 * reach the renderer through the production HUD path, change the MEASURED
 * workload (visible triangle budget, pixel ratio, shadow flag), announce
 * themselves honestly as "custom", and persist across reloads — while
 * corrupt stored data degrades to the tier presets instead of breaking.
 */

interface Probe {
  phase: string;
  snowPoints: number;
  envTrees: number;
  quality: string;
  gfx: {
    pixelRatio: number;
    shadows: boolean;
    triangles: number;
    dressingScale: number;
    snowOn: boolean;
    deviations: string[];
  };
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    setWeather(v: string): void;
    setQuality(tier: string): void;
    setGraphicsTweak(key: string, value: string): void;
  };
};

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 90_000,
  });
}

async function openAdvanced(page: Page): Promise<void> {
  await page.getByTestId('hud-graphics').locator('summary').click();
}

test.describe('advanced graphics options (M41)', () => {
  // The full medium picture, drawn in software: every click waits for frames.
  test.describe.configure({ timeout: 300_000 });
  test('tweaks reach the renderer and the honest chip follows them', async ({ page }) => {
    await openGame(page);
    const base = await probe(page);
    expect(base!.quality, 'default tier is the medium preset').toBe('medium');
    expect(base!.gfx.deviations, 'all-auto is not custom').toEqual([]);
    expect(base!.gfx.shadows, 'medium preset casts shadows').toBe(true);
    expect(base!.gfx.pixelRatio).toBeLessThanOrEqual(1.5);
    expect(base!.envTrees).toBeGreaterThan(0);
    await expect(page.getByTestId('hud-graphics-custom')).toHaveCount(0);

    // Snow needs weather to want it first (M26 staging still rules).
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setWeather('snowfall'));
    await expect
      .poll(async () => (await probe(page))?.snowPoints, { timeout: 8_000 })
      .toBeGreaterThan(0);

    await openAdvanced(page);
    await expect(page.getByTestId('hud-gfx-shadows')).toHaveValue('auto');

    // Snowfall off — the budget drops to zero flakes, production path.
    await page.getByTestId('hud-gfx-snow').selectOption('off');
    await expect.poll(async () => (await probe(page))?.snowPoints, { timeout: 8_000 }).toBe(0);
    expect((await probe(page))!.gfx.deviations).toEqual(['snowfall off']);

    // Dressing off — measured workload drops, tree count goes with it.
    const full = await probe(page);
    expect(full!.gfx.triangles).toBeGreaterThan(0);
    await page.getByTestId('hud-gfx-dressing').selectOption('off');
    await expect.poll(async () => (await probe(page))?.envTrees, { timeout: 8_000 }).toBe(0);
    const bare = await probe(page);
    expect(bare!.gfx.triangles, 'dressing off removes real geometry').toBeLessThan(
      full!.gfx.triangles * 0.9,
    );

    // Shadows off + half render scale — renderer facts, not wishful labels.
    await page.getByTestId('hud-gfx-shadows').selectOption('off');
    await page.getByTestId('hud-gfx-scale').selectOption('0.5');
    await expect
      .poll(async () => (await probe(page))?.gfx.pixelRatio, { timeout: 8_000 })
      .toBeLessThanOrEqual(0.5);
    const done = await probe(page);
    expect(done!.gfx.shadows, 'shadow maps are actually disabled').toBe(false);
    expect(done!.quality, 'the tier preset stays what the select says').toBe('medium');
    expect(done!.gfx.deviations).toEqual([
      'shadows off',
      '0.5× render scale',
      'dressing off',
      'snowfall off',
    ]);

    // Honesty: the summary chip lists every deviation, even collapsed.
    await page.getByTestId('hud-graphics').locator('summary').click(); // close
    const chip = page.getByTestId('hud-graphics-custom');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('custom — shadows off');
    await expect(chip).toContainText('snowfall off');
    await page.screenshot({ path: '/tmp/esj/m5-shots/51-graphics-custom.png' });

    // Back to auto — the custom claim disappears with the deviations.
    await openAdvanced(page);
    await page.getByTestId('hud-gfx-shadows').selectOption('auto');
    await page.getByTestId('hud-gfx-scale').selectOption('auto');
    await page.getByTestId('hud-gfx-dressing').selectOption('auto');
    await page.getByTestId('hud-gfx-snow').selectOption('auto');
    await expect
      .poll(async () => (await probe(page))?.gfx.deviations, { timeout: 8_000 })
      .toEqual([]);
    await expect(page.getByTestId('hud-graphics-custom')).toHaveCount(0);
    await expect
      .poll(async () => (await probe(page))?.envTrees, { timeout: 8_000 })
      .toBeGreaterThan(0);
  });

  test('tweaks persist, and junk in storage cannot break the game', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => {
      const e = (window as unknown as EsjWindow).__esj!;
      e.setQuality('low');
      e.setGraphicsTweak('shadows', 'on'); // contradicts the low preset
      e.setGraphicsTweak('dressing', 'sparse');
      e.setGraphicsTweak('renderScale', 'bogus'); // must be refused
    });
    const set = await probe(page);
    expect(set!.quality).toBe('low');
    expect(set!.gfx.shadows, 'the override beats the low-tier preset').toBe(true);
    expect(set!.gfx.deviations).toEqual(['shadows forced on', 'sparse dressing']);

    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    const kept = await probe(page);
    expect(kept!.quality, 'tier survives the reload').toBe('low');
    expect(kept!.gfx.shadows, 'overrides survive the reload').toBe(true);
    expect(kept!.gfx.dressingScale).toBe(0.4);
    expect(kept!.gfx.deviations).toEqual(['shadows forced on', 'sparse dressing']);
    await expect(page.getByTestId('hud-graphics-custom')).toContainText('shadows forced on');

    // Corrupt stored data degrades to tier presets, never to a broken frame.
    await page.evaluate(() => localStorage.setItem('esj-graphics', '{{{not json'));
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    const sane = await probe(page);
    expect(sane!.quality, 'tier key itself still works').toBe('low');
    expect(sane!.gfx.shadows, 'junk tweaks fall back to the low preset').toBe(false);
    expect(sane!.gfx.deviations).toEqual([]);
  });
});
