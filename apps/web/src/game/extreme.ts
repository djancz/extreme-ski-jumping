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
import { fx, t } from '../i18n.ts';

/** Hill size beyond which flights take minutes, not seconds (m). */
export const GIANT_HS_M = 400;

/** Hills a multiplayer room can fly. The server proves a jump by re-simulating
 *  it on another engine, and balance amplifies rounding too much over minutes
 *  (ADR-0017). */
export function isRoomHill(h: Pick<HillDefinition, 'hsM'>): boolean {
  return h.hsM <= GIANT_HS_M;
}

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

/** The bar in one sentence, in the language on screen. */
export function challengeLabel(rivalName: string, targetM: number): string {
  return t("Beat {name}'s {m} m — and telemark it", { name: rivalName, m: fx(targetM, 1) });
}

/** The bar for one hill+profile, computed from the deterministic legend field. */
export function challengeFor(hill: HillDefinition, profileId: ProfileId): ExtremeChallenge {
  // A giant hill keeps a rival in the air for minutes: fly only the best one.
  const field = buildMeet(hill, profileId, 0, 'legend', hill.hsM > GIANT_HS_M ? 1 : undefined);
  let top = field[0]!;
  for (const r of field) if (r.distanceM > top.distanceM) top = r;
  return {
    rivalName: top.name,
    targetM: top.distanceM,
    label: challengeLabel(top.name, top.distanceM),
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
      label: t('Challenge beaten — {m} m past {name}', {
        m: fx(jump.distanceM, 1),
        name: ch.rivalName,
      }),
    };
  if (beat)
    return {
      pass: false,
      label: t('{m} m clears the bar, but no telemark — not the full challenge', {
        m: fx(jump.distanceM, 1),
      }),
    };
  if (jump.outcome === 'fall' || jump.outcome === 'crash' || jump.outcome === 'jump-out')
    return {
      pass: false,
      label: t('Down — {name} still holds {m} m', {
        name: ch.rivalName,
        m: fx(ch.targetM, 1),
      }),
    };
  return {
    pass: false,
    label: t('{m} m short of {name}', {
      m: fx(ch.targetM - jump.distanceM, 1),
      name: ch.rivalName,
    }),
  };
}

/** "2 km!" while the jumper passes a billboard of a giant hill, else null. */
export function mileReached(flownM: number, hsM: number): string | null {
  const mile = hsM >= 2000 ? 1000 : 250;
  const past = flownM % mile;
  if (flownM < mile || past > 70) return null;
  const at = Math.floor(flownM / mile) * mile;
  return at % 1000 === 0 ? `${at / 1000} km!` : `${at} m!`;
}
