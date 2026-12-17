import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * M40 ghost opponents + replay sharing in the live game: your last jump
 * becomes a translucent phantom that flies your NEXT attempt from the very
 * instant you leave the table (render + timing proven through the production
 * paths), a dropped .esjreplay opens on the theater stage and can be armed
 * as an opponent, and competition modes structurally drop ghosts.
 */

interface Probe {
  phase: string;
  hillId: string;
  mode: string;
  ghost: { player: string; distanceM: number | null; deltaM: number | null; armed: boolean } | null;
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
    restart(): void;
    setMode(v: string): void;
    exportReplay(): string | null;
    ghostFromLast(): void;
    ghostClear(): void;
    theaterJson(): string | null;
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

async function waitEntry(page: Page): Promise<Probe['lastEntry']> {
  await page.waitForFunction(
    () => (window as unknown as EsjWindow).__esj?.probe().lastEntry !== null,
    null,
    { timeout: 40_000 },
  );
  return (await probe(page))!.lastEntry;
}

/** The recording completes when the jumper RUNS OUT (finish event), a few
 *  seconds after landing — ghost material must wait for it. */
async function waitRecording(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as EsjWindow).__esj?.exportReplay() !== null,
    null,
    { timeout: 40_000 },
  );
}

test.describe('ghost opponents & replay sharing (M40)', () => {
  test('your last jump flies alongside your next one, honestly', async ({ page }) => {
    await openGame(page);
    const first = await waitEntry(page); // passive hop lands on proto-100
    expect(first!.hillId).toBe('proto-100');
    await waitRecording(page); // the jump is recorded once the outrun runs out

    // Arm the ghost of that jump through the production engine path.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.ghostFromLast());
    const armed = await probe(page);
    expect(armed!.ghost, 'ghost arms for the session').not.toBeNull();
    expect(armed!.ghost!.armed, 'ghost waits for a LIVE takeoff, not arming time').toBe(false);
    expect(armed!.ghost!.distanceM).toBeGreaterThan(0);
    await expect(page.getByTestId('hud-ghost-active')).toBeVisible();
    // Honesty label: the scoreboard says pacing only.
    await expect(page.locator('.label-deviation', { hasText: 'visual pacing only' })).toBeVisible();

    // Next attempt: catch the phantom actually flying (armed mid-flight).
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
    await page.waitForFunction(
      () => {
        const p = (window as unknown as EsjWindow).__esj?.probe();
        return !!p && p.phase === 'flight' && !!p.ghost?.armed;
      },
      null,
      { timeout: 40_000 },
    );
    await page.screenshot({ path: '/tmp/esj/m5-shots/49-ghost-flight.png' });

    // Landing compares against the ghost's RECORDED distance — signed, finite.
    await expect
      .poll(async () => (await probe(page))?.ghost?.deltaM, { timeout: 40_000 })
      .not.toBeNull();
    const done = await probe(page);
    expect(Number.isFinite(done!.ghost!.deltaM)).toBe(true);
    expect(done!.ghost!.player).toBe(armed!.ghost!.player);
    await expect(page.getByTestId('hud-ghost-delta')).toContainText('m vs ghost');

    // Competition modes stay structurally clean: tournament drops the ghost.
    await page.getByTestId('hud-mode-select').selectOption('tournament');
    await expect.poll(async () => (await probe(page))?.ghost, { timeout: 10_000 }).toBeNull();
    await expect(page.getByTestId('hud-ghost')).toHaveCount(0);
  });

  test('a dropped .esjreplay becomes a flyable opponent', async ({ page }) => {
    await openGame(page);
    await waitEntry(page);
    await waitRecording(page);
    const json = await page.evaluate(() => (window as unknown as EsjWindow).__esj?.theaterJson());
    expect(json, 'the finished jump exports as esj-replay-v1').toBeTruthy();

    // Drag-over announces the affordance; the drop goes through the same
    // production decode + theater staging path a file open uses.
    await page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'friend.esjreplay', { type: 'application/json' }));
      window.dispatchEvent(
        new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    }, json!);
    await expect(page.getByTestId('hud-drop')).toBeVisible();
    await page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'friend.esjreplay', { type: 'application/json' }));
      window.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    }, json!);
    await expect(page.getByTestId('hud-theater')).toBeVisible({ timeout: 10_000 });

    // One click: the staged replay arms as a ghost, scene returns to a live run.
    await page.getByTestId('theater-fly').click();
    await expect(page.getByTestId('hud-theater')).toHaveCount(0);
    await expect
      .poll(async () => (await probe(page))?.ghost?.player, { timeout: 10_000 })
      .toBeTruthy();
    await expect(page.getByTestId('hud-ghost-active')).toBeVisible();
    await page.screenshot({ path: '/tmp/esj/m5-shots/50-ghost-shared.png' });

    // And it can be dismissed again through the production UI.
    await page.getByTestId('hud-ghost-off').click();
    await expect.poll(async () => (await probe(page))?.ghost).toBeNull();
  });
});
