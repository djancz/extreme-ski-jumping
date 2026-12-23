import { expect, test, type Page } from '@playwright/test';
import { CLASSIC_LIGHT } from './storage.ts';

/**
 * M30 match E2E (ADR-0014): two real browsers play a full scored round
 * through the production path — Ready presses, auto-jump on turn, passive
 * jumps auto-submitted as canonical replay documents, the SERVER recomputing
 * every FIS total — while a third context watches standings live as a
 * spectator. The server's measured distance must equal the jumper's own
 * official 0.5 m rounding: client and server observing the same jump.
 */

interface MpState {
  connected: boolean;
  code: string | null;
  youId: string | null;
  players: { id: string; name: string; connected?: boolean }[];
  spectators: { id: string; name: string }[];
  match: {
    phase: string;
    round: number;
    rounds: number;
    turnId: string | null;
    ready: string[];
    rows: {
      playerId: string;
      name: string;
      connected?: boolean;
      entries: ({ distanceM: number; points: number; outcome: string } | null)[];
      total: number;
    }[];
  } | null;
  error: string | null;
}

type EsjWindow = {
  __esj?: {
    mpState(): MpState;
    probe(): { phase: string; distanceM: number };
    followState(): { name: string; key: string } | null;
  };
};

const mp = (page: Page): Promise<MpState | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.mpState());

const follow = (page: Page): Promise<{ name: string; key: string } | null> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.followState() ?? null);

async function boot(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
}

