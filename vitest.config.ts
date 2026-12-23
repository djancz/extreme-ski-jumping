import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/src/**/*.test.ts'],
    environment: 'node',
    // A guard against hangs, not a speed check. Whole tournaments simulated in one
    // test take 3–5 s alone and passed 15 s when other programs kept this
    // machine at four times its cores; nothing here is meant to come near 30 s.
    testTimeout: 30_000,
  },
});
