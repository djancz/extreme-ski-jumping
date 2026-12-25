/**
 * Headless simulation CLI (Node-native TypeScript):
 *   node packages/headless/src/cli.ts jump --hill proto-100 [--profile arcade] [--csv out.csv]
 *   node packages/headless/src/cli.ts sweep [--hill proto-100]
 *   node packages/headless/src/cli.ts profiles     # tuning data + deviation labels
 *   node packages/headless/src/cli.ts check        # calibration gates (--hills a,b)
 *   node packages/headless/src/cli.ts fuzz --count 10000
 *   node packages/headless/src/cli.ts gen --count 100   # procedural-hill sweep (M39)
 *   node packages/headless/src/cli.ts gates        # what a lower start gate costs (--hills a,b)
 *   node packages/headless/src/cli.ts wind         # what the wind of a flight is worth (--hills a,b)
 */
import { writeFileSync } from 'node:fs';
import { generateHill, HILL_CATALOG, getHill } from '@esj/hills';
import { createRng } from '@esj/shared';
import { cloneProfile, PROFILES, tuningLabels, type ProfileId, type TuningProfile } from '@esj/sim';
import { calibrateGeneratedHill } from './generate.ts';
import { runJump, runJumpOnHill, telemetryToCsv, type JumpResult } from './runner.ts';
import { sportGateFailures } from './sport-gates.ts';
import { gateSlope } from './start-gates.ts';
import { windSamples, windSlope } from './wind-slopes.ts';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

function fmt(r: JumpResult): string {
  return (
    `${r.hillId.padEnd(14)} exit=${r.exitSpeedMs?.toFixed(2) ?? '—'} ` +
    `dist=${r.distanceM.toFixed(1).padStart(7)} flight=${r.timeOfFlightS?.toFixed(2) ?? '—'} ` +
    `maxV=${r.maxSpeedMs.toFixed(1)} ${r.outcome}${r.crashed ? ' ⚠' : ''}`
  );
}

function profileClone(patch: (p: TuningProfile) => void): TuningProfile {
  const p = cloneProfile(PROFILES.realistic);
  patch(p);
  return p;
}

const CALIB_TARGETS = {
  proto100: { hillId: 'proto-100', exitMin: 24, exitMax: 25.5, flightMin: 3.6, flightMax: 4.8 },
  vikersund240: {
    hillId: 'vikersund-240',
    exitMin: 27.5,
    exitMax: 29.5,
    flightMin: 6.6,
    flightMax: 8.6,
  },
};

/** The table of `packages/hills/src/wind-slopes.ts`: metres per m/s of headwind. */
function cmdWind(): void {
  const only = arg('hills')?.split(',');
  for (const h of Object.values(HILL_CATALOG))
    if ((!only || only.includes(h.id)) && h.hsM <= 260)
      console.log(
        `  '${h.id}': ${windSlope(windSamples(h, Number(arg('count', '400')))).toFixed(2)},`,
      );
}

/** The table of `packages/hills/src/start-gates.ts`: metres of distance per metre of inrun. */
function cmdStartGates(): void {
  const only = arg('hills')?.split(',');
  for (const h of Object.values(HILL_CATALOG))
    if ((!only || only.includes(h.id)) && h.hsM <= 260)
      console.log(`  '${h.id}': ${gateSlope(h, Number(arg('count', '200'))).toFixed(2)},`);
}

function cmdJump(): void {
  const hillId = arg('hill', 'proto-100')!;
  const profileId = (arg('profile', 'realistic') ?? 'realistic') as ProfileId;
  const gravity = arg('gravity') ? Number(arg('gravity')) : undefined;
  const res = runJump({ hillId, profileId, gravityScale: gravity });
  const labels = tuningLabels(PROFILES[profileId]!, { gravityScale: gravity });
  console.log(`config: hill=${hillId} profile=${profileId}`);
  for (const l of labels) console.log(`  ! ${l}`);
  if (!labels.length) console.log('  honest physics (record-legal)');
  console.log(fmt(res));
  for (const e of res.events) console.log(' ', JSON.stringify(e));
  const csv = arg('csv');
  if (csv) {
    writeFileSync(csv, telemetryToCsv(res.telemetry));
    console.log(`telemetry → ${csv} (${res.telemetry.length} rows)`);
  }
}