test.describe('scored mp round (M30)', { tag: '@heavy' }, () => {
  test.use({ storageState: CLASSIC_LIGHT });
  // @heavy: opens 2–3 WebGL contexts and runs minutes long — the e2e script
  // runs tagged specs in a separate, uncontended Playwright pass.
  test('two pilots complete a server-scored round; a spectator follows live', async ({
    browser,
  }) => {
    // Phase 7: passive jumps now LAND (a two-footed landing is no fall) and
    // ride the full outrun before the finish event submits them — two such
    // jumps under three SwiftShader contexts outgrew the old 240 s budget.
    test.setTimeout(420_000);
    const a = await browser.newPage();
    const b = await browser.newPage();
    const c = await browser.newPage();
    try {
      // Host creates a 1-round match through the production UI.
      await boot(a);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-name').fill('Ada');
      await a.getByTestId('hud-mp-rounds').fill('1');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;

      await boot(b, `/?room=${code}`);
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      // Spectator arrives with the same invite link + spectate flag.
      await boot(c, `/?room=${code}&spectate=1`);
      await expect.poll(async () => (await mp(c))?.spectators.length, { timeout: 15_000 }).toBe(1);

      // Both pilots ready through the production buttons → round starts.
      await a.getByTestId('hud-mp-ready').click();
      await b.getByTestId('hud-mp-ready').click();
      await expect.poll(async () => (await mp(a))?.match?.phase, { timeout: 15_000 }).toBe('round');
      const aState = (await mp(a))!;
      // Match order = join order: Ada leads off, rounds=1 honored.
      expect(aState.match?.turnId).toBe(aState.youId);
      expect(aState.match?.rounds).toBe(1);

      // Turn clarity: both screens say plainly whose
      // turn it is — the jumper sees their own banner, the watcher a name,
      // and the standings mark who owes the next jump.
      await expect(a.getByTestId('hud-mp-turn')).toContainText("YOU'RE UP");
      await expect(b.getByTestId('hud-mp-turn')).toContainText('Ada is up');
      await expect(b.getByTestId('hud-mp-match')).toContainText('▸ Ada');

      // M33 live spectating: the spectator AND the waiting pilot follow Ada's
      // flight live — pose frames relayed through the server, rendered via
      // the same scene path as a local jump.
      await expect
        .poll(async () => (await follow(c))?.name, { timeout: 30_000, message: 'C follows Ada' })
        .toBe('Ada');
      await expect
        .poll(async () => (await follow(b))?.name, { timeout: 30_000, message: 'Bo follows Ada' })
        .toBe('Ada');
      await expect(c.getByTestId('hud-mp-live')).toContainText('Watching Ada live');
      // Followers render without launching anything of their own.
      await expect
        .poll(() => b.evaluate(() => (window as unknown as EsjWindow).__esj?.probe().phase ?? ''), {
          timeout: 30_000,
        })
        .toBe('stopped');
      expect((await follow(b))?.name).toBe('Ada');

      // Ada's passive jump completes and auto-submits; server recomputes.
      await expect
        .poll(
          async () => {
            const s = await mp(a);
            const mine = s?.match?.rows.find((r) => r.playerId === s.youId);
            return mine?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 90_000, message: 'Ada submission scored' },
        )
        .toBeGreaterThan(10);
      // The jumper's own HUD distance rounds to the server's official value.
      const jump = await a.evaluate(
        () => (window as unknown as EsjWindow).__esj?.probe().distanceM ?? -1,
      );
      const aYou = (await mp(a))!.youId;
      const scored = (await mp(a))!.match!.rows.find((r) => r.playerId === aYou)!.entries[0]!;
      expect(scored.distanceM).toBe(Math.round(jump * 2) / 2);

      // One attempt per round: while the round is live,
      // restarts are refused — Ada cannot re-fly her scored jump for a
      // better number while Bo still owes his jump. R must be a no-op.
      await expect
        .poll(() => a.evaluate(() => (window as unknown as EsjWindow).__esj?.probe().phase ?? ''), {
          timeout: 15_000,
        })
        .toBe('stopped');
      await a.keyboard.press('KeyR');
      await a.waitForTimeout(1_500); // a permitted restart would be inrun by now
      expect(
        await a.evaluate(() => (window as unknown as EsjWindow).__esj?.probe().phase ?? 'gone'),
      ).toBe('stopped');
      // And the settings that would restart mid-round are frozen too.
      await expect(a.getByTestId('hud-hill-select')).toBeDisabled();
      expect(Number.isFinite(scored.points)).toBe(true);

      // Turn passes to Bo; their engine auto-restarts and submits on landing.
      await expect
        .poll(
          async () => {
            const s = await mp(b);
            const mine = s?.match?.rows.find((r) => r.playerId === s.youId);
            return mine?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 90_000, message: 'Bo submission scored' },
        )
        .toBeGreaterThan(10);

      // Final: both rows scored on all three screens (spectator included).
      for (const p of [a, b, c]) {
        await expect
          .poll(async () => (await mp(p))?.match?.phase, { timeout: 15_000 })
          .toBe('final');
      }
      const finalRows = (await mp(c))!.match!.rows;
      expect(finalRows).toHaveLength(2);
      expect(finalRows[0]!.total).toBeGreaterThanOrEqual(finalRows[1]!.total);
      // Standings render on the spectator's screen too.
      await expect(c.getByTestId('hud-mp-phase')).toHaveText('FINAL');
      await expect(c.getByTestId('hud-mp-match')).toContainText('Ada');
      expect((await mp(c))!.spectators.length).toBe(1); // still a spectator
      expect(await follow(c)).toBeNull(); // the stream ends with the match
    } finally {
      await a.close();
      await b.close();
      await c.close();
    }
  });

  test('rematch resets the board for everyone', async ({ browser }) => {
    test.setTimeout(240_000);
    const a = await browser.newPage();
    const b = await browser.newPage();
    try {
      await boot(a);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-rounds').fill('1');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;
      await boot(b, `/?room=${code}`);
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      await a.getByTestId('hud-mp-ready').click();
      await b.getByTestId('hud-mp-ready').click();
      await expect.poll(async () => (await mp(a))?.match?.phase, { timeout: 15_000 }).toBe('round');
      // One jump is enough to force the final (rounds=1) once both are done.
      await expect
        .poll(
          async () => {
            const s = await mp(a);
            return s?.match?.rows.find((r) => r.playerId === s.youId)?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 90_000 },
        )
        .toBeGreaterThan(10);
      await expect
        .poll(
          async () => {
            const s = await mp(b);
            return s?.match?.rows.find((r) => r.playerId === s.youId)?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 90_000 },
        )
        .toBeGreaterThan(10);
      await expect.poll(async () => (await mp(a))?.match?.phase, { timeout: 15_000 }).toBe('final');

      await a.getByTestId('hud-mp-rematch').click();
      await expect
        .poll(async () => (await mp(a))?.match?.phase, { timeout: 15_000 })
        .toBe('waiting');
      await expect
        .poll(async () => (await mp(b))?.match?.phase, { timeout: 15_000 })
        .toBe('waiting');
      expect((await mp(a))!.match!.rows.every((r) => r.total === 0)).toBe(true);
    } finally {
      await a.close();
      await b.close();
    }
  });
});

