import { describe, expect, it } from 'vitest';
import { hashString } from '@esj/shared';
import { runJump, type RunOptions } from './runner.ts';

/**
 * Phase 8 freeze: the balance dynamics live in an optional profile block, so
 * the profiles without it must fly EXACTLY as they did before — records,
 * replays and server re-simulation of old jumps depend on it. Each number is
 * a fingerprint of a whole jump (every 4th tick, quantized to 1e-6 like the
 * replay codec), taken before the balance code existed.
 *
 * A changed fingerprint means the physics of a frozen profile moved. Do not
 * re-pin it to make the test pass unless that change is the point.
 */
const HILLS = ['rookie-valley', 'proto-100', 'oberstdorf-137', 'planica-240'] as const;
const PROFILES = ['realistic', 'arcade', 'extreme'] as const;
const PILOTS: Record<string, Partial<RunOptions>> = {
  ideal: {},
  sloppy: {
    skill: { timingSigmaM: 2, alphaSigmaDeg: 3 },
    seed: 7,
    windSeed: 99,
    assist: 'standard',
  },
  human: { humanKeyboard: {}, seed: 3, windSeed: 5 },
};

function fingerprint(opts: RunOptions): number {
  const r = runJump({ ...opts, telemetryEvery: 4 });
  const q = (v: number): number => Math.round(v * 1e6) / 1e6;
  const rows = r.telemetry.map((t) =>
    [t.tick, t.phase, t.x, t.y, t.vx, t.vy, t.speed, t.alphaDeg, t.pitchDeg, t.wobble, t.gap]
      .map((v) => (typeof v === 'number' ? q(v) : v))
      .join(),
  );
  return hashString(`${r.outcome}|${q(r.distanceM)}|${rows.join(';')}`);
}

const FROZEN: Record<string, number> = {
  'rookie-valley/realistic/ideal': 426524814,
  'rookie-valley/realistic/sloppy': 644738739,
  'rookie-valley/realistic/human': 711759228,
  'rookie-valley/arcade/ideal': 3688600621,
  'rookie-valley/arcade/sloppy': 172321973,
  'rookie-valley/arcade/human': 77406527,
  'rookie-valley/extreme/ideal': 426524814,
  'rookie-valley/extreme/sloppy': 644738739,
  'rookie-valley/extreme/human': 711759228,
  'proto-100/realistic/ideal': 4155302094,
  'proto-100/realistic/sloppy': 2520304259,
  'proto-100/realistic/human': 226551240,
  'proto-100/arcade/ideal': 716102730,
  'proto-100/arcade/sloppy': 2391695198,
  'proto-100/arcade/human': 2095889134,
  'proto-100/extreme/ideal': 4155302094,
  'proto-100/extreme/sloppy': 2520304259,
  'proto-100/extreme/human': 226551240,
  'oberstdorf-137/realistic/ideal': 3640286485,
  'oberstdorf-137/realistic/sloppy': 1315757400,
  'oberstdorf-137/realistic/human': 1878525097,
  'oberstdorf-137/arcade/ideal': 1249685423,
  'oberstdorf-137/arcade/sloppy': 1205698076,
  'oberstdorf-137/arcade/human': 167874832,
  'oberstdorf-137/extreme/ideal': 3640286485,
  'oberstdorf-137/extreme/sloppy': 1315757400,
  'oberstdorf-137/extreme/human': 1878525097,
  'planica-240/realistic/ideal': 1094844560,
  'planica-240/realistic/sloppy': 4267230391,
  'planica-240/realistic/human': 3501234192,
  'planica-240/arcade/ideal': 1067663858,
  'planica-240/arcade/sloppy': 2753953564,
  'planica-240/arcade/human': 632217753,
  'planica-240/extreme/ideal': 1094844560,
  'planica-240/extreme/sloppy': 4267230391,
  'planica-240/extreme/human': 3501234192,
};

describe('profiles without balance dynamics are frozen (Phase 8)', () => {
  for (const hillId of HILLS)
    for (const profileId of PROFILES)
      for (const [pilot, o] of Object.entries(PILOTS)) {
        const key = `${hillId}/${profileId}/${pilot}`;
        it(key, () => {
          expect(fingerprint({ hillId, profileId, ...o })).toBe(FROZEN[key]);
        });
      }
});