function cmdSweep(): void {
  // Grid over lift × drag × comfort center on the calibration hills.
  const hills = ['proto-100', 'vikersund-240'];
  const lifts = (arg('lifts') ?? '0.85,0.95,1.05').split(',').map(Number);
  const drags = (arg('drags') ?? '1.1,1.3,1.5').split(',').map(Number);
  const comfort = (arg('alphas') ?? '16,19,22').split(',').map(Number);
  for (const liftScale of lifts) {
    for (const dragScale of drags) {
      for (const ac of comfort) {
        const profile = profileClone((p) => {
          p.liftScale = liftScale;
          p.dragScale = dragScale;
          p.stability.comfortCenterDeg = ac;
        });
        const parts = hills.map((id) => fmt(runJump({ hillId: id, profile })));
        console.log(
          `L=${liftScale.toFixed(2)} D=${dragScale.toFixed(2)} αc=${ac}  ${parts.join('   ')}`,
        );
      }
    }
  }
}

function cmdCheck(): void {
  const failures: string[] = [];
  const check = (name: keyof typeof CALIB_TARGETS): void => {
    const t = CALIB_TARGETS[name];
    const hill = getHill(t.hillId);
    const r = runJump({ hillId: t.hillId });
    const exit = r.exitSpeedMs ?? 0;
    const flight = r.timeOfFlightS ?? 0;
    const distMin = hill.hsM * 0.92; // elite distance within HS ± 8 % (docs/physics.md §7)
    const distMax = hill.hsM * 1.08;
    if (exit < t.exitMin || exit > t.exitMax)
      failures.push(`${name}: exit ${exit.toFixed(2)} outside ${t.exitMin}–${t.exitMax}`);
    if (r.distanceM < distMin || r.distanceM > distMax)
      failures.push(
        `${name}: dist ${r.distanceM.toFixed(1)} outside ${distMin.toFixed(1)}–${distMax.toFixed(1)}`,
      );
    if (flight < t.flightMin || flight > t.flightMax)
      failures.push(`${name}: flight ${flight.toFixed(2)}s outside ${t.flightMin}–${t.flightMax}`);
    if (r.crashed) failures.push(`${name}: ideal jump crashed (${r.outcome})`);
    console.log(`· ${name}: ${fmt(r)}`);
  };
  check('proto100');
  check('vikersund240');

  // Takeoff timing sensitivity: ±100 ms must change distance by ≥ 2 %.
  const base = runJump({ hillId: 'proto-100' }).distanceM;
  const ms100M = 0.1 * 25.5; // 100 ms at exit speed ≈ 2.55 m
  const late = runJump({ hillId: 'proto-100', timingOffsetM: ms100M }).distanceM;
  const early = runJump({ hillId: 'proto-100', timingOffsetM: -ms100M }).distanceM;
  const sens = Math.min(Math.abs(late - base), Math.abs(early - base)) / base;
  console.log(
    `· timing sensitivity: early ${early.toFixed(1)} late ${late.toFixed(1)} rel ${sens.toFixed(3)}`,
  );
  if (sens < 0.02) failures.push(`timing sensitivity ${sens.toFixed(3)} < 0.02`);

  // Sport profile (Phase 8): balance, distance and timing targets.
  // `--hills a,b` checks a subset, so the catalog can be split over processes.
  const only = arg('hills')?.split(',');
  failures.push(...sportGateFailures(40, console.log, only));

  if (failures.length) {
    console.error('\nCALIBRATION GATES FAILED:');
    for (const f of failures) console.error('  ✗ ' + f);
    process.exit(1);
  }
  console.log('\nAll calibration gates passed.');
}

