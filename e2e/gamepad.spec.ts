import { expect, test, type Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/** Phase 15: the game played with a controller (the browser's standard layout). */
interface Pad {
  down: number[];
  stick: number;
}
type EsjWindow = {
  __pad: Pad;
  __esj?: {
    probe(): {
      phase: string;
      atStart: boolean;
      trackS: number;
      tableEdgeS: number;
      idealLeadM: number;
      speedMs: number;
      takeoffAgeS: number | null;
      balance: { devDeg: number } | null;
    };
  };
};
const A = 0;
const B = 1;
const START = 9;
const DOWN = 13;
const RIGHT = 15;

const probe = (page: Page) => page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

/** Hold buttons until the game has read them, then let go. */
async function press(page: Page, button: number): Promise<void> {
  await page.evaluate(async (b) => {
    const pad = (window as unknown as EsjWindow).__pad;
    const frames = async (): Promise<void> => {
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
    };
    pad.down = [b];
    await frames();
    pad.down = [];
    await frames();
  }, button);
}

test.use({ storageState: FIRST_VISIT });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const pad: Pad = { down: [], stick: 0 };
    (window as unknown as EsjWindow).__pad = pad;
    navigator.getGamepads = () =>
      [
        {
          id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0, pad.stick, 0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pad.down.includes(i) })),
        },
      ] as unknown as (Gamepad | null)[];
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 60_000,
  });
});

test('the menu is walked with the cross, and hints name the buttons', async ({ page }) => {
  const card = page.getByTestId('hud-start-card');
  await expect(card).toContainText('Space');
  await press(page, DOWN); // the first control of the menu
  await expect(card).toContainText('stick ↑');
  await expect(card).not.toContainText('Space');
  for (let i = 0; i < 30; i++) {
    const at = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    if (at === 'hud-mode-select') break;
    await press(page, DOWN);
  }
  await expect(page.getByTestId('hud-mode-select')).toBeFocused();
  await press(page, RIGHT); // the next mode in the list
  await expect(page.getByTestId('hud-mode-select')).toHaveValue('training');
  await press(page, B); // out of the menu, not a restart
  await expect(page.getByTestId('hud-mode-select')).not.toBeFocused();
  await press(page, START);
  await expect(page.getByTestId('hud-mode-select')).toBeHidden();

  await page.keyboard.press('Escape'); // back on the keyboard, back to its keys
  await expect(card).toContainText('Space');
});

test('one button goes and jumps, the stick leans', async ({ page }) => {
  test.setTimeout(240_000);
  expect((await probe(page)).atStart).toBe(true);
  await press(page, A);
  await expect.poll(async () => (await probe(page)).atStart).toBe(false);
  // Watch every frame in the page: the button goes down at the edge.
  const flown = await page.evaluate(async () => {
    const w = window as unknown as EsjWindow;
    const out = { jumped: false, before: NaN, after: NaN };
    for (;;) {
      await new Promise((r) => requestAnimationFrame(r));
      const s = w.__esj!.probe();
      if (s.phase === 'inrun') {
        const toGo = s.tableEdgeS - s.idealLeadM - s.trackS;
        w.__pad.down = toGo < s.speedMs * 0.2 ? [0] : [];
      } else if (s.phase === 'flight') {
        w.__pad.down = [];
        out.jumped = true;
        if ((s.takeoffAgeS ?? 0) > 0.8 && Number.isNaN(out.before)) {
          out.before = s.balance?.devDeg ?? NaN;
          w.__pad.stick = -1; // up: lean back
        }
        if ((s.takeoffAgeS ?? 0) > 1.8) {
          out.after = s.balance?.devDeg ?? NaN;
          return out;
        }
      } else return out;
    }
  });
  expect(flown.jumped).toBe(true);
  expect(flown.after).toBeGreaterThan(flown.before + 2);
});
