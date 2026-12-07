import { describe, expect, it } from 'vitest';
import { SIM_PACKAGE_VERSION } from './index.ts';

describe('@esj/sim placeholder', () => {
  it('exports a package version', () => {
    expect(SIM_PACKAGE_VERSION).toBeTruthy();
  });
});
