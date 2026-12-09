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
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  // SwiftShader software rendering: each worker can host multiple WebGL
  // contexts (the multiplayer specs open 2–3 pages). Six cores saturate at
  // three such workers, so the cap keeps timing-sensitive assertions honest.
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
  },
  webServer: [
    {
      command: 'pnpm --filter @esj/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      // M29: the multiplayer specs need the authoritative server; harmless
      // for every other spec (pages without ?room= never open a socket).
      command: 'pnpm --filter @esj/server start',
      url: 'http://localhost:8787/healthz',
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
