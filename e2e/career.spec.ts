import { expect, test, type Page } from '@playwright/test';

/**
 * M37 career E2E (ADR-0015): the season arc must be HONEST, so the tests
 * recompute the booked weekend from the raw tournament cell matrix — the
 * same honesty pattern as the M36 standings check. Weekend 1 is flown for
 * real through the production path (follow-device pilot, measured elite α
 * ramp); whatever the event decides (cup finish or did-not-qualify) books
 * immediately, survives a page reload, and moves the season on via R.
 * No faked results, no weakened assertions: both outcomes are accepted as
 * the engine's true verdict.
 */

interface TourState {
  seed: number;
  phase: string;
  stageIdx: number;
  athletes: { name: string; isPlayer: boolean }[];
  qualifiedNames: string[] | null;
  cells: ({ distanceM: number; points: number; outcome: string } | null)[][];
  bibs: number[][];
}

interface CareerState {
  v: number;
  seed: number;
  seasons: {
    seasonNum: number;
    divisionIdx: number;
    weekends: {
      seed: number;
      cupFinish: number | null;
      dnqRank: number | null;
      finishers: number | null;
      cupPoints: number;
      ranked: boolean;
      assist: string;
      profileId: string;
      board: { name: string; cupPoints: number }[] | null;
      beatGhost: boolean | null;
    }[];
  }[];
  note: string | null;
}

interface Probe {
  phase: 'inrun' | 'flight' | 'outrun' | 'stopped';
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  gapM: number;
  speedMs: number;
  vyMs: number;
  takeoffAgeS: number | null;
  distanceM: number;
}

type EsjWindow = {
  __esj?: {
    probe(): Probe;
    tourState(): TourState | null;
    careerState(): CareerState | null;
    careerSaved(): boolean;
    resetCareer(): void;
    mpState(): { hillTops: Record<string, { points: number }[]> } | undefined;
    queueTakeoffAt(targetTrackS: number): void;
    setFlightControl(mode: string): void;
  };
};

const probe = (page: Page): Promise<Probe | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.probe());

const tour = (page: Page): Promise<TourState | null | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.tourState() ?? null);

const career = (page: Page): Promise<CareerState | null | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.careerState() ?? null);

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
  await page.getByTestId('hud-quality-select').selectOption('low');
}

async function waitForRun(page: Page): Promise<void> {
  // Same guard the M5/M36 pilots use: never charge a run already too close
  // to the gate for the 0.9 s charge (an unscored retry, never an advance).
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

/** The M36-proven follow-device pilot (see tournament.spec.ts header). */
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
  if (last?.phase !== 'stopped') throw new Error('career jump did not complete in time');
  return last;
}

const enterCareer = async (page: Page): Promise<void> => {
  await page.getByTestId('hud-mode-select').selectOption('career');
  await expect(page.getByTestId('hud-career')).toContainText('Career');
};

/** Rank over revealed cells, mirroring the engine's stageRank arithmetic. */
function rankOf(t: TourState, stage: number, youIdx: number): number {
  const mine = t.cells[stage]?.[youIdx]?.points ?? -1e9;
  let rank = 1;
  t.cells[stage]!.forEach((c, i) => {
    if (i === youIdx || !c) return;
    if (c.points > mine) rank++;
  });
  return rank;
}

/** The player's qualification points in the raw matrix. */
function qPts(t: TourState, youIdx: number): number {
  return t.cells[0]?.[youIdx]?.points ?? Number.NEGATIVE_INFINITY;
}

