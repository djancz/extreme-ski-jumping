import { expect, test, type Page } from '@playwright/test';

/**
 * M28 audio audit E2E: the WebAudio graph must actually spin up from live sim
 * state — headless Chromium runs WebAudio (silent sink), so layer gains are
 * observable truth: "audio present" is asserted, not assumed. Audible *quality*
 * remains a judgment for human ears; what this proves is the wiring the audit
 * touched: ambient wind from conditions, crowd swell from plan size, phase-gated
 * layers, and the mute path.
 */

interface AudioState {
  state: string;
  muted: boolean;
  master: number;
  rumble: number;
  wind: number;
  crowd: number;
  tone: number;
  stands: { murmur: number; applause: number; out: number; ready: boolean } | null;
  volumes: { master: number; crowd: number; voice: number };
}

type EsjWindow = {
  __esj?: {
    audioState(): AudioState;
    probe(): { phase: string };
  };
};

const audioState = (page: Page): Promise<AudioState | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.audioState());

async function openAndUnlock(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 30_000,
  });
  // Real gesture (autoplay policy): a pointerdown on the canvas unlocks audio.
  await page.mouse.click(640, 400);
  await expect
    .poll(async () => (await audioState(page))?.state, { timeout: 8_000 })
    .toBe('running');
}

test.describe('audio graph (M28 audit)', () => {
  test('a passive jump spins up rumble, wind and crowd from live sim state', async ({ page }) => {
    await openAndUnlock(page);
    expect((await audioState(page))!.rumble).toBeGreaterThanOrEqual(0);

    // One in-page recorder: software rendering makes per-state CDP polling lose
    // whole phases, so per-frame layer maxima are collected inside the page.
    const maxima = await page.evaluate(
      () =>
        new Promise<Record<string, number>>((resolve) => {
          const max = { rumble: 0, wind: 0, crowd: 0, tone: 0 };
          const tick = (): void => {
            const e = (window as unknown as EsjWindow).__esj;
            if (!e) return resolve(max);
            const st = e.audioState();
            const ph = e.probe().phase;
            if (ph === 'inrun') {
              max.rumble = Math.max(max.rumble, st.rumble);
              max.tone = Math.max(max.tone, st.tone);
            }
            if (ph === 'flight') {
              max.wind = Math.max(max.wind, st.wind);
              max.crowd = Math.max(max.crowd, st.crowd);
            }
            if (ph === 'stopped') return resolve(max);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    expect(maxima.rumble, 'ski rumble must follow inrun speed').toBeGreaterThan(0.05);
    expect(maxima.tone, 'gate cue tone must rise before release').toBeGreaterThan(0);
    expect(maxima.wind, 'flight wind bed must open from airspeed').toBeGreaterThan(0.02);
    expect(maxima.crowd, 'crowd swell must open as the landing hill closes').toBeGreaterThan(0);
  });

  test('the stands murmur, carry the flight and applaud the landing', async ({ page }) => {
    await openAndUnlock(page);
    await expect
      .poll(async () => (await audioState(page))?.stands?.ready, { timeout: 30_000 })
      .toBe(true);
    const max = await page.evaluate(
      () =>
        new Promise<{ murmur: number; applause: number }>((resolve) => {
          const m = { murmur: 0, applause: 0 };
          const tick = (): void => {
            const e = (window as unknown as EsjWindow).__esj;
            const st = e?.audioState().stands;
            if (st) {
              m.murmur = Math.max(m.murmur, st.murmur);
              m.applause = Math.max(m.applause, st.applause);
            }
            if (!e || e.probe().phase === 'stopped') return resolve(m);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    expect(max.murmur, 'people are heard from the start').toBeGreaterThan(0.05);
    expect(max.applause, 'and take notice of the landing').toBeGreaterThan(0.01);
  });

  test('volumes are set in the menu and survive a reload', async ({ page }) => {
    await openAndUnlock(page);
    await page.getByTestId('hud-sound').locator('summary').click();
    await page.getByTestId('hud-sound-crowd').fill('20');
    await page.getByTestId('hud-sound-master').fill('0');
    await expect
      .poll(async () => (await audioState(page))?.master, { timeout: 5_000 })
      .toBeLessThan(0.01);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    expect((await audioState(page))!.volumes).toMatchObject({ master: 0, crowd: 0.2 });
  });

  test('mute silences the master, unmute restores the mix, persistence survives reload', async ({
    page,
  }) => {
    await openAndUnlock(page);
    await page.keyboard.press('KeyM'); // production mute hotkey
    await expect
      .poll(async () => (await audioState(page))?.master, { timeout: 5_000 })
      .toBeLessThan(0.01);
    expect((await audioState(page))!.muted).toBe(true);

    await page.keyboard.press('KeyM');
    await expect
      .poll(async () => (await audioState(page))?.master, { timeout: 5_000 })
      .toBeGreaterThan(0.4);

    // The preference is persisted (localStorage) — a reload restores muted.
    await page.keyboard.press('KeyM');
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    expect((await audioState(page))!.muted).toBe(true);
    await page.keyboard.press('KeyM'); // leave the context unmuted for later specs
  });
});
