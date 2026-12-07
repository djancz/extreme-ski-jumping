import { describe, expect, it } from 'vitest';
import { HEADLESS_PACKAGE_VERSION } from './index.ts';

describe('@esj/headless placeholder', () => {
  it('exports a package version', () => {
    expect(HEADLESS_PACKAGE_VERSION).toBeTruthy();
  });
});
