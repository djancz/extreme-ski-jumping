import { describe, expect, it } from 'vitest';
import { REPLAY_PACKAGE_VERSION } from './index.ts';

describe('@esj/replay placeholder', () => {
  it('exports a package version', () => {
    expect(REPLAY_PACKAGE_VERSION).toBeTruthy();
  });
});
