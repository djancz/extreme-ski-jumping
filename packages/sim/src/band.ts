import { clamp } from '@esj/shared';
import type { HillGlide } from '@esj/hills';
import type { StabilityParams } from './tuning.ts';

/**
 * Centre of the style band at world position `x` (deg). One definition for the
 * simulation and every projection of it. `startX` is the table edge, `fullX`
 * the hill-size point.
 *
 * Without `glide` the band climbs evenly to the landing attitude (M16). With
 * it (hills far beyond ski flying) it settles at the best glide and flares only
 * before the landing — otherwise the climb is stretched over kilometres and the
 * right attitude for the landing arrives long before the landing does.
 */
export function bandCenterDegAt(
  st: Pick<StabilityParams, 'bandStartCenterDeg' | 'comfortCenterDeg'>,
  x: number,
  startX: number,
  fullX: number,
  glide?: HillGlide,
): number {
  if (!glide) {
    const prog = clamp((x - startX) / Math.max(1e-6, fullX - startX), 0, 1);
    return st.bandStartCenterDeg + (st.comfortCenterDeg - st.bandStartCenterDeg) * prog;
  }
  const settle = clamp((x - startX) / glide.settleM, 0, 1);
  const flare = clamp((x - (fullX - glide.flareM)) / glide.flareM, 0, 1);
  const cruise = st.bandStartCenterDeg + (glide.bandDeg - st.bandStartCenterDeg) * settle;
  return cruise + (st.comfortCenterDeg - cruise) * flare;
}
