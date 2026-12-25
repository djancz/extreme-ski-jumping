/**
 * M31 tolerance evidence generator (ADR-0014).
 *
 * Drives genuine jumps through the PRODUCTION path — real sim + real
 * ReplayRecorder across hills, profiles, assist levels and pilot policies —
 * then runs `runResim` over every document and prints the largest observed
 * divergences. Those maxima (with margin) are what @esj/resim ships as
 * tolerances; changing physics means re-running this before touching them.
 *
 * Run: pnpm --filter @esj/server measure:resim
 * (Cross-engine numbers — Chromium-recorded jumps re-simmed by Node — are
 * measured by the match E2E through the same gate and quoted in the docs.)
 */
import { buildHill, getHill, HILL_CATALOG } from '@esj/hills';
import { hashString } from '@esj/shared';
import { configHashString, decodeReplay, encodeReplay, ReplayRecorder } from '@esj/replay';
import { createSimulation, PROFILE_IDS, type PlayerCommand, type ProfileId } from '@esj/sim';
import { RESIM_MAX_HS_M, runResim } from '@esj/resim';

const HELIUM: PlayerCommand = { crouch: false, pitch: 0, vOpen: 0, telemark: false };

function jump(
  profileId: ProfileId,
  assist: string,
  hillId: string,
  seed: number,
  policy: 'sine' | 'hold' | 'late',
): string {
  const hill = getHill(hillId);
  const windSeed = 1000 + seed;
  const sim = createSimulation({
    hill,
    profileId,
    windSeed,
    tickRateHz: 240,
    assist: assist as 'off' | 'standard' | 'beginner',
  });
  const rec = new ReplayRecorder(
    {
      hillId,
      profileId,
      tickRateHz: 240,
      snapshotEveryTicks: 60,
      windSeed,
      configHash: hashString(
        configHashString({ hillId, profileId, tickRateHz: 240, windSeed, assist }),
      ),
    },
    60,
  );
  const edgeS = buildHill(hill).poly.marks.tableEdgeS;
  let launched = false;
  let outcome = 'unknown';
  for (let tick = 1; tick <= 60 * 240; tick++) {
    const pre = sim.getState();
    const cmd: PlayerCommand = { ...HELIUM, crouch: !launched && pre.phase === 'inrun' };
    if (!launched && pre.phase === 'inrun') {
      const early = policy === 'late' ? 1 : policy === 'hold' ? 6 : 3;
      if (pre.trackS >= edgeS - early) {
        cmd.takeoff = true;
        launched = true;
      }
    }
    if (pre.phase === 'flight') {
      cmd.pitch = policy === 'sine' ? Math.sin(tick / 40) * 0.5 : policy === 'late' ? 0.25 : 0;
      cmd.vOpen = policy === 'sine' ? 1 : 0.4;
      cmd.telemark = pre.heightAboveSurfaceM < 3;
    }
    rec.command(tick, cmd);
    sim.pushCommand(tick, cmd);
    sim.step(1);
    rec.tick(sim.getState());
    for (const e of sim.drainEvents()) {
      rec.event(e);
      if (e.kind === 'landing') outcome = e.outcome;
    }
    if (sim.getState().phase === 'stopped') break;
  }
  const st = sim.getState();
  return encodeReplay(rec.finish({ distanceM: st.distanceM, outcome }));
}

let max = {
  landingDistanceM: 0,
  telemarkQuality: 0,
  snapshotPosM: 0,
  snapshotSpeedMs: 0,
  snapshotAlphaRad: 0,
  snapshotStyle: 0,
};
let runs = 0;
let failures = 0;
let verdictFlips = 0; // borderline discrete calls — legal per verdict authority
const profiles: readonly ProfileId[] = PROFILE_IDS;
const assists = ['off', 'standard', 'beginner'];
const policies = ['sine', 'hold', 'late'] as const;
for (const hillId of Object.keys(HILL_CATALOG)) {
  if (HILL_CATALOG[hillId]!.hsM > RESIM_MAX_HS_M) continue; // refused by design
  for (const profileId of profiles) {
    for (const assist of assists) {
      for (const policy of policies) {
        runs++;
        const json = jump(profileId, assist, hillId, runs, policy);
        const file = decodeReplay(json); // strict codec, like the real submission path
        const res = runResim(file, { assist });
        if (!res.ok) {
          failures++;
          console.log(`FAIL ${hillId}/${profileId}/${assist}/${policy}: ${res.detail}`);
          continue;
        }
        max = {
          landingDistanceM: Math.max(max.landingDistanceM, res.deltas.landingDistanceM),
          telemarkQuality: Math.max(max.telemarkQuality, res.deltas.telemarkQuality),
          snapshotPosM: Math.max(max.snapshotPosM, res.deltas.snapshotPosM),
          snapshotSpeedMs: Math.max(max.snapshotSpeedMs, res.deltas.snapshotSpeedMs),
          snapshotAlphaRad: Math.max(max.snapshotAlphaRad, res.deltas.snapshotAlphaRad),
          snapshotStyle: Math.max(max.snapshotStyle, res.deltas.snapshotStyle),
        };
        // Diagnostics: who exceeds the shipped channel tolerances even a bit?
        if (
          res.deltas.snapshotSpeedMs > 0.01 ||
          res.deltas.snapshotPosM > 1e-3 ||
          res.deltas.snapshotAlphaRad > 1e-3
        )
          console.log(
            `WORST ${hillId}/${profileId}/${assist}/${policy}:`,
            JSON.stringify(res.deltas),
          );
        if (!res.deltas.outcomeEqual) verdictFlips++;
      }
    }
  }
}
console.log(`runs=${runs} anchor-or-sim failures=${failures} verdict flips=${verdictFlips}`);
console.log(JSON.stringify(max, null, 1));
