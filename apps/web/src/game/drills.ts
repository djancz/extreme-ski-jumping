import type { LandingOutcome } from '@esj/sim';
import { fx, msg, t } from '../i18n.ts';
import { balanceMetricText, balancePassed, type BalanceTally } from './balance-drill.ts';

/**
 * Training mode drills (roadmap M13). Training is deliberate practice, not
 * scoring: the drill defines one observable to control, the verdict says in
 * physical units whether the attempt hit it. Training jumps are not records
 * and are not FIS-scored — that is the whole point of the mode.
 */
export type DrillId = 'balance' | 'takeoff-k' | 'telemark' | 'stability' | 'all-in';

export interface DrillInfo {
  id: DrillId;
  label: string;
  /** One-line instruction shown in the panel and used as the inrun cue. */
  instruction: string;
  /** Landing-hill ghost target (m from table edge) to mark in-scene, if any. */
  usesTarget: boolean;
  /** Needs a physics profile with balance dynamics (ADR-0017). */
  needsBalance?: boolean;
}

export const DRILLS: DrillInfo[] = [
  {
    id: 'balance',
    label: msg('Balance only'),
    instruction: msg('Keep the dot in the green until you land — the takeoff is automatic'),
    usesTarget: false,
    needsBalance: true,
  },
  {
    id: 'takeoff-k',
    label: msg('Takeoff on K'),
    instruction: msg('Land on the K-point — read the projection, hold it to the target'),
    usesTarget: true,
  },
  {
    id: 'telemark',
    label: msg('Telemark landing'),
    instruction: msg('Stick a two-skis telemark — press L the moment the skis touch'),
    usesTarget: false,
  },
  {
    id: 'stability',
    label: msg('Quiet flight'),
    instruction: msg('Keep the wobble under 15 % from takeoff to landing'),
    usesTarget: false,
  },
  {
    id: 'all-in',
    label: msg('All-in-one'),
    instruction: msg('Land on K, fly quiet, stick the telemark — a complete jump'),
    usesTarget: true,
  },
];

/** Drills the current physics can offer. */
export function drillsFor(hasBalance: boolean): DrillInfo[] {
  return DRILLS.filter((d) => hasBalance || !d.needsBalance);
}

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
  /** Balance drill only: what its meter measured. */
  balance?: BalanceTally;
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

function outcomeText(outcome: LandingOutcome): string {
  switch (outcome) {
    case 'jump-out':
      return t('jump-out');
    case 'fall':
      return t('fall');
    case 'crash':
      return t('crash');
    default:
      return t('no stance');
  }
}

const STABILITY_MAX = 0.15;
const TELEMARK_MIN = 0.75;

export function evaluateDrill(id: DrillId, o: DrillObservables): DrillVerdict {
  const miss = o.distanceM - o.kM;
  const absMiss = Math.abs(miss);
  const missText = `${fx(o.distanceM, 1)} m · ${miss >= 0 ? '+' : '−'}${t('{m} vs K', { m: fx(absMiss, 1) })}`;
  const wobbleText = (digits: number): string =>
    t('wobble {pct} %', { pct: fx(o.meanWobble * 100, digits) });
  switch (id) {
    case 'balance': {
      if (!o.balance) return { pass: false, metricText: t('no flight') };
      return {
        pass: balancePassed(o.balance, o.outcome),
        metricText: balanceMetricText(o.balance),
      };
    }
    case 'takeoff-k':
      return { pass: absMiss <= kBandM(o.kM), metricText: missText };
    case 'telemark': {
      const stuck = o.outcome === 'telemark' && o.telemarkQuality >= TELEMARK_MIN;
      const q = Math.round(o.telemarkQuality * 100);
      return {
        pass: stuck,
        metricText:
          o.outcome === 'telemark'
            ? t('telemark {pct}%', { pct: q })
            : `${outcomeText(o.outcome)} · ${t('telemark {pct}%', { pct: q })}`,
      };
    }
    case 'stability': {
      const clean = o.outcome !== 'crash';
      return {
        pass: o.meanWobble <= STABILITY_MAX && clean,
        metricText: wobbleText(1),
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
        metricText: `${missText} · ${wobbleText(0)} · ${t('telemark {pct}%', { pct: Math.round(o.telemarkQuality * 100) })}`,
      };
    }
  }
}
