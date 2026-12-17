/**
 * Generated-hill plumbing (M39). The id IS the seed (`proc:<seed>`), so a
 * replay or a shared seed rebuilds exactly the same hill — no hill editor
 * needed for portability of *generated* hills. These helpers are pure; the
 * engine decides WHERE a generated hill may be flown (sandbox only — record
 * boards, tournaments, career and multiplayer stay on curated catalog hills,
 * and the server structurally refuses unknown ids on resim).
 */
import { generateHill, PROC_ID_PREFIX, type HillDefinition } from '@esj/hills';

/** Parse `proc:<seed>` → seed, or null for anything else (incl. malformed). */
export function parseProcSeed(id: string): number | null {
  if (!id.startsWith(PROC_ID_PREFIX)) return null;
  const raw = id.slice(PROC_ID_PREFIX.length);
  if (!/^\d+$/.test(raw)) return null;
  const seed = Number(raw);
  return seed <= 0xffffffff ? seed : null;
}

/** Resolve a hill id that MAY be generated (null = not a proc id). */
export function resolveProcHill(id: string): HillDefinition | null {
  const seed = parseProcSeed(id);
  return seed === null ? null : generateHill(seed);
}

/** Clamp UI seed input into the generator's domain (never obey junk). */
export function clampSeedInput(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0xffffffff, Math.max(0, Math.round(value)));
}

/** Deterministic dice for the sandbox panel — a function of the current
 *  seed, not of the clock, so UI behavior stays reproducible (and honest
 *  about what it is: a wheel over seeds, no Math.random anywhere). */
export function nextSeedRoll(seed: number): number {
  // Exact 32-bit mixing (Math.imul), no float precision games.
  return (Math.imul(clampSeedInput(seed), 1103515245) + 12345) >>> 0;
}
