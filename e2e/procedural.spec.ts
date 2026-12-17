import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * M39 procedural hills in the live game: the sandbox seed panel flies a
 * generated hill for real (renderer + sim + archive on a hill that exists
 * nowhere), the honesty labels say what it is, generated hills are refused
 * outside sandbox — catalog integrity is enforced through the production
 * paths, and a passive hop lands cleanly on generated geometry in-browser.
 */

interface Probe {
  phase: string;
  hillId: string;
  mode: string;
  procSeed: number;
  proceduralSeed: number | null;
  lastEntry: {
    mode: string;
    tags: string[];
    ranked: boolean;
    distanceM: number;
    hillId: string;
  } | null;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    setHill(id: string): void;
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

test.describe('procedural hills (M39)', () => {
  test('sandbox flies a seeded generated hill honestly', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('hud-mode-select').selectOption('sandbox');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('sandbox');

    // Seed input through the production UI path (React controlled number field).
    const seed = 20261217;
    const input = page.getByTestId('hud-sandbox-seed');
    await expect(input).toBeVisible();
    await input.evaluate((el: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, String(seed));
    await expect.poll(async () => (await probe(page))?.procSeed, { timeout: 8_000 }).toBe(seed);

    // Fly it: the hill identity becomes proc:<seed>, and the boardroom
    // naming + honesty labels are the GENERATED hill's own.
    await page.getByTestId('hud-sandbox-fly').click();
    await expect
      .poll(async () => (await probe(page))?.hillId, { timeout: 10_000 })
      .toBe(`proc:${seed}`);
    const active = page.getByTestId('hud-sandbox-proc-active');
    await expect(active).toContainText(`seed ${seed}`);
    const name = (await active.textContent())?.match(/Flying (.+?) — seed/)?.[1];
    expect(name, 'the hill announces its generated name').toBeTruthy();
    await expect(page.locator('h2', { hasText: name! })).toBeVisible();
    await expect(page.getByText(/seed-generated hill — fiction/)).toBeVisible();
    await expect(page.getByText(/sandbox physics — records quarantined/)).toBeVisible();
    await page.screenshot({ path: '/tmp/esj/m5-shots/48-procedural.png' });

    // A passive hop lands a scored, QUARANTINED jump on generated geometry —
    // renderer, sim and archive all really accept the seeded hill. Poll on the
    // ENTRY's hill so an earlier hop's entry can never stand in for this one.
    await expect
      .poll(async () => (await probe(page))?.lastEntry?.hillId, { timeout: 40_000 })
      .toBe(`proc:${seed}`);
    const entry = (await probe(page))!.lastEntry!;
    expect(entry.distanceM).toBeGreaterThan(0);
    expect(entry.mode).toBe('sandbox');
    expect(entry.ranked, 'generated-hill jumps never rank').toBe(false);
    expect(entry.tags).toContain('sandbox');

    // Reload: mode/hill are session state — nothing generated persists.
    await openGame(page);
    const fresh = await probe(page);
    expect(fresh!.proceduralSeed, 'no generated hill survives into ordinary play').toBeNull();
    expect(fresh!.hillId.startsWith('proc:')).toBe(false);
    // The seed INPUT persists (a knob like the others), nothing more.
    await expect.poll(async () => (await probe(page))?.procSeed, { timeout: 8_000 }).toBe(seed);
  });

  test('generated hills are refused outside sandbox', async ({ page }) => {
    await openGame(page);
    const before = (await probe(page))!.hillId;
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setHill('proc:7'));
    await page.waitForTimeout(800);
    expect((await probe(page))!.hillId, 'quick mode must not accept a generated hill').toBe(before);

    // And leaving sandbox parks off the generated hill back onto catalog data.
    await page.getByTestId('hud-mode-select').selectOption('sandbox');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('sandbox');
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setHill('proc:7'));
    await expect.poll(async () => (await probe(page))?.proceduralSeed, { timeout: 10_000 }).toBe(7);
    await page.getByTestId('hud-mode-select').selectOption('quick');
    await expect.poll(async () => (await probe(page))?.mode, { timeout: 8_000 }).toBe('quick');
    expect((await probe(page))!.proceduralSeed).toBeNull();
  });
});
