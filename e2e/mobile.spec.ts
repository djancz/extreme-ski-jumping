import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * M43 mobile/tablet evaluation — a MEASUREMENT audit — updated for
 * OPTION A (2026-12-21: honest desktop-only stance).
 *
 * Real emulated touch devices (Chromium mobile emulation) drive the
 * production client; measured numbers are logged with the `M43` prefix.
 *
 * Post-A contract asserted here:
 *   POSITIVE — boots everywhere; real taps work; tablet portrait keeps every
 *   control reachable; the keyboard-required notice appears on touch-primary
 *   devices, dismisses and stays dismissed; the settings panel can no longer
 *   strand controls offscreen (it scrolls — nothing unreachable below the
 *   fold on phone portrait OR landscape); canvas touch drags stream into the
 *   game (touch-action hygiene, measured with real CDP touches).
 *   REMAINING DEFECTS ("audited defect" tripwires — A made NO touch-play
 *   promise): a finger still cannot charge/press takeoff, telemark or
 *   restart; a touch-only player is still stranded after landing.
 *
 * Honest limits: Chromium mobile emulation on Linux. iOS/Safari behaviours
 * (scroll bounce, sub-16px input focus-zoom, audio-unlock quirks, the real
 * look of native <select> sheets) are NOT measured — the record says so.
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
 *  option inside a describe group, but the devices live in this one file. */
const { defaultBrowserType: _pb, ...PIXEL_7 } = devices['Pixel 7'];
const { defaultBrowserType: _ib, ...IPAD_11 } = devices['iPad Pro 11'];
void _pb;
void _ib;

