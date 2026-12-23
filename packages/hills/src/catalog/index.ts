import type { HillDefinition } from '../types.ts';
import { abyss5000 } from './abyss-5000.ts';
import { everest8849 } from './everest-8849.ts';
import { k2x3200 } from './k2-3200.ts';
import { montblanc2000 } from './montblanc-2000.ts';
import { alley80 } from './alley-80.ts';
import { floe70 } from './floe-70.ts';
import { moon60 } from './moon-60.ts';
import { volcano110 } from './volcano-110.ts';
import { bischofshofen142 } from './bischofshofen-142.ts';
import { garmisch142 } from './garmisch-142.ts';
import { engelberg140 } from './engelberg-140.ts';
import { frenstat106 } from './frenstat-106.ts';
import { harrachov210 } from './harrachov-210.ts';
import { klopfer235 } from './klopfer-235.ts';
import { liberec136 } from './liberec-136.ts';
import { lillehammer140 } from './lillehammer-140.ts';
import { ruka142 } from './ruka-142.ts';
import { wisla134 } from './wisla-134.ts';
import { innsbruck128 } from './innsbruck-128.ts';
import { kilometer1000 } from './kilometer-1000.ts';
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

/** Full catalog, in menu order: training hills, real hills by size, the
 *  fictional places, then the giants. */
export const HILL_CATALOG: Record<string, HillDefinition> = {
  [rookieValley.id]: rookieValley,
  [proto100.id]: proto100,
  [frenstat106.id]: frenstat106,
  [innsbruck128.id]: innsbruck128,
  [lahti130.id]: lahti130,
  [oslo134.id]: oslo134,
  [wisla134.id]: wisla134,
  [liberec136.id]: liberec136,
  [oberstdorf137.id]: oberstdorf137,
  [sapporo137.id]: sapporo137,
  [zakopane140.id]: zakopane140,
  [engelberg140.id]: engelberg140,
  [lillehammer140.id]: lillehammer140,
  [garmisch142.id]: garmisch142,
  [bischofshofen142.id]: bischofshofen142,
  [ruka142.id]: ruka142,
  [willingen147.id]: willingen147,
  [harrachov210.id]: harrachov210,
  [kulm235.id]: kulm235,
  [klopfer235.id]: klopfer235,
  [vikersund240.id]: vikersund240,
  [planica240.id]: planica240,
  [moon60.id]: moon60,
  [floe70.id]: floe70,
  [alley80.id]: alley80,
  [volcano110.id]: volcano110,
  [kilometer1000.id]: kilometer1000,
  [montblanc2000.id]: montblanc2000,
  [k2x3200.id]: k2x3200,
  [abyss5000.id]: abyss5000,
  [everest8849.id]: everest8849,
};

export function getHill(id: string): HillDefinition {
  const def = HILL_CATALOG[id];
  if (!def) {
    throw new Error(`Unknown hill '${id}'. Known: ${Object.keys(HILL_CATALOG).join(', ')}`);
  }
  return def;
}

export {
  everest8849,
  k2x3200,
  montblanc2000,
  volcano110,
  moon60,
  floe70,
  alley80,
  engelberg140,
  frenstat106,
  harrachov210,
  klopfer235,
  liberec136,
  lillehammer140,
  ruka142,
  wisla134,
  abyss5000,
  bischofshofen142,
  garmisch142,
  innsbruck128,
  kilometer1000,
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
