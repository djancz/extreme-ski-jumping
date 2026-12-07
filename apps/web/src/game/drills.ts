import type { LandingOutcome } from '@esj/sim';

/**
 * Training mode drills (roadmap M13). Training is deliberate practice, not
 * scoring: the drill defines one observable to control, the verdict says in
 * physical units whether the attempt hit it. Training jumps are not records
 * and are not FIS-scored — that is the whole point of the mode.
 */
export type DrillId = 'takeoff-k' | 'telemark' | 'stability' | 'all-in';

export interface DrillInfo {
  id: DrillId;
  label: string;
  /** One-line instruction shown in the panel and used as the inrun cue. */
  instruction: string;
  /** Landing-hill ghost target (m from table edge) to mark in-scene, if any. */
  usesTarget: boolean;
}

export const DRILLS: DrillInfo[] = [
  {
    id: 'takeoff-k',
    label: 'Takeoff on K',
    instruction: 'Land on the K-point — read the projection, hold it to the target',
    usesTarget: true,
  },
  {
    id: 'telemark',
    label: 'Telemark landing',
    instruction: 'Stick a two-skis telemark — press L the moment the skis touch',
    usesTarget: false,
  },
  {
    id: 'stability',
    label: 'Quiet flight',
    instruction: 'Keep the wobble under 15 % from takeoff to landing',
    usesTarget: false,
  },
  {
    id: 'all-in',
    label: 'All-in-one',
    instruction: 'Land on K, fly quiet, stick the telemark — a complete jump',
    usesTarget: true,
  },
];

export function drillById(id: DrillId): DrillInfo {
  return DRILLS.find((d) => d.id === id)!;
}

/** What a jump produced, measured from events and recorded frames. */
export interface DrillObservables {
  distanceM: number;
  kM: number;
  outcome: LandingOutcome;
  /** Telemark quality 0..1 (0 without stance). */
  telemarkQuality: number;
  /** Mean flight wobble 0..1. */
  meanWobble: number;
}

export interface DrillVerdict {
  pass: boolean;
  /** The number that decided it, in the drill's own unit. */
  metricText: string;
}

/** Pass band for the K-landing drills: ±3 m up to large hills, ±4 m on K150+. */
export function kBandM(kM: number): number {
  return kM >= 150 ? 4 : 3;
}

const STABILITY_MAX = 0.15;
const TELEMARK_MIN = 0.75;

export function evaluateDrill(id: DrillId, o: DrillObservables): DrillVerdict {
  const miss = o.distanceM - o.kM;
  const absMiss = Math.abs(miss);
  const missText = `${o.distanceM.toFixed(1)} m · ${miss >= 0 ? '+' : '−'}${absMiss.toFixed(1)} vs K`;
  switch (id) {
    case 'takeoff-k':
      return { pass: absMiss <= kBandM(o.kM), metricText: missText };
    case 'telemark': {
      const stuck = o.outcome === 'telemark' && o.telemarkQuality >= TELEMARK_MIN;
      const q = Math.round(o.telemarkQuality * 100);
      return {
        pass: stuck,
        metricText:
          o.outcome === 'telemark'
            ? `telemark ${q}%`
            : `${o.outcome === 'landed' ? 'no stance' : o.outcome} · telemark ${q}%`,
      };
    }
    case 'stability': {
      const clean = o.outcome !== 'crash';
      return {
        pass: o.meanWobble <= STABILITY_MAX && clean,
        metricText: `wobble ${(o.meanWobble * 100).toFixed(1)} %`,
      };
    }
    case 'all-in': {
      const pass =
        absMiss <= kBandM(o.kM) &&
        o.meanWobble <= 0.2 &&
        o.outcome === 'telemark' &&
        o.telemarkQuality >= TELEMARK_MIN;
      return {
        pass,
        metricText: `${missText} · wobble ${(o.meanWobble * 100).toFixed(0)} % · telemark ${Math.round(o.telemarkQuality * 100)} %`,
      };
    }
  }
}
