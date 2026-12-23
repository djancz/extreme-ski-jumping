import type { RecordCell } from '@esj/net';
import { t } from '../i18n.ts';

/**
 * M38 ghost fields (ADR-0015): server-verified multiplayer jumps (M34 ledger,
 * re-sim-validated) mixed into tournament/career boards as GUEST entries.
 * A ghost is a real recorded flight — the most honest opponent data the
 * game has — so guests never take cup slots: a stored jump owes the other
 * rounds of an event, and filling those in would invent results, exactly
 * what ADR-0015 forbids. Guests stand on the board as verified benchmarks;
 * beating one in qualification (same hill, same scoring) is a genuine win
 * and the career books it as such.
 *
 * Pure functions over the net client's per-hill ledger answers: nothing here
 * fetches, caches or mutates. The hillTop list arrives best-points-first
 * from the server; that order is trusted only for display, and the career
 * comparison uses ghostBestPoints over exactly these rows.
 */

export interface GhostEntry {
  pilot: string;
  distanceM: number;
  points: number;
  outcome: string;
}

const GUEST_LIMIT = 3;

export function ghostEntries(top: readonly RecordCell[] | undefined): GhostEntry[] {
  if (!top) return [];
  return top.slice(0, GUEST_LIMIT).map((r) => ({
    pilot: r.pilot,
    distanceM: r.distanceM,
    points: r.points,
    outcome: r.outcome,
  }));
}

/** The benchmark the player's qualification jump is compared against. */
export function ghostBestPoints(entries: readonly GhostEntry[]): number | null {
  return entries.length === 0 ? null : Math.max(...entries.map((e) => e.points));
}

/** One honest status line above the guest list: what the ledger says about
 *  THIS hill right now — jumps, none yet, or the server unreachable. */
export function ghostBoardNote(
  entries: readonly GhostEntry[],
  hillName: string,
  loaded: boolean,
  isQualification: boolean,
): string {
  if (entries.length > 0)
    return isQualification
      ? t('{n} verified MP jumps enter as guests — they cannot qualify', { n: entries.length })
      : t('Verified hill record from the multiplayer ledger');
  if (loaded) return t('No verified multiplayer jumps on {hill} yet', { hill: hillName });
  return t('Multiplayer history offline — ghost jumps unavailable');
}
