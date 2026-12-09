import { mkdirSync, writeFileSync } from 'node:fs';
import { buildHill, proto100 } from '@esj/hills';
import { hashString } from '@esj/shared';
import { createSimulation, type PlayerCommand } from '@esj/sim';
import { configHashString, encodeReplay, ReplayRecorder } from '@esj/replay';

/**
 * Regenerates the cross-engine replay fixture used by the browser codec
 * suite (e2e/replay.spec.ts): a simulated proto-100 jump recorded through
 * the production recorder API, written as canonical esj-replay-v1 JSON.
 *
 * Run: `pnpm --filter @esj/headless fixture:replay`
 *
 * The fixture itself need not be engine-independent (a generated artifact,
 * like a golden test image) — what the E2E asserts is that every engine
 * reads and re-writes *these bytes* identically, which is exactly the
 * Phase 3 exit contract: playback is file-content-stable, never a
 * re-simulation.
 */

const out = new URL('../../../e2e/fixtures/replay-proto100.json', import.meta.url);

const windSeed = 7;
const sim = createSimulation({
  hill: proto100,
  profileId: 'realistic',
  windSeed,
  tickRateHz: 240,
});
const rec = new ReplayRecorder(
  {
    hillId: proto100.id,
    profileId: 'realistic',
    tickRateHz: 240,
    snapshotEveryTicks: 60,
    windSeed,
    configHash: hashString(
      configHashString({
        hillId: proto100.id,
        profileId: 'realistic',
        tickRateHz: 240,
        windSeed,
      }),
    ),
  },
  60,
);

const edgeS = buildHill(proto100).poly.marks.tableEdgeS;
let launched = false;
let outcome = 'unknown';
for (let tick = 1; tick <= 40 * 240; tick++) {
  const pre = sim.getState();
  const cmd: PlayerCommand = {
    crouch: !launched,
    pitch: launched ? Math.sin(tick / 40) * 0.5 : 0,
    vOpen: launched ? 1 : 0,
    telemark: pre.phase === 'flight' && pre.heightAboveSurfaceM < 3,
  };
  if (!launched && pre.trackS >= edgeS - 3) {
    cmd.takeoff = true;
    launched = true;
  }
  rec.command(tick, cmd);
  sim.pushCommand(tick, cmd);
  sim.step(1);
  const st = sim.getState();
  rec.tick(st);
  for (const e of sim.drainEvents()) {
    rec.event(e);
    if (e.kind === 'landing') outcome = e.outcome;
  }
  if (st.phase === 'stopped') break;
}
const file = rec.finish({ distanceM: sim.getState().distanceM, outcome });
const json = encodeReplay(file);
mkdirSync(new URL('../../../e2e/fixtures/', import.meta.url), { recursive: true });
writeFileSync(out, json);
console.log(
  `fixture: ${String(file.totalTicks)} ticks, ${String(file.snapshots.length)} snapshots, ` +
    `${String(file.commands.length)} runs, ${String(json.length)} bytes → e2e/fixtures/replay-proto100.json`,
);
