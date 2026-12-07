import { defineConfig } from '@playwright/test';

/**
 * Milestone 5 E2E: drives the real game client in headless Chromium
 * (WebGL via SwiftShader) against the Vite dev server — a scripted pilot
 * presses real keyboard events through the production input path.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    command: 'pnpm --filter @esj/web dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
