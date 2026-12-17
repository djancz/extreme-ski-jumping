import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/src/**/*.test.ts'],
    environment: 'node',
    // The default 5 s is too tight for the simulation-heavy suites when 39
    // worker files compete for cores (M39 made this measurable: genuinely
    // idle-passing tests flaked at 4–6 s under load). Deliberate wall-clock
    // budgets, not hang cover-ups — the longest real test has its own value.
    testTimeout: 15_000,
  },
});
