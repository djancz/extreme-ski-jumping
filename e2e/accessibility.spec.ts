import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CLASSIC_LIGHT } from './storage.ts';

/**
 * M42 accessibility: the game keyboard is remappable data, and the HUD is
 * operable without a mouse. Everything asserted here runs through the
 * production paths — the real disclosure, real clicks on real binding
 * buttons, real key presses — plus one honest gameplay end-to-end: after
 * rebinding crouch to J, holding J charges the takeoff (probe-measured),
 * proving the whole input pipeline follows the stored map.
 */

// Menus, names and keys: nothing here looks at the picture.
test.use({ storageState: CLASSIC_LIGHT });

interface Probe {
  phase: string;
  charge: number;
  bindings: Record<string, string[]>;
  crouchHeld: boolean;
}

type EsjWindow = { __esj?: { probe(): Probe; restart(): void } };

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 30_000,
  });
}

async function openControls(page: Page): Promise<void> {
  await page.getByTestId('hud-controls').locator('summary').click();
}

async function waitForInrun(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as EsjWindow).__esj?.probe().phase === 'inrun',
    null,
    { timeout: 30_000 },
  );
}

test.describe('accessible HUD (M42)', () => {
  test('every visible HUD control carries an accessible name, Tab shows a ring, and Space operates a focused control instead of crouching', async ({
    page,
  }) => {
    await openGame(page);
    // Widen the audited surface: Controls panel open, MP lobby open.
    await openControls(page);
    await page.getByTestId('hud-mp-open').click();

    const missing = await page.evaluate(() => {
      const els = [
        ...document.querySelectorAll<HTMLElement>(
          '.hud-layer button, .hud-layer select, .hud-layer input, .hud-layer summary, .hud-layer a[href]',
        ),
      ];
      const nameOf = (el: HTMLElement): string =>
        el.getAttribute('aria-label')?.trim() ||
        el.closest('label')?.textContent?.trim() ||
        el.textContent?.trim() ||
        '';
      return els
        .filter((el) => el.offsetParent !== null)
        .filter((el) => nameOf(el) === '')
        .map((el) => `${el.tagName.toLowerCase()} ${el.getAttribute('data-testid') ?? '?'}`);
    });
    expect(missing, `controls without an accessible name: ${missing.join(', ')}`).toEqual([]);

    // Tab reaches the HUD with a visible ring (keyboard modality, not .focus()).
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      return {
        inHud: el instanceof HTMLElement && !!el.closest('.hud-layer'),
        visibleRing: el instanceof HTMLElement && el.matches(':focus-visible'),
      };
    });
    expect(focus.inHud, 'Tab did not land on a HUD control').toBe(true);
    expect(focus.visibleRing, 'focused control lacks a :focus-visible ring').toBe(true);

    // Space OPERATES a focused disclosure instead of reaching the game:
    // keyboard users can open menus, and the sim sees no phantom crouch.
    const gfx = page.getByTestId('hud-graphics');
    await expect(gfx).not.toHaveAttribute('open');
    await gfx.locator('summary').evaluate((el) => el.focus());
    await page.keyboard.press('Space');
    await expect(gfx).toHaveAttribute('open');
    const p = await probe(page);
    expect(p!.crouchHeld, 'Space on a focused summary must not reach the game').toBe(false);
  });

  test('sliders and dropdowns stay operable by keyboard while focused (M42 focus policy)', async ({
    page,
  }) => {
    await openGame(page);

    // Sandbox slider: arrows belong to the slider, not to the game pitch keys
    // (before M42 arrows were stolen, so sliders were keyboard-unreachable).
    await page.getByTestId('hud-mode-select').selectOption('sandbox');
    const slider = page.locator('[data-testid="hud-sandbox"] input[type="range"]').first();
    await expect(slider).toBeVisible({ timeout: 15_000 });
    await slider.focus();
    const before = await slider.inputValue();
    await page.keyboard.press('ArrowRight');
    await expect(slider).not.toHaveValue(before);
    expect((await probe(page))!.crouchHeld, 'game keys fired through a focused slider').toBe(false);

    // Escape hands focus back to the game (rule 4).
    await page.keyboard.press('Escape');
    const escaped = await page.evaluate(() => document.activeElement?.tagName);
    expect(['BODY', 'CANVAS']).toContain(escaped);

    // A focused select still cycles options with arrows instead of pitching.
    const sel = page.getByTestId('hud-quality-select');
    await sel.focus();
    const qBefore = await sel.inputValue();
    await page.keyboard.press('ArrowDown');
    await expect(sel).not.toHaveValue(qBefore);
  });
});

