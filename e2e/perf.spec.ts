import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CLASSIC_FULL } from './storage.ts';

test.use({ storageState: CLASSIC_FULL });

/**
 * M44 performance deep-pass: pins the MEASURED workload budgets, dispose
 * hygiene and shadow-map gating on hardware-independent renderer facts
 * (draw calls, triangles, GPU-resource counts, shadow-redraw frames).
 *
 * Deliberately absent: any FPS claim. This suite runs under software
 * rasterization, where frame pacing says nothing about real GPUs; the CPU
 * segment distribution is reported, not asserted here.
 *
 * Budgets are calibration ceilings measured on the M44 tree itself (~40 %
 * headroom over the recorded values), NOT performance promises: they catch
 * workload regressions (new per-frame casts, un-instanced props, growing
 * scene graphs), not hardware capability. Re-measure via the __esj perf
 * window when the scene legitimately grows.
 */

interface PerfReport {
  frames: number;
  segments: Record<string, { n: number; mean: number; p50: number; p95: number; max: number }>;
  renderer: {
    calls: number;
    triangles: number;
    programs: number;
    geometries: number;
    textures: number;
    shadowCasters: number;
    shadowTriangles: number;
    shadowAutoUpdate: boolean;
    shadowRedraws: number;
  };
  inventory: { name: string; tris: number; meshes: number }[];
}

type EsjWindow = {
  __esj?: {
    probe(): { phase: string; outcome: string | null };
    restart(): void;
    setWeather(v: string): void;
    setQuality(tier: string): void;
    setGraphicsTweak(key: string, value: string): void;
    setHill(id: string): void;
    perfReset(): void;
    perfReport(): PerfReport;
  };
};

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 90_000,
  });
  await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setWeather('clear'));
}

/** Measure one stable window: N rAF frames of segment + workload data. */
async function measure(page: Page, ms: number): Promise<PerfReport> {
  await page.evaluate(() => (window as unknown as EsjWindow).__esj?.perfReset());
  await page.waitForTimeout(ms);
  return page.evaluate(() => (window as unknown as EsjWindow).__esj!.perfReport());
}

async function phase(page: Page): Promise<string> {
  return page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe().phase);
}

/** Sparse polling: every evaluate competes with rAF, so wait generously. */
async function waitPhase(page: Page, want: string, timeoutMs: number): Promise<void> {
  await expect.poll(() => phase(page), { timeout: timeoutMs, intervals: [500, 1000] }).toBe(want);
}

const setTier = (page: Page, tier: string): Promise<void> =>
  page.evaluate((t) => (window as unknown as EsjWindow).__esj?.setQuality(t), tier);

const BUDGETS: Record<'low' | 'medium' | 'high', { calls: number; triangles: number }> = {
  // Phase 11 (bodies for the crowd, detailed spruces, the new jumper and a cast
  // shadow). Drawn per frame, including the one-off shadow flush after a scene
  // change: low 85 k, medium 300–540 k and up to 101 calls, high up to 1.05 M.
  // `low` is the tier for weak machines and stays near its old cost.
  low: { calls: 60, triangles: 110_000 },
  medium: { calls: 125, triangles: 620_000 },
  high: { calls: 135, triangles: 1_300_000 },
};

