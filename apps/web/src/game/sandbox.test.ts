import { describe, expect, it } from 'vitest';
import {
  SANDBOX_DEFAULTS,
  SANDBOX_LIMITS,
  clampSandboxParam,
  loadSandboxParams,
  mergeSandbox,
  sandboxSimConfig,
  sandboxTag,
  saveSandboxParams,
} from './sandbox.ts';

describe('sandbox knobs (M27)', () => {
  it('clamps every knob into its labeled range and rejects NaN', () => {
    expect(clampSandboxParam('gravityScale', 0)).toBe(SANDBOX_LIMITS.gravityScale[0]);
    expect(clampSandboxParam('gravityScale', 99)).toBe(SANDBOX_LIMITS.gravityScale[1]);
    expect(clampSandboxParam('massKg', NaN)).toBe(SANDBOX_DEFAULTS.massKg);
    expect(clampSandboxParam('headwindMs', -40)).toBe(SANDBOX_LIMITS.headwindMs[0]);
  });

  it('merge patches only known numeric knobs, clamped', () => {
    const merged = mergeSandbox(SANDBOX_DEFAULTS, { gravityScale: 0.5, massKg: 1e6 });
    expect(merged.gravityScale).toBe(0.5);
    expect(merged.massKg).toBe(SANDBOX_LIMITS.massKg[1]);
    expect(merged.airDensityScale).toBe(1); // untouched
    expect(merged).not.toBe(SANDBOX_DEFAULTS); // no aliasing of the defaults
  });

  it('maps to sim config verbatim (labeled deviations, not silent edits)', () => {
    const cfg = sandboxSimConfig({
      gravityScale: 0.38,
      airDensityScale: 2,
      massKg: 90,
      headwindMs: -4.5,
    });
    expect(cfg.physicsOverrides).toEqual({ gravityScale: 0.38, airDensityScale: 2 });
    expect(cfg.massKg).toBe(90);
    expect(cfg.headwindMs).toBe(-4.5);
  });

  it('the hash tag is canonical and changes with every knob', () => {
    const a = sandboxTag(SANDBOX_DEFAULTS);
    expect(a).toBe('sb:g1.000:a1.000:m73.0:w0.0');
    expect(sandboxTag({ ...SANDBOX_DEFAULTS, headwindMs: 0.04 })).toBe(a); // quantized
    expect(sandboxTag({ ...SANDBOX_DEFAULTS, headwindMs: 0.06 })).not.toBe(a);
    expect(sandboxTag({ ...SANDBOX_DEFAULTS, gravityScale: 0.2 })).not.toBe(a);
  });

  it('persistence round-trips through the clamped load path (node: memory-only)', () => {
    saveSandboxParams({ gravityScale: 3, airDensityScale: 1, massKg: 60, headwindMs: 0 });
    const loaded = loadSandboxParams();
    // Node test env has no window → memory path; 3 was clamped at save input already
    // by callers, so loading must still produce a valid param set.
    expect(loaded.gravityScale).toBeGreaterThanOrEqual(SANDBOX_LIMITS.gravityScale[0]);
    expect(loaded.massKg).toBe(60);
  });
});
