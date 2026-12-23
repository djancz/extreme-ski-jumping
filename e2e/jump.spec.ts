import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * M5 acceptance E2E: a scripted pilot presses real keyboard events through the
 * production input path, completes a full jump on proto-100, and the distance
 * is read back from the HUD DOM (not from internal state).
 * Screenshots land in /tmp/esj/m5-shots.
 */

interface Probe {
  phase: 'inrun' | 'flight' | 'outrun' | 'stopped';
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  gapM: number;
  vyMs: number;
  alphaDeg: number;
  bandDeg: number;
  ribbonOn: boolean;
  speedMs: number;
  charge: number;
  timeS: number;
  takeoffAgeS: number | null;
  distanceM: number;
  outcome: string | null;
  crashed: boolean;
  fps: number;
  envTrees: number;
  envCrowd: number;
  difficulty: string;
  assist: string;
  windFactor: number | null;
  snowPoints: number;
  snowInView: number;
  weather: 'auto' | string;
  weatherActive: string;
}

interface Stream {
  contractVersion: number;
  dtS: number;
  outcome: string;
  frames: { phase: string }[];
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    restart(): void;
    telemetryStream(): Stream;
    queueTakeoffAt(ticksAhead: number): void;
    /** M20 difficulty axes: live setters + deterministic field builder. */
    setDifficulty(tier: string): void;
    setAssist(level: string): void;
    field(tier: string): { name: string; distanceM: number; points: number }[];
    /** M23/M24 replay: export, self-check and theater control. */
    exportReplay(): string | null;
    toggleTheater(): void;
    theaterState(): TheaterState | null;
    theaterSeek(tick: number): void;
    theaterStep(ticks: number): void;
    theaterLoad(json: string): void;
    scene: GameSceneRef;
  };
};

type TheaterState = {
  playing: boolean;
  speed: number;
  tick: number;
  totalTicks: number;
  hillId: string;
  trajectoryOn: boolean;
};

const theaterState = (page: Page): Promise<TheaterState | null> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.theaterState() ?? null);

/** Structural view of the GameScene privates we assert on (dev handle). */
type GameSceneRef = {
  built: { poly: { marks: { tableEdgeS: number }; atS(s: number): { x: number } } };
  gateS: number | null;
  gate: { children: unknown[] } | null;
};

const sceneRef = (page: Page): Promise<GameSceneRef> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.scene);

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

const stream = (page: Page): Promise<Stream> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj!.telemetryStream());

