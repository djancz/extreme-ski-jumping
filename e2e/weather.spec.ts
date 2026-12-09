import { expect, test, type Page } from '@playwright/test';

/**
 * M26 acceptance E2E: weather & time-of-day staging. Weather is pure
 * presentation — these tests prove the staging is live (snow actually reaches
 * the frustum), 'auto' resolves deterministically from hill identity, pinned
 * conditions persist across reloads, and the HUD select drives the engine.
 * Nothing here touches sim state; replay/record stability is the replay spec's
 * job.
 */

interface Probe {
  weather: 'auto' | string;
  weatherActive: string;
  snowPoints: number;
  snowInView: number;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    setWeather(v: string): void;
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

test.describe('weather staging (M26)', () => {
  test('auto weather is deterministic per hill identity', async ({ page }) => {
    await openGame(page);
    const first = await probe(page);
    expect(first?.weather).toBe('auto');
    expect(first?.weatherActive).not.toBe('auto');

    // Same hill, fresh page, fresh storage: the resolution must be identical.
    await page.evaluate(() => localStorage.clear());
    await openGame(page);
    const second = await probe(page);
    expect(second?.weather).toBe('auto');
    expect(second?.weatherActive).toBe(first?.weatherActive);

    // The HUD reflects the resolved condition inside the auto label.
    const select = page.getByTestId('hud-weather-select');
    await expect(select).toHaveValue('auto');
    const selectedText = await select.evaluate(
      (el: HTMLSelectElement) => el.selectedOptions[0]?.textContent ?? '',
    );
    expect(selectedText.toLowerCase()).toContain(first!.weatherActive);
  });

  test('snowfall stages live flakes that reach the camera frustum', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setWeather('snowfall'));
    await expect
      .poll(async () => (await probe(page))?.weatherActive, { timeout: 8_000 })
      .toBe('snowfall');
    const built = await probe(page);
    expect(built!.snowPoints, 'snowfall builds an instanced flake field').toBeGreaterThan(0);
    // Flakes surround the camera; within a couple of frames some must project
    // into the frustum (the bug this gate caught: flakes built but unseen).
    await expect
      .poll(async () => (await probe(page))?.snowInView, { timeout: 10_000 })
      .toBeGreaterThan(0);
  });

  test('pinned weather persists across reload; clear turns snow off', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setWeather('snowfall'));
    await expect
      .poll(async () => (await probe(page))?.snowPoints, { timeout: 8_000 })
      .toBeGreaterThan(0);

    await openGame(page); // same context → localStorage carries the pin
    const persisted = await probe(page);
    expect(persisted?.weather).toBe('snowfall');
    expect(persisted?.weatherActive).toBe('snowfall');

    // HUD select drives the engine: pinning clear removes the flake field.
    await page.getByTestId('hud-weather-select').selectOption('clear');
    await expect
      .poll(async () => (await probe(page))?.weatherActive, { timeout: 8_000 })
      .toBe('clear');
    const clear = await probe(page);
    expect(clear!.weather).toBe('clear');
    expect(clear!.snowPoints, 'clear weather must stage no flakes').toBe(0);
  });
});
