import type { AeroTable } from './tuning.ts';

function interpTable(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (x <= (xs[0] as number)) return ys[0] as number;
  if (x >= (xs[n - 1] as number)) return ys[n - 1] as number;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo] as number;
  const x1 = xs[hi] as number;
  const t = (x - x0) / (x1 - x0);
  return (ys[lo] as number) + ((ys[hi] as number) - (ys[lo] as number)) * t;
}

export interface AeroForcesAreas {
  /** Effective lift area (m²) after V-open and wobble adjustments. */
  liftArea: number;
  dragArea: number;
}

/**
 * Lift/drag areas from angle of attack, V-open fraction and wobble amplitude.
 * Piecewise-linear tables with endpoint clamping (flat beyond table range).
 */
export function aeroAreas(
  table: AeroTable,
  alphaRad: number,
  vOpen: number,
  wobble: number,
  adjust: { liftLoss: number; dragGain: number; liftScale: number; dragScale: number },
): AeroForcesAreas {
  const alphaDeg = (alphaRad * 180) / Math.PI;
  const la = interpTable(table.alphaDeg, table.liftArea, alphaDeg);
  const da = interpTable(table.alphaDeg, table.dragArea, alphaDeg);
  const vLift = 1 + (table.vOpenLiftMult - 1) * vOpen;
  const vDrag = 1 + (table.vOpenDragMult - 1) * vOpen;
  return {
    liftArea: la * vLift * (1 - adjust.liftLoss * wobble) * adjust.liftScale,
    dragArea: da * vDrag * (1 + adjust.dragGain * wobble) * adjust.dragScale,
  };
}