test.describe('dropout & seat reclaim (M32)', { tag: '@heavy' }, () => {
  test.use({ storageState: CLASSIC_LIGHT });
  test('a dropped pilot reclaims their seat; standings survive; the comp completes', async ({
    browser,
  }) => {
    test.setTimeout(360_000);
    const a = await browser.newPage();
    const b = await browser.newPage();
    let a2: Page | null = null;
    try {
      await boot(a);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-name').fill('Ada');
      await a.getByTestId('hud-mp-rounds').fill('1');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;
      await boot(b, `/?room=${code}`);
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      await a.getByTestId('hud-mp-ready').click();
      await b.getByTestId('hud-mp-ready').click();
      await expect.poll(async () => (await mp(a))?.match?.phase, { timeout: 15_000 }).toBe('round');

      // Ada flies and submits her round-1 jump through the full M31 gate.
      await expect
        .poll(
          async () => {
            const s = await mp(a);
            return s?.match?.rows.find((r) => r.playerId === s.youId)?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 90_000, message: 'Ada scored before the dropout' },
        )
        .toBeGreaterThan(10);
      const adaYou = (await mp(a))!.youId;
      const adaJump = (await mp(a))!.match!.rows.find((r) => r.playerId === adaYou)!.entries[0]!
        .distanceM;
      // The seat token the rejoin will present (stored per room code).
      const seats = await a.evaluate(() => localStorage.getItem('esj-mp-seats'));
      expect(seats).toContain(code);

      // Catastrophic dropout: the page dies while the match waits for Bo.
      await a.close();
      await expect
        .poll(async () => (await mp(b))?.players.find((p) => p.name === 'Ada')?.connected, {
          timeout: 15_000,
          message: 'Bo sees Ada disconnected',
        })
        .toBe(false);
      await expect(b.getByTestId('hud-mp-roster')).toContainText('connection lost');
      // Her standing is on the board while she is gone.
      expect((await mp(b))!.match!.rows.find((r) => r.name === 'Ada')!.entries[0]?.distanceM).toBe(
        adaJump,
      );

      // Rejoin on the same device (profile storage carried over) via the
      // invite link: the stored session token reclaims the exact seat.
      const ctx2 = await browser.newContext();
      await ctx2.addInitScript((v) => localStorage.setItem('esj-mp-seats', v ?? '{}'), seats);
      a2 = await ctx2.newPage();
      await boot(a2, `/?room=${code}`);
      await expect
        .poll(async () => (await mp(a2!))?.youId, { timeout: 15_000, message: 'seat reclaimed' })
        .toBe(adaYou);
      const back = (await mp(a2!))!;
      expect(back.code).toBe(code);
      expect(back.match!.rows.find((r) => r.playerId === adaYou)!.entries[0]?.distanceM).toBe(
        adaJump,
      ); // board survived the crash, byte for byte
      // And Bo keeps their owed turn — the reclaim did not steal it.
      expect(back.match!.turnId).toBe((await mp(b))!.youId);

      // Bo lands; the match completes with both pilots' jumps standing.
      await expect
        .poll(
          async () => {
            const s = await mp(b);
            return s?.match?.rows.find((r) => r.playerId === s.youId)?.entries[0]?.distanceM ?? 0;
          },
          { timeout: 120_000, message: 'Bo submission scored' },
        )
        .toBeGreaterThan(10);
      for (const p of [a2!, b]) {
        await expect
          .poll(async () => (await mp(p))?.match?.phase, { timeout: 15_000 })
          .toBe('final');
      }
      const rows = (await mp(a2!))!.match!.rows;
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.playerId === adaYou)?.entries[0]?.distanceM).toBe(adaJump);
    } finally {
      await a.close().catch(() => undefined);
      await b.close().catch(() => undefined);
      await a2?.close().catch(() => undefined);
    }
  });
});
