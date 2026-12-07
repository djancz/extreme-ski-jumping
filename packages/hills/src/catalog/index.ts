import type { HillDefinition } from '../types.ts';
import { abyss5000 } from './abyss-5000.ts';
import { proto100 } from './proto-100.ts';
import { rookieValley } from './rookie-valley.ts';
import { vikersund240 } from './vikersund-240.ts';

/** Milestone 2/3 implementation set; grows to the full catalog in Phase 2. */
export const HILL_CATALOG: Record<string, HillDefinition> = {
  [rookieValley.id]: rookieValley,
  [proto100.id]: proto100,
  [vikersund240.id]: vikersund240,
  [abyss5000.id]: abyss5000,
};

export function getHill(id: string): HillDefinition {
  const def = HILL_CATALOG[id];
  if (!def) {
    throw new Error(`Unknown hill '${id}'. Known: ${Object.keys(HILL_CATALOG).join(', ')}`);
  }
  return def;
}

export { abyss5000, proto100, rookieValley, vikersund240 };
