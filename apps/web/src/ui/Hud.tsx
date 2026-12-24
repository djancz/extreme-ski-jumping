import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AssistLevel, ProfileId } from '@esj/sim';
import { drillsFor, type DrillId } from '../game/drills.ts';
import { BALANCE_LEVELS, BALANCE_PASS_SHARE, PASSES_TO_ADVANCE } from '../game/balance-drill.ts';
import type { GameEngine, HudSnapshot, LiveFrame, TourRowView } from '../game/engine.ts';
import { isGameMode } from '../game/engine.ts';
import type { SandboxKey } from '../game/sandbox.ts';
import { SANDBOX_LIMITS, SANDBOX_PRESETS } from '../game/sandbox.ts';
import {
  FLIGHT_MODE_LABELS,
  FLIGHT_MODES,
  flightModeHint,
  type FlightControlMode,
} from '../game/flight-control.ts';
import { DIFFICULTY_LABELS, DIFFICULTY_TIERS, type DifficultyTier } from '../game/difficulty.ts';
import { mileReached } from '../game/extreme.ts';
import { HILL_GROUP_LABELS, HILL_GROUPS } from '../game/hillgroups.ts';
import { recordTags } from '../game/stats.ts';
import { CAMERA_MODES } from '../scene/scene.ts';
import type { QualityTier } from '../scene/scene.ts';
import { RENDER_SCALES } from '../game/graphics.ts';
import { ACTION_LABELS, BIND_ACTIONS, labelList, type BindAction } from '../game/bindings.ts';
import { THEATER_SPEEDS } from '../game/theater.ts';
import { WEATHER_IDS, WEATHERS, type WeatherId } from '../game/weather.ts';
import type { TakeoffScheme, VScheme } from '../game/controls.ts';
import {
  BALANCE_CONTROL_LABELS,
  BALANCE_CONTROLS,
  balanceControlHint,
  type BalanceControl,
} from '../game/balance.ts';
import { Broadcast, SeasonPanel } from './Broadcast.tsx';
import { JumperEditor } from './JumperEditor.tsx';
import { PAD, padButtonName, padLabel } from '../game/gamepad.ts';
import { padMenu } from './pad-menu.ts';
import { OUTCOME_TEXT, outcomeWord } from './outcome.ts';
import { BalanceGauge } from './BalanceGauge.tsx';
import { LiveCue, TimingBar } from './LiveCue.tsx';
import { fx, isLang, LANG_LABELS, LANGS, msg, t } from '../i18n.ts';

/** M43 option A: the honest small-device notice.
 *  Touch-primary devices learn up front that the jump loop is keyboard-only
 *  — no touch promise anywhere. Rendered always but gated to `(pointer:
 *  coarse)` in CSS, so desktop never sees it; the dismissal persists like
 *  every other HUD choice. */
const DEVICE_NOTE_KEY = 'esj-device-note';

function DeviceNote() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DEVICE_NOTE_KEY) === 'ack';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  return (
    <div className="device-note" role="status" data-testid="hud-device-note">
      <span>
        {t(
          '⌨ This game needs a physical keyboard — crouch/takeoff, telemark and restart are key controls. Touch play is not supported.',
        )}
      </span>
      <button
        type="button"
        data-testid="hud-device-note-ok"
        onClick={() => {
          try {
            localStorage.setItem(DEVICE_NOTE_KEY, 'ack');
          } catch {
            /* private mode: notice just returns on reload */
          }
          setDismissed(true);
        }}
      >
        {t('Understood')}
      </button>
    </div>
  );
}