test.describe('performance deep-pass budgets (M44)', () => {
  test.describe.configure({ timeout: 300_000 });

  test('the shadow map redraws only after scene changes, never per frame', async ({ page }) => {
    await openGame(page);
    // The boot attempt runs by itself; wait for the crashed outrun to settle —
    // with the cheap tier, the picture of that jump is not what is measured.
    const cheap = (on: boolean): Promise<void> =>
      page.evaluate((v) => {
        const esj = (window as unknown as EsjWindow).__esj!;
        esj.setQuality(v ? 'low' : 'medium');
        esj.setGraphicsTweak('dressing', v ? 'off' : 'auto');
        esj.setGraphicsTweak('renderScale', v ? '0.5' : 'auto');
      }, on);
    await cheap(true);
    await waitPhase(page, 'stopped', 200_000);
    await cheap(false);
    await page.waitForTimeout(1000); // let the last dirty flag flush through

    const idle = await measure(page, 5000); // software frames can take a second
    expect(idle.frames, 'window covers several rAF frames').toBeGreaterThanOrEqual(2);
    expect(idle.renderer.shadowAutoUpdate, 'auto-update stays OFF (gate owns redraws)').toBe(false);
    expect(
      idle.renderer.shadowRedraws,
      'stopped, unchanged scene must not redraw the shadow map',
    ).toBeLessThanOrEqual(1);
    expect(idle.renderer.shadowCasters, 'medium preset has shadow casters at all').toBeGreaterThan(
      0,
    );
    expect(idle.renderer.calls).toBeLessThanOrEqual(BUDGETS.medium.calls);
    expect(idle.renderer.triangles).toBeLessThanOrEqual(BUDGETS.medium.triangles);

    // Phase 7: nothing that moves casts into the sun map any more (the
    // jumper draws a contact shadow), so a moving jumper costs no redraws
    // beyond the one-off phase-edge flush.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
    await waitPhase(page, 'inrun', 30_000);
    const moving = await measure(page, 1500);
    expect(moving.frames).toBeGreaterThanOrEqual(1);
    expect(
      moving.renderer.shadowRedraws,
      'a moving jumper does not redraw the shadow map every frame',
    ).toBeLessThanOrEqual(2);
    expect(moving.renderer.calls).toBeLessThanOrEqual(BUDGETS.medium.calls);
  });

  test('tier workloads stay within measured budgets', async ({ page }) => {
    await openGame(page);
    for (const tier of ['low', 'medium', 'high'] as const) {
      await page.evaluate((t) => (window as unknown as EsjWindow).__esj?.setQuality(t), tier);
      await page.waitForTimeout(2000); // env/snow rebuild + compiles settle
      const r = await measure(page, 1500);
      expect(r.renderer.calls, `${tier} draw calls`).toBeLessThanOrEqual(BUDGETS[tier].calls);
      expect(r.renderer.triangles, `${tier} triangles`).toBeLessThanOrEqual(
        BUDGETS[tier].triangles,
      );
      expect(r.renderer.programs, `${tier} shader programs`).toBeLessThanOrEqual(56);
      expect(r.renderer.textures, `${tier} textures`).toBeLessThanOrEqual(12);
    }
  });

  test('GPU resources stay bounded across hill, tier and weather cycles', async ({ page }) => {
    await openGame(page);
    await page.waitForTimeout(2500);
    const base = (await measure(page, 800)).renderer;

    const cycle = async (): Promise<void> => {
      for (const hill of ['kulm-235', 'proto-100']) {
        await page.evaluate((h) => (window as unknown as EsjWindow).__esj?.setHill(h), hill);
        await page.waitForTimeout(1500);
      }
      for (const tier of ['low', 'high', 'medium']) {
        await setTier(page, tier);
        await page.waitForTimeout(1200);
      }
      for (const w of ['snowfall', 'clear']) {
        await page.evaluate((v) => (window as unknown as EsjWindow).__esj?.setWeather(v), w);
        await page.waitForTimeout(1200);
      }
    };
    await cycle();
    const once = (await measure(page, 800)).renderer;
    await cycle();

    const after = (await measure(page, 800)).renderer;
    // Textures are the sharp edge (disposeGroup never released label maps at
    // M44's parent commit): a cycle may add at most one transient upload.
    expect(after.textures, 'textures do not grow per cycle').toBeLessThanOrEqual(base.textures + 1);
    expect(after.geometries, 'geometries do not grow per cycle').toBeLessThanOrEqual(
      base.geometries + 6,
    );
    // Shader programs form a bounded variant cache (tier × shadows × dressing):
    // everything there is gets compiled in the first cycle, a second one may only
    // finish what a slow frame left out.
    expect(once.programs, 'one cycle compiles a sane number of variants').toBeLessThanOrEqual(56);
    expect(after.programs, 'program cache stops growing').toBeLessThanOrEqual(once.programs + 2);
  });
});
