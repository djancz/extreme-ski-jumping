import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/**
 * Phase 7 default control scheme, end to end through real key events:
 * start bar → Space go → Space at the gate (timing bar) → attitude-hold flight
 * → Space on the telemark cue → Space again. Starts from EMPTY storage, so it
 * flies the defaults every new player gets (the feature suites use the
 * classic scheme via the config's storage state).
 */
test.use({ storageState: FIRST_VISIT });
// Sport is the default since Phase 8 and has a spec of its own (balance.spec.ts);
// these tests cover the scheme with the attitude-hold flight of `realistic`.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('esj-physics', 'realistic'));
});

interface Probe {
  phase: string;
  atStart: boolean;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  speedMs: number;
  timeS: number;
  takeoffAgeS: number | null;
  distanceM: number;
}
type EsjWindow = { __esj?: { probe(): Probe; setHill(id: string): void } };

const probe = (page: Page): Promise<Probe> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
}

test.describe('Phase 7 one-button scheme', () => {
  test('parks on the start bar, then go · jump · land · again on Space', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page);
    await expect(page.getByTestId('hud-start-card')).toBeVisible();
    const a = await probe(page);
    expect(a.atStart).toBe(true);
    await page.waitForTimeout(1200);
    const b = await probe(page);
    expect(b.trackS, 'the sim must not roll before the go').toBe(a.trackS);
    expect(b.trackS, 'the jumper sits at the very top of the inrun').toBe(0);
    await expect(page.getByTestId('hud-start-card')).toContainText('Press Space to go');

    await page.keyboard.press('Space');
    await expect(page.getByTestId('hud-start-card')).toHaveCount(0);
    await expect.poll(async () => (await probe(page)).trackS).toBeGreaterThan(b.trackS + 1);

    // One in-page pilot loop at frame rate (CDP round-trips are too slow for
    // the timing window): press on the bar, keep the trim near the band,
    // press again on the LAND cue. Real KeyboardEvents through the
    // production window listeners.
    const res = await page.evaluate(async () => {
      type P = {
        phase: string;
        tableEdgeS: number;
        idealLeadM: number;
        trackS: number;
        speedMs: number;
      };
      const esj = (window as unknown as { __esj: { probe(): P } }).__esj;
      const key = (type: string): boolean =>
        window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', bubbles: true }));
      let jumped = false;
      let telemark = false;
      let barSeen = false;
      let targetSeen = false;
      let lastT = performance.now();
      let frameDt = 0.1;
      const t0 = performance.now();
      return await new Promise<{
        barSeen: boolean;
        jumped: boolean;
        telemark: boolean;
        targetSeen: boolean;
        phase: string;
      }>((resolve) => {
        const step = (): void => {
          const now = performance.now();
          frameDt = frameDt * 0.7 + ((now - lastT) / 1000) * 0.3;
          lastT = now;
          const p = esj.probe();
          const bar = document.querySelector<HTMLElement>('[data-testid="hud-timing-bar"]');
          if (bar && bar.style.display !== 'none') barSeen = true;
          if (document.querySelector('[data-testid="hud-alpha-target"]')) targetSeen = true;
          const cue = document.querySelector('[data-testid="hud-cue"]')?.textContent ?? '';
          if (p.phase === 'inrun' && !jumped && barSeen) {
            const toIdeal = (p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs;
            if (toIdeal <= frameDt * 0.5) {
              key('keydown');
              key('keyup');
              jumped = true;
            }
          }
          if (p.phase === 'flight' && !telemark && cue.startsWith('LAND')) {
            key('keydown');
            key('keyup');
            telemark = true;
          }
          if (p.phase === 'outrun' || p.phase === 'stopped' || now - t0 > 60_000) {
            resolve({ barSeen, jumped, telemark, targetSeen, phase: p.phase });
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    });
    expect(res.barSeen, 'timing bar showed before the gate').toBe(true);
    expect(res.jumped).toBe(true);
    expect(res.targetSeen, 'attitude-hold target drawn on the α gauge').toBe(true);
    expect(res.telemark, 'telemark cue appeared and was answered').toBe(true);
    // A pressed takeoff is graded, never reported as the passive hop.
    const outcome = (await page.getByTestId('hud-outcome').innerText()).trim();
    expect(['TELEMARK', 'LANDED', 'JUMP-OUT']).toContain(outcome);
    const p = await probe(page);
    expect(p.distanceM).toBeGreaterThan(55);

    // The result band carries the "again" actions (no duplicate cue pill).
    await expect(page.getByTestId('hud-retry')).toContainText('jump again', { timeout: 15_000 });
    // ...and always lead back to the bar: the run waits for the next press.
    await page.keyboard.press('Space');
    await expect.poll(async () => (await probe(page)).atStart).toBe(true);
    await page.waitForTimeout(700);
    expect((await probe(page)).trackS).toBe(0);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await probe(page)).trackS).toBeGreaterThan(1);
    // R mid-run goes back to the bar too.
    await page.keyboard.press('KeyR');
    await expect.poll(async () => (await probe(page)).atStart).toBe(true);
    expect((await probe(page)).trackS).toBe(0);
  });

  test('settings changes park the next attempt on the bar; options persist', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await probe(page)).atStart).toBe(false);
    // Clean HUD: the menu drawer folds away for the run; Esc brings it back.
    await expect(page.getByTestId('hud-hill-select')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.getByTestId('hud-hill-select').selectOption('oslo-134');
    await expect.poll(async () => (await probe(page)).atStart).toBe(true);
    await expect(page.getByTestId('hud-start-card')).toContainText('Oslo');

    // The menu explains the selected flight control and the start card agrees.
    const hint = page.getByTestId('hud-control-hint');
    const card = page.getByTestId('hud-start-card');
    await expect(hint).toContainText('the jumper holds it');
    await expect(card).toContainText('trim the skis');
    await page.getByTestId('hud-control-select').selectOption('follow');
    await expect(hint).toContainText('Aim with the cursor height');
    await expect(card).toContainText('Mouse');
    await expect(card).not.toContainText('trim the skis');
    await page.getByTestId('hud-control-select').selectOption('hold');

    // Classic options through the production UI, persisted across reload.
    await page.getByTestId('hud-controls').locator('summary').click();
    await page.getByTestId('hud-takeoff-select').selectOption('hold');
    await page.getByTestId('hud-v-select').selectOption('manual');
    await expect(page.getByTestId('hud-startbar-select')).toHaveCount(0);
    // The flight ribbon hides from the menu and toggles with G.
    await page.getByTestId('hud-graphics').locator('summary').click();
    await page.getByTestId('hud-gfx-ribbon').selectOption('off');
    await expect(page.getByTestId('hud-graphics-custom')).toContainText('ribbon hidden');
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj);
    expect((await probe(page)).atStart, 'every load waits on the bar').toBe(true);
    await expect(page.getByTestId('hud-graphics-custom')).toContainText('ribbon hidden');
    await page.keyboard.press('KeyG');
    await expect(page.getByTestId('hud-graphics-custom')).not.toContainText('ribbon');
    await page.getByTestId('hud-controls').locator('summary').click();
    await expect(page.getByTestId('hud-takeoff-select')).toHaveValue('hold');
    await expect(page.getByTestId('hud-v-select')).toHaveValue('manual');
  });
});