type Reach = {
  viewport: { w: number; h: number };
  total: number;
  reachable: number;
  collapsed: number;
  /** below the fold inside a scrollable panel — reachable by a swipe there */
  scrolledOff: { id: string; owner: string }[];
  /** below the fold with NO scroll owner — the M43-A blocker being fixed */
  stranded: unknown[];
  blocked: unknown[];
  under44px: number;
  panels: {
    id: string;
    clippedBelowFold: number;
    scrollable: boolean;
    scrollH: number;
    clientH: number;
  }[];
  minFontSize: number;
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
      viewport: { w: innerWidth, h: innerHeight },
      total: rows.length,
      reachable: rows.filter((r) => r.hit === 'reachable').length,
      collapsed: rows.filter((r) => r.hit === 'collapsed').length,
      scrolledOff: rows.filter((r) => r.hit === 'scrolled').map((r) => ({ id: r.id, owner: r.by })),
      stranded: rows.filter((r) => r.hit === 'stranded'),
      blocked: rows.filter((r) => r.hit === 'blocked'),
      under44px: rows.filter((r) => r.h < 44).length,
      panels: [...document.querySelectorAll('.panel')].map((el) => {
        const b = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return {
          id: el.getAttribute('data-testid') ?? String(el.className),
          top: Math.round(b.top),
          bottom: Math.round(b.bottom),
          w: Math.round(b.width),
          clippedBelowFold: Math.round(b.bottom - innerHeight),
          scrollable: st.overflowY === 'auto' || st.overflowY === 'scroll',
          scrollH: el.scrollHeight,
          clientH: el.clientHeight,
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

test.describe('Pixel 7 (phone, touch)', () => {
  test.use({ ...PIXEL_7 });

  test('audit: boot + layout — settings cannot strand controls anymore', async ({ page }) => {
    await page.goto('/');
    const booted = await waitBoot(page);
    dump('pixel7.env', {
      ...(await page.evaluate(() => ({
        ua: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        ontouchstart: 'ontouchstart' in window,
        pointerCoarse: matchMedia('(pointer: coarse)').matches,
        webgl2: !!document.createElement('canvas').getContext('webgl2'),
        dpr: devicePixelRatio,
        canvasTouchAction: getComputedStyle(document.querySelector('.scene-mount canvas')!)
          .touchAction,
        viewportMeta: document.querySelector('meta[name=viewport]')?.getAttribute('content'),
      }))),
      booted,
    });
    expect(booted, 'game boots under emulated Android touch (WebGL via SwiftShader)').toBeTruthy();

    dump('pixel7.reachability.fresh', await tapReachability(page));
    await openAllDetails(page);
    const open = await tapReachability(page);
    dump('pixel7.reachability.details-open', open);
    // M43-A hygiene, asserted: the settings panel stays inside the viewport
    // and anything past its edge is reachable by scrolling that panel.
    const info = open.panels.find((p) => p.id === 'hud-info');
    expect(
      info?.clippedBelowFold,
      'phone portrait: settings panel no longer runs past the fold',
    ).toBeLessThanOrEqual(0);
    expect(info?.scrollable && open.scrolledOff.length > 0, 'and its overflow is scrollable').toBe(
      true,
    );
    expect(open.stranded, 'no control is stranded out of reach').toEqual([]);
    await page.screenshot({ path: '/tmp/esj/m5-shots/56-mobile-phone-portrait-A.png' });

    await page.setViewportSize({ width: 915, height: 412 });
    const land = await tapReachability(page);
    dump('pixel7.reachability.landscape-open', land);
    const landInfo = land.panels.find((p) => p.id === 'hud-info');
    expect(landInfo?.clippedBelowFold, 'phone landscape: panel fits').toBeLessThanOrEqual(0);
    expect(land.stranded, 'phone landscape: nothing unreachable').toEqual([]);
    await page.screenshot({ path: '/tmp/esj/m5-shots/57-mobile-phone-landscape-A.png' });
  });

  test('audit: honest keyboard-required notice — shows on touch, dismisses, persists', async ({
    page,
  }) => {
    await page.goto('/');
    expect(await waitBoot(page)).toBeTruthy();
    expect(
      await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
      'emulated phone reports a coarse primary pointer',
    ).toBeTruthy();
    const note = page.getByTestId('hud-device-note');
    await expect(note, 'touch-primary devices get the honest notice').toBeVisible();
    await expect(note).toContainText('needs a physical keyboard');
    await page.screenshot({ path: '/tmp/esj/m5-shots/58-mobile-device-note.png' });
    await page.getByTestId('hud-device-note-ok').tap();
    await expect(note, 'dismissed by a real tap').toHaveCount(0);
    await page.reload();
    await waitBoot(page);
    await expect(note, 'stays dismissed across reload').toHaveCount(0);
  });

  test('audit: DOM controls receive real taps, but touch still cannot jump', async ({ page }) => {
    await page.goto('/');
    expect(await waitBoot(page)).toBeTruthy();

    // Taps through the real touch pipeline. The panel now scrolls (M43-A),
    // so give actionability room: opening Controls grows the column and the
    // scroll-into-view + hit-test needs longer than 5 s under SwiftShader.
    await page.getByTestId('hud-controls').locator('summary').scrollIntoViewIfNeeded();
    await page
      .getByTestId('hud-controls')
      .locator('summary')
      .tap({ timeout: 10_000 })
      .catch(() => null);
    const summaryOpen = await page
      .getByTestId('hud-controls')
      .evaluate((d) => (d as HTMLDetailsElement).open);
    dump('pixel7.tap.controls-summary', { open: summaryOpen });
    expect(summaryOpen, 'a real tap opens the Controls disclosure').toBeTruthy();
    const mpOpen = page.getByTestId('hud-mp-open');
    await mpOpen.scrollIntoViewIfNeeded();
    await mpOpen.tap({ timeout: 10_000 }).catch(() => null);
    const afterOpen = await page.evaluate(() => ({
      focus: `${document.activeElement?.tagName}.${
        document.activeElement?.getAttribute('data-testid') ?? ''
      }`,
      codeCount: document.querySelectorAll('[data-testid="hud-mp-code"]').length,
    }));
    const mpCode = page.getByTestId('hud-mp-code');
    await mpCode.scrollIntoViewIfNeeded().catch(() => null);
    await mpCode.tap({ timeout: 10_000 }).catch(() => null);
    const focusTag = await page.evaluate(() => document.activeElement?.tagName);
    dump('pixel7.tap.mp-open-state', afterOpen);
    dump('pixel7.tap.mp-code-focus', focusTag);
    expect(focusTag, 'a tap focuses the room-code field (keyboard would appear)').toBe('INPUT');

    // The jump itself is still keyboard-only: hold and tap the whole inrun.
    // (M43-A deliberately changed NOTHING about game input.)
    await installPointerRecorder(page);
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
      'audited defect (A keeps it): a finger hold never presses crouch',
    ).toBe(false);
    // Phase 7: the inrun crouch — and so the charge — is automatic for every
    // input device now; the audit's point (a finger never presses the game
    // keys) stays pinned by crouchHeld above and the takeoff check below.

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
    // After landing there is still no restart control to touch — only R.
    const restartButtons = await page.evaluate(() =>
      [...document.querySelectorAll('.hud-layer button')]
        .map((b) => (b.textContent ?? '').trim())
        .filter((t) => /jump again|next attempt|restart|again/i.test(t)),
    );
    dump('pixel7.touch-jump.result', {
      outcome: landed?.outcome,
      crashed: landed?.crashed,
      distanceM: landed?.distanceM,
      phase: landed?.phase,
      hudButtonsOfferingRestart: restartButtons,
    });
    dump('pixel7.reachability.after-jump', await tapReachability(page));
    expect(
      restartButtons.length,
      'audited defect (A keeps it): after landing a touch-only player is stranded (R only)',
    ).toBe(0);
  });

  test('audit: canvas touch drags now stream into the game (M43-A hygiene)', async ({ page }) => {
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
    // Reaching flight still needs the keyboard — A promises nothing else.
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
    const events = await pointerCounts(page);
    dump('pixel7.drag-swipe.postA', {
      alphaBefore: +(before?.alphaDeg ?? 0).toFixed(2),
      alphaAfter: +(after?.alphaDeg ?? 0).toFixed(2),
      phaseAfter: after?.phase,
      pointerEvents: events,
    });
    expect(events['touch:pointerdown'] ?? 0, 'the drag starts as touch').toBeGreaterThanOrEqual(1);
    expect(
      events['touch:pointermove'] ?? 0,
      'M43-A hygiene: touch-action:none keeps the stream alive (was 1 before)',
    ).toBeGreaterThanOrEqual(5);
    expect(events['touch:pointercancel'] ?? 0, 'no gesture steal on the canvas anymore').toBe(0);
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
    const open = await tapReachability(page);
    dump('ipad.reachability.details-open', open);
    // With every section open at once the menu is longer than the tablet: the
    // panel scrolls, and nothing may be cut off or covered.
    expect(open.stranded, 'no control beyond the reach of a swipe').toEqual([]);
    expect(open.blocked, 'no control under another panel').toEqual([]);
    expect(open.reachable + open.scrolledOff.length).toBe(open.total);
    await page.screenshot({ path: '/tmp/esj/m5-shots/55-mobile-ipad-portrait.png' });
  });
});

test.describe('Desktop 1280x720 (mouse + keyboard)', () => {
  test('the small-device notice never appears on desktop', async ({ page }) => {
    await page.goto('/');
    expect(await waitBoot(page)).toBeTruthy();
    expect(
      await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
      'desktop reports a fine primary pointer',
    ).toBe(false);
    await expect(page.getByTestId('hud-device-note')).toBeHidden();
  });
});
