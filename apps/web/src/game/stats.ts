import { isCleanRecord, type JumpRecordEntry } from './records.ts';

/**
 * Record book (Phase 2 M21): honest aggregates over the local jump archive.
 * Pure — reads entries, never mutates, never touches storage or the sim.
 * Honesty rules (ADR-0007): medals are clean-only (no assist, profile shown
 * as a tag); assisted and non-realistic jumps stay visible but tagged.
 */

export interface StatsSummary {
  jumps: number;
  cleanJumps: number;
  assistedJumps: number;
  telemarks: number;
  landings: number;
  jumpOuts: number;
  falls: number; // fall + crash
  totalDistanceM: number;
  /** Records rank only realistic + clean jumps (ADR-0007), so these do too. */
  longestRealisticM: number | null;
  bestRealisticPoints: number | null;
  hillsVisited: number;
}

export interface MedalRow {
  hillId: string;
  name: string;
  /** Clean best per physics profile, in fixed profile order. */
  bests: JumpRecordEntry[];
  /** Best assisted jump — shown dimmed and tagged, never a medal. */
  assistedBest: JumpRecordEntry | null;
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

const PROFILE_ORDER = ['realistic', 'arcade', 'extreme'] as const;

export function summarizeStats(entries: readonly JumpRecordEntry[]): StatsSummary {
  const s: StatsSummary = {
    jumps: entries.length,
    cleanJumps: 0,
    assistedJumps: 0,
    telemarks: 0,
    landings: 0,
    jumpOuts: 0,
    falls: 0,
    totalDistanceM: 0,
    longestRealisticM: null,
    bestRealisticPoints: null,
    hillsVisited: new Set(entries.map((e) => e.hillId)).size,
  };
  for (const e of entries) {
    if (isCleanRecord(e)) s.cleanJumps++;
    else s.assistedJumps++;
    if (e.outcome === 'telemark') s.telemarks++;
    else if (e.outcome === 'landed') s.landings++;
    else if (e.outcome === 'jump-out') s.jumpOuts++;
    else s.falls++;
    s.totalDistanceM += e.distanceM;
    // ADR-0007: records — and therefore the headline stats — are realistic+clean only.
    if (!isCleanRecord(e) || e.profileId !== 'realistic') continue;
    if (s.longestRealisticM === null || e.distanceM > s.longestRealisticM)
      s.longestRealisticM = e.distanceM;
    if (s.bestRealisticPoints === null || e.points > s.bestRealisticPoints)
      s.bestRealisticPoints = e.points;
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
        if (e.profileId !== p || !isCleanRecord(e)) continue;
        if (
          !best ||
          e.points > best.points ||
          (e.points === best.points && e.distanceM > best.distanceM)
        )
          best = e;
      }
      if (best) bests.push(best);
    }
    let assistedBest: JumpRecordEntry | null = null;
    for (const e of forHill) {
      if (isCleanRecord(e)) continue;
      if (!assistedBest || e.points > assistedBest.points) assistedBest = e;
    }
    rows.push({ hillId: h.id, name: h.name, bests, assistedBest });
  }
  return rows;
}

/** Newest first, capped. */
export function recentJumps(entries: readonly JumpRecordEntry[], limit: number): JumpRecordEntry[] {
  return [...entries].sort((a, b) => b.tsMs - a.tsMs).slice(0, limit);
}

/** Honest deviation tags for one entry: '' profile is the norm, so it stays quiet. */
export function recordTags(e: JumpRecordEntry): string[] {
  const tags: string[] = [];
  if (e.profileId !== 'realistic') tags.push(e.profileId);
  if ((e.assist ?? 'off') !== 'off') tags.push(`assist ${e.assist}`);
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