function cmdFuzz(): void {
  const count = Number(arg('count', '2000'));
  const hills = Object.keys(HILL_CATALOG);
  const rng = createRng(Number(arg('seed', '7')));
  let crashes = 0;
  let maxDist = 0;
  const t0 = Date.now();
  for (let i = 0; i < count; i++) {
    const hill = getHill(hills[i % hills.length]!);
    const skill = {
      timingSigmaM: rng.range(-4, 4),
      alphaSigmaDeg: rng.range(0, 14),
      alphaTargetDeg: rng.range(14, 40),
      telemarkSkipChance: rng.next() < 0.4 ? 1 : 0,
      telemarkGapM: rng.range(0.2, 3),
    };
    const r = runJumpOnHill(hill, {
      hillId: hill.id,
      windSeed: rng.nextU32(),
      skill,
      gravityScale: hill.id === 'abyss-5000' && i % 3 === 0 ? 0.3 : undefined,
    });
    const landed = r.events.some((e) => e.kind === 'landing');
    // Acceptance: finite state (enforced in sim), a landing occurred within the
    // horizon, plausible distance, and a stoppable outcome. Long sandbox
    // outruns (abyss) may still be sliding when the horizon ends — that's
    // physically fine as long as the jumper landed.
    if (!Number.isFinite(r.distanceM) || !landed) {
      console.error(`FAIL hill=${hill.id} seed=${i} outcome=${r.outcome} dist=${r.distanceM}`);
      process.exit(1);
    }
    if (r.distanceM > hill.hsM * 1.35 + 120) {
      console.error(
        `FAIL hill=${hill.id} seed=${i} absurd distance ${r.distanceM.toFixed(1)} (HS ${hill.hsM})`,
      );
      process.exit(1);
    }
    maxDist = Math.max(maxDist, r.distanceM);
    if (r.crashed) crashes++;
  }
  console.log(
    `fuzz ${count} jumps in ${((Date.now() - t0) / 1000).toFixed(1)}s — crash rate ${((100 * crashes) / count).toFixed(1)}%, max dist ${maxDist.toFixed(1)}`,
  );
}

function cmdProfiles(): void {
  // Tuning profiles as data + honest labels (M4 acceptance: every extreme/
  // arcade switch is named in config output).
  for (const id of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
    const p = PROFILES[id]!;
    console.log(
      `profile ${id}: liftScale=${p.liftScale.toFixed(3)} dragScale=${p.dragScale.toFixed(3)} gustScale=${p.wind.gustScale} takeoffTau=${p.takeoff.timingTauS}s fallAt=${p.landing.fallNormalMs}m/s gravityScale=${p.gravityScale}`,
    );
    const labels = tuningLabels(p, {});
    for (const l of labels) console.log(`  ! ${l}`);
    if (!labels.length) console.log('  baseline (honest physics, record-legal)');
  }
  for (const hill of Object.values(HILL_CATALOG)) {
    if (!hill.physics) continue;
    const labels = tuningLabels(PROFILES.realistic!, hill.physics);
    console.log(`hill ${hill.id}:`);
    for (const l of labels) console.log(`  ! ${l}`);
  }
}