/** M30 match strip inside the multiplayer panel: phase, turn, standings. */
function MpMatch({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const m = s.mp.match;
  if (!m) return null;
  const turnName = s.mp.players.find((p) => p.id === m.turnId)?.name ?? '…';
  const meReady = m.ready.includes(s.mp.youId ?? '');
  const online = s.mp.players.filter((p) => p.connected !== false).length;
  // Waiting clarity: name who the room still waits for, not a fraction.
  const notReady = s.mp.players.filter((p) => !m.ready.includes(p.id) && p.connected !== false);
  return (
    <div className="mp-match" data-testid="hud-mp-match">
      {m.phase === 'waiting' && (
        <p className="dim" data-testid="hud-mp-phase">
          {t('Ready {ready}/{online}', { ready: m.ready.length, online })} ·{' '}
          {m.rounds > 1 ? t('{n} rounds', { n: m.rounds }) : t('1 round')}
          {notReady.length > 0
            ? ` · ${t('waiting for {names}', { names: notReady.map((p) => p.name).join(', ') })}`
            : ''}
          {s.mp.players.some((p) => p.connected === false)
            ? ` · ${t('offline pilots are not waited for')}`
            : ''}
        </p>
      )}
      {m.phase === 'round' && (
        <p className={m.turnId === s.mp.youId ? 'drill-pass' : 'dim'} data-testid="hud-mp-phase">
          {t('Round {i}/{all}', { i: m.round, all: m.rounds })} —{' '}
          {m.turnId === s.mp.youId
            ? t('YOUR turn — submits on landing')
            : m.turnId === null
              ? t('board updating — jumps are being scored')
              : t('{name} is up — waiting for their jump', { name: turnName })}
        </p>
      )}
      {m.phase === 'final' && (
        <p className="drill-pass" data-testid="hud-mp-phase">
          {t('FINAL')}
        </p>
      )}
      {s.mpLive && (
        <p className={s.mpLive.stalled ? 'drill-fail' : 'drill-pass'} data-testid="hud-mp-live">
          {s.mpLive.stalled
            ? t(
                'Watching {name} — feed lost {s}s ago; holding the last position, standings keep updating',
                { name: s.mpLive.name, s: Math.round(s.mpLive.staleMs / 1000) },
              )
            : t('Watching {name} live', { name: s.mpLive.name })}
        </p>
      )}
      {m.phase === 'waiting' && (
        <div className="mp-actions">
          <button
            type="button"
            data-testid="hud-mp-ready"
            className={meReady ? 'ready' : undefined}
            onClick={() => engine.mp.ready()}
          >
            {meReady ? t('Ready ✓') : t('Ready')}
          </button>
        </div>
      )}
      {m.phase === 'final' && (
        <div className="mp-actions">
          <button type="button" data-testid="hud-mp-rematch" onClick={() => engine.mp.rematch()}>
            {t('Rematch')}
          </button>
        </div>
      )}
      {m.rows.map((r, i) => (
        <p
          key={r.playerId}
          className={`mp-row${r.playerId === s.mp.youId ? ' me-you' : ''}${r.connected === false ? ' dim' : ''}`}
        >
          <span className="mp-pos">{i + 1}</span>
          <span className="mp-name" title={r.name}>
            {r.playerId === m.turnId ? `▸ ${r.name}` : r.name}
          </span>
          <span className="mp-dists">
            {r.entries.map((e) => (e ? fx(e.distanceM, 1) : '–')).join(' ')}
          </span>
          <span className="mp-pts">{fx(r.total, 1)}</span>
        </p>
      ))}
      <p className="dim">{t('Server re-simulates every jump and recomputes every score')}</p>
    </div>
  );
}

const MP_ERROR_TEXT: Record<string, string> = {
  'bad-message': msg('Protocol error — server rejected the frame'),
  'unknown-room': msg('No room with that code on this server'),
  'room-full': msg('Room is full'),
  'already-in-room': msg('Already in a room — leave first'),
  offline: msg('Multiplayer server offline (start with pnpm dev:server)'),
  connecting: msg('Connecting…'),
  reconnecting: msg('Connection lost — retrying, your seat and board are kept'),
  'bad-config': msg('Server refused: jump did not come from standard settings'),
  'resim-mismatch': msg('Server refused: the replay did not re-simulate faithfully'),
  'bad-replay': msg('Server refused: the replay could not be read'),
  'bad-session': msg('That seat no longer exists on the server'),
  'seat-taken': msg('Seat taken over by a newer connection of yours'),
};

/** The restart diagnosis is client-local, so its wording carries the room
 *  code at hand: the one we tried to join, or the one we sit (sat) in. */
function mpErrorText(err: string, roomCode: string | null, serverNote?: string | null): string {
  if (err === 'room-gone-restart')
    return roomCode
      ? t(
          'Server restarted — rooms live only while the server runs, so room {code} is gone. Hill records survived; join a fresh code.',
          { code: roomCode },
        )
      : t(
          'Server restarted — rooms live only while the server runs, so your room is gone. Hill records survived; join a fresh code.',
        );
  if (err === 'resim-mismatch' || err === 'bad-replay' || err === 'bad-config') {
    // The server names its own reason on the wire; the pilot deserves it,
    // plus the one action that recovers: the room kept the turn.
    const note = serverNote ? ` — ${serverNote}` : '';
    const advice =
      err === 'bad-config'
        ? t('Standard settings only — reset sandbox tweaks, then jump again.')
        : t('Jump again — your turn stands.');
    return `${t(MP_ERROR_TEXT[err]!)}${note} ${advice}`;
  }
  return t(MP_ERROR_TEXT[err] ?? err);
}

// M42: cue texts name the LIVE keys — remapping cannot make them lie.
// Phase 7: texts follow the one-button scheme (go · jump · land · again).
function cueText(f: LiveFrame, s: HudSnapshot, k: (a: BindAction) => string): string {
  const P = k('crouch');
  const press = s.controls.takeoff === 'press';
  const mpRoundLive = s.mp.match?.phase === 'round';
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
        return s.balanceControl === 'keys' || s.pad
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
const SANDBOX_LABELS: Record<SandboxKey, string> = {
  gravityScale: msg('Gravity ×'),
  airDensityScale: msg('Air density ×'),
  massKg: msg('Mass (kg)'),
  headwindMs: msg('Headwind (m/s)'),
};

const PHASE_TEXT: Record<string, string> = {
  inrun: msg('inrun'),
  flight: msg('flight'),
  outrun: msg('outrun'),
  stopped: msg('stopped'),
};

function windText(s: HudSnapshot): string {
  const v = s.windAlongMs;
  const ms = fx(Math.abs(v), 1);
  return v >= 0 ? t('Wind: head {ms} m/s', { ms }) : t('Wind: tail {ms} m/s', { ms });
}

/** Takeoff toast: the verdict, how far off, and how much push was left. */
function takeoffText(o: NonNullable<HudSnapshot['takeoff']>): string {
  const pct = o.qualityPct;
  if (o.verdict === 'passive') return t('✗ No takeoff push — passive hop · {pct}%', { pct });
  const v = { ms: `${o.errMs > 0 ? '+' : '−'}${Math.abs(o.errMs)}`, pct };
  if (o.verdict === 'perfect') return t('✓ Perfect takeoff · {ms} ms · {pct}% push', v);
  return o.verdict === 'early'
    ? t('✗ early takeoff · {ms} ms · {pct}% push', v)
    : t('✗ late takeoff · {ms} ms · {pct}% push', v);
}

/** Broadcast read of the landing position — what the distance means. */
function outcomeNote(distM: number, kM: number, hsM: number): string {
  const dK = distM - kM;
  if (distM >= hsM) return t('{m} m past HS', { m: fx(distM - hsM, 1) });
  if (dK >= 0) return t('over K by {m} m', { m: fx(dK, 1) });
  return t('{m} m short of K', { m: fx(-dK, 1) });
}

/** Attribution rows ranked by impact — the card's headline is the biggest factor. */
function attribRows(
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
function meterText(m: number): string {
  if (Math.abs(m) < 0.05) return '±0 m';
  const sign = m > 0 ? '+' : '−';
  return `${sign}${fx(Math.abs(m), 1)} m`;
}

/** Which displayed judge marks are the dropped high/low (ICR 433 display). */
function judgeDropped(marks: number[], i: number): boolean {
  const min = Math.min(...marks);
  const max = Math.max(...marks);
  const lowIdx = marks.indexOf(min);
  const highIdx = marks.lastIndexOf(max);
  return i === lowIdx || i === highIdx;
}

/** Round marks joined for the standings column: "225.5 + 231.0", pending = "…". */
function ptsText(pts: (number | null)[]): string {
  return pts.map((p) => (p === null ? '…' : fx(p, 1))).join(' + ');
}

/** Most recent jumped round's distance, for the standings distance column. */
function lastDist(dist: (number | null)[]): string {
  for (let i = dist.length - 1; i >= 0; i--) {
    const d = dist[i];
    if (typeof d === 'number') return `${fx(d, 1)} m`;
  }
  return '';
}

/** Standings points cell: pending = "…"; multi-round shows the addition. */
function rowPts(r: { pts: (number | null)[]; total: number }, multi: boolean): string {
  if (r.pts.every((p) => p === null)) return '…';
  if (!multi) return fx(r.total, 1);
  return `${ptsText(r.pts)} = ${fx(r.total, 1)}`;
}

/** M36: index where the qualification cut separator goes on the tour board. */
function tourCutIdx(tour: NonNullable<HudSnapshot['tour']>): number {
  if (tour.cutTo === null) return tour.rows.length;
  const cut = tour.cutTo;
  const i = tour.rows.findIndex((r) => !r.revealed || (r.rank ?? 0) > cut);
  return i === -1 ? tour.rows.length : i;
}

/** The player on the result tables: the name of the jumper, once there is one. */
const playerLabel = (s: HudSnapshot): string => s.active.name.trim() || t('YOU');

function TourRowLine({ r, you, showTotal }: { r: TourRowView; you: string; showTotal: boolean }) {
  const name = r.isPlayer ? you : r.name;
  return (
    <p className={`${r.isPlayer ? 'me-you' : ''}${r.revealed ? '' : ' to-wait'}`}>
      <span className="me-pos">{r.rank !== null ? r.rank : r.bib}</span>
      <span className="me-name" title={`${name} ${r.country}${r.isPlayer ? '' : ' — AI'}`}>
        {name}
        {r.country ? ` ${r.country}` : ''}
        {!r.isPlayer && (
          <span
            className="to-ai"
            title={t('Simulated AI athlete — deterministic keyboard-human skill model')}
          >
            AI
          </span>
        )}
      </span>
      <span className="me-dist">{r.revealed && r.dist !== null ? `${fx(r.dist, 1)} m` : '·'}</span>
      <span className="me-pts">{r.revealed && r.pts !== null ? fx(r.pts, 1) : '·'}</span>
      {showTotal && <span className="to-total">{fx(r.total, 1)}</span>}
    </p>
  );
}

function TourBoard({ tour, you }: { tour: NonNullable<HudSnapshot['tour']>; you: string }) {
  const wide = tour.showOverall || tour.cutTo === null;
  const me = tour.rows.find((r) => r.isPlayer) ?? null;
  const cut = tourCutIdx(tour);
  const list = useRef<HTMLDivElement>(null);
  const myRank = me?.revealed ? me.rank : null;
  // Forty rows do not fit: once the jump is in, the list shows the player's row.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const row = myRank === null ? null : box.querySelector<HTMLElement>('.me-you');
    box.scrollTop = row
      ? row.offsetTop - box.offsetTop - (box.clientHeight - row.offsetHeight) / 2
      : 0;
  }, [myRank, tour.stageLabel, tour.phase]);
  const line = (rows: TourRowView[]) =>
    rows.map((r) => <TourRowLine key={r.name} r={r} you={you} showTotal={wide} />);
  return (
    <div className={`tour ${wide ? 'to-wide' : ''}`} data-testid="hud-tour">
      <h3>
        {tour.phase === 'final'
          ? `${tour.format} — ${t('FINAL')}`
          : `${tour.format} — ${tour.stageLabel}`}
      </h3>
      <p className="to-hill">{`${tour.hillName} · ${t('{n} starters', { n: tour.fieldCount })}`}</p>
      {tour.phase === 'playing' && (
        <p className="to-turn" data-testid="hud-tour-turn">
          {me && me.pts !== null
            ? t('Your jump is in — P{p} of {all}', { p: me.rank ?? '?', all: tour.fieldCount })
            : t("You're up — bib {bib} of {all}", { bib: tour.bib, all: tour.fieldCount })}
        </p>
      )}
      {tour.message && (
        <p className="to-msg" data-testid="hud-tour-msg">
          {tour.message}
        </p>
      )}
      <div className="to-list" ref={list} data-testid="hud-tour-list">
        {line(tour.rows.slice(0, cut))}
        {tour.cutTo !== null && (
          <p className="to-cut">{t('— top {top} advance —', { top: tour.cutTo })}</p>
        )}
        {line(tour.rows.slice(cut))}
        <div className="to-ghosts" data-testid="hud-tour-ghosts">
          <p className="to-ghost-note">{tour.ghostNote}</p>
          {tour.ghosts.map((g, i) => (
            <p className="to-ghost-line" key={`${g.pilot}-${i}`}>
              {`${g.pilot} — ${fx(g.distanceM, 1)} m · ${t('{pts} pts', { pts: fx(g.points, 1) })}${
                g.outcome !== 'landed' ? ` · ${outcomeWord(g.outcome)}` : ''
              }`}
            </p>
          ))}
        </div>
        <p className="to-foot">{t('AI field — simulated athletes, deterministic per event')}</p>
      </div>
    </div>
  );
}

/** M37: the career arc — season, division, booked weekends, promotion line. */
function CareerPanel({
  career,
  you,
  engine,
}: {
  career: NonNullable<HudSnapshot['career']>;
  you: string;
  engine: GameEngine;
}) {
  // M38 standing rows: top five, plus the player whenever that slice misses them.
  const standRows =
    career.standing === null
      ? []
      : (() => {
          const rows = career.standing.slice(0, 5);
          const mine = career.standing.find((r) => r.isPlayer);
          if (mine && !rows.includes(mine)) rows.push(mine);
          return rows;
        })();
  const achEarned = career.achievements.filter((a) => a.earned).length;
  return (
    <div className="career" data-testid="hud-career">
      <h3>
        {t('Career — Season {i} · {division}', {
          i: career.seasonNum,
          division: career.divisionName,
        })}
      </h3>
      <p className="cr-week" data-testid="hud-career-weekend">
        {t('Weekend {i} of {all} — {division} field (locked)', {
          i: career.weekend,
          all: career.weekends,
          division: career.divisionName,
        })}
      </p>
      <p className="cr-promote">{career.promoteLine}</p>
      {career.bestFinish !== null && (
        <p className="cr-best">
          {t('Best clean finish this season: P{p}', { p: career.bestFinish })}
        </p>
      )}
      {career.message && (
        <p className="cr-msg" data-testid="hud-career-msg">
          {career.message}
        </p>
      )}
      {career.history.length > 0 && (
        <div className="cr-hist" data-testid="hud-career-history">
          {career.history.map((h, i) => (
            <p className="cr-hist-line" key={`${h}-${i}`}>
              {h}
            </p>
          ))}
        </div>
      )}
      <div className="cr-stand" data-testid="hud-career-standing">
        <p className="cr-head">{t('Division standing — Season {i}', { i: career.seasonNum })}</p>
        {career.standing === null ? (
          <p className="cr-none">{t('No clean cup weekend booked yet')}</p>
        ) : (
          <>
            {standRows.map((r) => (
              <p className={`cr-stand-line${r.isPlayer ? ' cr-you' : ''}`} key={r.name}>
                {`P${r.rank} ${r.isPlayer ? you : r.name} — ${t('{pts} pts', { pts: r.pts })}`}
              </p>
            ))}
            {career.standing.length > standRows.length && (
              <p className="cr-none">
                {t('… {n} more on the board', { n: career.standing.length - standRows.length })}
              </p>
            )}
            <p className="cr-note">
              {t('Clean cup weekends only · AI field, recomputed from booked results')}
            </p>
          </>
        )}
      </div>
      <div className="cr-riv" data-testid="hud-career-rivalries">
        <p className="cr-head">{t('Rivalries — named circuit (fictional AI pros)')}</p>
        {career.rivalries.map((r) => (
          <p className="cr-riv-line" key={r.name}>
            {`${r.name} (${r.country}) — ${t('{w}W {l}L', { w: r.wins, l: r.losses })}${
              r.met > 0
                ? ` · ${t('margin {m}', { m: `${r.margin >= 0 ? '+' : ''}${fx(r.margin, 1)}` })}`
                : ''
            }`}
          </p>
        ))}
      </div>
      <div className="cr-ach" data-testid="hud-career-achievements">
        <p className="cr-head">{`${t('Achievements')} — ${achEarned}/${career.achievements.length}`}</p>
        {career.achievements.map((a) => (
          <p
            className={`cr-ach-line${a.earned ? ' cr-ach-earned' : ''}`}
            key={a.id}
            data-testid={`hud-career-ach-${a.id}`}
          >
            {a.earned ? `✓ ${t(a.name)}` : `· ${t(a.name)} — ${t(a.text)}`}
          </p>
        ))}
      </div>
      <p className="cr-foot">
        {t('Season pts {a} · career pts {b}', { a: career.seasonPts, b: career.careerPts })}
      </p>
      <p className="cr-foot">
        {career.saved
          ? t('Saved in this browser only')
          : t('NOT SAVED — storage unavailable, this season lives only in this tab')}
      </p>
      <button
        type="button"
        className="btn"
        data-testid="hud-career-reset"
        onClick={() => engine.resetCareer()}
      >
        {t('Start a new career')}
      </button>
    </div>
  );
}

/** The key legend of the full HUD, with the live key names. */
function keyLegend(s: HudSnapshot, kb: (a: BindAction) => string): string {
  const up = kb('pitchUp');
  const down = kb('pitchDown');
  const steer = s.balanceOn
    ? s.balanceControl === 'keys' || s.pad
      ? t('{up} {down} balance', { up, down })
      : t('mouse up/down = balance')
    : s.flightControl === 'hold' || s.pad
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

/** Balance drill: the wind level, the running share, and what to change. */
function BalanceCoach({
  b,
  streak,
}: {
  b: NonNullable<NonNullable<HudSnapshot['training']>['balance']>;
  streak: number;
}) {
  const top = b.level === BALANCE_LEVELS.length - 1;
  return (
    <>
      {b.levelUp && (
        <p className="drill-pass" data-testid="hud-balance-levelup">
          {t('▲ Next level: {i} · {label}', {
            i: b.level + 1,
            label: t(BALANCE_LEVELS[b.level]!.label),
          })}
        </p>
      )}
      {b.tip && <p data-testid="hud-balance-tip">{b.tip}</p>}
      {b.livePct !== null && (
        <p className="drill-live" data-testid="hud-balance-live">
          {t('{pct} % in balance', { pct: b.livePct })}
        </p>
      )}
      {!b.levelUp && (
        <p className="dim" data-testid="hud-balance-goal">
          {t('Wind {i}/{all} · goal {pct} %', {
            i: b.level + 1,
            all: BALANCE_LEVELS.length,
            pct: BALANCE_PASS_SHARE * 100,
          })}
          {!top &&
            ` · ${t('{n} more in a row for the next level', { n: PASSES_TO_ADVANCE - streak })}`}
        </p>
      )}
    </>
  );
}

function Hud({ engine }: { engine: GameEngine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const fresh = (tS: number): boolean => s.timeS - tS < 4;
  const hills = engine.listHills(s.mode);
  const landingFresh = s.landing !== null && fresh(s.landing.timeS);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const ghostFileRef = useRef<HTMLInputElement | null>(null);
  const [dropping, setDropping] = useState(false);
  // M40 sharing: drop an .esjreplay anywhere and it goes on the theater
  // stage — from there it can be watched, or flown against as a ghost.
  useEffect(() => {
    const over = (e: DragEvent): void => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setDropping(true);
    };
    const leave = (e: DragEvent): void => {
      if (e.relatedTarget === null) setDropping(false);
    };
    const drop = (e: DragEvent): void => {
      const f = e.dataTransfer?.files[0];
      setDropping(false);
      if (!f) return;
      e.preventDefault();
      void f.text().then((t) => engine.theaterLoad(t));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [engine]);
  const th = s.theater; // const: keeps non-null narrowing inside JSX callbacks
  const ch = s.challenge; // M27 extreme challenge
  const sb = s.sandbox; // M27 sandbox knobs
  // M42 live key labels; with a controller in hand, its buttons (Phase 15).
  const kb = (a: BindAction): string => (s.pad && padLabel(a, s.pad)) ?? labelList(s.bindings, a);
  // The per-frame cue reads the freshest snapshot/labels without re-subscribing.
  const snapRef = useRef(s);
  snapRef.current = s;
  const kbRef = useRef(kb);
  kbRef.current = kb;
  // M42 remapping capture: while set, the panel owns the keyboard (input.ts
  // rule 6) — a press either rebinds or shows the verbatim refusal, and
  // Escape cancels. Tab stays with the browser (never bound, never captured).
  const [remapFor, setRemapFor] = useState<BindAction | null>(null);
  const [bindError, setBindError] = useState<string | null>(null);
  // Phase 7 HUD (critical review H1–H3): 'clean' (default) folds the settings
  // into a menu drawer that auto-hides during runs and keeps the flight view
  // free of boards; 'full' is the pre-Phase-7 dense layout, kept as an option.
  const [hudMode, setHudMode] = useState<'clean' | 'full'>(() => {
    try {
      return localStorage.getItem('esj-hud') === 'full' ? 'full' : 'clean';
    } catch {
      return 'clean';
    }
  });
  const clean = hudMode === 'clean';
  const mile = s.flownM === null ? null : mileReached(s.flownM, s.hsM);
  const running = !s.atStart && (s.phase === 'inrun' || s.phase === 'flight');
  const [menuOpen, setMenuOpen] = useState(true);
  const runKey = s.atStart ? 'start' : running ? 'run' : 'rest';
  const prevRunKey = useRef('');
  useEffect(() => {
    if (runKey === prevRunKey.current) return;
    prevRunKey.current = runKey;
    if (runKey === 'start') setMenuOpen(true); // parked: the menu is where choices live
    if (runKey === 'run') setMenuOpen(false); // the run owns the screen
  }, [runKey]);
  const escRef = useRef({ theater: false, remap: false });
  escRef.current = { theater: s.theater !== null, remap: remapFor !== null };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape') return;
      if (escRef.current.theater || escRef.current.remap) return;
      const t = e.target;
      if (t instanceof HTMLElement && t.matches('input[type="text"], input[type="number"]')) return;
      setMenuOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A controller walks through the same menus (Phase 15).
  useEffect(() => {
    engine.padMenu = (cmd) => {
      if (escRef.current.remap) return true; // the panel waits for a key
      if (cmd === 'menu') {
        setMenuOpen((o) => !o);
        return true;
      }
      const root = document.querySelector<HTMLElement>('.hud-layer');
      return root !== null && padMenu(root, cmd);
    };
    return () => {
      engine.padMenu = null;
    };
  }, [engine]);
  const [camFlashAt, setCamFlashAt] = useState(0);
  const firstCam = useRef(true);
  useEffect(() => {
    if (firstCam.current) {
      firstCam.current = false;
      return;
    }
    setCamFlashAt(performance.now());
  }, [s.cameraMode]);
  const camVisible = !clean || s.overlayOn || performance.now() - camFlashAt < 2500;
  const landedAge = s.landing ? s.timeS - s.landing.timeS : null;
  const againReady = s.phase === 'stopped' || (landedAge !== null && landedAge >= 1);
  useEffect(() => {
    if (!remapFor) return;
    engine.beginRemapCapture();
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault(); // no scroll, no button activation, no game key
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRemapFor(null);
        return;
      }
      const err = engine.setBinding(remapFor, e.code);
      if (err) setBindError(err);
      else setRemapFor(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      engine.endRemapCapture();
    };
  }, [remapFor, engine]);
  // M29 multiplayer lobby: panel state is UI-local; presence lives in s.mp.
  // Arriving via an invite link (?room=) shows the panel immediately — a
  // hidden join result reads as "not working".
  const [mpOpen, setMpOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('room'),
  );
  const [mpName, setMpName] = useState(() => {
    try {
      return localStorage.getItem('esj-mp-name') || s.active.name || 'Pilot';
    } catch {
      return 'Pilot';
    }
  });
  const [mpCode, setMpCode] = useState(
    () => new URLSearchParams(window.location.search).get('room') ?? '',
  );
  const [mpRounds, setMpRounds] = useState(3);
  const [mpTraits, setMpTraits] = useState(false);
  // Local join hint: an empty code field must answer instantly, without a
  // server round trip that a player cannot tell apart from a stale code.
  const [mpJoinNote, setMpJoinNote] = useState<string | null>(null);
  const mpGo = (fn: (name: string) => void): void => {
    const name = mpName.trim() || 'Pilot';
    try {
      localStorage.setItem('esj-mp-name', name);
    } catch {
      /* private mode */
    }
    fn(name);
  };
  /** The join path, shared by the button and Enter in either field — in a
   *  text field Enter completes the form, it does not fire game keys. */
  const mpTryJoin = (): void => {
    if (!mpCode.trim()) {
      setMpJoinNote(msg('Type the 5-character room code shown on the host screen'));
      return;
    }
    setMpJoinNote(null);
    mpGo((name) => engine.mp.joinRoom(mpCode.trim().toUpperCase(), name));
  };

  /** Fairness rule: while a room match round is live, the attempt is one
   *  shot — restarts are refused engine-side, and the settings that would
   *  silently restart (or swap the very hill being flown) are frozen here so
   *  the HUD never offers an action that does nothing. They re-arm between
   *  rounds, so the hill can still change then. */
  const mpRoundLive = s.mp.match?.phase === 'round';

  const saveReplay = (): void => {
    const json = engine.theaterJson();
    if (!json || !s.theater) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `esj-${s.theater.hillId}-${s.theater.distanceM.toFixed(1)}m.esjreplay`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const fixedHills = s.mode === 'tournament' || s.mode === 'career' || s.mode === 'season';

  // While a rival is on the air the screen belongs to the television graphics.
  if (s.show)
    return <Broadcast engine={engine} s={s} skipKey={kb('crouch')} allKey={kb('restart')} />;

  return (
    <>
      <DeviceNote />
      <div
        className={`panel panel-tl${clean && !menuOpen ? ' collapsed' : ''}`}
        data-testid="hud-info"
      >
        <div className="tl-head">
          <h2>{s.hillName}</h2>
          {clean && (
            <button
              type="button"
              className="btn btn-ghost menu-toggle"
              data-testid="hud-menu-toggle"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? t('Hide') : t('☰ Menu')}{' '}
              <kbd>{s.pad ? padButtonName(PAD.start, s.pad) : 'Esc'}</kbd>
            </button>
          )}
        </div>
        <div className="hill-line">
          <p>
            HS {s.hsM} · K {s.kM}
            {clean ? '' : ` · ${t(PHASE_TEXT[s.phase] ?? s.phase)}`}
          </p>
          <select
            className="lang-select"
            data-testid="hud-lang-select"
            aria-label="Language · Jazyk"
            value={s.lang}
            onChange={(e) => {
              if (isLang(e.target.value)) engine.setLanguage(e.target.value);
            }}
          >
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_LABELS[l]}
              </option>
            ))}
          </select>
        </div>
        <div className="menu-body">
          <label>
            {t('Hill')}
            <select
              data-testid="hud-hill-select"
              disabled={mpRoundLive || fixedHills}
              title={fixedHills ? t('The tournament flies its own hill list') : undefined}
              value={s.hillId}
              onChange={(e) => engine.setHill(e.target.value)}
            >
              {HILL_GROUPS.map((g) => {
                const list = hills.filter((h) => h.group === g);
                return list.length === 0 ? null : (
                  <optgroup key={g} label={t(HILL_GROUP_LABELS[g])}>
                    {list.map((h) => (
                      <option key={h.id} value={h.id}>
                        {/HS\d+$/.test(h.name) ? h.name : `${h.name} (HS${h.hsM})`}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
              {s.proceduralSeed !== null && (
                <option value={s.hillId}>
                  {s.hillName} (HS{s.hsM}) · {t('generated')}
                </option>
              )}
            </select>
          </label>
          <label>
            {t('Physics')}
            <select
              data-testid="hud-profile-select"
              disabled={mpRoundLive}
              value={s.profileId}
              onChange={(e) => engine.setProfile(e.target.value as ProfileId)}
            >
              <option value="sport">{t('Sport (default)')}</option>
              <option value="realistic">{t('realistic')}</option>
              <option value="arcade">{t('arcade')}</option>
              <option value="extreme">{t('extreme')}</option>
            </select>
          </label>
          <label>
            {t('Graphics')}
            <select
              data-testid="hud-quality-select"
              disabled={mpRoundLive}
              value={s.quality}
              onChange={(e) => engine.setQuality(e.target.value as QualityTier)}
            >
              <option value="low">{t('low')}</option>
              <option value="medium">{t('medium')}</option>
              <option value="high">{t('high')}</option>
            </select>
          </label>
          <JumperEditor
            engine={engine}
            jumper={s.jumper}
            names={s.names}
            traitsOff={s.traitsOff}
            settled={s.season !== null && s.season.done > 0}
            open={s.jumperPreview}
            disabled={mpRoundLive || !!s.theater || (!s.atStart && s.phase !== 'stopped')}
          />
          <details className="gfx-adv" data-testid="hud-graphics">
            <summary>
              {t('Advanced graphics')}
              {s.graphicsCustom.length > 0 && (
                <span className="gfx-custom" data-testid="hud-graphics-custom">
                  {t('custom')} — {s.graphicsCustom.join(' · ')}
                </span>
              )}
            </summary>
            <label>
              {t('Shadows')}
              <select
                data-testid="hud-gfx-shadows"
                disabled={mpRoundLive}
                value={s.graphics.shadows}
                onChange={(e) => engine.setGraphicsTweak('shadows', e.target.value)}
              >
                <option value="auto">
                  {t('auto')} — {s.quality === 'low' ? t('off|shadows') : t('on|shadows')}
                </option>
                <option value="on">{t('on|shadows')}</option>
                <option value="off">{t('off|shadows')}</option>
              </select>
            </label>
            <label>
              {t('Render scale')}
              <select
                data-testid="hud-gfx-scale"
                disabled={mpRoundLive}
                value={s.graphics.renderScale}
                onChange={(e) => engine.setGraphicsTweak('renderScale', e.target.value)}
              >
                <option value="auto">
                  {t('auto')} — ≤{s.quality === 'high' ? '2' : s.quality === 'medium' ? '1.5' : '1'}
                  × dpr
                </option>
                {RENDER_SCALES.filter((v) => v !== 'auto').map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('World dressing')}
              <select
                data-testid="hud-gfx-dressing"
                disabled={mpRoundLive}
                value={s.graphics.dressing}
                onChange={(e) => engine.setGraphicsTweak('dressing', e.target.value)}
              >
                <option value="auto">{t('auto — full')}</option>
                <option value="sparse">{t('sparse')}</option>
                <option value="off">{t('off')}</option>
              </select>
            </label>
            <label>
              {t('Snowfall')}
              <select
                data-testid="hud-gfx-snow"
                disabled={mpRoundLive}
                value={s.graphics.snow}
                onChange={(e) => engine.setGraphicsTweak('snow', e.target.value)}
              >
                <option value="auto">{t('auto — follow weather')}</option>
                <option value="off">{t('off')}</option>
              </select>
            </label>
            <label>
              {t('Flight ribbon')} ({kb('ribbon')})
              <select
                data-testid="hud-gfx-ribbon"
                value={s.graphics.ribbon}
                onChange={(e) => engine.setGraphicsTweak('ribbon', e.target.value)}
              >
                <option value="auto">{t('shown')}</option>
                <option value="off">{t('hidden')}</option>
              </select>
            </label>
            <label>
              HUD
              <select
                data-testid="hud-density-select"
                value={hudMode}
                onChange={(e) => {
                  const v = e.target.value === 'full' ? 'full' : 'clean';
                  setHudMode(v);
                  try {
                    localStorage.setItem('esj-hud', v);
                  } catch {
                    /* private mode */
                  }
                }}
              >
                <option value="clean">{t('Clean — menu hides while jumping')}</option>
                <option value="full">{t('Full — every panel always on')}</option>
              </select>
            </label>
            <p className="dim">
              {t('Presentation only — physics, scoring and records ignore all of it.')}
            </p>
          </details>
          <details className="gfx-adv" data-testid="hud-controls">
            <summary>
              {t('Controls')}
              {s.controlsCustom.length > 0 && (
                <span className="gfx-custom" data-testid="hud-controls-custom">
                  {t('remapped')} — {s.controlsCustom.join(' · ')}
                </span>
              )}
            </summary>
            <label>
              {t('Takeoff')}
              <select
                data-testid="hud-takeoff-select"
                value={s.controls.takeoff}
                onChange={(e) => engine.setControls({ takeoff: e.target.value as TakeoffScheme })}
              >
                <option value="press">{t('Press at the gate')}</option>
                <option value="hold">{t('Hold & release (classic)')}</option>
              </select>
            </label>
            <label>
              {t('V-style')}
              <select
                data-testid="hud-v-select"
                value={s.controls.v}
                onChange={(e) => engine.setControls({ v: e.target.value as VScheme })}
              >
                <option value="auto">{t('Opens automatically')}</option>
                <option value="manual">{t('Hold the V key')}</option>
              </select>
            </label>
            <div className="bind-list" role="group" aria-label={t('key bindings')}>
              {BIND_ACTIONS.map((a) => (
                <div className="bind-row" key={a}>
                  <span className="bind-action">{t(ACTION_LABELS[a])}</span>
                  <button
                    type="button"
                    className={remapFor === a ? 'bind-capturing' : undefined}
                    data-testid={`hud-bind-${a}`}
                    aria-label={t('Rebind {action} — currently {key}', {
                      action: t(ACTION_LABELS[a]),
                      key: labelList(s.bindings, a),
                    })}
                    onClick={() => {
                      setBindError(null);
                      setRemapFor(remapFor === a ? null : a);
                    }}
                  >
                    {remapFor === a ? t('press key…') : labelList(s.bindings, a)}
                  </button>
                </div>
              ))}
            </div>
            {bindError && (
              <p className="bind-error" role="alert" data-testid="hud-bind-error">
                {bindError}
              </p>
            )}
            <button
              type="button"
              className="btn"
              data-testid="hud-bind-reset"
              onClick={() => {
                engine.resetBindings();
                setBindError(null);
                setRemapFor(null);
              }}
            >
              {t('Reset to defaults')}
            </button>
            <p className="dim">
              {t(
                'Pick a control, then press a key. Tab, Escape and browser shortcuts are reserved; theater keys are fixed for now.',
              )}
            </p>
            <p className="dim" data-testid="hud-pad-note">
              {t(
                'Controller: press any button on it. {jump} goes, jumps and lands, the stick keeps your balance, {menu} opens the menu, the cross moves through it.',
                {
                  jump: padButtonName(PAD.south, s.pad ?? 'xbox'),
                  menu: padButtonName(PAD.start, s.pad ?? 'xbox'),
                },
              )}
            </p>
          </details>
          <label>
            {t('Weather')}
            <select
              data-testid="hud-weather-select"
              disabled={mpRoundLive}
              value={s.weather}
              onChange={(e) => engine.setWeather(e.target.value)}
            >
              <option value="auto">
                {t('auto')} — {s.weatherAutoLabel}
              </option>
              {WEATHER_IDS.map((w: WeatherId) => (
                <option key={w} value={w}>
                  {t(WEATHERS[w].label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Mode')}
            <select
              data-testid="hud-mode-select"
              disabled={mpRoundLive}
              value={s.mode}
              onChange={(e) => {
                const v = e.target.value;
                if (isGameMode(v)) engine.setMode(v);
              }}
            >
              <option value="quick">{t('Quick Jump')}</option>
              <option value="training">{t('Training')}</option>
              <option value="meet">{t('5-Bot Meet')}</option>
              <option value="comp">{t('2-Round Competition')}</option>
              <option value="tournament">{t('Four Hills Tournament')}</option>
              <option value="season">{t('World Cup season')}</option>
              <option value="career">{t('Career Season')}</option>
              <option value="extreme">{t('Extreme Challenge')}</option>
              <option value="sandbox">{t('Sandbox')}</option>
            </select>
          </label>
          {(s.meeting || (s.tour && !s.career)) && (
            <label>
              {t('Field')}
              <select
                data-testid="hud-difficulty-select"
                disabled={mpRoundLive || (s.season !== null && s.season.done > 0)}
                value={s.difficulty}
                onChange={(e) => engine.setDifficulty(e.target.value as DifficultyTier)}
              >
                {DIFFICULTY_TIERS.map((d) => (
                  <option key={d} value={d}>
                    {t(DIFFICULTY_LABELS[d])}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.tour && (
            <label>
              {t("Rivals' jumps")}
              <select
                data-testid="hud-show-select"
                value={s.showLevel}
                onChange={(e) => engine.setShowLevel(e.target.value)}
              >
                <option value="all">{t('show all of them')}</option>
                <option value="key">{t('only the important ones')}</option>
                <option value="off">{t('just the board')}</option>
              </select>
            </label>
          )}
          {s.balanceOn ? (
            <>
              <label>
                {t('Fly')}
                <select
                  data-testid="hud-balance-select"
                  aria-describedby="hud-control-hint"
                  disabled={mpRoundLive}
                  value={s.balanceControl}
                  onChange={(e) => engine.setBalanceControl(e.target.value as BalanceControl)}
                >
                  {BALANCE_CONTROLS.map((c) => (
                    <option key={c} value={c}>
                      {t(BALANCE_CONTROL_LABELS[c])}
                    </option>
                  ))}
                </select>
              </label>
              <p className="dim control-hint" id="hud-control-hint" data-testid="hud-control-hint">
                {balanceControlHint(s.balanceControl, kb('pitchUp'), kb('pitchDown'))}
              </p>
            </>
          ) : (
            <>
              <label>
                {t('Fly')}
                <select
                  data-testid="hud-control-select"
                  aria-describedby="hud-control-hint"
                  disabled={mpRoundLive}
                  value={s.flightControl}
                  onChange={(e) => engine.setFlightControl(e.target.value as FlightControlMode)}
                >
                  {FLIGHT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {t(FLIGHT_MODE_LABELS[m])}
                    </option>
                  ))}
                </select>
              </label>
              <p className="dim control-hint" id="hud-control-hint" data-testid="hud-control-hint">
                {flightModeHint(s.flightControl, kb('pitchUp'), kb('pitchDown'))}
              </p>
            </>
          )}
          <div className="mp-assist-row">
            {!mpOpen && s.mp.code === null && (
              <button
                type="button"
                className="mp-open"
                data-testid="hud-mp-open"
                onClick={() => {
                  setMpOpen(true);
                  engine.mp.browseRecords(s.hillId); // M34: show what the server remembers
                }}
              >
                {t('Multiplayer')}
              </button>
            )}
            <label>
              {t('Assist')}
              <select
                data-testid="hud-assist-select"
                disabled={mpRoundLive}
                value={s.assist}
                onChange={(e) => engine.setAssist(e.target.value as AssistLevel)}
              >
                <option value="off">{t('None')}</option>
                <option value="standard">{t('Standard')}</option>
                <option value="beginner">{t('Beginner')}</option>
              </select>
            </label>
          </div>
          {s.training && (
            <label>
              {t('Drill')}
              <select
                data-testid="hud-drill-select"
                value={s.training.id}
                onChange={(e) => engine.setDrill(e.target.value as DrillId)}
              >
                {drillsFor(s.balanceOn).map((d) => (
                  <option key={d.id} value={d.id}>
                    {t(d.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.training?.balance && (
            <label>
              {t('Training wind')}
              <select
                data-testid="hud-balance-level"
                value={s.training.balance.level}
                onChange={(e) => engine.setBalanceLevel(Number(e.target.value))}
              >
                {BALANCE_LEVELS.map((l, i) => (
                  <option key={l.label} value={i}>
                    {i + 1} · {t(l.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {s.pb && !s.training && !s.challenge && !s.sandbox && (
          <p className="pb" data-testid="hud-pb">
            ★ {t('PB {pts} pts', { pts: fx(s.pb.points, 1) })} · {fx(s.pb.distanceM, 1)} m
          </p>
        )}
        {s.hillRecord && !s.training && !s.challenge && !s.sandbox && (
          <p className="dim" data-testid="hud-hill-record">
            {t('Hill record: {name}, {pts} pts · {m} m', {
              name: s.hillRecord.name,
              pts: fx(s.hillRecord.points, 1),
              m: fx(s.hillRecord.distanceM, 1),
            })}
          </p>
        )}
        {s.labels.map((l) => (
          <p className="label-deviation" key={l}>
            ⚠ {l}
          </p>
        ))}
      </div>

      <div className="panel panel-tr">
        <p
          data-testid="hud-wind"
          className={s.windAlongMs >= 0.3 ? 'wind-head' : s.windAlongMs <= -0.3 ? 'wind-tail' : ''}
        >
          {windText(s)}
        </p>
        {s.leadM !== null && (
          <p className="tv-lead" data-testid="hud-lead">
            <i className="tv-line" /> {t('To lead: {m} m', { m: fx(s.leadM, 1) })}
          </p>
        )}
        <p className={`dim${camVisible ? '' : ' is-hidden'}`} data-testid="hud-camera">
          {t('cam')} {CAMERA_MODES.indexOf(s.cameraMode) + 1}/{CAMERA_MODES.length} {s.cameraLabel}{' '}
          · fps <span data-testid="hud-fps">{s.fps.toFixed(0)}</span>
          {s.overlayOn ? ` · ${t('overlay on')} (${kb('overlay')})` : ''}
        </p>
      </div>

      {/* Phase 7: the α gauge has its own right-centre anchor — boards can no
          longer cover it (review H3: ghost/meet boards hid 74 % of it). */}
      <div className="alpha-dock">
        {(s.overlayOn ||
          (!s.balanceOn &&
            (s.flightControl === 'keyboard' || s.flightControl === 'hold' || !s.ribbonVisible))) &&
          s.phase === 'flight' &&
          (() => {
            // Style corridor gauge (M16): α needle, the rising efficiency
            // band, the stall edge, and a wobble column — the flight meter
            // that turns the corridor into something you can actually fly.
            const lo = 10;
            const span = 40;
            const at = (deg: number) =>
              `${(Math.min(1, Math.max(0, (deg - lo) / span)) * 100).toFixed(1)}%`;
            const frac = (deg: number) => `${((deg / span) * 100).toFixed(1)}%`;
            const inBand = Math.abs(s.alphaDeg - s.bandDeg) <= s.bandHalfDeg;
            const danger =
              s.alphaDeg > s.stallDeg - 3 || s.alphaDeg < s.bandDeg - s.bandHalfDeg - 4;
            const state = danger ? 'bad' : inBand ? 'ok' : 'warn';
            return (
              <div className="alpha-gauge" data-testid="hud-alpha" aria-label={t('style corridor')}>
                <div className="ag-track">
                  <div
                    className="ag-band"
                    style={{
                      bottom: at(s.bandDeg - s.bandHalfDeg),
                      height: frac(2 * s.bandHalfDeg),
                    }}
                  />
                  <div className="ag-stall" style={{ bottom: at(s.stallDeg) }} />
                  {s.attitudeTargetDeg !== null && (
                    <div
                      className="ag-target"
                      data-testid="hud-alpha-target"
                      style={{ bottom: at(s.attitudeTargetDeg) }}
                    />
                  )}
                  <div
                    className={`ag-needle ag-${state}`}
                    data-testid="hud-alpha-needle"
                    style={{ bottom: at(s.alphaDeg) }}
                  />
                </div>
                <div className="ag-wobble" style={{ height: `${(s.wobble * 100).toFixed(0)}%` }} />
                <span className="ag-read">α {s.alphaDeg.toFixed(0)}°</span>
              </div>
            );
          })()}
      </div>

      <div
        className={`panel panel-bl${clean && (s.atStart || s.phase === 'stopped') ? ' is-hidden' : ''}`}
        data-testid="hud-speed"
      >
        <span className="big">{s.speedKmh.toFixed(0)}</span>
        <span className="unit">km/h</span>
      </div>

      {/* Whose turn is it? A chip at
       *  top centre answers it at all times, from both the jumper's and the
       *  waiting pilot's seat — never guess who owes the next jump. */}
      {s.mp.match?.phase === 'round' && (
        <div
          className={`mp-turn${s.mp.match.turnId === s.mp.youId ? ' mp-turn-me' : ''}`}
          data-testid="hud-mp-turn"
        >
          {s.mp.match.turnId === s.mp.youId
            ? t("YOU'RE UP — fly when ready")
            : s.mp.match.turnId === null
              ? t('Board updating — jumps are being scored')
              : t('{name} is up', {
                  name: s.mp.players.find((p) => p.id === s.mp.match?.turnId)?.name ?? t('A pilot'),
                })}
        </div>
      )}

      <LiveCue
        engine={engine}
        textFor={(f) =>
          // The start card and the result band carry their own prompts.
          (f.cue === 'start' && !snapRef.current.theater) ||
          (f.cue === 'again' && snapRef.current.landing)
            ? ''
            : cueText(f, snapRef.current, kbRef.current)
        }
      />
      <TimingBar engine={engine} keyLabel={kb('crouch')} />
      <BalanceGauge engine={engine} upKey={kb('pitchUp')} downKey={kb('pitchDown')} />

      {s.atStart && !s.theater && !s.jumperPreview && (
        <div
          className={`start-card${s.intro ? ' is-intro' : ''}`}
          data-testid="hud-start-card"
          style={
            s.hillGroup === 'fictional' || s.hillGroup === 'giant'
              ? { borderTop: `4px solid ${s.accent}` }
              : undefined
          }
        >
          <div className="sc-head">
            <h3>
              {s.hillName}
              {(s.hillGroup === 'fictional' || s.hillGroup === 'giant') && (
                <span
                  className="hill-badge"
                  data-testid="hud-hill-badge"
                  style={{ borderColor: s.accent, color: s.accent }}
                >
                  ✦ {s.hillGroup === 'giant' ? t('Giant') : t('Fictional')}
                </span>
              )}
            </h3>
            {s.tagline && <p className="sc-tagline">{s.tagline}</p>}
            <p className="dim">
              {t(
                'K {k} is the construction point · HS {hs} the hill size — land near K or beyond',
                { k: s.kM, hs: s.hsM },
              )}
            </p>
            {s.autoGoS !== null && (
              <p className="sc-turn" data-testid="hud-auto-go">
                {t('Your turn — the run starts by itself in {s} s', { s: Math.ceil(s.autoGoS) })}
              </p>
            )}
          </div>
          <ul>
            <li>
              <kbd>{kb('crouch')}</kbd> {t('push off the bar')}
            </li>
            {s.training?.balance ? (
              <li>{t('the takeoff is automatic — only balance counts')}</li>
            ) : (
              <li>
                <kbd>{kb('crouch')}</kbd>{' '}
                {s.controls.takeoff === 'press'
                  ? t('at the blue gate — jump')
                  : t('hold, release at the gate')}
              </li>
            )}
            <li>
              {s.balanceOn ? (
                s.balanceControl === 'keys' || s.pad ? (
                  <>
                    <kbd>{kb('pitchUp')}</kbd> <kbd>{kb('pitchDown')}</kbd>{' '}
                    {t('keep your balance in the air')}
                  </>
                ) : (
                  <>
                    <kbd>{t('Mouse')}</kbd> {t('up and down to keep your balance in the air')}
                  </>
                )
              ) : !s.pad && (s.flightControl === 'follow' || s.flightControl === 'drag') ? (
                <>
                  <kbd>{t('Mouse')}</kbd>{' '}
                  {s.flightControl === 'follow'
                    ? t('point to aim the skis in flight')
                    : t('push up or down to tilt the skis')}
                </>
              ) : (
                <>
                  <kbd>{kb('pitchUp')}</kbd> <kbd>{kb('pitchDown')}</kbd>{' '}
                  {t('trim the skis in flight')}
                </>
              )}
            </li>
            <li>
              <kbd>{kb('crouch')}</kbd> {t('just before touchdown — telemark')}
            </li>
          </ul>
          <button type="button" className="btn btn-primary" onClick={() => engine.go()}>
            {t('Press {key} to go', { key: kb('crouch') })}
          </button>
        </div>
      )}

      {s.takeoff && s.timeS - s.takeoff.timeS < 2 && (
        <div className={`toast flash-${s.takeoff.verdict}`} data-testid="hud-takeoff-flash">
          {takeoffText(s.takeoff)}
        </div>
      )}
      {s.earlyPress && (
        <div className="toast flash-early" data-testid="hud-early-press">
          {t('Too early — wait for the blue gate')}
        </div>
      )}

      {s.flownM !== null && (
        <div className="projection" data-testid="hud-flown">
          <span className="big">{s.flownM.toFixed(0)}</span>
          <span className="unit">m</span>
          <span className="delta">{t('of {m}', { m: s.hsM })}</span>
        </div>
      )}
      {mile !== null && (
        <div className="toast" data-testid="hud-mile">
          {mile}
        </div>
      )}
      {s.phase === 'flight' && s.flownM === null && s.predDistanceM !== null && (
        <div className="projection" data-testid="hud-projection">
          <span className="big">≈ {s.predDistanceM.toFixed(0)}</span>
          <span className="unit">m</span>
          <span
            className={`delta ${s.predDistanceM >= s.kM ? 'plus' : 'minus'}`}
            data-testid="hud-kdelta"
          >
            {s.predDistanceM >= s.kM ? '+' : '−'}
            {t('{m} vs K', { m: Math.abs(s.predDistanceM - s.kM).toFixed(0) })}
          </span>
        </div>
      )}

      {s.telemarkLocked && (
        <div className="toast toast-lock" data-testid="hud-telelock">
          {t('✓ TELEMARK LOCKED')}
        </div>
      )}

      {s.landing && !s.theater && (
        <div
          className={`distance outcome-${s.landing.outcome} ${landingFresh ? 'show' : 'final'}`}
          data-testid="hud-distance"
        >
          <span className="big">{fx(s.landing.distanceM, 1)}</span>
          <span className="unit">m</span>
          <div className="outcome" role="status" data-testid="hud-outcome">
            {t(OUTCOME_TEXT[s.landing.outcome] ?? s.landing.outcome)}
          </div>
          <div className="outcome-note">{outcomeNote(s.landing.distanceM, s.kM, s.hsM)}</div>
          {s.balanceNote && (
            <div className="balance-note" data-testid="hud-balance-note">
              {s.balanceNote}
            </div>
          )}
          {s.assistHint && (
            <div className="balance-note dim" data-testid="hud-assist-hint">
              {t('Too wild? Assist: Standard in the menu does half the balancing for you.')}
            </div>
          )}
          {s.rank !== null && s.meeting && (
            <div className="rank" data-testid="hud-rank">
              P{s.rank}/{s.meet.length}
            </div>
          )}
          {s.score && (
            <div className="score" data-testid="hud-points">
              {s.newRecord && (
                <div className="record" data-testid="hud-record">
                  {t('★ NEW PERSONAL BEST')}
                </div>
              )}
              <span className="points">{t('{pts} pts', { pts: fx(s.score.totalPoints, 1) })}</span>
              <div className="score-parts">
                {t('DIST {a} · STYLE {b} · WIND {c}', {
                  a: fx(s.score.distancePoints, 1),
                  b: fx(s.score.stylePoints, 1),
                  c: `${s.score.windPoints >= 0 ? '+' : '−'}${fx(Math.abs(s.score.windPoints), 1)}`,
                })}
              </div>
              <div className="score-judges" data-testid="hud-judges">
                {s.score.judgeScores.map((m, i) => (
                  <span key={i} className={judgeDropped(s.score!.judgeScores, i) ? 'dropped' : ''}>
                    {fx(m, 1)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {againReady && (
            <div className="result-actions">
              <span className="retry" data-testid="hud-retry">
                {s.mp.match?.phase === 'round'
                  ? t('Jump stands — one attempt per round')
                  : s.showDue
                    ? t('{key} — on with the broadcast', { key: kb('crouch') })
                    : `${s.retryHint} · ${t('{key} works too', { key: kb('crouch') })}`}
              </span>
              {!s.theater && s.replayAvailable && s.phase === 'stopped' && (
                <button
                  type="button"
                  className="btn"
                  data-testid="btn-watch-replay"
                  onClick={() => engine.toggleTheater()}
                >
                  ▶ {t('Replay')} ({kb('theater')})
                </button>
              )}
              {s.ghostAllowed && s.phase === 'stopped' && s.ghostLast?.sameHill && (
                <button type="button" className="btn" onClick={() => engine.ghostFromLast()}>
                  {t('Race this jump')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Right column: one flex-stack — the old
          fixed-pixel anchors collided once the mp match strip grew. */}
      <div className="panel-r">
        {s.training && (
          <div className="training" data-testid="hud-training">
            <h3>
              {t('Training')} — {t(s.training.label)}
            </h3>
            <p className="drill-instr">{t(s.training.instruction)}</p>
            {s.training.targetM !== null && (
              <p className="dim">
                {t('Target {m} m · band ±{b} m', {
                  m: s.training.targetM.toFixed(0),
                  b: s.training.passBandM ?? 0,
                })}
              </p>
            )}
            {s.phase === 'flight' && s.predDistanceM !== null && s.training.targetM !== null && (
              <p data-testid="hud-drill-live">
                ≈ {fx(s.predDistanceM, 1)} m ·{' '}
                {Math.abs(s.predDistanceM - s.training.targetM) <= (s.training.passBandM ?? 0)
                  ? t('on target')
                  : `${(s.predDistanceM - s.training.targetM > 0 ? '+' : '−') + fx(Math.abs(s.predDistanceM - s.training.targetM), 1)} m`}
              </p>
            )}
            {s.training.verdict && (
              <p
                className={s.training.verdict.pass ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-drill-verdict"
              >
                {s.training.verdict.pass ? t('✓ PASS') : t('✗ MISS')} ·{' '}
                {s.training.verdict.metricText}
                {s.training.streak > 1 ? ` · ${t('streak {i}', { i: s.training.streak })}` : ''}
              </p>
            )}
            {s.training.balance && (
              <BalanceCoach b={s.training.balance} streak={s.training.streak} />
            )}
          </div>
        )}

        {ch && (
          <div className="training" data-testid="hud-challenge">
            <h3>
              {t('Extreme challenge')} — {s.hillName}
            </h3>
            <p className="drill-instr">{ch.label}</p>
            {ch.verdict && (
              <p
                className={ch.verdict.pass ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-challenge-verdict"
              >
                {ch.verdict.label}
              </p>
            )}
            <p className="dim">{t('Extreme jumps stay out of the record book')}</p>
          </div>
        )}

        {s.ghostAllowed && !s.theater && (!clean || !running) && (
          <div className="training" data-testid="hud-ghost">
            <h3>{t('Ghost opponent')}</h3>
            {s.ghost ? (
              <p data-testid="hud-ghost-active">
                {t('Racing {name}', { name: s.ghost.player })}
                {s.ghost.distanceM !== null ? ` — ${fx(s.ghost.distanceM, 1)} m` : ''}
              </p>
            ) : (
              <p className="dim">{t('Ghost off — fly a recorded jump alongside your own')}</p>
            )}
            {s.ghost?.deltaM != null && (
              <p
                className={s.ghost.deltaM >= 0 ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-ghost-delta"
              >
                {s.ghost.deltaM >= 0 ? '+' : '−'}
                {t('{m} m vs ghost', { m: fx(Math.abs(s.ghost.deltaM), 1) })}
              </p>
            )}
            <div className="sandbox-presets">
              <button
                type="button"
                data-testid="hud-ghost-last"
                onClick={() => engine.ghostFromLast()}
              >
                {s.ghostLast?.sameHill && s.ghostLast.distanceM !== null
                  ? t('Race last jump ({m} m)', { m: fx(s.ghostLast.distanceM, 1) })
                  : t('Ghost: last jump')}
              </button>
              <button
                type="button"
                data-testid="hud-ghost-open"
                onClick={() => ghostFileRef.current?.click()}
              >
                ⤒ .esjreplay…
              </button>
              {s.ghost && (
                <button
                  type="button"
                  data-testid="hud-ghost-off"
                  onClick={() => engine.clearGhost()}
                >
                  {t('Ghost off')}
                </button>
              )}
              <input
                ref={ghostFileRef}
                type="file"
                accept=".esjreplay,application/json"
                className="hidden-file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.text().then((t) => engine.ghostLoadJson(t));
                  e.target.value = '';
                }}
              />
            </div>
            {s.ghostError && (
              <p className="theater-error" data-testid="hud-ghost-error">
                {s.ghostError}
              </p>
            )}
            <p className="dim">{t('Visual pacing only — physics and records untouched')}</p>
          </div>
        )}

        {sb && (!clean || !running) && (
          <div className="training sandbox" data-testid="hud-sandbox">
            <h3>{t('Sandbox physics')}</h3>
            <p className="dim">{t('Applies on the next jump · records quarantined')}</p>
            {(Object.keys(SANDBOX_LIMITS) as SandboxKey[]).map((k) => (
              <label key={k} className="sandbox-row">
                {t(SANDBOX_LABELS[k])}
                <input
                  type="range"
                  data-testid={`hud-sandbox-${k}`}
                  min={SANDBOX_LIMITS[k][0]}
                  max={SANDBOX_LIMITS[k][1]}
                  step={k === 'massKg' ? 1 : k === 'headwindMs' ? 0.5 : 0.01}
                  value={sb[k]}
                  onChange={(e) => engine.setSandbox({ [k]: Number(e.target.value) })}
                />
                <span>{sb[k]}</span>
              </label>
            ))}
            <div className="sandbox-presets">
              {SANDBOX_PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => engine.setSandbox(p.patch)}>
                  {t(p.label)}
                </button>
              ))}
            </div>
            <div className="sandbox-proc" data-testid="hud-sandbox-proc">
              <p className="dim">
                {t(
                  "Procedural hills: seed-generated fiction (provenance 'seed'), realistic physics, K-point band approximate",
                )}
              </p>
              <label className="sandbox-row">
                {t('seed')}
                <input
                  type="number"
                  data-testid="hud-sandbox-seed"
                  min={0}
                  max={4294967295}
                  step={1}
                  value={s.procSeed}
                  onChange={(e) => engine.setProcSeed(Number(e.target.value))}
                />
              </label>
              <div className="sandbox-presets">
                <button
                  type="button"
                  data-testid="hud-sandbox-fly"
                  onClick={() => engine.flyProcedural()}
                >
                  {t('Fly seed {seed}', { seed: s.procSeed })}
                </button>
                <button
                  type="button"
                  data-testid="hud-sandbox-roll"
                  onClick={() => engine.rollProcSeed()}
                >
                  {t('Roll dice')}
                </button>
              </div>
              {s.proceduralSeed !== null && (
                <p data-testid="hud-sandbox-proc-active">
                  {t('Flying {hill} — seed {seed}, HS {hs} / K {k}', {
                    hill: s.hillName,
                    seed: s.proceduralSeed,
                    hs: s.hsM,
                    k: s.kM,
                  })}
                </p>
              )}
            </div>
          </div>
        )}

        {(mpOpen || s.mp.code !== null || s.mp.error !== null) && (
          <div className="training mp" data-testid="hud-mp">
            <h3>{t('Multiplayer')}</h3>
            {s.mp.code === null ? (
              <>
                <label>
                  {t('Name')}
                  <input
                    type="text"
                    data-testid="hud-mp-name"
                    value={mpName}
                    maxLength={24}
                    onChange={(e) => setMpName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && mpTryJoin()}
                  />
                </label>
                <div className="mp-actions">
                  <button
                    type="button"
                    data-testid="hud-mp-create"
                    onClick={() => mpGo((name) => engine.mp.createRoom(name, mpRounds, mpTraits))}
                  >
                    {t('Create room')}
                  </button>
                  <button type="button" data-testid="hud-mp-join" onClick={mpTryJoin}>
                    {t('Join')}
                  </button>
                </div>
                <label>
                  {t('Room code')}
                  <input
                    type="text"
                    data-testid="hud-mp-code"
                    value={mpCode}
                    maxLength={5}
                    placeholder="ABCDE"
                    onChange={(e) => {
                      setMpCode(e.target.value.toUpperCase());
                      setMpJoinNote(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && mpTryJoin()}
                  />
                </label>
                <label>
                  {t('Rounds')}
                  <input
                    type="number"
                    data-testid="hud-mp-rounds"
                    min={1}
                    max={5}
                    value={mpRounds}
                    onChange={(e) =>
                      setMpRounds(Math.max(1, Math.min(5, Number(e.target.value) || 3)))
                    }
                  />
                </label>
                <label className="mp-traits">
                  <input
                    type="checkbox"
                    data-testid="hud-mp-traits"
                    checked={mpTraits}
                    onChange={(e) => setMpTraits(e.target.checked)}
                  />
                  {t('Jumpers keep their abilities')}
                </label>
                {mpJoinNote && (
                  <p className="drill-fail" data-testid="hud-mp-join-note">
                    {t(mpJoinNote)}
                  </p>
                )}
                {s.mp.error && (
                  <p
                    className={
                      s.mp.error === 'connecting' || s.mp.error === 'room-gone-restart'
                        ? 'dim'
                        : 'drill-fail'
                    }
                    data-testid="hud-mp-error"
                  >
                    {mpErrorText(s.mp.error, mpCode.trim().toUpperCase() || null)}
                  </p>
                )}
                <p className="dim">
                  {t(
                    'Share the code with one other device — it joins here and the match starts when both press Ready',
                  )}
                </p>
              </>
            ) : (
              <>
                <p>
                  {t('Room')} <code data-testid="hud-mp-room">{s.mp.code}</code>
                </p>
                {s.mp.error && (
                  <p className="dim" data-testid="hud-mp-conn">
                    {mpErrorText(s.mp.error, s.mp.code, s.mp.errorNote)}
                  </p>
                )}
                <p
                  className="dim mp-invite"
                  data-testid="hud-mp-invite"
                >{`${window.location.origin}/?room=${s.mp.code}`}</p>
                <p className="dim">
                  {t('…or open')} <b>{window.location.host}</b>{' '}
                  {t('on the other device and type code')} <code>{s.mp.code}</code>
                </p>
                {s.mp.traits && (
                  <p className="dim" data-testid="hud-mp-traits-on">
                    {t('Jumpers keep their abilities')}
                  </p>
                )}
                <p data-testid="hud-mp-count">
                  {t('{a} jumping · {b} watching', {
                    a: s.mp.players.length,
                    b: s.mp.spectators.length,
                  })}
                </p>
                <div data-testid="hud-mp-roster">
                  {s.mp.players.map((p) => (
                    <p
                      key={p.id}
                      className={
                        p.connected === false ? 'dim' : p.id === s.mp.youId ? 'me-you' : ''
                      }
                    >
                      {p.name}
                      {p.connected === false
                        ? ` ${t('(connection lost — board kept)')}`
                        : p.id === s.mp.youId
                          ? ` ${t('(you)')}`
                          : ''}
                    </p>
                  ))}
                  {s.mp.spectators.map((p) => (
                    <p key={p.id} className="dim">
                      {p.name} {t('(watching)')}
                    </p>
                  ))}
                </div>
                <MpMatch s={s} engine={engine} />
                <div className="mp-actions">
                  <button
                    type="button"
                    data-testid="hud-mp-leave"
                    onClick={() => engine.mp.leave()}
                  >
                    {t('Leave')}
                  </button>
                </div>
              </>
            )}
            {/* M34 persistent history, read from the server store — visible in
                the lobby and in a room alike. Fetched when the panel opens,
                when the hill changes, and when a match reaches FINAL. */}
            {s.mp.records && (
              <div className="mp-records" data-testid="hud-mp-records">
                <h4>{`${t('Hill records')} — ${s.mp.records.hill === s.hillId ? s.hillName : s.mp.records.hill}`}</h4>
                {s.mp.records.top.length === 0 ? (
                  <p className="dim">{t('No verified jumps here yet — finish a match.')}</p>
                ) : (
                  s.mp.records.top
                    .slice(0, 5)
                    .map((c, i) => (
                      <p key={`${c.pilot}-${c.finishedAt}-${i}`}>
                        {`${i + 1}. ${c.pilot} — ${fx(c.distanceM, 1)} m · ${t('{pts} pt', { pts: fx(c.points, 1) })} · ${outcomeWord(c.outcome)}`}
                      </p>
                    ))
                )}
                {s.mp.records.recent.length > 0 && (
                  <p
                    className="dim"
                    data-testid="hud-mp-recent"
                  >{`${t('Finished matches:')} ${s.mp.records.recent
                    .slice(0, 3)
                    .map((m) => `${m.code} · ${m.standings[0]?.name ?? '?'}`)
                    .join(' · ')}`}</p>
                )}
              </div>
            )}
          </div>
        )}

        {s.meeting && s.meet.length > 0 && (!clean || !running) && (
          <div className={`meet ${s.meetRounds > 1 ? 'me-2r' : ''}`} data-testid="hud-meet">
            <h3>
              {s.meetFinal
                ? t('FINAL — competition result')
                : t('Round {i}/{all}', { i: s.meetRound, all: s.meetRounds })}
            </h3>
            {s.meet.map((r, i) => (
              <p key={r.name} className={r.isPlayer ? 'me-you' : ''}>
                <span className="me-pos">{i + 1}</span>
                <span
                  className="me-name"
                  title={`${r.isPlayer ? playerLabel(s) : r.name}${r.country ? ` ${r.country}` : ''}`}
                >
                  {r.isPlayer ? playerLabel(s) : r.name}
                  {r.country ? ` ${r.country}` : ''}
                </span>
                <span className="me-dist">{lastDist(r.dist)}</span>
                <span className="me-pts">{rowPts(r, s.meetRounds > 1)}</span>
              </p>
            ))}
          </div>
        )}

        {s.career && (!clean || !running) && (
          <CareerPanel career={s.career} you={playerLabel(s)} engine={engine} />
        )}
        {s.season && (!clean || !running) && <SeasonPanel season={s.season} engine={engine} />}

        {s.tour && (!clean || !running) && <TourBoard tour={s.tour} you={playerLabel(s)} />}

        {s.phase === 'stopped' && s.attribution && (
          <div className="attrib" data-testid="hud-attrib">
            <h3>{t('Where did the meters go?')}</h3>
            <p className="attrib-ref">
              {t('Same-wind perfect pilot:')} <b>{fx(s.attribution.refDistanceM, 1)} m</b>
            </p>
            <ul>
              {attribRows(s.attribution).map((r, i) => (
                <li key={r.label} className={i === 0 ? 'attrib-head' : 'attrib-sub'}>
                  <span>{r.label}</span>
                  <b className={r.lost ? 'minus' : 'plus'}>{meterText(r.displayM)}</b>
                </li>
              ))}
            </ul>
            <p className="dim">
              {s.takeoff ? t('Takeoff {pct}%', { pct: s.takeoff.qualityPct }) : ''}
              {s.landing && s.landing.outcome === 'telemark' ? ` · ${t('telemark stuck')}` : ''}
            </p>
          </div>
        )}
      </div>

      {s.stats && (
        <div className="panel panel-stats" data-testid="hud-stats">
          <h2>{t('Record book')}</h2>
          <p className="stats-summary" data-testid="hud-stats-summary">
            {[
              t('{n} jumps', { n: s.stats.summary.jumps }),
              t('{n} telemarks', { n: s.stats.summary.telemarks }),
              t('{n} jump-outs', { n: s.stats.summary.jumpOuts }),
              t('{n} falls', { n: s.stats.summary.falls }),
              t('{m} m flown', { m: Math.round(s.stats.summary.totalDistanceM) }),
              t('{n} hills', { n: s.stats.summary.hillsVisited }),
            ].join(' · ')}
          </p>
          {s.stats.summary.longestRankedM !== null && (
            <p className="stats-best">
              {t('★ Longest jump {m} m', { m: fx(s.stats.summary.longestRankedM, 1) })}
              {s.stats.summary.bestRankedPoints !== null &&
                ` · ${t('best {pts} pts', { pts: fx(s.stats.summary.bestRankedPoints, 1) })}`}
            </p>
          )}
          {s.stats.summary.assistedJumps > 0 && (
            <p className="label-deviation">
              {t('{n} assisted jumps kept as history — medals are clean-only', {
                n: s.stats.summary.assistedJumps,
              })}
            </p>
          )}
          {s.stats.summary.quarantinedJumps > 0 && (
            <p className="label-deviation" data-testid="hud-stats-quarantined">
              {t('{n} extreme/sandbox jumps kept as history — medals are competitive-only', {
                n: s.stats.summary.quarantinedJumps,
              })}
            </p>
          )}
          <div className="stats-medals">
            {s.stats.medals.length === 0 && <p className="dim">{t('No medals yet — go fly.')}</p>}
            {s.stats.medals.map((m) => (
              <p className="stats-medal" key={m.hillId}>
                <span className="stats-hill">{m.name}</span>
                {m.bests.length === 0 && <span className="dim"> {t('no clean jump')}</span>}
                {m.bests.map((b, i) => (
                  <span className="stats-entry" key={b.profileId}>
                    {i > 0 ? ' · ' : ' '}
                    {fx(b.distanceM, 1)} m · {t('{pts} pts', { pts: fx(b.points, 1) })}
                    {recordTags(b).map((tag) => (
                      <em className="stats-tag" key={tag}>
                        {' '}
                        {tag}
                      </em>
                    ))}
                  </span>
                ))}
                {m.historyBest && (
                  <em className="stats-tag">
                    {' '}
                    {t('(best quarantined/assisted {m} m)', { m: fx(m.historyBest.distanceM, 1) })}
                  </em>
                )}
              </p>
            ))}
          </div>
          {s.stats.recent.length > 0 && (
            <div className="stats-recent">
              <h3>{t('Recent')}</h3>
              {s.stats.recent.map((r, i) => (
                <p key={i} className="stats-entry">
                  {new Date(r.entry.tsMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  {r.hillName} — {fx(r.entry.distanceM, 1)} m ·{' '}
                  {t('{pts} pts', { pts: fx(r.entry.points, 1) })} · {outcomeWord(r.entry.outcome)}
                  {recordTags(r.entry).map((tag) => (
                    <em className="stats-tag" key={tag}>
                      {' '}
                      {tag}
                    </em>
                  ))}
                </p>
              ))}
            </div>
          )}
          <p className="dim">
            {t('{key} closes · records are local to this browser', { key: kb('stats') })}
          </p>
        </div>
      )}

      {th && (
        <div className="theater" data-testid="hud-theater">
          <div className="theater-head">
            <span className="theater-title" data-testid="theater-title">
              {t('Replay')} · {fx(th.distanceM, 1)} m · {outcomeWord(th.outcome)}
            </span>
            <span className="dim">
              {t(PHASE_TEXT[th.phase] ?? th.phase)} · {fx(th.timeS, 1)} s ·{' '}
              {((th.tick / th.totalTicks) * 100).toFixed(0)} %
            </span>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-close"
              onClick={() => engine.closeTheater()}
            >
              ✕ {t('close')} ({kb('theater')})
            </button>
          </div>
          <div className="theater-track" data-testid="theater-track">
            <input
              type="range"
              min={0}
              max={th.totalTicks}
              value={th.tick}
              data-testid="theater-scrub"
              onChange={(e) => engine.theaterSeek(Number(e.target.value))}
              aria-label={t('replay timeline')}
            />
            {th.events.map((ev) => (
              <span
                key={`${ev.tick}-${ev.label}`}
                className="theater-mark"
                style={{ left: `${(ev.tick / th.totalTicks!) * 100}%` }}
                title={ev.label}
              >
                <i />
                {ev.label}
              </span>
            ))}
          </div>
          <div className="theater-controls">
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-play"
              onClick={() => engine.theaterToggle()}
            >
              {th.playing ? t('⏸ pause') : t('▶ play')}
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-step-back"
              onClick={() => engine.theaterStep(-1)}
              title={t('Frame step back (←; Shift ×10)')}
            >
              ⏮ −1
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-step-fwd"
              onClick={() => engine.theaterStep(1)}
              title={t('Frame step forward (→; Shift ×10)')}
            >
              +1 ⏭
            </button>
            <span className="theater-speeds" role="group" aria-label={t('playback speed')}>
              {THEATER_SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`theater-btn ${th.speed === sp ? 'active' : ''}`}
                  data-testid={`theater-speed-${sp}`}
                  onClick={() => engine.theaterSetSpeed(sp)}
                >
                  {sp === 0.25 ? '¼×' : sp === 0.5 ? '½×' : `${sp}×`}
                </button>
              ))}
            </span>
            <button
              type="button"
              className={`theater-btn ${th.trajectoryOn ? 'active' : ''}`}
              data-testid="theater-trail"
              onClick={() => engine.theaterToggleTrajectory()}
            >
              {t('trajectory')}
            </button>
            {s.ghostAllowed && (
              <button
                type="button"
                className="theater-btn"
                data-testid="theater-fly"
                title={t('Arm this replay as a ghost opponent and return to a live run')}
                onClick={() => engine.ghostFromTheater()}
              >
                {t('fly against')}
              </button>
            )}
            <button type="button" className="theater-btn" onClick={() => saveReplay()}>
              {t('⤓ save .esjreplay')}
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-load"
              onClick={() => fileRef.current?.click()}
            >
              {t('⤒ open .esjreplay')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".esjreplay,application/json"
              className="hidden-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void f.text().then((t) => engine.theaterLoad(t));
                e.target.value = '';
              }}
            />
          </div>
          {s.replayError && (
            <p className="theater-error" data-testid="theater-error">
              {s.replayError}
            </p>
          )}
          <p className="dim">
            {t(
              'SPACE play/pause · ←/→ frame-step (Shift ×10) · {cam} / {c1}–{c6} cameras · {vec} vectors · {close} close',
              {
                cam: kb('cycleCamera'),
                c1: kb('camera1'),
                c6: kb('camera6'),
                vec: kb('overlay'),
                close: kb('theater'),
              },
            )}
          </p>
        </div>
      )}

      <div
        className={`panel panel-br dim${s.theater || clean ? ' is-hidden' : ''}`}
        data-testid="hud-keys"
      >
        {keyLegend(s, kb)}
        <br />
        {t('cameras 1–{n}: side · chase · cockpit · TV · fan POV · overview', {
          n: CAMERA_MODES.length,
        })}
      </div>

      {dropping && (
        <div className="drop-overlay" data-testid="hud-drop">
          {t('Drop a .esjreplay to watch it — then fly against it')}
        </div>
      )}
    </>
  );
}

export default Hud;
