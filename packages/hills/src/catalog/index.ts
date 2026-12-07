import type { HillDefinition } from '../types.ts';
import { abyss5000 } from './abyss-5000.ts';
import { bischofshofen142 } from './bischofshofen-142.ts';
import { garmisch142 } from './garmisch-142.ts';
import { innsbruck128 } from './innsbruck-128.ts';
import { kulm235 } from './kulm-235.ts';
import { lahti130 } from './lahti-130.ts';
import { oberstdorf137 } from './oberstdorf-137.ts';
import { oslo134 } from './oslo-134.ts';
import { planica240 } from './planica-240.ts';
import { proto100 } from './proto-100.ts';
import { rookieValley } from './rookie-valley.ts';
import { sapporo137 } from './sapporo-137.ts';
import { vikersund240 } from './vikersund-240.ts';
import { zakopane140 } from './zakopane-140.ts';
import { willingen147 } from './willingen-147.ts';

/** Full catalog: two training hills, ten verified real World Cup hills, two fictional. */
export const HILL_CATALOG: Record<string, HillDefinition> = {
  [rookieValley.id]: rookieValley,
  [proto100.id]: proto100,
  [innsbruck128.id]: innsbruck128,
  [lahti130.id]: lahti130,
  [oslo134.id]: oslo134,
  [oberstdorf137.id]: oberstdorf137,
  [sapporo137.id]: sapporo137,
  [zakopane140.id]: zakopane140,
  [garmisch142.id]: garmisch142,
  [bischofshofen142.id]: bischofshofen142,
  [willingen147.id]: willingen147,
  [kulm235.id]: kulm235,
  [vikersund240.id]: vikersund240,
  [planica240.id]: planica240,
  [abyss5000.id]: abyss5000,
};

export function getHill(id: string): HillDefinition {
  const def = HILL_CATALOG[id];
  if (!def) {
    throw new Error(`Unknown hill '${id}'. Known: ${Object.keys(HILL_CATALOG).join(', ')}`);
  }
  return def;
}

export {
  abyss5000,
  bischofshofen142,
  garmisch142,
  innsbruck128,
  kulm235,
  lahti130,
  oberstdorf137,
  oslo134,
  planica240,
  proto100,
  rookieValley,
  sapporo137,
  vikersund240,
  zakopane140,
  willingen147,
};
