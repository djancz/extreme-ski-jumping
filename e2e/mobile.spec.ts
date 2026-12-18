import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * M43 mobile/tablet evaluation — a MEASUREMENT audit, not a touch UI.
 *
 * Real emulated touch devices (Chromium mobile emulation) drive the
 * production client; measured numbers are logged with the `M43` prefix.
 * The assertions here pin only
 * the POSITIVE facts that must hold (the game boots under touch emulation,
 * DOM controls receive real taps); every DEFECT is recorded as an
 * annotation + dump instead of a green-suite lie or a permanently red test.
 *
 * Honest limits: this is Chromium mobile emulation on Linux. iOS/Safari
 * cannot run here, so Safari-only behaviours (scroll bounce, input zoom,
 * audio-unlock quirks) are NOT measured — the record says so.
 */

interface Probe {
  phase: string;
  charge: number;
  crouchHeld: boolean;
  alphaDeg: number;
  speedMs: number;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  distanceM: number;
  outcome: string | null;
  crashed: boolean;
  fps: number;
  quality: string;
  gfx: { pixelRatio: number };
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    restart(): void;
    queueTakeoffAt(ticksAhead: number): void;
    setFlightControl(mode: string): void;
    setQuality(tier: string): void;
  };
};

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

async function waitBoot(page: Page, ms = 30_000): Promise<boolean> {
  try {
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: ms,
    });
    return true;
  } catch {
    return false;
  }
}

const dump = (label: string, value: unknown): void =>
  console.log(`M43 ${label}: ${JSON.stringify(value)}`);

/** Device descriptors minus defaultBrowserType — Playwright forbids that
 *  option inside a describe group, but both devices live in this one file. */
const { defaultBrowserType: _pb, ...PIXEL_7 } = devices['Pixel 7'];
const { defaultBrowserType: _ib, ...IPAD_11 } = devices['iPad Pro 11'];
void _pb;
void _ib;

async function touchSwipe(
  page: Page,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ms = 600,
  steps = 14,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x: number, y: number) => [{ x, y, radiusX: 2.5, radiusY: 2.5, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
  const perMove = Math.max(10, Math.floor(ms / steps));
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f),
    });
    await page.waitForTimeout(perMove);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function touchHold(page: Page, x: number, y: number, ms: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const pt = [{ x, y, radiusX: 2.5, radiusY: 2.5, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt });
    await page.waitForTimeout(100);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** Live hit-test of every visible HUD control: which ones a finger centre-tap
 *  would actually reach, and which pane or edge steals the touch. */
function tapReachability(page: Page): Promise<unknown> {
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
        let hit: 'reachable' | 'offscreen' | 'blocked' | 'collapsed' = 'reachable';
        let by = '';
        if (owner && !owner.open) hit = 'collapsed';
        else if (cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight) hit = 'offscreen';
        else {
          const target = document.elementFromPoint(cx, cy);
          if (target !== el && !el.contains(target) && !(target && target.contains(el))) {
            hit = 'blocked';
            by = target ? desc(target) : 'none';
          }
        }
        return { id: desc(el), w: Math.round(b.width), h: Math.round(b.height), hit, by };
      });
    return {
      viewport: { w: innerWidth, h: innerHeight },
      total: rows.length,
      reachable: rows.filter((r) => r.hit === 'reachable').length,
      collapsed: rows.filter((r) => r.hit === 'collapsed').length,
      blocked: rows.filter((r) => r.hit === 'blocked'),
      offscreen: rows.filter((r) => r.hit === 'offscreen'),
      under44px: rows.filter((r) => r.h < 44).length,
      panels: [...document.querySelectorAll('.panel')].map((el) => {
        const b = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-testid') ?? String(el.className),
          top: Math.round(b.top),
          bottom: Math.round(b.bottom),
          w: Math.round(b.width),
          clippedBelowFold: Math.round(b.bottom - innerHeight),
        };
      }),
      minFontSize: Math.min(
        ...[
          ...document.querySelectorAll(
            '.hud-layer button, .hud-layer select, .hud-layer summary, .hud-layer input, .hud-layer p',
          ),
        ]
          .filter((el) => el.getBoundingClientRect().height > 0)
          .map((el) => parseFloat(getComputedStyle(el).fontSize)),
      ),
    };
  });
}

async function openAllDetails(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
}

function installPointerRecorder(page: Page): Promise<void> {
  return page.evaluate(() => {
    const w = window as unknown as { __ptr: { type: string; pointerType: string }[] };
    w.__ptr = [];
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
      window.addEventListener(
        t,
        (e) => w.__ptr.push({ type: t, pointerType: (e as PointerEvent).pointerType }),
        true,
      );
  });
}

const pointerCounts = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => {
    const w = window as unknown as { __ptr?: { type: string; pointerType: string }[] };
    const counts: Record<string, number> = {};
    for (const e of w.__ptr ?? [])
      counts[`${e.pointerType}:${e.type}`] = (counts[`${e.pointerType}:${e.type}`] ?? 0) + 1;
    return counts;
  });

