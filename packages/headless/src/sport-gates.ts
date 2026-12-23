import { HILL_CATALOG, type HillDefinition } from '@esj/hills';
import type { ProfileId } from '@esj/sim';
import { runJumpOnHill, type RunOptions } from './runner.ts';

/**
 * Sport profile gates (Phase 8, ADR-0017): what the balance game must feel
 * like, as numbers. Shared by `cli.ts check`, the unit tests and tuning runs.
 */
export interface PilotStats {
  n: number;
  /** Share of jumps ending on the snow (fall or crash), 0..1. */
  fallRate: number;
  /** Share that lost balance in the air, 0..1. */
  tumbleRate: number;
  telemarkRate: number;
  medianM: number;
  /** Median distance of the jumps that stood, or NaN when none did. */
  standingMedianM: number;
}

const median = (v: number[]): number =>
  v.length === 0 ? Number.NaN : [...v].sort((a, b) => a - b)[v.length >> 1]!;

/** Fly `n` jumps with different winds and pilot seeds; pure and repeatable. */
export function pilotStats(
  hill: HillDefinition,
  n: number,
  opts: Partial<RunOptions> = {},
  profileId: ProfileId = 'sport',
): PilotStats {
  let falls = 0;
  let tumbles = 0;
  let telemarks = 0;
  const all: number[] = [];
  const standing: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId,
      telemetryEvery: 100_000,
      windSeed: 1000 + i * 17,
      seed: 50 + i,
      ...opts,
    });
    const land = r.events.find((e) => e.kind === 'landing');
    const down = land?.kind !== 'landing' || land.outcome === 'fall' || land.outcome === 'crash';
    if (down) falls++;
    else standing.push(r.distanceM);
    if (r.events.some((e) => e.kind === 'tumble')) tumbles++;
    if (land?.kind === 'landing' && land.outcome === 'telemark') telemarks++;
    all.push(r.distanceM);
  }
  return {
    n,
    fallRate: falls / n,
    tumbleRate: tumbles / n,
    telemarkRate: telemarks / n,
    medianM: median(all),
    standingMedianM: median(standing),
  };
}

export function catalogHill(id: string): HillDefinition {
  return HILL_CATALOG[id]!;
}

/** Real-size hills the distance and balance targets apply to. */
export const SPORT_GATE_HILLS: readonly string[] = Object.values(HILL_CATALOG)
  .filter((h) => h.category === 'normal' || h.category === 'large' || h.category === 'flying')
  .map((h) => h.id);

/**
 * Check the Sport targets (Phase 8 plan). `n` jumps per pilot and hill; returns
 * one readable line per miss, empty when everything holds.
 */
export function sportGateFailures(
  n: number,
  log: (line: string) => void = () => {},
  hills: readonly string[] = SPORT_GATE_HILLS,
): string[] {
  const out: string[] = [];
  const pc = (v: number): string => `${(v * 100).toFixed(0)} %`;
  const need = (ok: boolean, msg: string): void => {
    if (!ok) out.push(msg);
  };
  const human = { humanKeyboard: {}, skill: { timingSigmaM: 1.2 } };
  const idle = { noPress: true, handsOff: true };

  for (const id of hills) {
    const h = catalogHill(id);
    const ideal = pilotStats(h, n);
    const none = pilotStats(h, n, idle);
    const hum = pilotStats(h, n, human);
    const rel = ideal.medianM / h.hsM - 1;
    log(
      `· sport ${id.padEnd(18)} ideal ${ideal.medianM.toFixed(0)} m (${pc(rel)} of HS), ` +
        `falls: ideal ${pc(ideal.fallRate)}, no input ${pc(none.fallRate)}, human ${pc(hum.fallRate)}`,
    );
    need(ideal.fallRate === 0, `${id}: the ideal pilot fell in ${pc(ideal.fallRate)}`);
    need(rel >= -0.08 && rel <= 0.03, `${id}: ideal median ${pc(rel)} of HS, outside −8…+3 %`);
    need(none.fallRate >= 0.8, `${id}: no input stands in ${pc(1 - none.fallRate)}, want ≤ 20 %`);
    const cap = h.category === 'flying' ? 0.25 : 0.1;
    need(hum.fallRate <= cap, `${id}: human falls ${pc(hum.fallRate)}, want ≤ ${pc(cap)}`);
    const help = pilotStats(h, n, { handsOff: true, assist: 'beginner' });
    need(help.fallRate === 0, `${id}: Beginner without input falls in ${pc(help.fallRate)}`);
  }

  const rookie = pilotStats(catalogHill('rookie-valley'), n, idle);
  need(rookie.fallRate <= 0.1, `rookie-valley: no input falls in ${pc(rookie.fallRate)}`);

  const at = (ms: number): number =>
    pilotStats(catalogHill('proto-100'), n, { timingOffsetM: (ms / 1000) * 25.5 }).medianM;
  const base = at(0);
  for (const ms of [-100, 100]) {
    const loss = 1 - at(ms) / base;
    log(`· sport takeoff ${ms > 0 ? '+' : '−'}100 ms costs ${pc(loss)}`);
    need(loss >= 0.05 && loss <= 0.15, `takeoff ${ms} ms costs ${pc(loss)}, want 5–15 %`);
  }
  return out;
}
