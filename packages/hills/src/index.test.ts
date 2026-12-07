import { describe, expect, it } from 'vitest';
import { HILLS_PACKAGE_VERSION } from './index.ts';

describe('@esj/hills placeholder', () => {
  it('exports a package version', () => {
    expect(HILLS_PACKAGE_VERSION).toBeTruthy();
  });
});