test.describe('input remapping — production UI (M42)', () => {
  test('rebind, honest refusals, cancel, live help text and persistence', async ({ page }) => {
    await openGame(page);
    await openControls(page);

    const telemark = page.getByTestId('hud-bind-telemark');
    await expect(telemark).toHaveText('B/L/Enter'); // defaults kept verbatim
    await expect(page.getByTestId('hud-controls-custom')).toHaveCount(0); // not lying

    // Rebind telemark to K through the real UI.
    await telemark.click();
    await expect(telemark).toHaveText('press key…');
    await page.keyboard.press('KeyK');
    await expect(telemark).toHaveText('K');
    await expect(page.getByTestId('hud-controls-custom')).toContainText('telemark K');
    expect((await probe(page))!.bindings.telemark).toEqual(['KeyK']);
    // The help footer tells the truth about the live map.
    await expect(page.getByTestId('hud-keys')).toContainText('K telemark');

    // Conflict refusal: V belongs to V-style — the panel says so verbatim,
    // nothing is stolen, and the capture stays open until the player chooses.
    await page.getByTestId('hud-bind-restart').click();
    await page.keyboard.press('KeyV');
    const err = page.getByTestId('hud-bind-error');
    await expect(err).toBeVisible();
    await expect(err).toContainText('V');
    await expect(err).toContainText('V-style');
    await expect(page.getByTestId('hud-bind-restart')).toHaveText('press key…');
    await page.keyboard.press('Escape'); // cancels the capture
    await expect(page.getByTestId('hud-bind-restart')).toHaveText('R');

    // Reserved keys stay with the browser.
    await page.getByTestId('hud-bind-mute').click();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('hud-bind-error')).toContainText('reserved');
    await page.keyboard.press('Escape');

    // Honest gameplay proof: crouch → J, and holding J charges the takeoff.
    await page.getByTestId('hud-bind-crouch').click();
    await page.keyboard.press('KeyJ');
    await expect(page.getByTestId('hud-bind-crouch')).toHaveText('J');
    await page.screenshot({ path: '/tmp/esj/m5-shots/52-controls-remap.png' });

    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
    await waitForInrun(page);
    await page.keyboard.down('KeyJ');
    await expect.poll(async () => (await probe(page))?.crouchHeld, { timeout: 3_000 }).toBe(true);
    await expect
      .poll(async () => (await probe(page))?.charge ?? 0, { timeout: 3_000 })
      .toBeGreaterThan(0);
    await page.keyboard.up('KeyJ');
    await expect.poll(async () => (await probe(page))?.crouchHeld, { timeout: 3_000 }).toBe(false);

    // Space is free now: it must no longer reach the game at all.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
    await waitForInrun(page);
    await page.keyboard.down('Space');
    await page.waitForTimeout(300);
    expect((await probe(page))!.crouchHeld, 'unbound Space still drives the game').toBe(false);
    await page.keyboard.up('Space');

    // Persistence: reload keeps the map, the chip and the footer truth.
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    const kept = await probe(page);
    expect(kept!.bindings.telemark).toEqual(['KeyK']);
    expect(kept!.bindings.crouch).toEqual(['KeyJ']);
    await openControls(page);
    await expect(page.getByTestId('hud-controls-custom')).toContainText('remapped');
    await expect(page.getByTestId('hud-keys')).toContainText('K telemark');
    await expect(page.getByTestId('hud-bind-telemark')).toHaveText('K');

    // Reset restores the whole historical scheme.
    await page.getByTestId('hud-bind-reset').click();
    await expect(telemark).toHaveText('B/L/Enter');
    await expect(page.getByTestId('hud-bind-crouch')).toHaveText('Space');
    await expect(page.getByTestId('hud-controls-custom')).toHaveCount(0);
    expect((await probe(page))!.bindings.mute).toEqual(['KeyM']);

    // Junk in storage degrades to defaults, never to a dead keyboard.
    await page.evaluate(() => localStorage.setItem('esj-keys', '{{{ not json'));
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 30_000,
    });
    expect((await probe(page))!.bindings.crouch).toEqual(['Space']);
    await page.keyboard.down('Space');
    await expect.poll(async () => (await probe(page))?.crouchHeld, { timeout: 4_000 }).toBe(true);
    await page.keyboard.up('Space');
  });
});
