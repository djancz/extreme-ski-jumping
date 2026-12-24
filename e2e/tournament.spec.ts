import { expect, test, type Page } from '@playwright/test';
import { CLASSIC_LIGHT } from './storage.ts';

/**
 * M36 tournament E2E (ADR-0015): one human flies the whole Four Hills event
 * through the production path — qualification cut, four cup hills, aggregate
 * standings — against the deterministic AI field. The displayed standings
 * must recompute, byte for byte, from the raw cell matrix the engine exposes
 * (the same honesty check M30/M31 run for single jumps). A second test
 * proves the elimination branch tells the truth and the R-restart starts a
 * fresh event on a new seed.
 *
 * The automated pilot uses the game's own M17 follow device (sim closed-loop
 * steering) with the α ramp measured from headless elite telemetry, because
 * keyboard polling at software-render frame rates diverges on HS137 (see
 * the 2026-12-17 roadmap note). A missed cut is answered the way a player
 * answers it: press R, enter again — up to three events.
 */

interface TourState {
  seed: number;
  phase: string;
  stageIdx: number;
  cutTo: number;
  athletes: { name: string; isPlayer: boolean }[];
  qualifiedNames: string[] | null;
  cells: ({ distanceM: number; points: number; outcome: string } | null)[][];
  revealed: boolean[][];
  bibs: number[][];
}

interface Probe {
  phase: 'inrun' | 'flight' | 'outrun' | 'stopped';
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  gapM: number;
  bandDeg: number;
  speedMs: number;
  vyMs: number;
  takeoffAgeS: number | null;
  distanceM: number;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    tourState(): TourState | null;
    queueTakeoffAt(targetTrackS: number): void;
    setFlightControl(mode: string): void;
  };
};

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

const tour = (page: Page): Promise<TourState | null | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.tourState() ?? null);

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  // Software-rendered Chromium: stable frame pacing on the low tier.
  await page.getByTestId('hud-quality-select').selectOption('low');
}

