import { expect, test, type Page } from '@playwright/test';

/**
 * M29 multiplayer lobby E2E (ADR-0014 first slice): two real browser pages
 * meet through the production WebSocket client, the production server and the
 * production HUD — presence in both directions, invite links, honest failure
 * reporting, and the guarantee that a dead server never touches the game:
 * the sim keeps running its inrun regardless of network state.
 */

interface MpState {
  connected: boolean;
  code: string | null;
  youId: string | null;
  players: { id: string; name: string }[];
  spectators: { id: string; name: string }[];
  error: string | null;
}

type EsjWindow = {
  __esj?: {
    mpState(): MpState;
    probe(): { phase: string };
  };
};

const mp = (page: Page): Promise<MpState | undefined> =>
  page.evaluate(() => (window as unknown as EsjWindow).__esj?.mpState());

async function boot(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as unknown as EsjWindow).__esj, null, {
    timeout: 45_000,
  });
}

test.describe('multiplayer lobby (M29)', { tag: '@heavy' }, () => {
  // @heavy: multi-context WebGL specs get the uncontended second e2e pass.
  test('two browsers meet in a created room through the production UI', async ({ browser }) => {
    const a = await browser.newPage(); // newPage per test context isolation is fine here
    const b = await browser.newPage();
    try {
      await boot(a);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-name').fill('Alice');
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);
      const code = (await mp(a))!.code!;
      await expect(a.getByTestId('hud-mp-room')).toHaveText(code);
      await expect(a.getByTestId('hud-mp-invite')).toContainText(`/?room=${code}`);

      // B arrives via the invite link — production boot path, no dev shortcuts.
      await boot(b, `/?room=${code}`);
      await expect.poll(async () => (await mp(b))?.players.length, { timeout: 15_000 }).toBe(2);
      // Both directions: A sees B too.
      await expect.poll(async () => (await mp(a))?.players.length, { timeout: 15_000 }).toBe(2);
      // The HUD renders the shared truth on both screens.
      await expect(b.getByTestId('hud-mp-roster')).toContainText('Alice');
      await expect(b.getByTestId('hud-mp-roster')).toContainText('Pilot (you)');
      await expect(a.getByTestId('hud-mp-roster')).toContainText('Alice (you)');
      await expect(a.getByTestId('hud-mp-roster')).toContainText('Pilot');
    } finally {
      await a.close();
      await b.close();
    }
  });

  test('a wrong room code reports honestly, and leaving clears the roster', async ({ browser }) => {
    const a = await browser.newPage();
    const b = await browser.newPage();
    try {
      await boot(a);
      await a.getByTestId('hud-mp-open').click();
      await a.getByTestId('hud-mp-create').click();
      await expect
        .poll(async () => (await mp(a))?.code, { timeout: 15_000 })
        .toMatch(/^[A-Z2-9]{5}$/);

      await boot(b, '/?room=QQQQQ');
      await expect.poll(async () => (await mp(b))?.error, { timeout: 15_000 }).toBe('unknown-room');
      await expect(b.getByTestId('hud-mp-error')).toContainText('No room with that code');

      // A typo onto the confusable-char exclusion (I/O/0/1) must ALSO be an
      // honest "no room" — never the protocol-error red herring.
      await boot(b, '/?room=ABI23');
      await expect.poll(async () => (await mp(b))?.error, { timeout: 15_000 }).toBe('unknown-room');
      await expect(b.getByTestId('hud-mp-error')).toContainText('No room with that code');

      await a.getByTestId('hud-mp-leave').click();
      await expect.poll(async () => (await mp(a))?.code, { timeout: 15_000 }).toBeNull();
      expect((await mp(a))!.players).toHaveLength(0);
    } finally {
      await a.close();
      await b.close();
    }
  });

  test('a dead server degrades to a note — the game itself never notices', async ({ page }) => {
    await boot(page, '/?room=ABC23&mpserver=127.0.0.1:9');
    await expect.poll(async () => (await mp(page))?.error, { timeout: 15_000 }).toBe('offline');
    await expect(page.getByTestId('hud-mp-error')).toContainText('offline');
    // Presentation-only invariant: the game keeps running normally — the sim
    // phases advance as always and nothing about the failed socket leaks in.
    await page.waitForTimeout(1000);
    const phase = await page.evaluate(
      () => (window as unknown as EsjWindow).__esj?.probe().phase ?? 'no-engine',
    );
    expect(['inrun', 'flight', 'outrun', 'stopped']).toContain(phase);
  });
});