function cmdGen(): void {
  // Procedural-hill playability sweep (M39): σ1.2 keyboard humans, realistic
  // profile, fixed per-seed protocol — the same model the tuning gates use.
  const count = Number(arg('count', '20'));
  const base = Number(arg('seed', '11'));
  const stride = Number(arg('stride', '7919'));
  let jumps = 0,
    crashed = 0,
    noFinish = 0,
    minExit = 99,
    maxExit = 0;
  const hillDev: number[] = [];
  const jumpDev: number[] = [];
  const devPcts: number[] = [];
  let tunedMax = 0,
    converged = 0,
    totalPasses = 0,
    tunedMinExit = 99,
    tunedMaxExit = 0;
  for (let i = 0; i < count; i++) {
    const seed = base + i * stride;
    const raw = generateHill(seed);
    const dists: number[] = [];
    for (let j = 0; j < 9; j++) {
      const r = runJumpOnHill(raw, {
        hillId: raw.id,
        profileId: 'realistic',
        seed: seed * 1000 + j,
        windSeed: seed * 7 + j,
        skill: { timingSigmaM: 1.2, alphaSigmaDeg: 1.2 },
        humanKeyboard: {},
      });
      jumps++;
      if (r.outcome === 'no-finish') noFinish++;
      if (r.crashed) crashed++;
      const st = r.state;
      if (!Number.isFinite(st.x) || !Number.isFinite(st.y)) {
        console.log(`!! NaN state on ${raw.id}`);
        process.exitCode = 1;
      }
      if (r.exitSpeedMs) {
        minExit = Math.min(minExit, r.exitSpeedMs);
        maxExit = Math.max(maxExit, r.exitSpeedMs);
        const dv = ((r.distanceM - raw.kM) / raw.kM) * 100;
        jumpDev.push(Math.abs(dv));
        dists.push(r.distanceM);
      }
    }
    dists.sort((a, b) => a - b);
    hillDev.push(Math.abs(((dists[Math.floor(dists.length / 2)] ?? NaN) - raw.kM) / raw.kM) * 100);
    const tuned = calibrateGeneratedHill(seed);
    tunedMax = Math.max(tunedMax, Math.abs(tuned.medianDevPct));
    devPcts.push(Math.abs(tuned.medianDevPct));
    if (tuned.converged) converged++;
    totalPasses += tuned.passes;
    for (let j = 0; j < 3; j++) {
      const r = runJumpOnHill(tuned.hill, {
        hillId: tuned.hill.id,
        profileId: 'realistic',
        seed: seed * 31 + j,
        windSeed: seed * 17 + j,
        skill: { timingSigmaM: 1.2, alphaSigmaDeg: 1.2 },
        humanKeyboard: {},
      });
      if (r.exitSpeedMs) {
        tunedMinExit = Math.min(tunedMinExit, r.exitSpeedMs);
        tunedMaxExit = Math.max(tunedMaxExit, r.exitSpeedMs);
      }
    }
  }
  const q = (arr: number[], p: number): number => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
  };
  console.log(
    `procedural sweep (M39): ${count} hills × 9 σ1.2 keyboard-human jumps = ${jumps} jumps`,
  );
  console.log(
    `safety: ${crashed} crashes, ${noFinish} no-finish, exit ${minExit.toFixed(1)}–${maxExit.toFixed(1)} m/s`,
  );
  console.log(
    `placement UNTUNED: hill |median dev| max ${Math.max(...hillDev).toFixed(1)} % (p90 ${q(hillDev, 0.9).toFixed(1)}), per-jump p90 ${q(jumpDev, 0.9).toFixed(1)} %`,
  );
  console.log(
    `placement TUNED: max |median dev| ${tunedMax.toFixed(1)} %, converged ${converged}/${count}, avg passes ${(totalPasses / count).toFixed(2)}`,
  );
  console.log(
    `placement TUNED exit speeds: ${tunedMinExit.toFixed(1)}–${tunedMaxExit.toFixed(1)} m/s`,
  );
  console.log(
    `tuned |median dev| percentiles: p50 ${q(devPcts, 0.5).toFixed(1)} %, p90 ${q(devPcts, 0.9).toFixed(1)} %`,
  );
}

const command = process.argv[2] ?? 'help';
switch (command) {
  case 'jump':
    cmdJump();
    break;
  case 'sweep':
    cmdSweep();
    break;
  case 'profiles':
    cmdProfiles();
    break;
  case 'check':
    cmdCheck();
    break;
  case 'fuzz':
    cmdFuzz();
    break;
  case 'wind':
    cmdWind();
    break;
  case 'gates':
    cmdStartGates();
    break;
  case 'gen':
    cmdGen();
    break;
  default:
    console.log(
      'commands: jump | sweep | profiles | check | fuzz | gen\n' +
        '  (--hill, --profile, --csv, --gravity, --count, --seed, --stride, --lifts, --drags, --alphas)',
    );
}