test.describe('Pixel 7 (phone, touch)', () => {
  test.use({ ...PIXEL_7 });

  test('audit: boot + tap reachability, portrait and landscape', async ({ page }) => {
    await page.goto('/');
    const booted = await waitBoot(page);
    dump('pixel7.env', {
      ...(await page.evaluate(() => ({
        ua: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        ontouchstart: 'ontouchstart' in window,
        webgl2: !!document.createElement('canvas').getContext('webgl2'),
        dpr: devicePixelRatio,
        touchAction: getComputedStyle(document.body).touchAction,
        viewportMeta: document.querySelector('meta[name=viewport]')?.getAttribute('content'),
      }))),
      booted,
    });
    expect(booted, 'game boots under emulated Android touch (WebGL via SwiftShader)').toBeTruthy();
    const p0 = await probe(page);
    dump('pixel7.probe', {
      phase: p0?.phase,
      quality: p0?.quality,
      pixelRatio: p0?.gfx.pixelRatio,
    });

    dump('pixel7.reachability.fresh', await tapReachability(page));
    await openAllDetails(page);
    const openFacts = (await tapReachability(page)) as {
      offscreen: unknown[];
      panels: { id: string; clippedBelowFold: number }[];
    };
    dump('pixel7.reachability.details-open', openFacts);
    expect(
      openFacts.panels.find((p) => p.id === 'hud-info')?.clippedBelowFold,
      'audited defect: phone portrait settings content below the fold is unreachable (no scroll)',
    ).toBeGreaterThan(0);
    await page.screenshot({ path: '/tmp/esj/m5-shots/53-mobile-phone-portrait.png' });

    await page.setViewportSize({ width: 915, height: 412 });
    dump('pixel7.reachability.landscape-open', await tapReachability(page));
    await page.screenshot({ path: '/tmp/esj/m5-shots/54-mobile-phone-landscape.png' });
  });

  test('audit: DOM controls receive real taps, but touch cannot jump', async ({ page }) => {
    await page.goto('/');
    expect(await waitBoot(page)).toBeTruthy();

    // Taps through the real touch pipeline: reach what a finger can reach.
    const reach = (await tapReachability(page)) as {
      blocked: { id: string }[];
      reachable: number;
    };
    const detailsTap = await page
      .getByTestId('hud-controls')
      .locator('summary')
      .tap({ timeout: 5_000 })
      .then(() => 'opened')
      .catch(() => 'blocked');
    const summaryOpen = await page
      .getByTestId('hud-controls')
      .evaluate((d) => (d as HTMLDetailsElement).open);
    dump('pixel7.tap.controls-summary', { result: detailsTap, open: summaryOpen });
    expect(summaryOpen, 'a real tap opens the Controls disclosure').toBeTruthy();
    await page
      .getByTestId('hud-mp-open')
      .tap({ timeout: 5_000 })
      .catch(() => null);
    await page
      .getByTestId('hud-mp-code')
      .tap({ timeout: 5_000 })
      .catch(() => null);
    const focusTag = await page.evaluate(() => document.activeElement?.tagName);
    dump('pixel7.tap.mp-code-focus', focusTag);
    expect(focusTag, 'a tap focuses the room-code field (keyboard would appear)').toBe('INPUT');

    // The jump itself is keyboard-only: hold and tap the whole inrun.
    await installPointerRecorder(page);
    // If the load-jump already finished, a human finger could only watch —
    // the HUD offers no restart control (measured below). We use the dev
    // restart hook to stage a fresh inrun for the touch attempt.
    const phaseNow = (await probe(page))?.phase;
    if (phaseNow !== 'inrun') {
      await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
    }
    await page.waitForFunction(
      () => (window as unknown as EsjWindow).__esj?.probe().phase === 'inrun',
      null,
      { timeout: 30_000 },
    );
    await touchHold(page, 206, 700, 1500);
    const duringHold = await probe(page);
    await page.touchscreen.tap(206, 700);
    await page.touchscreen.tap(206, 450);
    const duringTaps = await probe(page);
    dump('pixel7.touch-jump.attempt', {
      chargeDuringHold: duringHold?.charge,
      crouchHeldDuringHold: duringHold?.crouchHeld,
      chargeAfterTaps: duringTaps?.charge,
      canvasPointerEvents: await pointerCounts(page),
    });
    expect(
      duringHold?.crouchHeld ?? null,
      'audited defect: a finger hold never presses crouch',
    ).toBe(false);
    expect(duringHold?.charge ?? -1, 'audited defect: charge stays zero under touch').toBe(0);

    await page
      .waitForFunction(
        () => {
          const pr = (window as unknown as EsjWindow).__esj?.probe();
          return !!pr && (pr.outcome !== null || pr.crashed);
        },
        null,
        { timeout: 30_000 },
      )
      .catch(() => null);
    const landed = await probe(page);
    // After landing there is no restart control to touch — only the R key.
    const restartButtons = await page.evaluate(() =>
      [...document.querySelectorAll('.hud-layer button')]
        .map((b) => (b.textContent ?? '').trim())
        .filter((t) => /jump again|next attempt|restart|again/i.test(t)),
    );
    const layoutAfter = await tapReachability(page);
    dump('pixel7.touch-jump.result', {
      outcome: landed?.outcome,
      crashed: landed?.crashed,
      distanceM: landed?.distanceM,
      phase: landed?.phase,
      hudButtonsOfferingRestart: restartButtons,
      reachableFresh: reach.reachable,
      blockedAfterLanding: (layoutAfter as { blocked: unknown[] }).blocked,
    });
    dump('pixel7.reachability.after-jump', layoutAfter);
    expect(
      restartButtons.length,
      'audited defect: after landing a touch-only player is stranded (R only)',
    ).toBe(0);
    test.info().annotations.push({
      type: 'known-limitation',
      description: 'touch cannot charge/press takeoff, telemark, or restart (keyboard-only)',
    });
  });

  test('audit: touch swipe during flight (drag mode) is stolen by the browser', async ({
    page,
  }) => {
    await page.goto('/');
    expect(await waitBoot(page)).toBeTruthy();
    await page.evaluate(() => {
      const w = (window as unknown as EsjWindow).__esj;
      w?.setQuality('low'); // software-rendered phone emulation: stable pacing
      w?.setFlightControl('drag');
    });
    await page.waitForFunction(
      () => (window as unknown as EsjWindow).__esj?.probe().phase === 'inrun',
      null,
      { timeout: 30_000 },
    );
    // Reaching flight still needs the keyboard — drag mode cannot be entered
    // or exited by touch alone either (the native <select> picker cannot be
    // operated in headless emulation; on real devices it would open an OS
    // sheet, which this audit cannot verify).
    await page.keyboard.down('Space');
    let pressQueued = false;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const p = await probe(page);
      if (!p) break;
      if (p.phase === 'inrun' && !pressQueued) {
        const ticksToIdeal = ((p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs) * 240;
        if (ticksToIdeal < 240) {
          await page.evaluate(
            (x) => (window as unknown as EsjWindow).__esj?.queueTakeoffAt(x),
            p.tableEdgeS - p.idealLeadM,
          );
          pressQueued = true;
        }
      } else if (p.phase === 'flight') {
        await page.keyboard.up('Space');
        break;
      }
      await page.waitForTimeout(20);
    }
    await page.waitForFunction(
      () => (window as unknown as EsjWindow).__esj?.probe().phase === 'flight',
      null,
      { timeout: 30_000 },
    );
    await installPointerRecorder(page);
    const before = await probe(page);
    await touchSwipe(page, 206, 500, 206, 850, 600);
    const after = await probe(page);
    const stolen = await pointerCounts(page);
    // Counterfactual for the record: does `touch-action: none` restore the
    // stream? (In-page style override ONLY — no repo change: a touch scheme
    // is a separate decision, this audit only proves what is blocking it.)
    await page.evaluate(() => {
      (window as unknown as { __ptr: unknown[] }).__ptr = [];
      document.body.style.touchAction = 'none';
    });
    await touchSwipe(page, 206, 500, 206, 850, 600);
    const afterFix = await pointerCounts(page);
    dump('pixel7.drag-swipe', {
      alphaBefore: +(before?.alphaDeg ?? 0).toFixed(2),
      alphaAfter: +(after?.alphaDeg ?? 0).toFixed(2),
      phaseAfter: after?.phase,
      pointerEvents: stolen,
      pointerEventsWithTouchActionNone: afterFix,
    });
    expect(
      stolen['touch:pointercancel'] ?? 0,
      'the browser steals the drag',
    ).toBeGreaterThanOrEqual(1);
    expect(
      stolen['touch:pointermove'] ?? 0,
      'the pointer stream is cut before the velocity estimator can work',
    ).toBeLessThanOrEqual(3);
    expect(
      afterFix['touch:pointermove'] ?? 0,
      'touch-action:none keeps the pointer stream alive',
    ).toBeGreaterThanOrEqual(5);
    expect(afterFix['touch:pointercancel'] ?? 0, 'no cancel with touch-action:none').toBe(0);
    test.info().annotations.push({
      type: 'known-limitation',
      description:
        'a touch drag raises pointercancel (touch-action:auto, no capture) — the pointer ' +
        'flight modes receive no usable touch stream',
    });
  });
});

test.describe('iPad Pro 11 (tablet, touch)', () => {
  test.use({ ...IPAD_11 });

  test('audit: boot + layout at tablet size', async ({ page }) => {
    await page.goto('/');
    const booted = await waitBoot(page);
    dump('ipad.booted', booted);
    expect(booted).toBeTruthy();
    dump('ipad.reachability.fresh', await tapReachability(page));
    await openAllDetails(page);
    const openFacts = (await tapReachability(page)) as {
      total: number;
      reachable: number;
      blocked: unknown[];
      offscreen: unknown[];
    };
    dump('ipad.reachability.details-open', openFacts);
    expect(openFacts.reachable, 'tablet portrait: every HUD control stays finger-reachable').toBe(
      openFacts.total,
    );
    await page.screenshot({ path: '/tmp/esj/m5-shots/55-mobile-ipad-portrait.png' });
  });
});
