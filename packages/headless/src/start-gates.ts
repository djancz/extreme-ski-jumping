import { START_GATE_SLOPE, type HillDefinition } from '@esj/hills';
import { distancePoints, startGatePoints } from '@esj/scoring';
import { START_GATE_M } from '@esj/sim';
import { runJumpOnHill } from './runner.ts';

/**
 * What a lower start gate costs on a hill (Phase 18, ADR-0021). The same pilots jump in
 * the same winds from the top gate and from lower ones; `cli.ts gates` prints the
 * table kept in `packages/hills/src/start-gates.ts`.
 */
export interface GateSample {
  gate: number;
  meanM: number;
  exitMs: number;
  falls: number;
}

export function gateSamples(
  hill: HillDefinition,
  gates: readonly number[],
  n: number,
): GateSample[] {
  return gates.map((gate) => {
    let d = 0;
    let v = 0;
    let falls = 0;
    for (let i = 0; i < n; i++) {
      const r = runJumpOnHill(hill, {
        hillId: hill.id,
        profileId: 'sport',
        telemetryEvery: 100_000,
        seed: 100 + i,
        windSeed: 5000 + i,
        skill: { timingSigmaM: 1.2, alphaSigmaDeg: 1.4, telemarkSkipChance: 0 },
        start: { gate, waitTicks: 0, windMs: 0 },
      });
      d += r.distanceM / n;
      v += (r.exitSpeedMs ?? 0) / n;
      if (r.outcome === 'fall' || r.outcome === 'crash') falls++;
    }
    return { gate, meanM: d, exitMs: v, falls };
  });
}

/** Metres of distance lost per metre of inrun, over the first eight gates. */
export function gateSlope(hill: HillDefinition, n: number): number {
  const [top, low] = gateSamples(hill, [0, 8], n) as [GateSample, GateSample];
  return (top.meanM - low.meanM) / (8 * START_GATE_M);
}

/** Share of the total by which a lower gate changes the average score with its
 *  compensation counted: what `START_GATE_MARGIN` leaves on purpose, and errors. */
export function gateUnfairness(hill: HillDefinition, gate: number, n: number): number {
  const [top, low] = gateSamples(hill, [0, gate], n) as [GateSample, GateSample];
  const style = 54;
  const before = distancePoints(hill.kM, top.meanM) + style;
  const after =
    distancePoints(hill.kM, low.meanM) +
    style +
    startGatePoints(gate * START_GATE_M, hill.kM, START_GATE_SLOPE[hill.id]);
  return (after - before) / before;
}
