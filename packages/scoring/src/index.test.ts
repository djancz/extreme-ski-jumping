import { describe, expect, it } from 'vitest';
import { SCORING_PACKAGE_VERSION } from './index.ts';

describe('@esj/scoring placeholder', () => {
  it('exports a package version', () => {
    expect(SCORING_PACKAGE_VERSION).toBeTruthy();
  });
});
