import { defineConfig } from '@playwright/test';

/**
 * Milestone 5 E2E: drives the real game client in headless Chromium
 * (WebGL via SwiftShader) against the Vite dev server — a scripted pilot
 * presses real keyboard events through the production input path.
 *
 * The Firefox lane runs only the replay-equivalence suite: the Phase 3 exit
 * contract is that playback reads recorded, quantized file content (never a
 * re-simulation), so the same bytes must produce byte-identical playback
 * frames in every engine. Full-jump physics pilots stay Chromium-only —
 * sim determinism is covered headlessly by Vitest, not by browser rendering.
 */
/**
 * Web dev-server port. Defaults to the project's 5173; `ESJ_E2E_WEB_PORT`
 * points the suite at a different instance (e.g. when a long-lived LAN dev
 * server already owns 5173 and a fresh one is wanted for the run).
 */
const WEB_PORT = Number(process.env['ESJ_E2E_WEB_PORT'] ?? 5173);
/** Multiplayer server port (`ESJ_E2E_MP_PORT`, default 8787); the web dev
 *  server is started with the matching VITE_ESJ_MP_PORT. */
const MP_PORT = Number(process.env['ESJ_E2E_MP_PORT'] ?? 8787);
const BASE_URL = `http://localhost:${WEB_PORT}`;

/**
 * Phase 7: the feature suites predate the one-button scheme and script the
 * CLASSIC controls — hold-and-release takeoff, manual V, direct pitch keys,
 * no start bar — and the full (always-on) HUD, all still shipped as player
 * options. The default scheme has
 * its own spec (controls.spec.ts), which starts from empty storage.
 */
const CLASSIC_CONTROLS = {
  cookies: [],
  origins: [
    {
      origin: BASE_URL,
      localStorage: [
        { name: 'esj-takeoff', value: 'hold' },
        { name: 'esj-vstyle', value: 'manual' },
        { name: 'esj-startbar', value: 'off' },
        { name: 'esj-flight-control', value: 'keyboard' },
        { name: 'esj-hud', value: 'full' },
        // The default game is Sport since Phase 8 (balance.spec.ts); the feature
        // suites script the older kinematic flight.
        { name: 'esj-physics', value: 'realistic' },
      ],
    },
  ],
};

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  // SwiftShader software rendering: each worker can host multiple WebGL
  // contexts (the multiplayer specs open 2–3 pages). Six cores saturate at
  // three such workers, so the cap keeps timing-sensitive assertions honest.
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 720 },
    storageState: CLASSIC_CONTROLS,
  },
  webServer: [
    {
      command: `VITE_ESJ_MP_PORT=${MP_PORT} pnpm --filter @esj/web exec vite --port ${WEB_PORT} --strictPort`,
      url: BASE_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      // M29: the multiplayer specs need the authoritative server; harmless
      // for every other spec (pages without ?room= never open a socket).
      command: `ESJ_PORT=${MP_PORT} pnpm --filter @esj/server start`,
      url: `http://localhost:${MP_PORT}/healthz`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    {
      name: 'firefox',
      // use-scoped: this Playwright version ignores a top-level browserName
      // in project entries and silently keeps the use default.
      use: {
        browserName: 'firefox',
        launchOptions: {
          // Headless Firefox blocks WebGL2 (AllowWebgl2:false); the game needs
          // it to boot. force-enabled restores parity with headless Chromium.
          firefoxUserPrefs: { 'webgl.force-enabled': true },
        },
      },
      testMatch: /replay\.spec\.ts/,
    },
  ],
});
