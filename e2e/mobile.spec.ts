import { devices, expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { FIRST_VISIT } from './storage.ts';

/**
 * Phones and tablets (Phase 21, ADR-0023): the whole game by touch alone, on emulated
 * devices with real touch events. What an emulator cannot tell: the behaviour of Safari,
 * the speed of a real phone, and how the balance feels under a thumb.
 */

interface Probe {
  phase: string;
  atStart: boolean;
  speedMs: number;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  takeoffAgeS: number | null;
  distanceM: number;
  balance: { devDeg: number; rateDegS: number } | null;
  quality: string;
  gfx: { pixelRatio: number; triangles: number };
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    queueTakeoffAt(trackS: number): void;
    setHill(id: string): void;
    setAssist(level: string): void;
    scene: { skipIntro(): void };
  };
};

const probe = (page: Page): Promise<Probe> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.probe());

async function boot(page: Page, hill?: string): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  await page.evaluate((id) => {
    const e = (window as unknown as EsjWindow).__esj!;
    if (id) e.setHill(id);
    e.scene.skipIntro();
  }, hill);
}

/** Seven seconds in the air: time for slow test pictures to follow. */
const LONG_FLIGHT = 'planica-240';

/** Device descriptors minus defaultBrowserType — Playwright forbids that
 *  option inside a describe group, but the devices live in this one file. */
const { defaultBrowserType: _pb, ...PIXEL_7 } = devices['Pixel 7'];
const { defaultBrowserType: _pl, ...PIXEL_7_SIDEWAYS } = devices['Pixel 7 landscape'];
const { defaultBrowserType: _ib, ...IPAD_11 } = devices['iPad Pro 11'];
void _pb;
void _pl;
void _ib;

type Reach = {
  total: number;
  reachable: number;
  collapsed: number;
  /** Below the fold inside a scrollable panel: a swipe there brings it up. */
  scrolledOff: { id: string; owner: string }[];
  stranded: unknown[];
  blocked: unknown[];
  small: string[];
};

/** Live hit-test of every visible HUD control: which ones a finger centre-tap
 *  would actually reach — distinguishing collapsed sections, offscreen rows
 *  inside the (M43-A) scrollable panel, and genuinely unreachable ones. */
function tapReachability(page: Page): Promise<Reach> {
  return page.evaluate(() => {
    const desc = (el: Element): string =>
      el.getAttribute('data-testid') ?? `${el.tagName.toLowerCase()}.${el.className}`;
    const rows = [
      ...document.querySelectorAll(
        '.hud-layer button, .hud-layer select, .hud-layer summary, .hud-layer input',
      ),
    ]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.height > 0;
      })
      .map((el) => {
        const b = el.getBoundingClientRect();
        const cx = b.left + b.width / 2;
        const cy = b.top + b.height / 2;
        // Chromium >=121 hides closed <details> content with content-visibility,
        // so geometry survives while nothing paints — a hit-test there is not a
        // layout defect, it is a collapsed section. Count it separately.
        const owner = el.closest('details');
        let hit: 'reachable' | 'scrolled' | 'stranded' | 'blocked' | 'collapsed' = 'reachable';
        let by = '';
        let scrollOwner = '';
        if (owner && !owner.open) hit = 'collapsed';
        else if (cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight) {
          // Offscreen: fine iff an ancestor panel scrolls to it (M43-A).
          for (let a = el.parentElement; a; a = a.parentElement) {
            const st = getComputedStyle(a);
            if (
              (st.overflowY === 'auto' || st.overflowY === 'scroll') &&
              a.scrollHeight > a.clientHeight
            ) {
              scrollOwner = desc(a);
              break;
            }
          }
          hit = scrollOwner ? 'scrolled' : 'stranded';
          by = scrollOwner;
        } else {
          const target = document.elementFromPoint(cx, cy);
          if (target !== el && !el.contains(target) && !(target && target.contains(el))) {
            hit = 'blocked';
            by = target ? desc(target) : 'none';
          }
        }
        return { id: desc(el), w: Math.round(b.width), h: Math.round(b.height), hit, by };
      });
    return {
      total: rows.length,
      reachable: rows.filter((r) => r.hit === 'reachable').length,
      collapsed: rows.filter((r) => r.hit === 'collapsed').length,
      scrolledOff: rows.filter((r) => r.hit === 'scrolled').map((r) => ({ id: r.id, owner: r.by })),
      stranded: rows.filter((r) => r.hit === 'stranded'),
      blocked: rows.filter((r) => r.hit === 'blocked'),
      // What is on screen and too small for a finger; a day of the calendar is one of
      // fourteen in a row and may be narrower, but not lower.
      small: rows
        .filter((r) => r.hit !== 'collapsed' && (r.h < 40 || r.w < 26))
        .map((r) => `${r.id} ${r.w}×${r.h}`),
    };
  });
}

async function openAllDetails(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
}

