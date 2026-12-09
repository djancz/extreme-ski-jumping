/**
 * Extreme Mode (M27): curated challenges on the fictional and flying hills.
 * Pure module — ladder filtering and judging only.
 *
 * The challenge is never an invented number: the target is the best jump the
 * deterministic legend-tier rival field flies on that exact hill (the same
 * `buildMeet` field the competition modes use, pinned to jumpIndex 0), so the
 * bar is real physics on real geometry. Everything extreme-mode jumps produce
 * is quarantined from the record boards (records.isQuarantined) — The Abyss
 * does not belong on the realistic medal shelf.
 */

import type { HillDefinition } from '@esj/hills';
import type { ProfileId } from '@esj/sim';
import { buildMeet } from './meet.ts';

export interface ExtremeChallenge {
  /** The legend rival whose recorded jump sets the bar. */
  rivalName: string;
  /** Beat this distance *and* stick the telemark. */
  targetM: number;
  label: string;
}

export interface ExtremeVerdict {
  pass: boolean;
  label: string;
}

/** The ladder: flying hills and the fictional extremes, smallest first. */
export function isExtremeLadderHill(h: Pick<HillDefinition, 'category'>): boolean {
  return h.category === 'flying' || h.category === 'extreme';
}

export function extremeLadder(hills: readonly HillDefinition[]): HillDefinition[] {
  return hills
    .filter(isExtremeLadderHill)
    .sort((a, b) => a.hsM - b.hsM || a.id.localeCompare(b.id));
}

/** The bar for one hill+profile, computed from the deterministic legend field. */
export function challengeFor(hill: HillDefinition, profileId: ProfileId): ExtremeChallenge {
  const field = buildMeet(hill, profileId, 0, 'legend');
  let top = field[0]!;
  for (const r of field) if (r.distanceM > top.distanceM) top = r;
  return {
    rivalName: top.name,
    targetM: top.distanceM,
    label: `Beat ${top.name}'s ${top.distanceM.toFixed(1)} m — and telemark it`,
  };
}

export function judgeChallenge(
  ch: ExtremeChallenge,
  jump: { distanceM: number; outcome: string },
): ExtremeVerdict {
  const beat = jump.distanceM > ch.targetM;
  const telemark = jump.outcome === 'telemark';
  if (beat && telemark)
    return {
      pass: true,
      label: `Challenge beaten — ${jump.distanceM.toFixed(1)} m past ${ch.rivalName}`,
    };
  if (beat)
    return {
      pass: false,
      label: `${jump.distanceM.toFixed(1)} m clears the bar, but no telemark — not the full challenge`,
    };
  if (jump.outcome === 'fall' || jump.outcome === 'crash' || jump.outcome === 'jump-out')
    return { pass: false, label: `Down — ${ch.rivalName} still holds ${ch.targetM.toFixed(1)} m` };
  return {
    pass: false,
    label: `${(ch.targetM - jump.distanceM).toFixed(1)} m short of ${ch.rivalName}`,
  };
}
