import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // TypeScript's compiler already handles undefined identifiers.
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Browser code (game client UI, renderer, audio).
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Node-side code: headless tooling, servers, config files.
    files: ['packages/headless/**/*.ts', 'apps/server/**/*.ts', '**/*.config.ts', '**/*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Playwright E2E: browser page objects + Node test context.
    files: ['e2e/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
);