/** Fingers by CDP: `page.touchscreen` can only tap. */
class Fingers {
  private readonly cdp: CDPSession;
  private readonly down = new Map<number, { x: number; y: number }>();

  private constructor(cdp: CDPSession) {
    this.cdp = cdp;
  }
  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }
  private send(
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    fingers: Iterable<[number, { x: number; y: number }]>,
  ): Promise<unknown> {
    const touchPoints = [...fingers].map(([id, p]) => ({ id, ...p, radiusX: 8, radiusY: 8 }));
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  async press(id: number, x: number, y: number): Promise<void> {
    this.down.set(id, { x, y });
    await this.send('touchStart', this.down);
  }
  async move(id: number, x: number, y: number): Promise<void> {
    this.down.set(id, { x, y });
    await this.send('touchMove', this.down);
  }
  async lift(id: number): Promise<void> {
    const at = this.down.get(id)!;
    this.down.delete(id);
    // The end of a touch names the finger that goes, not the ones that stay.
    await this.send('touchEnd', [[id, at]]);
  }
}

const takeoff = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const e = (window as unknown as EsjWindow).__esj!;
    const p = e.probe();
    e.queueTakeoffAt(p.tableEdgeS - p.idealLeadM);
  });

test.describe('phone held sideways', () => {
  test.use({ ...PIXEL_7_SIDEWAYS, storageState: FIRST_VISIT });

  test('one jump by touch alone: go, jump, lean, land, again', async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, LONG_FLIGHT);
    const size = page.viewportSize()!;
    const finger = await Fingers.on(page);
    await expect(page.getByTestId('hud-start-card')).toContainText('tap');
    await page.locator('.start-card .btn-primary').tap();
    await expect.poll(async () => (await probe(page)).atStart).toBe(false);

    // A tap on the hill is the takeoff; this one comes far too early and is told so.
    await expect.poll(async () => (await probe(page)).speedMs).toBeGreaterThan(3);
    await finger.press(1, 200, size.height / 2);
    await finger.lift(1);
    await expect(page.getByTestId('hud-early-press')).toBeVisible();
    await expect(page.getByTestId('touch-main')).toHaveText('Jump');
    await takeoff(page);
    await expect
      .poll(async () => (await probe(page)).phase, { timeout: 90_000, intervals: [30] })
      .toBe('flight');

    // The finger leans the body: held up it tips back, more and more.
    await finger.press(1, 200, size.height * 0.6);
    await finger.move(1, 200, size.height * 0.3);
    await expect
      .poll(async () => (await probe(page)).balance?.rateDegS ?? 0, {
        timeout: 20_000,
        intervals: [30],
      })
      .toBeGreaterThan(4);
    await finger.lift(1);
    await expect
      .poll(async () => (await probe(page)).phase, { timeout: 90_000 })
      .toMatch(/outrun|stopped/);
    await page.getByTestId('touch-restart').tap();
    await expect.poll(async () => (await probe(page)).atStart).toBe(true);
  });

  test('the big button lands, and a drag never scrolls the page away', async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, LONG_FLIGHT);
    // Half of the balancing is done by the game: the flight lasts long enough to test in.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj!.setAssist('beginner'));
    const size = page.viewportSize()!;
    await page.locator('.start-card .btn-primary').tap();
    await expect.poll(async () => (await probe(page)).speedMs).toBeGreaterThan(3);
    await takeoff(page);
    const cancels = await page.evaluateHandle(() => {
      const seen = { n: 0 };
      window.addEventListener('pointercancel', () => seen.n++, true);
      return seen;
    });
    const finger = await Fingers.on(page);
    const button = page.getByTestId('touch-main');
    const box = (await button.boundingBox())!;
    await expect(button).toHaveText('Telemark', { timeout: 90_000 });
    await finger.press(1, 160, size.height * 0.5);
    await finger.move(1, 160, size.height * 0.52);
    // The stance is shown for less than half a second: watch every frame for it.
    const locked = page.waitForFunction(
      () => document.querySelector('[data-testid="hud-telelock"]') !== null,
      null,
      { timeout: 20_000, polling: 'raf' },
    );
    // The other thumb presses while the first one keeps flying. The stance is taken only
    // on the way down, so it presses again until it is.
    let done = false;
    void locked.then(() => (done = true));
    for (let i = 0; i < 60 && !done; i++) {
      await finger.press(2, box.x + box.width / 2, box.y + box.height / 2);
      await finger.lift(2);
      await page.waitForTimeout(60);
    }
    await locked;
    for (let i = 1; i <= 6; i++) await finger.move(1, 160, size.height * (0.5 + 0.02 * (i % 3)));
    await finger.lift(1);
    expect(await cancels.evaluate((s) => s.n), 'the browser took no gesture for itself').toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('every control can be reached and hit with a finger', async ({ page }) => {
    await boot(page);
    const parked = await tapReachability(page);
    expect(parked.stranded).toEqual([]);
    expect(parked.blocked).toEqual([]);
    expect(parked.small).toEqual([]);
    await page.getByTestId('hud-menu-toggle').tap();
    await openAllDetails(page);
    const menu = await tapReachability(page);
    expect(menu.stranded).toEqual([]);
    expect(menu.small).toEqual([]);
    expect(menu.scrolledOff.length, 'the menu scrolls').toBeGreaterThan(0);
  });

  test('boards, sound and camera have buttons; the menu closes them all', async ({ page }) => {
    await boot(page);
    await page.getByTestId('hud-menu-toggle').tap();
    await page.getByTestId('hud-mode-select').selectOption('meet');
    await page.getByTestId('hud-menu-toggle').tap();
    await expect(page.getByTestId('hud-meet')).toBeHidden();
    await page.getByTestId('touch-boards').tap();
    await expect(page.getByTestId('hud-meet')).toBeVisible();
    await page.getByTestId('touch-boards').tap();
    await expect(page.getByTestId('hud-meet')).toBeHidden();
    const before = await page.getByTestId('touch-camera').getAttribute('aria-label');
    await page.getByTestId('touch-camera').tap();
    await expect(page.getByTestId('touch-camera')).not.toHaveAttribute('aria-label', before!);
    await page.getByTestId('hud-menu-toggle').tap();
    await page.getByRole('button', { name: 'Record book' }).tap();
    await page.getByTestId('hud-stats-close').tap();
    await expect(page.getByTestId('hud-stats')).toHaveCount(0);
  });
});

