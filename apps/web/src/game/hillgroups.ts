import { HILL_CATALOG, type HillDefinition } from '@esj/hills';

/**
 * How hills are grouped for the player (Phase 8): real venues, places that do
 * not exist, and the giants. Pure; the menu, the start card and the statistics
 * share it.
 */
export type HillGroup = 'training' | 'real' | 'fictional' | 'giant';
export const HILL_GROUPS: readonly HillGroup[] = ['training', 'real', 'fictional', 'giant'];
export const HILL_GROUP_LABELS: Record<HillGroup, string> = {
  training: 'Training',
  real: 'Real hills',
  fictional: '✦ Fictional places',
  giant: '✦ Giants',
};

export function hillGroup(h: Pick<HillDefinition, 'category' | 'theme' | 'id'>): HillGroup {
  if (h.category === 'extreme') return 'giant';
  // Generated sandbox hills share the category but have no theme of their own.
  if (h.category === 'fictional') return 'fictional';
  if (h.category === 'training' || h.id === 'proto-100') return 'training';
  return 'real';
}

/**
 * Do jumps here count toward the overall headline (longest jump, best points)?
 * A kilometre from a made-up slope would sit there forever.
 */
export function countsOverall(hillId: string): boolean {
  const h = HILL_CATALOG[hillId];
  if (!h) return true; // history from hills no longer shipped
  const g = hillGroup(h);
  return g === 'training' || g === 'real';
}

/** Honesty lines for made-up places: the deviation and where records go. */
export function fictionalLabels(h: HillDefinition): string[] {
  if (!h.theme) return [];
  const out: string[] = [];
  const g = h.physics?.gravityScale ?? 1;
  const rho = h.physics?.airDensityScale ?? 1;
  if (g !== 1) out.push(`fictional hill — gravity ×${g.toFixed(2)}`);
  if (rho !== 1) out.push(`fictional hill — air density ×${rho.toFixed(2)}`);
  if (out.length === 0)
    out.push(
      h.country === '???'
        ? 'fictional hill — real physics, made-up place'
        : `fictional hill on a real mountain — real physics, air of ${h.environment.altitudeM.toLocaleString('en-US').replace(',', ' ')} m`,
    );
  return out;
}
