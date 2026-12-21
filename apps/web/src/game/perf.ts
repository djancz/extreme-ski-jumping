/**
 * M44 performance instrumentation: a bounded frame-segment recorder and
 * percentile stats over its retained samples. Pure and clock-injected —
 * tests drive it with a fake clock, the engine wires `performance.now()`.
 *
 * Honesty notes for everything derived from this module:
 * • Percentiles use the nearest-rank method on the retained ring (documented
 *   in perf.ts's report and quoted in the M44 record).
 * • Segment durations are CPU-side wall time on the host: valid for
 *   comparing JS costs before/after a change, NOT a GPU frame-time claim —
 *   headless Chromium here renders through software rasterization.
 */

export type PerfClock = () => number;

export interface SegmentStat {
  /** Frames (or samples) that contributed to this segment. */
  n: number;
  mean: number;
  /** Nearest-rank percentile over retained samples (ms / counts). */
  p50: number;
  p95: number;
  max: number;
}

/** Samples kept per segment — ~10 s at 60 fps, bounded memory by design. */
export const PERF_CAPACITY = 600;

interface Ring {
  data: Float64Array;
  write: number;
  filled: number;
}

/** Whole-frame duration pseudo-segment name, added by end(). */
export const FRAME_SEGMENT = 'frame';

export class FrameRecorder {
  private readonly rings = new Map<string, Ring>();
  private readonly clock: PerfClock;
  private open = false;
  private cursor = 0;
  private frameStart = 0;
  private current: string | null = null;

  /** Committed frames since the last reset(); not capped by capacity. */
  frames = 0;

  constructor(clock: PerfClock) {
    this.clock = clock;
  }

  /** Open a frame window. Calls outside a window are no-ops. */
  begin(): void {
    if (this.open) return;
    this.open = true;
    this.frameStart = this.clock();
    this.cursor = this.frameStart;
    this.current = null;
  }

  /** Close the open segment and start measuring `name`. */
  seg(name: string): void {
    if (!this.open) return;
    const now = this.clock();
    if (this.current !== null) this.push(this.current, now - this.cursor);
    this.current = name;
    this.cursor = now;
  }

  /** Record a non-duration sample (e.g. sim substeps this frame). */
  sample(name: string, value: number): void {
    if (!this.open) return;
    this.push(name, value);
  }

  /** Close the last segment and record the whole-frame duration. */
  end(): void {
    if (!this.open) return;
    this.open = false;
    const now = this.clock();
    if (this.current !== null) this.push(this.current, now - this.cursor);
    this.current = null;
    this.push(FRAME_SEGMENT, now - this.frameStart);
    this.frames++;
  }

  reset(): void {
    this.rings.clear();
    this.frames = 0;
    this.open = false;
    this.current = null;
  }

  private push(name: string, value: number): void {
    let ring = this.rings.get(name);
    if (!ring) {
      ring = { data: new Float64Array(PERF_CAPACITY), write: 0, filled: 0 };
      this.rings.set(name, ring);
    }
    ring.data[ring.write] = value;
    ring.write = (ring.write + 1) % PERF_CAPACITY;
    ring.filled = Math.min(ring.filled + 1, PERF_CAPACITY);
  }

  /** Stats over the RETAINED samples (last PERF_CAPACITY per segment). */
  report(): { frames: number; segments: Record<string, SegmentStat> } {
    const segments: Record<string, SegmentStat> = {};
    for (const [name, ring] of this.rings) {
      const live = Array.from(ring.data.subarray(0, ring.filled));
      segments[name] = statFrom(live);
    }
    return { frames: this.frames, segments };
  }
}

/** Nearest-rank percentiles: p(k) = the smallest sample s with ≥k% ≤ s. */
export function statFrom(samples: readonly number[]): SegmentStat {
  const n = samples.length;
  if (n === 0) return { n: 0, mean: 0, p50: 0, p95: 0, max: 0 };
  let sum = 0;
  let max = samples[0]!;
  for (const s of samples) {
    sum += s;
    if (s > max) max = s;
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = (p: number): number => sorted[Math.max(0, Math.ceil(p * n) - 1)]!;
  return { n, mean: sum / n, p50: rank(0.5), p95: rank(0.95), max };
}