test.describe('phone held upright', () => {
  test.use({ ...PIXEL_7, storageState: FIRST_VISIT });

  test('asks to be turned before a jump, and nobody is sent off meanwhile', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page);
    await expect(page.getByTestId('touch-turn')).toBeVisible();
    await expect(page.locator('.start-card .btn-primary')).toHaveCount(0);
    const reach = await tapReachability(page);
    expect(reach.stranded).toEqual([]);
    expect(reach.blocked).toEqual([]);
    await page.getByTestId('hud-menu-toggle').tap();
    await page.getByTestId('hud-mode-select').selectOption('meet');
    await page.getByTestId('hud-menu-toggle').tap();
    await expect(page.getByTestId('hud-start-light')).toHaveAttribute('data-light', 'green', {
      timeout: 60_000,
    });
    await page.waitForTimeout(12_000); // longer than any green
    expect((await probe(page)).atStart).toBe(true);
    await page.setViewportSize({ width: 863, height: 360 });
    await expect(page.locator('.start-card .btn-primary')).toBeVisible();
  });
});

test.describe('picture', () => {
  test.use({ ...PIXEL_7_SIDEWAYS, storageState: { cookies: [], origins: [] } });

  test('a phone starts cheap, and the player’s own choice ends the guessing', async ({ page }) => {
    await boot(page);
    expect((await probe(page)).quality).toBe('low');
    expect(await page.evaluate(() => localStorage.getItem('esj-quality'))).toBeNull();
    await page.getByTestId('hud-menu-toggle').tap();
    await page.getByTestId('hud-quality-select').selectOption('medium');
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj);
    expect((await probe(page)).quality).toBe('medium');
  });

  test('comes back after the phone has taken the graphics away', async ({ page }) => {
    await boot(page);
    const lost = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas')!;
      const ext = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
      const event = (n: string) =>
        new Promise((r) => canvas.addEventListener(n, r, { once: true }));
      const gone = event('webglcontextlost');
      ext.loseContext();
      await gone;
      await new Promise((r) => setTimeout(r, 300));
      const back = event('webglcontextrestored');
      ext.restoreContext();
      await back;
      return canvas.getContext('webgl2')!.isContextLost();
    });
    expect(lost).toBe(false);
    await expect
      .poll(async () => (await probe(page)).gfx.triangles, { timeout: 30_000 })
      .toBeGreaterThan(10_000);
  });
});

test.describe('tablet', () => {
  test.use({ ...IPAD_11, storageState: FIRST_VISIT });

  test('has room for the boards next to the hill, and jumps either way round', async ({ page }) => {
    await boot(page);
    await expect(page.getByTestId('touch-boards')).toHaveCount(0);
    await expect(page.getByTestId('hud-ghost')).toBeVisible();
    await expect(page.locator('.start-card .btn-primary')).toBeVisible();
    const reach = await tapReachability(page);
    expect(reach.stranded).toEqual([]);
    expect(reach.small).toEqual([]);
  });
});

test.describe('mouse and keyboard', () => {
  test.use({ storageState: FIRST_VISIT });

  test('see none of the buttons for fingers', async ({ page }) => {
    await boot(page);
    await expect(page.getByTestId('touch-bar')).toHaveCount(0);
    await expect(page.getByTestId('hud-start-card')).toContainText('Space');
  });
});