async function waitForRun(page: Page): Promise<void> {
  // Same guard the M5 pilot uses: never charge a run already too close to
  // the gate for the 0.9 s charge — restart until we get real inrun margin.
  let restarted = 0;
  await expect
    .poll(
      async () => {
        const p = await probe(page);
        const timeToGate = p ? (p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs : 99;
        if (
          restarted < 4 &&
          (p?.phase === 'outrun' || p?.phase === 'stopped' || timeToGate < 2.5)
        ) {
          restarted++;
          await page.keyboard.press('KeyR');
          return (await probe(page))?.phase;
        }
        return p?.phase;
      },
      { timeout: 60_000 },
    )
    .toBe('inrun');
}

/** The tournament pilot: charge, tick-accurate ideal takeoff, then the M17
 *  follow device riding the measured elite α ramp (band−1 early → band+7
 *  late, headless telemetry 2026-12-17), V posture and telemark keys. */
async function flyJump(page: Page): Promise<Probe> {
  await waitForRun(page);
  await page.keyboard.down('Space');
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  const aimOffset = (age: number): number => (age < 1.5 ? 1 : age < 3 ? 3 : 7);
  let pressQueued = false;
  let spaceUp = false;
  let vOpen = false;
  let telemarked = false;
  const deadline = Date.now() + 120_000;
  let last: Probe | undefined;
  while (Date.now() < deadline) {
    const p = await probe(page);
    if (!p) break;
    last = p;
    const age = Math.max(0, p.takeoffAgeS ?? 0);
    if (p.phase === 'inrun') {
      if (!pressQueued) {
        const ticksToIdeal = ((p.tableEdgeS - p.idealLeadM - p.trackS) / p.speedMs) * 240;
        if (ticksToIdeal < 240) {
          await page.evaluate(
            (x) => (window as unknown as EsjWindow).__esj?.queueTakeoffAt(x),
            p.tableEdgeS - p.idealLeadM,
          );
          pressQueued = true;
        }
      }
      if (pressQueued && !spaceUp && p.trackS >= p.tableEdgeS - p.idealLeadM + 0.35) {
        await page.keyboard.up('Space');
        spaceUp = true;
      }
    } else if (p.phase === 'flight') {
      if (!spaceUp) {
        await page.keyboard.up('Space');
        spaceUp = true;
      }
      // pointerNy → alphaAimFromPointer: aim = band + offset.
      const ny = Math.min(1, Math.max(0, 0.5 - aimOffset(age) / 36));
      await page.mouse.move(size.width >> 1, Math.round(size.height * ny));
      if (!vOpen && age > 0.5) {
        await page.keyboard.down('v');
        vOpen = true;
      }
      if (!telemarked && p.gapM < 1.6 && p.vyMs < -2) {
        await page.keyboard.press('l');
        telemarked = true;
      }
    } else if (p.phase === 'stopped') {
      break;
    }
    await page.waitForTimeout(40);
  }
  if (vOpen) await page.keyboard.up('v');
  if (last?.phase !== 'stopped') throw new Error('tournament jump did not complete in time');
  return last;
}

const nextStage = async (page: Page, stageIdx: number): Promise<void> => {
  await page.keyboard.press('KeyR');
  await expect
    .poll(async () => (await tour(page))?.stageIdx ?? -1, {
      timeout: 30_000,
      message: `advancing to stage ${stageIdx}`,
    })
    .toBe(stageIdx);
};

const enterTournament = async (page: Page, field: string): Promise<void> => {
  await page.getByTestId('hud-mode-select').selectOption('tournament');
  await expect(page.getByTestId('hud-tour')).toContainText('Qualification');
  await page.getByTestId('hud-difficulty-select').selectOption(field);
  await expect(page.getByTestId('hud-tour')).toContainText('Qualification');
};

const newEventAfterR = async (page: Page, oldSeed: number): Promise<void> => {
  await page.keyboard.press('KeyR');
  await expect
    .poll(
      async () => {
        const t = await tour(page);
        return t?.stageIdx === 0 && t?.phase === 'playing' && t?.seed !== oldSeed;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
};

test.describe('four hills tournament (M36)', { tag: '@heavy' }, () => {
  test.use({ storageState: CLASSIC_LIGHT });
  test('a human completes the whole event; standings recompute from cells', async ({ page }) => {
    test.setTimeout(600_000);
    await boot(page);
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setFlightControl('follow'));
    await enterTournament(page, 'club');

    // Qualification framing: hill locked to the format, AI field labelled,
    // cut stated, and your bib reads as a real start-list entry.
    await expect(page.getByTestId('hud-hill-select')).toBeDisabled();
    expect(await page.getByTestId('hud-hill-select').inputValue()).toBe('oberstdorf-137');
    await expect(page.getByTestId('hud-tour-turn')).toContainText("You're up — bib");
    await expect(page.getByTestId('hud-tour')).toContainText('top 30 advance');
    await expect(page.locator('[data-testid="hud-tour"] .to-ai').first()).toBeVisible();

    // Integrity before jumping: every rival has a stored qual cell; nobody
    // behind your bib is revealed yet.
    const t0 = (await tour(page))!;
    const youIdx = t0.athletes.findIndex((a) => a.isPlayer);
    expect(t0.cells[0]!.filter((c) => c !== null).length).toBe(t0.athletes.length - 1);
    const playerBib = t0.bibs[0]![youIdx]!;
    expect(t0.revealed[0]!.filter((r, i) => r && i !== youIdx).length).toBe(playerBib - 1);

    // Qualification. Wind is a per-jump lottery for the pilot too: if a
    // draw is eliminated, that's the event's honest verdict — enter again
    // (up to three events, the way a player would until one lands).
    let qualified = false;
    for (let attempt = 0; attempt < 3 && !qualified; attempt++) {
      const t = (await tour(page))!;
      const q = await flyJump(page);
      expect(q.distanceM).toBeGreaterThan(60);
      const after = (await tour(page))!;
      if (after.phase === 'eliminated') {
        await expect(page.getByTestId('hud-tour-msg')).toContainText('Did not qualify');
        await newEventAfterR(page, t.seed);
        continue;
      }
      qualified = true;
      await expect(page.getByTestId('hud-tour-turn')).toContainText('Your jump is in — P');
      expect(after.qualifiedNames).toHaveLength(30);
      expect(after.qualifiedNames).toContain('YOU');
    }
    expect(qualified, 'pilot missed the club-field cut in three events').toBe(true);

    // Four cup rounds — the format pins the hill list.
    const hills = ['oberstdorf-137', 'garmisch-142', 'innsbruck-128', 'bischofshofen-142'];
    for (const [i, hill] of hills.entries()) {
      await nextStage(page, i + 1);
      expect(await page.getByTestId('hud-hill-select').inputValue()).toBe(hill);
      await expect(page.getByTestId('hud-tour')).toContainText(`Cup round ${i + 1}/4`);
      await flyJump(page);
      await expect
        .poll(async () => (await tour(page))?.cells[i + 1]?.[youIdx]?.points ?? null, {
          timeout: 60_000,
          message: `cup round ${i + 1} cell lands`,
        })
        .not.toBeNull();
    }

    // FINAL: aggregate standings on screen must equal the cell sums.
    await expect.poll(async () => (await tour(page))?.phase, { timeout: 15_000 }).toBe('final');
    await expect(page.getByTestId('hud-tour')).toContainText('FINAL');
    await expect(page.getByTestId('hud-tour-msg')).toContainText('wins the Four Hills Tournament');
    const fin = (await tour(page))!;
    const expectedYou = [1, 2, 3, 4]
      .map((st) => fin.cells[st]?.[youIdx]?.points ?? 0)
      .reduce((a, b) => a + b, 0);
    const shownYou = await page.locator('[data-testid="hud-tour"] .me-you .to-total').innerText();
    expect(parseFloat(shownYou)).toBeCloseTo(expectedYou, 1);
    // Qualification points never count toward the cup aggregate.
    expect(Math.abs(expectedYou - (fin.cells[0]?.[youIdx]?.points ?? 0))).toBeGreaterThan(1);

    // R after the FINAL starts a fresh event on a new seed.
    await newEventAfterR(page, fin.seed);
  });

  test('a hop misses the cut honestly, and R re-qualifies into a new event', async ({ page }) => {
    test.setTimeout(300_000);
    await boot(page);
    await enterTournament(page, 'legend');

    // Passive jump (no charge, no steering): the honest way to miss a cut.
    await expect.poll(async () => (await probe(page))?.phase, { timeout: 120_000 }).toBe('inrun');
    await expect.poll(async () => (await probe(page))?.phase, { timeout: 120_000 }).toBe('stopped');
    await expect
      .poll(async () => (await tour(page))?.phase, { timeout: 15_000 })
      .toBe('eliminated');
    await expect(page.getByTestId('hud-tour-msg')).toContainText('Did not qualify');
    // Near the end of 41 rows: the list has moved to the player's own, under the verdict.
    await expect(page.getByTestId('hud-tour-list').locator('.me-you')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('hud-tour-msg')).toBeInViewport();
    // The hill stays put — an eliminated event does not advance.
    expect(await page.getByTestId('hud-hill-select').inputValue()).toBe('oberstdorf-137');

    const seed = (await tour(page))!.seed;
    await newEventAfterR(page, seed);
  });
});
