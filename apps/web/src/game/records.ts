export interface JumpRecordEntry {
  hillId: string;
  profileId: string;
  distanceM: number;
  points: number;
  outcome: string;
  /** Wall-clock ms when recorded — UI/persistence layer only, never sim state. */
  tsMs: number;
}

const KEY = 'esj.records.v1';
const CAP = 500;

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

/** Best entry for a hill+profile pair (points decide; distance breaks ties). */
export function bestFor(
  entries: JumpRecordEntry[],
  hillId: string,
  profileId: string,
): JumpRecordEntry | null {
  let best: JumpRecordEntry | null = null;
  for (const e of entries) {
    if (e.hillId !== hillId || e.profileId !== profileId) continue;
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

export function isRecord(entries: JumpRecordEntry[], candidate: JumpRecordEntry): boolean {
  const best = bestFor(entries, candidate.hillId, candidate.profileId);
  return (
    best === null ||
    candidate.points > best.points ||
    (candidate.points === best.points && candidate.distanceM > best.distanceM)
  );
}
