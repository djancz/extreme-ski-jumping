import { SCORING_RULES } from '@esj/scoring';
import type { AssistLevel } from '@esj/sim';

export interface JumpRecordEntry {
  hillId: string;
  profileId: string;
  distanceM: number;
  points: number;
  outcome: string;
  /** Wall-clock ms when recorded — UI/persistence layer only, never sim state. */
  tsMs: number;
  /**
   * Assist level the jump was made with (M20). ADR-0007 honesty: only clean
   * ('off' — legacy entries without the field count as clean) jumps compete
   * on the records board; assisted entries stay as tagged history.
   */
  assist?: AssistLevel;
  /**
   * Game mode the jump was made in (M27). Legacy entries without the field
   * are ordinary jumps. Extreme/Sandbox entries are quarantined: kept as
   * tagged history, never ranked — the same honesty rule as assists.
   */
  mode?: string;
  /** Athlete the jump was made with (Phase 13); absent = the player's own
   *  jumper, which covers every entry from before there was a choice. */
  jumper?: string;
  /** Traits it was flown with, when not the plain ones (`abilityTag`). */
  traits?: string;
  /** Start gates below the top one, when there were any: a board of its own. */
  gate?: number;
  /** Version of the scoring rules the points were given by (`SCORING_RULES`); absent =
   *  the first one, with the published wind factors. */
  rules?: number;
}

/** Key of the player's own jumper on the boards. */
export const OWN_JUMPER = 'own';
export const jumperOf = (e: Pick<JumpRecordEntry, 'jumper'>): string => e.jumper ?? OWN_JUMPER;

const KEY = 'esj.records.v1';
const CAP = 500;

/** Modes whose jumps never compete (M27 record quarantine). */
export const QUARANTINED_MODES: readonly string[] = ['extreme', 'sandbox'];

export function isQuarantined(e: JumpRecordEntry): boolean {
  return QUARANTINED_MODES.includes(e.mode ?? '');
}

/** A record competes only if it needed no assist (legacy entries: clean). */
export function isCleanRecord(e: JumpRecordEntry): boolean {
  return (e.assist ?? 'off') === 'off';
}

/** Boards rank only clean, non-quarantined jumps (ADR-0007 + M27). */
export function isCompetitiveRecord(e: JumpRecordEntry): boolean {
  return isCleanRecord(e) && !isQuarantined(e);
}

/** Outcomes where the jumper rode away on their skis. */
const STANDING_OUTCOMES: readonly string[] = ['telemark', 'landed', 'jump-out'];

/**
 * Phase 7 (review P1): a record needs a standing landing and a positive
 * score, as real hill records do. A first-ever jump that FELL for −17 pts
 * used to flash "★ NEW HILL RECORD" and become the PB — falls stay in the
 * history, they just never rank.
 */
export function isStandingRecord(e: JumpRecordEntry): boolean {
  return STANDING_OUTCOMES.includes(e.outcome) && e.points > 0;
}

/** What a records board may rank: competitive AND standing. */
export function isRankableRecord(e: JumpRecordEntry): boolean {
  return isCompetitiveRecord(e) && isStandingRecord(e);
}

/** Scored by other rules than today's: kept as history, ranked with nothing. */
export const isOlderPoints = (e: Pick<JumpRecordEntry, 'rules'>): boolean =>
  (e.rules ?? 1) !== SCORING_RULES;

/** Jumped from below the top start gate. */
export const isLowered = (e: Pick<JumpRecordEntry, 'gate'>): boolean => (e.gate ?? 0) > 0;

export interface RecordStore {
  load(): JumpRecordEntry[];
  add(entry: JumpRecordEntry): void;
}

/** localStorage-backed store; degrades to memory-only when storage is unavailable. */
export function createRecordStore(): RecordStore {
  let memory: JumpRecordEntry[] = [];
  const read = (): JumpRecordEntry[] => {
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as JumpRecordEntry[]) : memory;
    } catch {
      return memory;
    }
  };
  return {
    load: read,
    add(entry): void {
      const all = [...read(), entry].slice(-CAP);
      memory = all;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(all));
      } catch {
        /* private mode / quota: memory-only is honest enough for a prototype */
      }
    },
  };
}

/** Best *competitive* entry for a hill+profile pair (points decide; distance breaks ties). */
export function bestFor(
  entries: JumpRecordEntry[],
  hillId: string,
  profileId: string,
  /** One jumper's personal best; null = the hill record over all of them. */
  jumper: string | null = null,
  /** From lower start gates; their points include the compensation, so they are never
   *  compared with jumps from the top. */
  lowered = false,
): JumpRecordEntry | null {
  let best: JumpRecordEntry | null = null;
  for (const e of entries) {
    if (e.hillId !== hillId || e.profileId !== profileId) continue;
    if (jumper !== null && jumperOf(e) !== jumper) continue;
    if (isLowered(e) !== lowered || isOlderPoints(e)) continue;
    if (!isRankableRecord(e)) continue;
    if (
      !best ||
      e.points > best.points ||
      (e.points === best.points && e.distanceM > best.distanceM)
    ) {
      best = e;
    }
  }
  return best;
}

/** A personal best of the jumper who made it. */
export function isRecord(entries: JumpRecordEntry[], candidate: JumpRecordEntry): boolean {
  if (!isRankableRecord(candidate)) return false; // assisted/quarantined/fallen: never ranked
  const best = bestFor(
    entries,
    candidate.hillId,
    candidate.profileId,
    jumperOf(candidate),
    isLowered(candidate),
  );
  return (
    best === null ||
    candidate.points > best.points ||
    (candidate.points === best.points && candidate.distanceM > best.distanceM)
  );
}
