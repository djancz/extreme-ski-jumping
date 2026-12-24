import type { HudSnapshot, LiveFrame } from '../game/engine.ts';
import type { SandboxKey } from '../game/sandbox.ts';
import type { BindAction } from '../game/bindings.ts';
import { fx, msg, t } from '../i18n.ts';

// M42: cue texts name the LIVE keys — remapping cannot make them lie.
// Phase 7: texts follow the one-button scheme (go · jump · land · again).
export function cueText(f: LiveFrame, s: HudSnapshot, k: (a: BindAction) => string): string {
  const P = k('crouch');
  const press = s.controls.takeoff === 'press';
  const mpRoundLive = s.mp.match?.phase === 'round';
  if (s.touch && s.controls.takeoff === 'press') {
    if (f.cue === 'roll-in') return t('Tap at the blue gate to jump');
    if (f.cue === 'release') return t('JUMP — tap at the gate');
    if (f.cue === 'telemark') return t('LAND — press the telemark button');
    if (f.cue === 'flight' && f.balance?.zone !== 'lost')
      return t('Keep your balance: drag up to lean back, down to lean forward');
  }
  if (s.training?.balance && (f.cue === 'roll-in' || f.cue === 'release'))
    return t('Get ready to balance — the takeoff is automatic');
  switch (f.cue) {
    case 'start':
      return t('Ready on the bar — press {key} to go', { key: P });
    case 'roll-in':
      return press
        ? t('Press {key} at the blue gate to jump', { key: P })
        : t('Hold {key}, release at the blue gate', { key: P });
    case 'release':
      return press
        ? t('JUMP — {key} at the gate', { key: P })
        : t('RELEASE {key} at the gate', { key: P });
    case 'flight': {
      const up = k('pitchUp');
      const down = k('pitchDown');
      const v =
        s.controls.v === 'manual' ? ` · ${t('hold {key} for the V', { key: k('vOpen') })}` : '';
      if (f.balance?.zone === 'lost') return t('Balance lost!');
      if (s.balanceOn)
        return s.balanceControl === 'keys' || s.hand
          ? t('Keep your balance: {up} lean back · {down} lean forward', { up, down }) + v
          : t('Keep your balance: mouse up leans back, down leans forward') + v;
      if (s.flightControl === 'hold')
        return t('{up} {down} trim the skis — follow the rising band', { up, down }) + v;
      if (s.flightControl === 'keyboard')
        return t('Steady the skis: {up} {down}', { up, down }) + v;
      return s.ribbonVisible
        ? t('Steady the skis: ride inside the ribbon') + v
        : t('Steady the skis: keep the needle in the green band') + v;
    }
    case 'telemark':
      return t('LAND — {key} for the telemark', { key: P });
    case 'outrun':
      return t('Outrun');
    case 'crash':
      return t('Crashed');
    case 'again': {
      if (mpRoundLive) return t('Jump stands — one attempt per round');
      if (s.showDue) return t('{key} — on with the broadcast', { key: P });
      const R = k('restart');
      return s.retryHint === t('Press {key} to jump again', { key: R })
        ? t('{space} / {key} — jump again', { space: P, key: R })
        : t('{hint} (or {key})', { hint: s.retryHint, key: P });
    }
  }
}
/** Human labels for the sandbox knobs (review H5: raw camelCase keys showed). */
export const SANDBOX_LABELS: Record<SandboxKey, string> = {
  gravityScale: msg('Gravity ×'),
  airDensityScale: msg('Air density ×'),
  massKg: msg('Mass (kg)'),
  headwindMs: msg('Headwind (m/s)'),
};
export const PHASE_TEXT: Record<string, string> = {
  inrun: msg('inrun'),
  flight: msg('flight'),
  outrun: msg('outrun'),
  stopped: msg('stopped'),
};

export function windText(s: HudSnapshot): string {
  const v = s.windAlongMs;
  const ms = fx(Math.abs(v), 1);
  return v >= 0 ? t('Wind: head {ms} m/s', { ms }) : t('Wind: tail {ms} m/s', { ms });
}

/** Takeoff toast: the verdict, how far off, and how much push was left. */
export function takeoffText(o: NonNullable<HudSnapshot['takeoff']>): string {
  const pct = o.qualityPct;
  if (o.verdict === 'passive') return t('✗ No takeoff push — passive hop · {pct}%', { pct });
  const v = { ms: `${o.errMs > 0 ? '+' : '−'}${Math.abs(o.errMs)}`, pct };
  if (o.verdict === 'perfect') return t('✓ Perfect takeoff · {ms} ms · {pct}% push', v);
  return o.verdict === 'early'
    ? t('✗ early takeoff · {ms} ms · {pct}% push', v)
    : t('✗ late takeoff · {ms} ms · {pct}% push', v);
}

