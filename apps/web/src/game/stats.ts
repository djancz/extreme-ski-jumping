import { isRankedProfile, PROFILE_IDS } from '@esj/sim';
import { countsOverall } from './hillgroups.ts';
import {
  isCleanRecord,
  isCompetitiveRecord,
  isLowered,
  isOlderPoints,
  isQuarantined,
  isRankableRecord,
  type JumpRecordEntry,
} from './records.ts';
import { t } from '../i18n.ts';

/**
 * Record book (Phase 2 M21): honest aggregates over the local jump archive.
 * Pure — reads entries, never mutates, never touches storage or the sim.
 * Honesty rules (ADR-0007 + M27): medals are competitive-only (no assist, no
 * extreme/sandbox quarantine, profile shown as a tag); everything else stays
 * visible but tagged, in the history slot and the ledger.
 */

export interface StatsSummary {
  jumps: number;
  cleanJumps: number;
  assistedJumps: number;
  /** M27: extreme/sandbox jumps — kept as history, never ranked. */
  quarantinedJumps: number;
  telemarks: number;
  landings: number;
  jumpOuts: number;
  falls: number; // fall + crash
  totalDistanceM: number;
  /** Records rank only realistic + clean jumps (ADR-0007), so these do too. */
  longestRankedM: number | null;
  bestRankedPoints: number | null;
  hillsVisited: number;
}

export interface MedalRow {
  hillId: string;
  name: string;
  /** Competitive best per physics profile, in fixed profile order. */
  bests: JumpRecordEntry[];
  /** Best from a lower start gate, on the ranked profiles; its points include the
   *  compensation, so it stands beside the others, not among them. */
  lowered: JumpRecordEntry | null;
  /** Best by the scoring rules before the present ones (ADR-0024). */
  older: JumpRecordEntry | null;
  /** Best non-competitive jump (assist or quarantine) — dimmed and tagged. */
  historyBest: JumpRecordEntry | null;
}

export interface RecentRow {
  entry: JumpRecordEntry;
  hillName: string;
}

export interface StatsView {
  summary: StatsSummary;
  medals: MedalRow[];
  recent: RecentRow[];
}

const PROFILE_ORDER = PROFILE_IDS;

export function summarizeStats(entries: readonly JumpRecordEntry[]): StatsSummary {
  const s: StatsSummary = {
    jumps: entries.length,
    cleanJumps: 0,
    assistedJumps: 0,
    quarantinedJumps: 0,
    telemarks: 0,
    landings: 0,
    jumpOuts: 0,
    falls: 0,
    totalDistanceM: 0,
    longestRankedM: null,
    bestRankedPoints: null,
    hillsVisited: new Set(entries.map((e) => e.hillId)).size,
  };
  for (const e of entries) {
    if (isQuarantined(e)) s.quarantinedJumps++;
    else if (isCleanRecord(e)) s.cleanJumps++;
    else s.assistedJumps++;
    if (e.outcome === 'telemark') s.telemarks++;
    else if (e.outcome === 'landed') s.landings++;
    else if (e.outcome === 'jump-out') s.jumpOuts++;
    else s.falls++;
    s.totalDistanceM += e.distanceM;
    // ADR-0007: records — and therefore the headline stats — are clean, non-quarantined
    // jumps on a ranked profile (Sport or realistic) only.
    if (!isRankableRecord(e) || !isRankedProfile(e.profileId) || !countsOverall(e.hillId)) continue;
    if (s.longestRankedM === null || e.distanceM > s.longestRankedM) s.longestRankedM = e.distanceM;
    // Points with a gate compensation, or by older rules, are another scale.
    if (isLowered(e) || isOlderPoints(e)) continue;
    if (s.bestRankedPoints === null || e.points > s.bestRankedPoints) s.bestRankedPoints = e.points;
  }
  return s;
}

/** Best clean entry per hill, split by profile — an arcade jump never
 *  medals on the realistic board, and vice versa. */
export function hillMedals(
  entries: readonly JumpRecordEntry[],
  hills: readonly { id: string; name: string }[],
): MedalRow[] {
  const rows: MedalRow[] = [];
  for (const h of hills) {
    const forHill = entries.filter((e) => e.hillId === h.id);
    if (forHill.length === 0) continue;
    const bests: JumpRecordEntry[] = [];
    for (const p of PROFILE_ORDER) {
      let best: JumpRecordEntry | null = null;
      for (const e of forHill) {
        if (e.profileId !== p || !isRankableRecord(e) || isLowered(e) || isOlderPoints(e)) continue;
        if (
          !best ||
          e.points > best.points ||
          (e.points === best.points && e.distanceM > best.distanceM)
        )
          best = e;
      }
      if (best) bests.push(best);
    }
    let lowered: JumpRecordEntry | null = null;
    let older: JumpRecordEntry | null = null;
    for (const e of forHill) {
      if (!isRankableRecord(e) || !isRankedProfile(e.profileId)) continue;
      if (isOlderPoints(e)) {
        if (!older || e.points > older.points) older = e;
      } else if (isLowered(e) && (!lowered || e.points > lowered.points)) lowered = e;
    }
    let historyBest: JumpRecordEntry | null = null;
    for (const e of forHill) {
      if (isCompetitiveRecord(e)) continue;
      if (!historyBest || e.points > historyBest.points) historyBest = e;
    }
    rows.push({ hillId: h.id, name: h.name, bests, lowered, older, historyBest });
  }
  return rows;
}

/** Newest first, capped. */
export function recentJumps(entries: readonly JumpRecordEntry[], limit: number): JumpRecordEntry[] {
  return [...entries].sort((a, b) => b.tsMs - a.tsMs).slice(0, limit);
}

/** Honest tags for one entry: 'sport' is the default game, so it stays quiet. */
export function recordTags(e: JumpRecordEntry): string[] {
  const tags: string[] = [];
  if (e.profileId !== 'sport') tags.push(t(e.profileId));
  if ((e.assist ?? 'off') !== 'off') tags.push(t('assist {level}', { level: t(e.assist!) }));
  if (isQuarantined(e)) tags.push(t(e.mode!)); // 'extreme' | 'sandbox' — never ranked
  if (isLowered(e)) tags.push(t('gate −{n}', { n: e.gate! }));
  if (isOlderPoints(e)) tags.push(t('older points'));
  return tags;
}

export function buildStatsView(
  entries: readonly JumpRecordEntry[],
  hills: readonly { id: string; name: string }[],
  recentLimit = 8,
): StatsView {
  const names = new Map(hills.map((h) => [h.id, h.name]));
  return {
    summary: summarizeStats(entries),
    medals: hillMedals(entries, hills),
    recent: recentJumps(entries, recentLimit).map((entry) => ({
      entry,
      hillName: names.get(entry.hillId) ?? entry.hillId,
    })),
  };
}