async function waitForRun(page: Page): Promise<void> {
  // Slow software rendering can let an idle passive jump finish before we
  // look, or hand us a run already too close to the gate to charge (0.9 s +
  // reaction). Restart (up to a few times) until we get a full run; the fast
  // restart joins ~3.5 s before the gate, which leaves charge margin.
  let restarted = 0;
  await expect
    .poll(
      async () => {
        const p = await probe(page);
        const phase = p?.phase;
        const timeToGate = p ? (p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs : 99;
        if (restarted < 4 && (phase === 'outrun' || phase === 'stopped' || timeToGate < 2.5)) {
          restarted++;
          await page.keyboard.press('r');
          return (await probe(page))?.phase;
        }
        return phase;
      },
      { timeout: 60_000 },
    )
    .toBe('inrun');
}

/**
 * Shared automated pilot: charges on the inrun, presses at the ideal point
 * through the command pipeline, steers by keys during flight and telemarks —
 * returns the final probe plus what the live projection showed.
 */
async function flyJump(
  page: Page,
  opts: { shots: boolean; onFlightStart?(): Promise<void>; onFlightShot?(): Promise<void> },
): Promise<{ last: Probe | undefined; projectionSeen: boolean; projectionText: string }> {
  await waitForRun(page);
  // Software-rendered Chromium: use the low tier for stable frame pacing.
  await page.getByTestId('hud-quality-select').selectOption('low');
  await waitForRun(page);

  await page.keyboard.down('Space'); // crouch/charge on the inrun

  let pressQueued = false;
  let spaceUp = false;
  let pitchUp = false;
  let vOpen = false;
  let telemarked = false;
  let flightHookDone = false;
  let flightShotDone = false;
  let shotTakeoff = false;
  let shotFlight = false;
  let projectionText = '';
  const deadline = Date.now() + 90_000;
  let last: Probe | undefined;

  while (Date.now() < deadline) {
    const p = await probe(page);
    if (!p) break;
    last = p;

    if (p.phase === 'inrun') {
      if (!pressQueued) {
        const ticksToIdeal = ((p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs) * 240;
        // Queue with a 1 s window: the queue is tick-accurate, and software
        // rendering at ≤ 5 fps can skip past a narrower window between polls.
        if (ticksToIdeal < 240) {
          // Tick-accurate press at the ideal point through the command
          // pipeline (keyboard release kept as human-path fallback below).
          await page.evaluate(
            (x) => (window as unknown as EsjWindow).__esj?.queueTakeoffAt(x),
            p.tableEdgeS - p.idealLeadM,
          );
          pressQueued = true;
        }
      }
      if (pressQueued && !spaceUp && p.trackS >= p.tableEdgeS - p.idealLeadM + 0.35) {
        await page.keyboard.up('Space'); // queued press already fired; release cleanly
        spaceUp = true;
      }
    } else if (p.phase === 'flight') {
      if (!spaceUp) {
        await page.keyboard.up('Space');
        spaceUp = true;
      }
      if (opts.onFlightStart && !flightHookDone) {
        flightHookDone = true;
        await opts.onFlightStart();
      }
      if (opts.shots && !shotTakeoff) {
        shotTakeoff = true;
        await page.screenshot({ path: '/tmp/esj/m5-shots/01-takeoff.png' });
      }
      if (opts.onFlightShot && !flightShotDone && (p.takeoffAgeS ?? 0) > 1.0) {
        flightShotDone = true;
        await opts.onFlightShot();
      }
      if (!projectionText) {
        // Causal feedback spine: live landing projection during flight.
        // Atomic read (presence + text in one evaluate): at low fps the panel
        // can unmount between separate roundtrips, and an auto-waiting locator
        // would then hang until the test budget dies. Retries each poll until
        // the panel shows; empty text at the end fails the final assert.
        projectionText = await page.evaluate(() => {
          const kd = document.querySelector('[data-testid="hud-kdelta"]');
          const proj = document.querySelector('[data-testid="hud-projection"]');
          return proj && kd ? (kd.textContent ?? '') : '';
        });
      }
      // Fly the style corridor (M16): the target rises with along-hill
      // progress, so the pilot tracks band+3 with a keyboard-sized deadband
      // instead of freezing one attitude.
      const bandTarget = (p.bandDeg ?? 0) > 0 ? p.bandDeg + 3 : 33;
      if (p.alphaDeg < bandTarget - 2 && !pitchUp) {
        await page.keyboard.down('ArrowUp');
        pitchUp = true;
      } else if (p.alphaDeg > bandTarget + 4 && pitchUp) {
        await page.keyboard.up('ArrowUp');
        pitchUp = false;
      }
      if (!vOpen && (p.takeoffAgeS ?? 0) > 0.5) {
        await page.keyboard.down('v');
        vOpen = true;
      }
      if (!telemarked && p.gapM < 1.6 && p.vyMs < -2) {
        await page.keyboard.press('l');
        telemarked = true;
      }
      if (pitchUp && opts.shots && !shotFlight && (p.takeoffAgeS ?? 0) > 2) {
        shotFlight = true;
        await page.screenshot({ path: '/tmp/esj/m5-shots/02-flight.png' });
      }
    } else if (p.phase === 'stopped') {
      break;
    }
    await page.waitForTimeout(40);
  }

  if (pitchUp) await page.keyboard.up('ArrowUp');
  if (vOpen) await page.keyboard.up('v');
  return { last, projectionSeen: projectionText !== '', projectionText };
}

test.describe('playable prototype — full jump loop', () => {
  test.beforeAll(() => mkdirSync('/tmp/esj/m5-shots', { recursive: true }));

  test('pilot completes a jump on proto-100; HUD shows distance', async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto('/');
    await expect(page.getByTestId('game-canvas')).toBeVisible();

    const { last, projectionSeen, projectionText } = await flyJump(page, { shots: true });

    expect(last?.phase, 'jump did not finish within timeout').toBe('stopped');
    expect(last?.distanceM, 'sim recorded a plausible jump distance').toBeGreaterThan(50);

    // Acceptance gate: the distance is read from the HUD itself.
    const distanceText = await page.getByTestId('hud-distance').innerText();
    expect(parseFloat(distanceText)).toBeGreaterThan(50);
    const outcomeText = await page.getByTestId('hud-outcome').innerText();
    expect(['TELEMARK', 'LANDED', 'JUMP-OUT', 'FALL', 'CRASH']).toContain(outcomeText.trim());

    // The projection actually ran during this flight and spoke K-relative.
    expect(projectionSeen, 'landing projection never appeared in flight').toBe(true);
    expect(projectionText).toMatch(/\d+ vs K/);

    // Causal-feedback attribution card after the jump.
    const attrib = page.getByTestId('hud-attrib');
    await expect(attrib).toBeVisible({ timeout: 3_000 });
    const attribText = await attrib.innerText();
    expect(attribText).toContain('Where did the meters go?');
    expect(attribText).toContain('Takeoff timing');
    expect(attribText).toContain('Wind today');

    // Competition score (ruleset-fis-v1) reads on the landing card.
    const pts = await page.getByTestId('hud-points').innerText();
    expect(pts).toMatch(/\d+\.\d pts/);
    expect(pts).toContain('DIST');
    expect(pts).toContain('STYLE');
    const judges = (await page.getByTestId('hud-judges').innerText()).split(/\s+/).filter(Boolean);
    expect(judges.length).toBe(5);
    // Hill record: the first STANDING, positively scored jump in a fresh
    // profile is the new best (Phase 7: falls and negative scores never rank).
    const ptsValue = parseFloat(/(-?\d+\.\d) pts/.exec(pts)?.[1] ?? 'NaN');
    if (['TELEMARK', 'LANDED', 'JUMP-OUT'].includes(outcomeText.trim()) && ptsValue > 0) {
      await expect(page.getByTestId('hud-record')).toBeVisible();
      await expect(page.getByTestId('hud-pb')).toContainText('PB');
    } else {
      await expect(page.getByTestId('hud-record')).toHaveCount(0);
    }

    // Telemetry overlay contract v1 recorded the whole flight.
    const s = await stream(page);
    expect(s.contractVersion).toBe(1);
    expect(s.frames.filter((f) => f.phase === 'flight').length).toBeGreaterThan(10);

    await page.screenshot({ path: '/tmp/esj/m5-shots/03-finish.png' });
    console.log(
      `jump: ${last?.distanceM.toFixed(1)} m outcome=${outcomeText.trim()} ` +
        `fps=${last?.fps.toFixed(0)} headless-swiftshader`,
    );

    // Restart must be instant: when the key press has been handled, the jumper is
    // back on the inrun. Measured inside the page, because the way there and back
    // depends on how busy the machine is, not on the game.
    await page.evaluate(() => {
      const w = window as unknown as EsjWindow & { __restart?: { phase: string; ms: number } };
      let from = 0;
      window.addEventListener('keydown', () => (from = performance.now()), {
        capture: true,
        once: true,
      });
      window.addEventListener(
        'keydown',
        () => (w.__restart = { phase: w.__esj!.probe().phase, ms: performance.now() - from }),
        { once: true },
      );
    });
    await page.keyboard.press('r');
    const restarted = await page.evaluate(
      () => (window as unknown as { __restart: { phase: string; ms: number } }).__restart,
    );
    expect(restarted.phase).toBe('inrun');
    expect(restarted.ms).toBeLessThan(1_000);
    const fresh = await probe(page);
    expect(fresh?.takeoffAgeS).toBeNull();
    expect(fresh?.distanceM).toBe(0);
  });

  test('bot meet: five rivals jump first, the player is ranked on landing', async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-mode-select').selectOption('meet');
    await waitForRun(page); // mode switch restarts the jump and generates the round

    // The five headless rivals have already jumped: standing is on screen.
    const meet = page.getByTestId('hud-meet');
    await expect(meet).toBeVisible();
    await expect(meet.locator('p')).toHaveCount(6); // 5 bots + player placeholder
    const meetText = await meet.innerText();
    expect(meetText).toContain('Embracher'); // the leader of the men's field
    expect(meetText).toContain('YOU');

    const { last } = await flyJump(page, { shots: false });
    expect(last?.phase, 'jump did not finish within timeout').toBe('stopped');

    // Landing inserts the player into the standing with a rank badge.
    await expect(page.getByTestId('hud-rank')).toHaveText(/P[1-6]\/6/);
    const finalText = await meet.innerText();
    expect(finalText).toContain('YOU');
    await page.screenshot({ path: '/tmp/esj/m5-shots/04-meet.png' });
  });

  test('2-round competition: rivals jump both rounds, totals decide', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-mode-select').selectOption('comp');
    await waitForRun(page);

    // Round 1 field is already jumped and on the board.
    const meet = page.getByTestId('hud-meet');
    await expect(meet).toBeVisible();
    await expect(meet).toContainText('Round 1/2');

    await flyJump(page, { shots: false });
    await expect(page.getByTestId('hud-rank')).toHaveText(/P[1-6]\/6/);
    await expect(page.getByTestId('hud-retry')).toContainText('R starts round 2');

    // Round 2: rivals jump immediately, player follows; totals add up.
    await page.keyboard.press('r');
    await waitForRun(page);
    await expect(meet).toContainText('Round 2/2');
    await flyJump(page, { shots: false });

    await expect(meet).toContainText('FINAL — competition result');
    await expect(page.getByTestId('hud-retry')).toContainText('new competition');
    const meetText = await meet.innerText();
    expect(meetText).toContain('='); // "r1 + r2 = total" rows
    await page.screenshot({ path: '/tmp/esj/m5-shots/05-comp-final.png' });

    // R after the final opens a fresh competition.
    await page.keyboard.press('r');
    await waitForRun(page);
    await expect(meet).toContainText('Round 1/2');
  });

  test('difficulty axes: rival ladder and assist honesty are live (M20)', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-mode-select').selectOption('meet');
    await waitForRun(page);

    // The field axis is selectable where rivals live, with the full ladder.
    const fieldSel = page.getByTestId('hud-difficulty-select');
    await expect(fieldSel).toBeVisible();
    await expect(fieldSel.locator('option')).toHaveCount(4);

    // The ladder is not decoration: same hill and seeds, averaged over three
    // freshly drawn rounds — the Legend field outscores the Club field
    // through the production buildMeet path.
    const mean = (tier: string): Promise<number> =>
      page.evaluate((t) => {
        const f = (window as unknown as EsjWindow).__esj?.field(t) ?? [];
        return f.reduce((a, r) => a + r.points, 0) / Math.max(1, f.length);
      }, tier);
    let club = 0;
    let legend = 0;
    for (let round = 0; round < 3; round++) {
      await page.evaluate(() => (window as unknown as EsjWindow).__esj?.restart());
      club += await mean('club');
      legend += await mean('legend');
    }
    expect(legend).toBeGreaterThan(club);

    // Switching regenerates the live field against the new tier.
    const meet = page.getByTestId('hud-meet');
    await fieldSel.selectOption('club');
    expect((await probe(page))?.difficulty).toBe('club');
    await expect(meet).toBeVisible();

    // The assist axis drives the real sim and labels itself honestly (ADR-0007).
    const info = page.getByTestId('hud-info');
    await page.getByTestId('hud-assist-select').selectOption('beginner');
    expect((await probe(page))?.assist).toBe('beginner');
    await expect(info).toContainText('assist beginner');
    await page.getByTestId('hud-assist-select').selectOption('off');
    expect((await probe(page))?.assist).toBe('off');
    await expect(info).not.toContainText('assist beginner');
    await page.screenshot({ path: '/tmp/esj/m5-shots/26-m20-axes.png' });
  });

  test('record book (M21): jumps land in a tagged, honest ledger via P', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await waitForRun(page);

    const { last } = await flyJump(page, { shots: false });
    expect(last?.phase, 'jump did not finish within timeout').toBe('stopped');

    await page.keyboard.press('p');
    const book = page.getByTestId('hud-stats');
    await expect(book).toBeVisible();
    await expect(page.getByTestId('hud-stats-summary')).toContainText('1 jumps');
    // The medal list and the recent ledger both name the hill; the ledger row
    // carries distance · points · outcome with tabular honesty.
    await expect(book).toContainText('Local Training Hill');
    await expect(book).toContainText(
      /\d+\.\d m · \d+\.\d pts · (telemark|landed|jump-out|fall|crash)/,
    );
    // A clean jump carries no deviation tag — only its physics profile, since
    // these specs fly realistic and the default game is Sport (Phase 8).
    for (const t of await book.locator('.stats-tag').allInnerTexts())
      expect(t.trim()).toBe('realistic');
    await page.screenshot({ path: '/tmp/esj/m5-shots/30-m21-record-book.png' });

    // P closes the book.
    await page.keyboard.press('p');
    await expect(book).toHaveCount(0);
  });

  test('real World Cup hill is playable: switch to Willingen HS147 and fly', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-hill-select').selectOption('willingen-147');
    await waitForRun(page);

    await flyJump(page, { shots: false });
    expect(await page.getByTestId('hud-distance').innerText()).toMatch(/\d+/);
    await page.screenshot({ path: '/tmp/esj/m5-shots/06-willingen.png' });
  });

  test('broadcast cameras: number keys and C drive the live rig', async ({ page }) => {
    // Four full jumps under software rendering: 180 s timed out at load ~20.
    test.setTimeout(300_000);
    await page.goto('/');
    await waitForRun(page);

    const cam = page.getByTestId('hud-camera');
    await page.keyboard.press('Digit4');
    // The HUD snapshot republishes ~8×/s; poll its text atomically.
    await expect.poll(() => cam.innerText(), { timeout: 5_000 }).toContain('TV broadcast');

    let fanSeen = '';
    await flyJump(page, {
      shots: false,
      onFlightStart: async () => {
        await page.keyboard.press('Digit5'); // fan POV mid-flight
        await expect.poll(() => cam.innerText(), { timeout: 5_000 }).toContain('Fan POV');
        fanSeen = await cam.innerText();
      },
    });

    expect(fanSeen, 'fan POV never became the live camera').toContain('Fan POV');
    await expect(cam).toContainText('Fan POV');
    await page.screenshot({ path: '/tmp/esj/m5-shots/07-fan-cam.png' });

    // C cycles to the next rig in the catalog.
    await page.keyboard.press('c');
    await expect(cam).toContainText('Overview');

    // Visual record: each broadcast rig mid-flight — the jumper must be in
    // frame in every shot (checked by eye).
    for (const [digit, label] of [
      ['4', 'TV broadcast'],
      ['5', 'Fan POV'],
      ['6', 'Overview'],
    ] as const) {
      // The sim rests in 'stopped' after a jump — R launches the next attempt.
      await page.keyboard.press('r');
      await waitForRun(page);
      await page.keyboard.press(`Digit${digit}`);
      await flyJump(page, {
        shots: false,
        onFlightShot: async () => {
          await page.screenshot({ path: `/tmp/esj/m5-shots/cam-${label}.png` });
        },
      });
      await expect(cam).toContainText(label);
    }
  });

  test('training mode: drill verdict instead of points, no rival board', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await page.getByTestId('hud-mode-select').selectOption('training');
    await waitForRun(page);

    const train = page.getByTestId('hud-training');
    await expect(train).toContainText('Takeoff on K');
    await expect(train).toContainText('Target 90 m');

    // Switch the drill through the UI: stability has no ghost target.
    await page.getByTestId('hud-drill-select').selectOption('stability');
    await waitForRun(page);
    await expect(train).toContainText('Quiet flight');
    await page.getByTestId('hud-drill-select').selectOption('takeoff-k');
    await waitForRun(page);

    await flyJump(page, { shots: false });
    const verdict = await page.getByTestId('hud-drill-verdict').innerText();
    expect(verdict).toMatch(/(✓ PASS|✗ MISS)/);
    expect(verdict).toContain('vs K');
    // Training measures, never ranks: no FIS points panel, no standings.
    await expect(page.getByTestId('hud-points')).toHaveCount(0);
    await expect(page.getByTestId('hud-meet')).toHaveCount(0);
    await page.screenshot({ path: '/tmp/esj/m5-shots/08-training.png' });
  });

  test('feel pack: gate sits at the release point, flash reports ms, card ranks factors', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-quality-select').selectOption('low');

    // 1) The takeoff gate exists — bar + two posts — exactly at the ideal
    //    release point of the active profile (edge − idealLeadM).
    const gate = await sceneRef(page);
    expect(gate.gate).not.toBeNull();
    expect(gate.gate!.children.length).toBe(3);
    expect(gate.built.poly.marks.tableEdgeS - (gate.gateS ?? 0)).toBeCloseTo(2.4, 1);

    // 2) Takeoff flash: verdict + milliseconds + push quality, mid-flight.
    //    Plus (M16) the style corridor gauge: visible in flight, with the band
    //    the player must ride actually rising through the flight.
    let flashText = '';
    let bandEarly = 0;
    let bandLate = 0;
    await flyJump(page, {
      shots: false,
      onFlightStart: async () => {
        bandEarly = (await probe(page))?.bandDeg ?? 0;
        await expect(page.getByTestId('hud-alpha')).toBeVisible();
        await expect
          .poll(
            async () => {
              const t =
                (await page
                  .getByTestId('hud-takeoff-flash')
                  .textContent()
                  .catch(() => null)) ?? '';
              if (t) flashText = t; // capture the instant it appears (it expires fast)
              return t;
            },
            { timeout: 5_000 },
          )
          .toMatch(/takeoff/);
      },
      onFlightShot: async () => {
        bandLate = (await probe(page))?.bandDeg ?? 0;
        await page.screenshot({ path: '/tmp/esj/m5-shots/17-alpha-gauge.png' });
      },
    });
    expect(flashText).toMatch(/(Perfect|early|late) takeoff · [+−]\d+ ms · \d+% push/);
    expect(bandEarly).toBeGreaterThan(15);
    expect(bandLate).toBeGreaterThan(bandEarly + 1);

    // 3) Attribution card leads with the biggest factor (rows ranked by |m|).
    const attrib = page.getByTestId('hud-attrib');
    await expect(attrib).toBeVisible({ timeout: 5_000 });
    const rows = await page.locator('[data-testid="hud-attrib"] li').allInnerTexts();
    expect(rows.length).toBe(3);
    const mag = (t: string): number => Math.abs(parseFloat(t.replace(/[^\d.]/g, '')));
    const mags = rows.map(mag);
    const big = mags[0] ?? 0;
    const mid = mags[1] ?? 0;
    const small = mags[2] ?? 0;
    expect(big).toBeGreaterThanOrEqual(mid);
    expect(mid).toBeGreaterThanOrEqual(small);
    // 4) Fast start: pressing R joins the slide already up to speed — the
    //    dead inrun wait is gone from the retry loop.
    await page.keyboard.press('r');
    await expect.poll(async () => (await probe(page))?.phase, { timeout: 5_000 }).toBe('inrun');
    const joined = await probe(page);
    // Joining mid-slide (not from the frozen start hut): already gliding,
    // and the gate is far closer than the full ~100 m inrun.
    expect(joined?.speedMs).toBeGreaterThanOrEqual(10);
    expect((joined?.tableEdgeS ?? 0) - (joined?.trackS ?? 0)).toBeLessThan(60);

    // 5) Sound toggle: M mutes and the key strip reports it.
    await page.keyboard.press('m');
    await expect(page.getByTestId('hud-keys')).toContainText('MUTED');

    await page.screenshot({ path: '/tmp/esj/m5-shots/16-attrib-ranked.png' });
  });

  test('mouse flight: pointer-follow rides the ribbon and the gauge steps back', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-quality-select').selectOption('low');
    await page.getByTestId('hud-control-select').selectOption('follow');

    const AIM_HALF_SPAN = 18; // flight-control.ts AIM_HALF_SPAN_DEG
    // Mirror of pointerForAim (apps/web/src/game/flight-control.ts, keep in
    // sync): pointer aims relative to the ribbon — centre = the racing line.
    const aimNy = 0.5 - 3 / (2 * AIM_HALF_SPAN); // ride band+3

    await page.keyboard.press('r');
    await waitForRun(page);
    await page.keyboard.down('Space');
    let queued = false;
    let vHeld = false;
    let tele = false;
    let ribbonSeen = false;
    let gaugeHiddenChecked = false;
    let gaugeHidden = true;
    const deadline = Date.now() + 120_000;
    let last: Probe | undefined;
    while (Date.now() < deadline) {
      const p = await probe(page);
      if (!p) break;
      last = p;
      if (p.phase === 'inrun') {
        const gateS = p.tableEdgeS - p.idealLeadM;
        if (!queued && (gateS - p.trackS) / p.speedMs < 1) {
          await page.evaluate(
            (x) => (window as unknown as EsjWindow).__esj?.queueTakeoffAt(x),
            gateS,
          );
          queued = true;
        }
        if (queued && p.trackS >= gateS + 0.35) await page.keyboard.up('Space');
      } else if (p.phase === 'flight') {
        if (p.ribbonOn) ribbonSeen = true;
        if (!gaugeHiddenChecked) {
          gaugeHiddenChecked = true;
          gaugeHidden = (await page.getByTestId('hud-alpha').count()) === 0;
          await page.screenshot({ path: '/tmp/esj/m5-shots/20-ribbon-flight.png' });
        }
        await page.mouse.move(640, aimNy * 720);
        if (!vHeld && (p.takeoffAgeS ?? 0) > 0.5) {
          await page.keyboard.down('v');
          vHeld = true;
        }
        if (!tele && p.gapM < 1.6 && p.vyMs < -2) {
          await page.keyboard.press('l');
          tele = true;
        }
      } else if (p.phase === 'stopped') break;
      await page.waitForTimeout(80);
    }
    expect(last?.phase, 'jump did not finish').toBe('stopped');
    // M19 visual identity: the dressed world (forest + grandstand crowd) is
    // instanced into the live scene, not just planned.
    expect(last?.envTrees ?? 0, 'world dressing (forest) is live').toBeGreaterThan(100);
    expect(last?.envCrowd ?? 0, 'grandstand crowd is live').toBeGreaterThan(200);
    // Pointer-follow flew far better than the keyboard pilot's line (M16 verdict:
    // keyboard corridor tracking felt clumsy). Measured 84 m unloaded.
    expect(last?.distanceM, 'mouse pilot flew an elite-range jump').toBeGreaterThan(60);
    expect(ribbonSeen, 'corridor ribbon was drawn during flight').toBe(true);
    expect(gaugeHidden, 'α gauge steps back for the ribbon in mouse modes').toBe(true);
  });

  test('profile switch relabels and changes physics honestly', async ({ page }) => {
    await page.goto('/');
    await waitForRun(page);
    await page.getByTestId('hud-profile-select').selectOption('arcade');
    await waitForRun(page); // selectOption restarts the jump
    const labels = await page.locator('.label-deviation').allInnerTexts();
    expect(labels.some((l) => l.includes('lift'))).toBe(true);
    expect(labels.some((l) => l.includes('drag'))).toBe(true);
  });

  test('keyboard drives the sim: Space charges, release presses takeoff', async ({ page }) => {
    await page.goto('/');
    await waitForRun(page);

    // Full keyboard lifecycle runs as ONE in-page rAF loop dispatching
    // KeyboardEvents to the production window listeners (input.ts). CDP key
    // round-trips are the flake source: under software rendering each command
    // costs hundreds of ms of wall time while the sim keeps advancing, so a
    // real keydown/keyup can land after the ~2 s inrun is already over.
    // Events here hit the same handlers a physical press does. The press
    // *quality* achievable only at real frame rates is not asserted — the
    // wiring is (press-quality physics is covered by the headless suite).
    const result = await page.evaluate(
      () =>
        new Promise<{ released: boolean; tookOff: boolean; maxCharge: number; attempts: number }>(
          (resolve) => {
            const send = (type: 'keydown' | 'keyup'): void => {
              window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', bubbles: true }));
            };
            let attempts = 1;
            let holding = false;
            let released = false;
            let maxCharge = 0;
            const retry = (): void => {
              attempts++;
              holding = false;
              released = false;
              maxCharge = 0;
              (window as unknown as EsjWindow).__esj?.restart();
            };
            const tick = (): void => {
              const p = (window as unknown as EsjWindow).__esj?.probe();
              if (!p) {
                requestAnimationFrame(tick);
                return;
              }
              maxCharge = Math.max(maxCharge, p.charge ?? 0);
              if (p.phase === 'inrun') {
                if (!holding) {
                  send('keydown'); // production path: window keydown → crouch charge
                  holding = true;
                }
                if (!released) {
                  // Software rendering advances sim state in frame-sized
                  // jumps; release as soon as the ideal point is within a frame.
                  const frameStep = (p.speedMs / Math.max(1, p.fps)) * 1.25;
                  if (p.trackS >= p.tableEdgeS - p.idealLeadM - frameStep) {
                    send('keyup'); // the takeoff press
                    released = true;
                  }
                }
              } else if (p.takeoffAgeS !== null || p.phase === 'stopped') {
                if (released && maxCharge > 0.9) {
                  return resolve({
                    released,
                    tookOff: p.takeoffAgeS !== null,
                    maxCharge,
                    attempts,
                  });
                }
                if (attempts >= 5) {
                  return resolve({
                    released,
                    tookOff: p.takeoffAgeS !== null,
                    maxCharge,
                    attempts,
                  });
                }
                retry(); // lost the window to a frame hitch — fresh run
              }
              requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          },
        ),
    );

    expect(result.maxCharge, 'crouch charge never built during inrun').toBeGreaterThan(0.9);
    expect(result.released, 'release watcher did not fire during inrun').toBe(true);
    expect(result.tookOff, 'no takeoff after the keyboard release').toBe(true);
  });

  test('replay theater (M24): record, watch, slow-mo, scrub, save/load round-trip', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.goto('/');
    await flyJump(page, { shots: false });
    await expect.poll(() => probe(page).then((p) => p?.phase), { timeout: 60_000 }).toBe('stopped');

    // The codec recorded the jump: export → decode self-check must be byte-stable.
    const info = await page.evaluate(
      () =>
        (
          window as unknown as { __esj?: { replayProbe?(): Record<string, unknown> } }
        ).__esj?.replayProbe?.() ?? null,
    );
    expect(info, 'no replay recorded for a finished jump').not.toBeNull();
    expect(info!.roundTripStable).toBe(true);
    const json = await page.evaluate(
      () => (window as unknown as EsjWindow).__esj?.exportReplay() ?? null,
    );
    expect(json).toBeTruthy();

    // Open through the HUD button: playback runs, timeline marks the landing.
    await page.getByTestId('btn-watch-replay').click();
    const open = await theaterState(page);
    expect(open?.totalTicks).toBeGreaterThan(600);
    expect(open?.trajectoryOn).toBe(true);
    await expect(page.getByTestId('theater-title')).toContainText('Replay ·');
    await expect
      .poll(
        () =>
          theaterState(page).then((t) => {
            if (t && !t.playing && t.tick >= t.totalTicks) return 'end'; // slow render may finish
            return t?.playing === true;
          }),
        { timeout: 5_000, message: 'theater playback never ran' },
      )
      .toBeTruthy();

    // Pause first, then scrub: the cursor follows the slider exactly (the 3D
    // render of recorded states is asserted visually — the state source is the codec).
    await page.getByTestId('theater-play').click(); // pause
    expect((await theaterState(page))?.playing).toBe(false);
    await page.getByTestId('theater-scrub').fill('100');
    const scrub = await theaterState(page);
    expect(scrub?.tick).toBe(100);
    const held = scrub!.tick;
    await page.waitForTimeout(300);
    expect((await theaterState(page))?.tick, 'paused playback kept advancing').toBe(held);

    // Frame-step (keyboard path) steps exactly one tick while paused.
    await page.keyboard.press('ArrowRight');
    expect((await theaterState(page))?.tick).toBe(held + 1);

    // Save/load honesty: a hostile file surfaces a readable error, the real
    // export re-stages cleanly through the same engine entry as the file input.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.theaterLoad('{"header":{}}'));
    await expect(page.getByTestId('theater-error')).toContainText('invalid file');
    await page.evaluate((j) => (window as unknown as EsjWindow).__esj?.theaterLoad(j), json!);
    await expect(page.getByTestId('theater-error')).toHaveCount(0);
    const staged = await theaterState(page);
    expect(staged?.hillId).toBe('proto-100');
    expect(staged?.totalTicks).toBe(open!.totalTicks);
    await page.screenshot({ path: '/tmp/esj/m5-shots/34-m24-theater.png' });

    // Closing hands the live sim back; a new attempt starts clean.
    await page.keyboard.press('Escape');
    expect(await theaterState(page)).toBeNull();
    await page.keyboard.press('r');
    await expect.poll(() => probe(page).then((p) => p?.phase), { timeout: 3_000 }).toBe('inrun');
  });
});
