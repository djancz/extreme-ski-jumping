/**
 * Test utility: genuine `esj-replay-v1` documents driven through the
 * production sim + recorder, exactly like a real jump. Needed because M31
 * validation re-simulates documents — synthetic fixtures can't pass it by
 * design, so honest tests need honest jumps.
 */
import { buildHill, getHill } from '@esj/hills';
import { hashString } from '@esj/shared';
import {
  configHashString,
  decodeReplay,
  encodeReplay,
  quantizeCommand,
  ReplayRecorder,
  type ReplayFile,
} from '@esj/replay';
import {
  ABILITY_KEYS,
  abilityTag,
  createSimulation,
  type Abilities,
  type PlayerCommand,
  type ProfileId,
} from '@esj/sim';
import type { ScoreClaim } from '@esj/net';

const RAD_TO_DEG = 180 / Math.PI;

export interface GenuineJump {
  json: string;
  file: ReplayFile;
  /** The observables a client would legitimately claim for this jump. */
  claim: ScoreClaim;
  assist: string;
}

export function genuineJump(
  opts: {
    hillId?: string;
    profileId?: ProfileId;
    assist?: 'off' | 'standard' | 'beginner';
    seed?: number;
    abilities?: Abilities;
    /** 'sine' flies actively (safe margins); 'hold' lands borderline;
     *  'saw' is a determined human keyboard: full pitch reversals ~4×/s
     *  with pulsing V — the flight the Phase-4 gate refusal was about;
     *  'balance' holds a Sport flight with an analogue (mouse) weight shift. */
    policy?: 'sine' | 'hold' | 'saw' | 'balance';
  } = {},
): GenuineJump {
  const hillId = opts.hillId ?? 'proto-100';
  const profileId = opts.profileId ?? 'realistic';
  const assist = opts.assist ?? 'off';
  const policy = opts.policy ?? 'sine';
  const seed = opts.seed ?? 1;
  const hill = getHill(hillId);
  const windSeed = 1000 + seed;
  const { abilities } = opts;
  const sim = createSimulation({ hill, profileId, windSeed, tickRateHz: 240, assist, abilities });
  const rec = new ReplayRecorder(
    {
      hillId,
      profileId,
      tickRateHz: 240,
      snapshotEveryTicks: 60,
      windSeed,
      configHash: hashString(
        configHashString({
          hillId,
          profileId,
          tickRateHz: 240,
          windSeed,
          assist,
          abilities: abilityTag(abilities),
        }),
      ),
      ...(abilities ? { abilities: ABILITY_KEYS.map((k) => abilities[k]) } : {}),
    },
    60,
  );
  const edgeS = buildHill(hill).poly.marks.tableEdgeS;
  let launched = false;
  let outcome = 'unknown';
  const flight: ScoreClaim['flight'] = [];
  for (let tick = 1; tick <= 60 * 240; tick++) {
    const pre = sim.getState();
    let cmd: PlayerCommand = {
      crouch: !launched && pre.phase === 'inrun',
      pitch: 0,
      vOpen: 0,
      telemark: false,
    };
    if (!launched && pre.phase === 'inrun' && pre.trackS >= edgeS - 3) {
      cmd.takeoff = true;
      launched = true;
    }
    if (pre.phase === 'flight') {
      cmd.pitch =
        policy === 'sine'
          ? Math.sin(tick / 40) * 0.5
          : policy === 'saw'
            ? tick % 96 < 48
              ? 1
              : -1
            : 0;
      if (policy === 'balance')
        cmd.pitch = Math.max(
          -1,
          Math.min(1, -((pre.balanceDeg ?? 0) + 0.3 * (pre.balanceRateDegS ?? 0)) / 6),
        );
      cmd.vOpen =
        policy === 'sine' || policy === 'balance'
          ? 1
          : policy === 'saw'
            ? tick % 48 < 24
              ? 1
              : 0
            : 0.4;
      cmd.telemark = pre.heightAboveSurfaceM < 3;
      if (tick % 4 === 0)
        flight.push({ alphaDeg: pre.alphaRad * RAD_TO_DEG, wobble: pre.wobble, vOpen: pre.vOpen });
    }
    cmd = quantizeCommand(cmd);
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
  const json = encodeReplay(rec.finish({ distanceM: st.distanceM, outcome }));
  const file = decodeReplay(json);
  const landing = file.events.find((e) => e.kind === 'landing');
  if (!landing || landing.kind !== 'landing') throw new Error('genuine jump never landed');
  return {
    json,
    file,
    claim: {
      distanceM: landing.distanceM,
      outcome: landing.outcome,
      telemarkQuality: landing.telemarkQuality,
      flight,
      avgWindMs: 1.1,
      seed: 2000 + seed,
    },
    assist,
  };
}