test.describe('career season (M37)', () => {
  test('career mode frames the season honestly and the profile survives reload', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await boot(page);
    await enterCareer(page);

    // Season framing: division locked by results, weekend counter, promotion
    // line names the REAL rules; the field selector is gone (division IS it).
    await expect(page.getByTestId('hud-career')).toContainText('Season 1 · Club');
    await expect(page.getByTestId('hud-career-weekend')).toContainText('Weekend 1 of 3');
    await expect(page.getByTestId('hud-career')).toContainText(
      'Clean top-15 cup finish (realistic profile, no assist) promotes to Continental Cup',
    );
    await expect(page.getByTestId('hud-difficulty-select')).toHaveCount(0);
    await expect(page.getByTestId('hud-hill-select')).toBeDisabled();
    expect(await page.getByTestId('hud-hill-select').inputValue()).toBe('oberstdorf-137');
    await expect(page.getByTestId('hud-career')).toContainText('Saved in this browser only');

    // M38 seasoning sections read honestly on an untouched profile: nothing
    // booked yet, nothing earned, rivals met 0 — and the ghost line states
    // what the history server knows about this hill right now.
    await expect(page.getByTestId('hud-career-standing')).toContainText(
      'No clean cup weekend booked yet',
    );
    await expect(page.getByTestId('hud-career-achievements')).toContainText('Achievements — 0/10');
    await expect(page.getByTestId('hud-career-rivalries')).toContainText(
      'S. Embracher (AUT) — 0W 0L',
    );
    await expect(page.getByTestId('hud-career-rivalries')).toContainText('fictional AI pros');
    await expect(page.getByTestId('hud-tour-ghosts')).toContainText(
      /No verified multiplayer jumps|cannot qualify|offline/,
    );

    // Nothing booked yet — and the seed survives a reload (stored profile).
    const c0 = (await career(page))!;
    expect(c0.seasons).toHaveLength(1);
    expect(c0.seasons[0]!.weekends).toHaveLength(0);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 45_000,
    });
    const c1 = (await career(page))!;
    expect(c1.seed).toBe(c0.seed);
    await enterCareer(page);
    await expect(page.getByTestId('hud-career-weekend')).toContainText('Weekend 1 of 3');

    // A fresh wipe: explicit reset, brand-new seed, weekend 1 again.
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.resetCareer());
    const c2 = (await career(page))!;
    expect(c2.seed).not.toBe(c0.seed);
    await expect(page.getByTestId('hud-career-weekend')).toContainText('Weekend 1 of 3');
  });

  test('a flown weekend books from the raw cells and survives a reload', async ({ page }) => {
    test.setTimeout(900_000);
    await boot(page);
    const careerSeed = (await career(page))!.seed;
    await page.evaluate(() => (window as unknown as EsjWindow).__esj?.setFlightControl('follow'));
    await enterCareer(page);

    // Weekend 1 = one full Four Hills event. Qualification first. A made
    // cut leaves the phase 'playing' — branch on the scored cell, not the phase.
    const q = await flyJump(page);
    expect(q.distanceM).toBeGreaterThan(60);
    const youIdx = (await tour(page))!.athletes.findIndex((a) => a.isPlayer);
    await expect
      .poll(async () => (await tour(page))?.cells[0]?.[youIdx]?.points ?? null, { timeout: 15_000 })
      .not.toBeNull();
    const decided = (await tour(page))!;
    expect(['playing', 'eliminated']).toContain(decided.phase);

    // Cup rounds — only if the cut was made. Both outcomes are the event's
    // honest verdict; the weekend books either way.
    if (decided.phase !== 'eliminated') {
      for (const stage of [1, 2, 3, 4]) {
        await page.keyboard.press('KeyR');
        await expect
          .poll(async () => (await tour(page))?.stageIdx ?? -1, { timeout: 30_000 })
          .toBe(stage);
        await flyJump(page);
        await expect
          .poll(async () => (await tour(page))?.cells[stage]?.[youIdx]?.points ?? null, {
            timeout: 60_000,
            message: `cup round ${stage} cell lands`,
          })
          .not.toBeNull();
      }
    }
    await expect
      .poll(async () => (await tour(page))?.phase ?? 'none', { timeout: 15_000 })
      .not.toBe('playing');
    const fin = (await tour(page))!;

    // THE BOOKING: it happened at the landing instant — before any R.
    await expect
      .poll(async () => (await career(page))?.seasons[0]?.weekends.length ?? 0, { timeout: 15_000 })
      .toBe(1);
    const booked = (await career(page))!.seasons[0]!.weekends[0]!;
    expect(booked.seed, 'the weekend stores the event it came from').toBe(fin.seed);
    expect(booked.ranked, 'clean pilot run: realistic profile, no assist').toBe(true);
    expect(booked.profileId).toBe('realistic');
    expect(booked.assist).toBe('off');

    if (fin.phase === 'eliminated') {
      // DNQ: the qual rank recomputed from cells must be the booked truth.
      expect(booked.cupFinish).toBeNull();
      expect(booked.dnqRank).toBe(rankOf(fin, 0, youIdx));
      expect(booked.dnqRank).toBeGreaterThan(30);
      expect(booked.cupPoints).toBe(0);
      // M38: no cup ran against you — no board stored, no phantom standing.
      expect(booked.board).toBeNull();
      await expect(page.getByTestId('hud-career-standing')).toContainText(
        'No clean cup weekend booked yet',
      );
    } else {
      expect(fin.phase).toBe('final');
      expect(booked.cupFinish).not.toBeNull();
      expect(booked.finishers).toBe(fin.qualifiedNames?.length);
      let sum = 0;
      for (const st of [1, 2, 3, 4]) sum += fin.cells[st]?.[youIdx]?.points ?? 0;
      expect(booked.cupPoints, 'booked cup points = the board cells').toBeCloseTo(sum, 6);
      // Aggregate rank recomputed from the raw matrix (cup totals, bib tie-break).
      const ids = fin.qualifiedNames!.map((n) => fin.athletes.findIndex((a) => a.name === n));
      const total = (i: number): number =>
        [1, 2, 3, 4].reduce((x, st) => x + (fin.cells[st]?.[i]?.points ?? 0), 0);
      const mine = total(youIdx);
      let rank = 1;
      for (const i of ids) {
        if (i === youIdx) continue;
        if (total(i) > mine || (total(i) === mine && fin.bibs[4]![i]! < fin.bibs[4]![youIdx]!))
          rank++;
      }
      expect(booked.cupFinish, 'booked rank = recomputed aggregate rank').toBe(rank);
      expect(booked.cupFinish).toBeGreaterThanOrEqual(1);
      expect(booked.cupFinish).toBeLessThanOrEqual(30);

      // M38: the STORED weekend board must equal the raw cell matrix row by
      // row — the standing, rivalries and achievements the panel shows are
      // views over these rows, so pinning these pins them honestly.
      const board = booked.board!;
      expect(board, 'cup weekend captures its decided board').toHaveLength(booked.finishers!);
      expect(board[(booked.cupFinish ?? 1) - 1]?.name).toBe('YOU');
      const idxOf = new Map(fin.athletes.map((a, i) => [a.name, i]));
      board.forEach((row, pos) => {
        const i = idxOf.get(row.name);
        expect(i, `board name ${row.name} exists in the field`).toBeDefined();
        let sum = 0;
        for (const st of [1, 2, 3, 4]) sum += fin.cells[st]?.[i!]?.points ?? 0;
        expect(row.cupPoints, `board row ${row.name}`).toBeCloseTo(sum, 6);
        if (pos > 0) expect(board[pos - 1]!.cupPoints).toBeGreaterThanOrEqual(row.cupPoints);
      });
      // One clean weekend → standing order IS this board; the panel row for
      // YOU carries the booked rank, and the first badge is derived as earned.
      await expect(page.getByTestId('hud-career-standing')).toContainText(
        `P${booked.cupFinish} YOU`,
      );
      await expect(page.getByTestId('hud-career-ach-first-finish')).toContainText('✓');
      await expect(page.getByTestId('hud-career-rivalries')).toContainText('S. Embracher');
    }

    // M38 beatGhost must equal exactly the comparison the ledger allows:
    // your real qual points vs the verified guests loaded for the qual hill
    // (null when none — an offline or empty ledger books "not compared").
    const tops = await page.evaluate(
      () => (window as unknown as EsjWindow).__esj?.mpState()?.hillTops['oberstdorf-137'] ?? null,
    );
    const ghostBest = tops && tops.length > 0 ? Math.max(...tops.map((t) => t.points)) : null;
    expect(booked.beatGhost).toBe(ghostBest === null ? null : qPts(fin, youIdx) > ghostBest);

    // The panel tells the booked truth, and R starts weekend 2 on a NEW event.
    await expect(page.getByTestId('hud-career-msg')).toContainText('Weekend 1 booked');
    await page.keyboard.press('KeyR');
    await expect
      .poll(
        async () => {
          const t = await tour(page);
          return t?.phase === 'playing' && t?.stageIdx === 0 && t?.seed !== fin.seed;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await expect(page.getByTestId('hud-career-weekend')).toContainText('Weekend 2 of 3');
    await expect(page.getByTestId('hud-career-history')).toContainText('S1·W1 Club');

    // Reload: the season resumes from localStorage — weekend 2, same career.
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
      timeout: 45_000,
    });
    const after = (await career(page))!;
    expect(after.seed, 'the stored career survives the reload').toBe(careerSeed);
    expect(after.seasons[0]!.weekends).toHaveLength(1);
    await enterCareer(page);
    await expect(page.getByTestId('hud-career-weekend')).toContainText('Weekend 2 of 3');
    await expect(page.getByTestId('hud-career-history')).toContainText('S1·W1 Club');
  });
});
