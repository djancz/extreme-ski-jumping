import { describe, expect, it } from 'vitest';
import { buildHill, HILL_CATALOG } from '@esj/hills';
import { PROFILES, Simulation, type LandingOutcome } from '@esj/sim';
import { IDEAL_POLICY, runJump } from './index.ts';

/**
 * Phase 7 landing gates (critical review P2/P3): falls must come from flying
 * badly, never from merely skipping an input nobody explained, and every
 * curated hill must be landable. Before Phase 7 a jump without a telemark fell
 * 100 % of the time and Rookie Valley failed even the ideal runner.
 */

/** Curated hills: every catalog hill except the fictional extreme leap. */
const CURATED = Object.values(HILL_CATALOG).filter((h) => h.category !== 'extreme');

/**
 * Minimal-competence pilot through the production command vocabulary: crouch
 * from tick 0 (the web client's auto-crouch), optionally one takeoff press at
 * the ideal point, and nothing else — no pitch, no V, no telemark.
 */
function minimalJump(hillId: string, windSeed: number, press: boolean): LandingOutcome | null {
  const def = HILL_CATALOG[hillId]!;
  const edgeS = buildHill(def).poly.marks.tableEdgeS;
  const lead = PROFILES.realistic.takeoff.idealLeadM;
  const sim = new Simulation({ hill: def, profileId: 'realistic', windSeed });
  sim.pushCommand(0, { crouch: true });
  let sent = false;
  for (let i = 0; i < 240 * 90; i++) {
    const s = sim.getState();
    if (press && !sent && s.phase === 'inrun' && s.trackS >= edgeS - lead) {
      sim.pushCommand(sim.tick, { takeoff: true, crouch: false });
      sent = true;
    }
    sim.step(1);
    for (const e of sim.drainEvents()) if (e.kind === 'landing') return e.outcome;
  }
  return null;
}

const STANDING: readonly string[] = ['telemark', 'landed', 'jump-out'];

describe('Phase 7 landing gates', () => {
  it('the ideal runner never falls on any catalog hill', () => {
    for (const def of Object.values(HILL_CATALOG)) {
      if (def.category === 'extreme') continue; // 5 km leap outlasts the runner budget
      for (const seed of [1, 2, 3]) {
        const r = runJump({ hillId: def.id, skill: IDEAL_POLICY, seed, windSeed: seed });
        expect(STANDING, `${def.id} seed ${seed}: ${r.outcome}`).toContain(r.outcome);
      }
    }
  });

  it('a no-input jump (crouch only) stands on every curated hill', () => {
    for (const def of CURATED) {
      for (const seed of [1, 2]) {
        const outcome = minimalJump(def.id, seed, false);
        expect(STANDING, `${def.id} seed ${seed}: ${outcome}`).toContain(outcome);
      }
    }
  });

  it('a perfectly timed takeoff with no flight input stands on every curated hill', () => {
    for (const def of CURATED) {
      const outcome = minimalJump(def.id, 1, true);
      expect(STANDING, `${def.id}: ${outcome}`).toContain(outcome);
    }
  });
});
