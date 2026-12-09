import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { decodeReplay, stateAtTick } from '../packages/replay/src/index.ts';

/**
 * Phase 3 exit gate: replay playback is byte-stable across browser engines.
 * Runs in Chromium AND Firefox against one canonical esj-replay-v1 fixture
 * (regenerate: `pnpm --filter @esj/headless fixture:replay`). The contract
 * asserted is the real one — playback is a pure read of recorded, 1e-6
 * quantized file content (never a re-simulation), so decode→re-encode must
 * reproduce the bytes and every rendered theater frame must equal the
 * Node-computed codec frame as a JSON string, bit-for-bit.
 */

const fixturePath = fileURLToPath(new URL('./fixtures/replay-proto100.json', import.meta.url));
const fixture = readFileSync(fixturePath, 'utf8');
const file = decodeReplay(fixture); // Node-side codec: the independent reference

type EsjWindow = {
  __esj?: {
    theaterLoad(json: string): void;
    theaterJson(): string | null;
    theaterSeek(tick: number): void;
    theaterStep(ticks: number): void;
    theaterState(): { playing: boolean; tick: number; totalTicks: number } | null;
    theaterFrameJson(): string | null;
  };
};

const boot = async (page: Page): Promise<void> => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 30_000,
  });
  expect(errors, 'page threw during boot').toEqual([]);
};

/** Ticks probing every playback path: exact snapshots, same-phase interp,
 * phase-boundary hold, clamping — plus arithmetic mid-gaps. */
const probeTicks = (): number[] => {
  const ticks = new Set<number>([0, 1, 7]);
  if (file.snapshots.length > 1) ticks.add(file.snapshots[1]!.tick);
  for (let i = 0; i < file.snapshots.length - 1; i++) {
    const a = file.snapshots[i]!;
    const b = file.snapshots[i + 1]!;
    ticks.add(a.tick + 17); // same-phase or hold — both are playback paths
    if (a.phase !== b.phase) ticks.add(a.tick + 30);
  }
  ticks.add(file.totalTicks - 1);
  ticks.add(file.totalTicks);
  return [...ticks].filter((t) => t >= 0 && t <= file.totalTicks).sort((x, y) => x - y);
};

test.describe('replay engine-equivalence (Phase 3 exit gate)', () => {
  test('decode → canonical re-encode reproduces the fixture bytes', async ({
    page,
    browserName,
  }) => {
    await boot(page);
    await page.evaluate((j) => (window as unknown as EsjWindow).__esj!.theaterLoad(j), fixture);
    const staged = await page.evaluate(() => (window as unknown as EsjWindow).__esj!.theaterJson());
    expect(staged, `${browserName} re-encoded different bytes`).toBe(fixture);
  });

  test('playback frames match the Node codec tick-for-tick', async ({ page, browserName }) => {
    await boot(page);
    await page.evaluate((j) => (window as unknown as EsjWindow).__esj!.theaterLoad(j), fixture);
    // One in-page sweep: hundreds of CDP round-trips time out under software
    // rendering. The page pauses the theater, seeks each tick and hands back
    // the exact rendered frame JSON; Node compares against its own codec run.
    const ticks = probeTicks();
    const frames = await page.evaluate((ts) => {
      const e = (window as unknown as EsjWindow).__esj!;
      e.theaterStep(0); // pause without moving
      return ts.map((t) => {
        e.theaterSeek(t);
        return e.theaterFrameJson();
      });
    }, ticks);
    ticks.forEach((t, i) => {
      expect(frames[i], `${browserName} frame at tick ${String(t)}`).toBe(
        JSON.stringify(stateAtTick(file, t)),
      );
    });
  });

  test('theater plays back autonomously and renders', async ({ page, browserName }) => {
    test.setTimeout(150_000);
    await boot(page);
    await page.evaluate((j) => (window as unknown as EsjWindow).__esj!.theaterLoad(j), fixture);
    const t0 = await page.evaluate(() => (window as unknown as EsjWindow).__esj!.theaterState());
    expect(t0?.playing).toBe(true);
    await expect
      .poll(
        () =>
          page.evaluate(() => (window as unknown as EsjWindow).__esj!.theaterState()?.tick ?? 0),
        { timeout: 30_000, message: 'playback never advanced' },
      )
      .toBeGreaterThan(t0!.tick);
    await page
      .locator('[data-testid="theater-scrub"]')
      .fill(String(Math.round(file.totalTicks / 2)));
    await page.locator('[data-testid="theater-play"]').click(); // pause before the shot
    await expect(page.getByTestId('theater-title')).toContainText('Replay ·');
    await page.screenshot({ path: `/tmp/esj/m5-shots/35-replay-${browserName}.png` });
  });
});