/** Broadcast read of the landing position — what the distance means. */
export function outcomeNote(distM: number, kM: number, hsM: number): string {
  const dK = distM - kM;
  if (distM >= hsM) return t('{m} m past HS', { m: fx(distM - hsM, 1) });
  if (dK >= 0) return t('over K by {m} m', { m: fx(dK, 1) });
  return t('{m} m short of K', { m: fx(-dK, 1) });
}

/** Attribution rows ranked by impact — the card's headline is the biggest factor. */
export function attribRows(
  a: HudSnapshot['attribution'],
): { label: string; displayM: number; lost: boolean }[] {
  if (!a) return [];
  return [
    {
      label: t('Takeoff timing'),
      displayM: -a.timingM,
      lost: -a.timingM < -0.05,
      weight: a.timingM,
    },
    {
      label: t('Flight & landing'),
      displayM: -a.controlM,
      lost: -a.controlM < -0.05,
      weight: a.controlM,
    },
    { label: t('Wind today'), displayM: a.windM, lost: a.windM < -0.05, weight: a.windM },
  ]
    .sort((x, y) => Math.abs(y.weight) - Math.abs(x.weight))
    .map(({ label, displayM, lost }) => ({ label, displayM, lost }));
}

/** Signed meters with a causal label (attribution card rows). */
export function meterText(m: number): string {
  if (Math.abs(m) < 0.05) return '±0 m';
  const sign = m > 0 ? '+' : '−';
  return `${sign}${fx(Math.abs(m), 1)} m`;
}

/** Which displayed judge marks are the dropped high/low (ICR 433 display). */
export function judgeDropped(marks: number[], i: number): boolean {
  const min = Math.min(...marks);
  const max = Math.max(...marks);
  const lowIdx = marks.indexOf(min);
  const highIdx = marks.lastIndexOf(max);
  return i === lowIdx || i === highIdx;
}

/** Round marks joined for the standings column: "225.5 + 231.0", pending = "…". */
export function ptsText(pts: (number | null)[]): string {
  return pts.map((p) => (p === null ? '…' : fx(p, 1))).join(' + ');
}

/** Most recent jumped round's distance, for the standings distance column. */
export function lastDist(dist: (number | null)[]): string {
  for (let i = dist.length - 1; i >= 0; i--) {
    const d = dist[i];
    if (typeof d === 'number') return `${fx(d, 1)} m`;
  }
  return '';
}

/** Standings points cell: pending = "…"; multi-round shows the addition. */
export function rowPts(r: { pts: (number | null)[]; total: number }, multi: boolean): string {
  if (r.pts.every((p) => p === null)) return '…';
  if (!multi) return fx(r.total, 1);
  return `${ptsText(r.pts)} = ${fx(r.total, 1)}`;
}
/** The player on the result tables: the name of the jumper, once there is one. */
export const playerLabel = (s: HudSnapshot): string => s.active.name.trim() || t('YOU');
/** The key legend of the full HUD, with the live key names. */
export function keyLegend(s: HudSnapshot, kb: (a: BindAction) => string): string {
  const up = kb('pitchUp');
  const down = kb('pitchDown');
  const steer = s.balanceOn
    ? s.balanceControl === 'keys' || s.hand
      ? t('{up} {down} balance', { up, down })
      : t('mouse up/down = balance')
    : s.flightControl === 'hold' || s.hand
      ? t('{up} {down} trim', { up, down })
      : s.flightControl === 'keyboard'
        ? t('{up} {down} pitch', { up, down })
        : s.flightControl === 'follow'
          ? t('aim the ribbon with the mouse (centre = ride it)')
          : t('mouse up/down = pitch rate');
  return [
    t('{key} go · jump · telemark', { key: kb('crouch') }),
    steer,
    ...(s.controls.v === 'manual' ? [t('{key} style', { key: kb('vOpen') })] : []),
    t('{key} telemark', { key: kb('telemark') }),
    t('{key} restart', { key: kb('restart') }),
    t('{key} camera', { key: kb('cycleCamera') }),
    t('{key} debug', { key: kb('overlay') }),
    t('{key} sound', { key: kb('mute') }),
    ...(s.muted ? [t('MUTED')] : []),
    t('{key} record book', { key: kb('stats') }),
    ...(s.replayAvailable ? [t('{key} replay', { key: kb('theater') })] : []),
  ].join(' · ');
}
