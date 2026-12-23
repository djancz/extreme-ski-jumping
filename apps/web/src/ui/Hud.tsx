import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AssistLevel, ProfileId } from '@esj/sim';
import { DRILLS, type DrillId } from '../game/drills.ts';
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
import { BalanceGauge } from './BalanceGauge.tsx';
import { LiveCue, TimingBar } from './LiveCue.tsx';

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
        ⌨ This game needs a physical keyboard — crouch/takeoff, telemark and restart are key
        controls. Touch play is not supported.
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
        Understood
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
          Ready {m.ready.length}/{online} · {m.rounds} round{m.rounds > 1 ? 's' : ''}
          {notReady.length > 0 ? ` · waiting for ${notReady.map((p) => p.name).join(', ')}` : ''}
          {s.mp.players.some((p) => p.connected === false)
            ? ' · offline pilots are not waited for'
            : ''}
        </p>
      )}
      {m.phase === 'round' && (
        <p className={m.turnId === s.mp.youId ? 'drill-pass' : 'dim'} data-testid="hud-mp-phase">
          Round {m.round}/{m.rounds} —{' '}
          {m.turnId === s.mp.youId
            ? 'YOUR turn — submits on landing'
            : m.turnId === null
              ? 'board updating — jumps are being scored'
              : `${turnName} is up — waiting for their jump`}
        </p>
      )}
      {m.phase === 'final' && (
        <p className="drill-pass" data-testid="hud-mp-phase">
          FINAL
        </p>
      )}
      {s.mpLive && (
        <p className={s.mpLive.stalled ? 'drill-fail' : 'drill-pass'} data-testid="hud-mp-live">
          {s.mpLive.stalled
            ? `Watching ${s.mpLive.name} — feed lost ${Math.round(
                s.mpLive.staleMs / 1000,
              )}s ago; holding the last position, standings keep updating`
            : `Watching ${s.mpLive.name} live`}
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
            {meReady ? 'Ready ✓' : 'Ready'}
          </button>
        </div>
      )}
      {m.phase === 'final' && (
        <div className="mp-actions">
          <button type="button" data-testid="hud-mp-rematch" onClick={() => engine.mp.rematch()}>
            Rematch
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
            {r.entries.map((e) => (e ? e.distanceM.toFixed(1) : '–')).join(' ')}
          </span>
          <span className="mp-pts">{r.total.toFixed(1)}</span>
        </p>
      ))}
      <p className="dim">Server re-simulates every jump and recomputes every score</p>
    </div>
  );
}

const MP_ERROR_TEXT: Record<string, string> = {
  'bad-message': 'Protocol error — server rejected the frame',
  'unknown-room': 'No room with that code on this server',
  'room-full': 'Room is full',
  'already-in-room': 'Already in a room — leave first',
  offline: 'Multiplayer server offline (start with pnpm dev:server)',
  connecting: 'Connecting…',
  reconnecting: 'Connection lost — retrying, your seat and board are kept',
  'bad-config': 'Server refused: jump did not come from standard settings',
  'resim-mismatch': 'Server refused: the replay did not re-simulate faithfully',
  'bad-replay': 'Server refused: the replay could not be read',
  'bad-session': 'That seat no longer exists on the server',
  'seat-taken': 'Seat taken over by a newer connection of yours',
};

/** The restart diagnosis is client-local, so its wording carries the room
 *  code at hand: the one we tried to join, or the one we sit (sat) in. */
function mpErrorText(err: string, roomCode: string | null, serverNote?: string | null): string {
  if (err === 'room-gone-restart')
    return `Server restarted — rooms live only while the server runs, so ${
      roomCode ? `room ${roomCode}` : 'your room'
    } is gone. Hill records survived; join a fresh code.`;
  if (err === 'resim-mismatch' || err === 'bad-replay' || err === 'bad-config') {
    // The server names its own reason on the wire; the pilot deserves it,
    // plus the one action that recovers: the room kept the turn.
    const note = serverNote ? ` — ${serverNote}` : '';
    const advice =
      err === 'bad-config'
        ? ' Standard settings only — reset sandbox tweaks, then jump again.'
        : ' Jump again — your turn stands.';
    return `${MP_ERROR_TEXT[err]}${note}${advice}`;
  }
  return MP_ERROR_TEXT[err] ?? err;
}

// M42: cue texts name the LIVE keys — remapping cannot make them lie.
// Phase 7: texts follow the one-button scheme (go · jump · land · again).
function cueText(f: LiveFrame, s: HudSnapshot, k: (a: BindAction) => string): string {
  const P = k('crouch');
  const press = s.controls.takeoff === 'press';
  const mpRoundLive = s.mp.match?.phase === 'round';
  switch (f.cue) {
    case 'start':
      return `Ready on the bar — press ${P} to go`;
    case 'roll-in':
      return press ? `Press ${P} at the blue gate to jump` : `Hold ${P}, release at the blue gate`;
    case 'release':
      return press ? `JUMP — ${P} at the gate` : `RELEASE ${P} at the gate`;
    case 'flight': {
      const v = s.controls.v === 'manual' ? ` · hold ${k('vOpen')} for the V` : '';
      if (f.balance?.zone === 'lost') return 'Balance lost!';
      if (s.balanceOn)
        return s.balanceControl === 'keys'
          ? `Keep your balance: ${k('pitchUp')} lean back · ${k('pitchDown')} lean forward${v}`
          : `Keep your balance: mouse up leans back, down leans forward${v}`;
      if (s.flightControl === 'hold')
        return `${k('pitchUp')} ${k('pitchDown')} trim the skis — follow the rising band${v}`;
      if (s.flightControl === 'keyboard')
        return `Steady the skis: ${k('pitchUp')} ${k('pitchDown')}${v}`;
      return s.ribbonVisible
        ? `Steady the skis: ride inside the ribbon${v}`
        : `Steady the skis: keep the needle in the green band${v}`;
    }
    case 'telemark':
      return `LAND — ${P} for the telemark`;
    case 'outrun':
      return 'Outrun';
    case 'crash':
      return 'Crashed';
    case 'again': {
      if (mpRoundLive) return 'Jump stands — one attempt per round';
      const R = k('restart');
      return s.retryHint === `Press ${R} to jump again`
        ? `${P} / ${R} — jump again`
        : `${s.retryHint} (or ${P})`;
    }
  }
}

/** Human labels for the sandbox knobs (review H5: raw camelCase keys showed). */
const SANDBOX_LABELS: Record<SandboxKey, string> = {
  gravityScale: 'Gravity ×',
  airDensityScale: 'Air density ×',
  massKg: 'Mass (kg)',
  headwindMs: 'Headwind (m/s)',
};

const OUTCOME_TEXT: Record<string, string> = {
  telemark: 'TELEMARK',
  landed: 'LANDED',
  'jump-out': 'JUMP-OUT',
  fall: 'FALL',
  crash: 'CRASH',
};

function windText(s: HudSnapshot): string {
  const v = s.windAlongMs;
  const dir = v >= 0 ? 'head' : 'tail';
  return `${dir} ${Math.abs(v).toFixed(1)} m/s`;
}

/** Broadcast read of the landing position — what the distance means. */
function outcomeNote(distM: number, kM: number, hsM: number): string {
  const dK = distM - kM;
  if (distM >= hsM) return `${(distM - hsM).toFixed(1)} m past HS`;
  if (dK >= 0) return `over K by ${dK.toFixed(1)} m`;
  return `${Math.abs(dK).toFixed(1)} m short of K`;
}

/** Attribution rows ranked by impact — the card's headline is the biggest factor. */
function attribRows(
  a: HudSnapshot['attribution'],
): { label: string; displayM: number; lost: boolean }[] {
  if (!a) return [];
  return [
    { label: 'Takeoff timing', displayM: -a.timingM, lost: -a.timingM < -0.05, weight: a.timingM },
    {
      label: 'Flight & landing',
      displayM: -a.controlM,
      lost: -a.controlM < -0.05,
      weight: a.controlM,
    },
    { label: 'Wind today', displayM: a.windM, lost: a.windM < -0.05, weight: a.windM },
  ]
    .sort((x, y) => Math.abs(y.weight) - Math.abs(x.weight))
    .map(({ label, displayM, lost }) => ({ label, displayM, lost }));
}

/** Signed meters with a causal label (attribution card rows). */
function meterText(m: number): string {
  if (Math.abs(m) < 0.05) return '±0 m';
  const sign = m > 0 ? '+' : '−';
  return `${sign}${Math.abs(m).toFixed(1)} m`;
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
  return pts.map((p) => (p === null ? '…' : p.toFixed(1))).join(' + ');
}

/** Most recent jumped round's distance, for the standings distance column. */
function lastDist(dist: (number | null)[]): string {
  for (let i = dist.length - 1; i >= 0; i--) {
    const d = dist[i];
    if (typeof d === 'number') return `${d.toFixed(1)} m`;
  }
  return '';
}

/** Standings points cell: pending = "…"; multi-round shows the addition. */
function rowPts(r: { pts: (number | null)[]; total: number }, multi: boolean): string {
  if (r.pts.every((p) => p === null)) return '…';
  if (!multi) return r.total.toFixed(1);
  return `${ptsText(r.pts)} = ${r.total.toFixed(1)}`;
}

/** M36: index where the qualification cut separator goes on the tour board. */
function tourCutIdx(tour: NonNullable<HudSnapshot['tour']>): number {
  if (tour.cutTo === null) return tour.rows.length;
  const cut = tour.cutTo;
  const i = tour.rows.findIndex((r) => !r.revealed || (r.rank ?? 0) > cut);
  return i === -1 ? tour.rows.length : i;
}

function TourRowLine({ r, showTotal }: { r: TourRowView; showTotal: boolean }) {
  return (
    <p className={`${r.isPlayer ? 'me-you' : ''}${r.revealed ? '' : ' to-wait'}`}>
      <span className="me-pos">{r.rank !== null ? r.rank : r.bib}</span>
      <span className="me-name" title={r.isPlayer ? r.name : `${r.name} ${r.country} — AI`}>
        {r.name}
        {r.country ? ` ${r.country}` : ''}
        {!r.isPlayer && (
          <span
            className="to-ai"
            title="Simulated AI athlete — deterministic keyboard-human skill model"
          >
            AI
          </span>
        )}
      </span>
      <span className="me-dist">
        {r.revealed && r.dist !== null ? `${r.dist.toFixed(1)} m` : '·'}
      </span>
      <span className="me-pts">{r.revealed && r.pts !== null ? r.pts.toFixed(1) : '·'}</span>
      {showTotal && <span className="to-total">{r.total.toFixed(1)}</span>}
    </p>
  );
}

function TourBoard({ tour }: { tour: NonNullable<HudSnapshot['tour']> }) {
  const wide = tour.showOverall || tour.stageLabel.startsWith('Cup');
  const me = tour.rows.find((r) => r.isPlayer) ?? null;
  const cut = tourCutIdx(tour);
  const line = (list: TourRowView[]) =>
    list.map((r) => <TourRowLine key={r.name} r={r} showTotal={wide} />);
  return (
    <div className={`tour ${wide ? 'to-wide' : ''}`} data-testid="hud-tour">
      <h3>
        {tour.phase === 'final' ? `${tour.format} — FINAL` : `${tour.format} — ${tour.stageLabel}`}
      </h3>
      <p className="to-hill">{`${tour.hillName} · ${tour.fieldCount} starters`}</p>
      {tour.phase === 'playing' && (
        <p className="to-turn" data-testid="hud-tour-turn">
          {me && me.pts !== null
            ? `Your jump is in — P${me.rank ?? '?'} of ${tour.fieldCount}`
            : `You're up — bib ${tour.bib} of ${tour.fieldCount}`}
        </p>
      )}
      {tour.message && (
        <p className="to-msg" data-testid="hud-tour-msg">
          {tour.message}
        </p>
      )}
      {line(tour.rows.slice(0, cut))}
      {tour.cutTo !== null && <p className="to-cut">— top {tour.cutTo} advance —</p>}
      {line(tour.rows.slice(cut))}
      <div className="to-ghosts" data-testid="hud-tour-ghosts">
        <p className="to-ghost-note">{tour.ghostNote}</p>
        {tour.ghosts.map((g, i) => (
          <p className="to-ghost-line" key={`${g.pilot}-${i}`}>
            {`${g.pilot} — ${g.distanceM.toFixed(1)} m · ${g.points.toFixed(1)} pts${
              g.outcome !== 'landed' ? ` · ${g.outcome}` : ''
            }`}
          </p>
        ))}
      </div>
      <p className="to-foot">AI field — simulated athletes, deterministic per event</p>
    </div>
  );
}

/** M37: the career arc — season, division, booked weekends, promotion line. */
function CareerPanel({
  career,
  engine,
}: {
  career: NonNullable<HudSnapshot['career']>;
  engine: GameEngine;
}) {
  // M38 standing rows: top five, plus YOU whenever that slice misses them.
  const standRows =
    career.standing === null
      ? []
      : (() => {
          const rows = career.standing.slice(0, 5);
          const you = career.standing.find((r) => r.isPlayer);
          if (you && !rows.includes(you)) rows.push(you);
          return rows;
        })();
  const achEarned = career.achievements.filter((a) => a.earned).length;
  return (
    <div className="career" data-testid="hud-career">
      <h3>{`Career — Season ${career.seasonNum} · ${career.divisionName}`}</h3>
      <p className="cr-week" data-testid="hud-career-weekend">
        {`Weekend ${career.weekend} of ${career.weekends} — ${career.divisionName} field (locked)`}
      </p>
      <p className="cr-promote">{career.promoteLine}</p>
      {career.bestFinish !== null && (
        <p className="cr-best">{`Best clean finish this season: P${career.bestFinish}`}</p>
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
        <p className="cr-head">{`Division standing — Season ${career.seasonNum}`}</p>
        {career.standing === null ? (
          <p className="cr-none">No clean cup weekend booked yet</p>
        ) : (
          <>
            {standRows.map((r) => (
              <p className={`cr-stand-line${r.isPlayer ? ' cr-you' : ''}`} key={r.name}>
                {`P${r.rank} ${r.name} — ${r.pts} pts`}
              </p>
            ))}
            {career.standing.length > standRows.length && (
              <p className="cr-none">{`… ${career.standing.length - standRows.length} more on the board`}</p>
            )}
            <p className="cr-note">
              Clean cup weekends only · AI field, recomputed from booked results
            </p>
          </>
        )}
      </div>
      <div className="cr-riv" data-testid="hud-career-rivalries">
        <p className="cr-head">Rivalries — named circuit (fictional AI pros)</p>
        {career.rivalries.map((r) => (
          <p className="cr-riv-line" key={r.name}>
            {`${r.name} (${r.country}) — ${r.wins}W ${r.losses}L${
              r.met > 0 ? ` · margin ${r.margin >= 0 ? '+' : ''}${r.margin.toFixed(1)}` : ''
            }`}
          </p>
        ))}
      </div>
      <div className="cr-ach" data-testid="hud-career-achievements">
        <p className="cr-head">{`Achievements — ${achEarned}/${career.achievements.length}`}</p>
        {career.achievements.map((a) => (
          <p
            className={`cr-ach-line${a.earned ? ' cr-ach-earned' : ''}`}
            key={a.id}
            data-testid={`hud-career-ach-${a.id}`}
          >
            {a.earned ? `✓ ${a.name}` : `· ${a.name} — ${a.text}`}
          </p>
        ))}
      </div>
      <p className="cr-foot">{`Season pts ${career.seasonPts} · career pts ${career.careerPts}`}</p>
      <p className="cr-foot">
        {career.saved
          ? 'Saved in this browser only'
          : 'NOT SAVED — storage unavailable, this season lives only in this tab'}
      </p>
      <button
        type="button"
        className="btn"
        data-testid="hud-career-reset"
        onClick={() => engine.resetCareer()}
      >
        Start a new career
      </button>
    </div>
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
  const kb = (a: BindAction): string => labelList(s.bindings, a); // M42 live key labels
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
      return localStorage.getItem('esj-mp-name') || 'Pilot';
    } catch {
      return 'Pilot';
    }
  });
  const [mpCode, setMpCode] = useState(
    () => new URLSearchParams(window.location.search).get('room') ?? '',
  );
  const [mpRounds, setMpRounds] = useState(3);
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
      setMpJoinNote('Type the 5-character room code shown on the host screen');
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
              {menuOpen ? 'Hide' : '☰ Menu'} <kbd>Esc</kbd>
            </button>
          )}
        </div>
        <p>
          HS {s.hsM} · K {s.kM}
          {clean ? '' : ` · ${s.phase}`}
        </p>
        <div className="menu-body">
          <label>
            Hill
            <select
              data-testid="hud-hill-select"
              disabled={mpRoundLive || s.mode === 'tournament' || s.mode === 'career'}
              title={
                s.mode === 'tournament' || s.mode === 'career'
                  ? 'The tournament flies its own hill list'
                  : undefined
              }
              value={s.hillId}
              onChange={(e) => engine.setHill(e.target.value)}
            >
              {HILL_GROUPS.map((g) => {
                const list = hills.filter((h) => h.group === g);
                return list.length === 0 ? null : (
                  <optgroup key={g} label={HILL_GROUP_LABELS[g]}>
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
                  {s.hillName} (HS{s.hsM}) · generated
                </option>
              )}
            </select>
          </label>
          <label>
            Physics
            <select
              data-testid="hud-profile-select"
              disabled={mpRoundLive}
              value={s.profileId}
              onChange={(e) => engine.setProfile(e.target.value as ProfileId)}
            >
              <option value="sport">Sport (default)</option>
              <option value="realistic">realistic</option>
              <option value="arcade">arcade</option>
              <option value="extreme">extreme</option>
            </select>
          </label>
          <label>
            Graphics
            <select
              data-testid="hud-quality-select"
              disabled={mpRoundLive}
              value={s.quality}
              onChange={(e) => engine.setQuality(e.target.value as QualityTier)}
            >
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </label>
          <details className="gfx-adv" data-testid="hud-graphics">
            <summary>
              Advanced graphics
              {s.graphicsCustom.length > 0 && (
                <span className="gfx-custom" data-testid="hud-graphics-custom">
                  custom — {s.graphicsCustom.join(' · ')}
                </span>
              )}
            </summary>
            <label>
              Shadows
              <select
                data-testid="hud-gfx-shadows"
                disabled={mpRoundLive}
                value={s.graphics.shadows}
                onChange={(e) => engine.setGraphicsTweak('shadows', e.target.value)}
              >
                <option value="auto">auto — {s.quality === 'low' ? 'off' : 'on'}</option>
                <option value="on">on</option>
                <option value="off">off</option>
              </select>
            </label>
            <label>
              Render scale
              <select
                data-testid="hud-gfx-scale"
                disabled={mpRoundLive}
                value={s.graphics.renderScale}
                onChange={(e) => engine.setGraphicsTweak('renderScale', e.target.value)}
              >
                <option value="auto">
                  auto — ≤{s.quality === 'high' ? '2' : s.quality === 'medium' ? '1.5' : '1'}× dpr
                </option>
                {RENDER_SCALES.filter((v) => v !== 'auto').map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
            <label>
              World dressing
              <select
                data-testid="hud-gfx-dressing"
                disabled={mpRoundLive}
                value={s.graphics.dressing}
                onChange={(e) => engine.setGraphicsTweak('dressing', e.target.value)}
              >
                <option value="auto">auto — full</option>
                <option value="sparse">sparse</option>
                <option value="off">off</option>
              </select>
            </label>
            <label>
              Snowfall
              <select
                data-testid="hud-gfx-snow"
                disabled={mpRoundLive}
                value={s.graphics.snow}
                onChange={(e) => engine.setGraphicsTweak('snow', e.target.value)}
              >
                <option value="auto">auto — follow weather</option>
                <option value="off">off</option>
              </select>
            </label>
            <label>
              Flight ribbon ({kb('ribbon')})
              <select
                data-testid="hud-gfx-ribbon"
                value={s.graphics.ribbon}
                onChange={(e) => engine.setGraphicsTweak('ribbon', e.target.value)}
              >
                <option value="auto">shown</option>
                <option value="off">hidden</option>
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
                <option value="clean">Clean — menu hides while jumping</option>
                <option value="full">Full — every panel always on</option>
              </select>
            </label>
            <p className="dim">
              Presentation only — physics, scoring and records ignore all of it.
            </p>
          </details>
          <details className="gfx-adv" data-testid="hud-controls">
            <summary>
              Controls
              {s.controlsCustom.length > 0 && (
                <span className="gfx-custom" data-testid="hud-controls-custom">
                  remapped — {s.controlsCustom.join(' · ')}
                </span>
              )}
            </summary>
            <label>
              Takeoff
              <select
                data-testid="hud-takeoff-select"
                value={s.controls.takeoff}
                onChange={(e) => engine.setControls({ takeoff: e.target.value as TakeoffScheme })}
              >
                <option value="press">Press at the gate</option>
                <option value="hold">Hold &amp; release (classic)</option>
              </select>
            </label>
            <label>
              V-style
              <select
                data-testid="hud-v-select"
                value={s.controls.v}
                onChange={(e) => engine.setControls({ v: e.target.value as VScheme })}
              >
                <option value="auto">Opens automatically</option>
                <option value="manual">Hold the V key</option>
              </select>
            </label>
            <div className="bind-list" role="group" aria-label="key bindings">
              {BIND_ACTIONS.map((a) => (
                <div className="bind-row" key={a}>
                  <span className="bind-action">{ACTION_LABELS[a]}</span>
                  <button
                    type="button"
                    className={remapFor === a ? 'bind-capturing' : undefined}
                    data-testid={`hud-bind-${a}`}
                    aria-label={`Rebind ${ACTION_LABELS[a]} — currently ${kb(a)}`}
                    onClick={() => {
                      setBindError(null);
                      setRemapFor(remapFor === a ? null : a);
                    }}
                  >
                    {remapFor === a ? 'press key…' : kb(a)}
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
              Reset to defaults
            </button>
            <p className="dim">
              Pick a control, then press a key. Tab, Escape and browser shortcuts are reserved;
              theater keys are fixed for now.
            </p>
          </details>
          <label>
            Weather
            <select
              data-testid="hud-weather-select"
              disabled={mpRoundLive}
              value={s.weather}
              onChange={(e) => engine.setWeather(e.target.value)}
            >
              <option value="auto">auto — {s.weatherAutoLabel}</option>
              {WEATHER_IDS.map((w: WeatherId) => (
                <option key={w} value={w}>
                  {WEATHERS[w].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mode
            <select
              data-testid="hud-mode-select"
              disabled={mpRoundLive}
              value={s.mode}
              onChange={(e) => {
                const v = e.target.value;
                if (isGameMode(v)) engine.setMode(v);
              }}
            >
              <option value="quick">Quick Jump</option>
              <option value="training">Training</option>
              <option value="meet">5-Bot Meet</option>
              <option value="comp">2-Round Competition</option>
              <option value="tournament">Four Hills Tournament</option>
              <option value="career">Career Season</option>
              <option value="extreme">Extreme Challenge</option>
              <option value="sandbox">Sandbox</option>
            </select>
          </label>
          {(s.meeting || (s.tour && !s.career)) && (
            <label>
              Field
              <select
                data-testid="hud-difficulty-select"
                disabled={mpRoundLive}
                value={s.difficulty}
                onChange={(e) => engine.setDifficulty(e.target.value as DifficultyTier)}
              >
                {DIFFICULTY_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {DIFFICULTY_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.balanceOn ? (
            <>
              <label>
                Fly
                <select
                  data-testid="hud-balance-select"
                  aria-describedby="hud-control-hint"
                  disabled={mpRoundLive}
                  value={s.balanceControl}
                  onChange={(e) => engine.setBalanceControl(e.target.value as BalanceControl)}
                >
                  {BALANCE_CONTROLS.map((c) => (
                    <option key={c} value={c}>
                      {BALANCE_CONTROL_LABELS[c]}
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
                Fly
                <select
                  data-testid="hud-control-select"
                  aria-describedby="hud-control-hint"
                  disabled={mpRoundLive}
                  value={s.flightControl}
                  onChange={(e) => engine.setFlightControl(e.target.value as FlightControlMode)}
                >
                  {FLIGHT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {FLIGHT_MODE_LABELS[m]}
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
                Multiplayer
              </button>
            )}
            <label>
              Assist
              <select
                data-testid="hud-assist-select"
                disabled={mpRoundLive}
                value={s.assist}
                onChange={(e) => engine.setAssist(e.target.value as AssistLevel)}
              >
                <option value="off">None</option>
                <option value="standard">Standard</option>
                <option value="beginner">Beginner</option>
              </select>
            </label>
          </div>
          {s.training && (
            <label>
              Drill
              <select
                data-testid="hud-drill-select"
                value={s.training.id}
                onChange={(e) => engine.setDrill(e.target.value as DrillId)}
              >
                {DRILLS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {s.pb && !s.training && !s.challenge && !s.sandbox && (
          <p className="pb" data-testid="hud-pb">
            ★ PB {s.pb.points.toFixed(1)} pts · {s.pb.distanceM.toFixed(1)} m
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
          Wind: {windText(s)}
        </p>
        <p className={`dim${camVisible ? '' : ' is-hidden'}`} data-testid="hud-camera">
          cam {CAMERA_MODES.indexOf(s.cameraMode) + 1}/{CAMERA_MODES.length} {s.cameraLabel} · fps{' '}
          <span data-testid="hud-fps">{s.fps.toFixed(0)}</span>
          {s.overlayOn ? ' · overlay on (O)' : ''}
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
              <div className="alpha-gauge" data-testid="hud-alpha" aria-label="style corridor">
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
            ? "YOU'RE UP — fly when ready"
            : s.mp.match.turnId === null
              ? 'Board updating — jumps are being scored'
              : `${s.mp.players.find((p) => p.id === s.mp.match?.turnId)?.name ?? 'A pilot'} is up`}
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

      {s.atStart && !s.theater && (
        <div
          className="start-card"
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
                  ✦ {s.hillGroup === 'giant' ? 'Giant' : 'Fictional'}
                </span>
              )}
            </h3>
            {s.tagline && <p className="sc-tagline">{s.tagline}</p>}
            <p className="dim">
              K {s.kM} is the construction point · HS {s.hsM} the hill size — land near K or beyond
            </p>
            {s.autoGoS !== null && (
              <p className="sc-turn" data-testid="hud-auto-go">
                Your turn — the run starts by itself in {Math.ceil(s.autoGoS)} s
              </p>
            )}
          </div>
          <ul>
            <li>
              <kbd>{kb('crouch')}</kbd> push off the bar
            </li>
            <li>
              <kbd>{kb('crouch')}</kbd>{' '}
              {s.controls.takeoff === 'press'
                ? 'at the blue gate — jump'
                : 'hold, release at the gate'}
            </li>
            <li>
              {s.balanceOn ? (
                s.balanceControl === 'keys' ? (
                  <>
                    <kbd>{kb('pitchUp')}</kbd> <kbd>{kb('pitchDown')}</kbd> keep your balance in the
                    air
                  </>
                ) : (
                  <>
                    <kbd>Mouse</kbd> up and down to keep your balance in the air
                  </>
                )
              ) : s.flightControl === 'follow' || s.flightControl === 'drag' ? (
                <>
                  <kbd>Mouse</kbd>{' '}
                  {s.flightControl === 'follow'
                    ? 'point to aim the skis in flight'
                    : 'push up or down to tilt the skis'}
                </>
              ) : (
                <>
                  <kbd>{kb('pitchUp')}</kbd> <kbd>{kb('pitchDown')}</kbd> trim the skis in flight
                </>
              )}
            </li>
            <li>
              <kbd>{kb('crouch')}</kbd> just before touchdown — telemark
            </li>
          </ul>
          <button type="button" className="btn btn-primary" onClick={() => engine.go()}>
            Press {kb('crouch')} to go
          </button>
        </div>
      )}

      {s.takeoff && s.timeS - s.takeoff.timeS < 2 && (
        <div className={`toast flash-${s.takeoff.verdict}`} data-testid="hud-takeoff-flash">
          {s.takeoff.verdict === 'perfect'
            ? `✓ Perfect takeoff · ${s.takeoff.errMs > 0 ? '+' : '−'}${Math.abs(s.takeoff.errMs)} ms · ${s.takeoff.qualityPct}% push`
            : s.takeoff.verdict === 'passive'
              ? `✗ No takeoff push — passive hop · ${s.takeoff.qualityPct}%`
              : `✗ ${s.takeoff.verdict} takeoff · ${s.takeoff.errMs > 0 ? '+' : '−'}${Math.abs(s.takeoff.errMs)} ms · ${s.takeoff.qualityPct}% push`}
        </div>
      )}
      {s.earlyPress && (
        <div className="toast flash-early" data-testid="hud-early-press">
          Too early — wait for the blue gate
        </div>
      )}

      {s.flownM !== null && (
        <div className="projection" data-testid="hud-flown">
          <span className="big">{s.flownM.toFixed(0)}</span>
          <span className="unit">m</span>
          <span className="delta">of {s.hsM}</span>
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
            {Math.abs(s.predDistanceM - s.kM).toFixed(0)} vs K
          </span>
        </div>
      )}

      {s.telemarkLocked && (
        <div className="toast toast-lock" data-testid="hud-telelock">
          ✓ TELEMARK LOCKED
        </div>
      )}

      {s.landing && !s.theater && (
        <div
          className={`distance outcome-${s.landing.outcome} ${landingFresh ? 'show' : 'final'}`}
          data-testid="hud-distance"
        >
          <span className="big">{s.landing.distanceM.toFixed(1)}</span>
          <span className="unit">m</span>
          <div className="outcome" role="status" data-testid="hud-outcome">
            {OUTCOME_TEXT[s.landing.outcome] ?? s.landing.outcome}
          </div>
          <div className="outcome-note">{outcomeNote(s.landing.distanceM, s.kM, s.hsM)}</div>
          {s.balanceNote && (
            <div className="balance-note" data-testid="hud-balance-note">
              {s.balanceNote}
            </div>
          )}
          {s.assistHint && (
            <div className="balance-note dim" data-testid="hud-assist-hint">
              Too wild? Assist: Standard in the menu does half the balancing for you.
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
                  ★ NEW PERSONAL BEST
                </div>
              )}
              <span className="points">{s.score.totalPoints.toFixed(1)} pts</span>
              <div className="score-parts">
                DIST {s.score.distancePoints.toFixed(1)} · STYLE {s.score.stylePoints.toFixed(1)} ·
                WIND {s.score.windPoints >= 0 ? '+' : '−'}
                {Math.abs(s.score.windPoints).toFixed(1)}
              </div>
              <div className="score-judges" data-testid="hud-judges">
                {s.score.judgeScores.map((m, i) => (
                  <span key={i} className={judgeDropped(s.score!.judgeScores, i) ? 'dropped' : ''}>
                    {m.toFixed(1)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {againReady && (
            <div className="result-actions">
              <span className="retry" data-testid="hud-retry">
                {s.mp.match?.phase === 'round'
                  ? 'Jump stands — one attempt per round'
                  : `${s.retryHint} · ${kb('crouch')} works too`}
              </span>
              {!s.theater && s.replayAvailable && s.phase === 'stopped' && (
                <button
                  type="button"
                  className="btn"
                  data-testid="btn-watch-replay"
                  onClick={() => engine.toggleTheater()}
                >
                  ▶ Replay ({kb('theater')})
                </button>
              )}
              {s.ghostAllowed && s.phase === 'stopped' && s.ghostLast?.sameHill && (
                <button type="button" className="btn" onClick={() => engine.ghostFromLast()}>
                  Race this jump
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
            <h3>Training — {s.training.label}</h3>
            <p className="drill-instr">{s.training.instruction}</p>
            {s.training.targetM !== null && (
              <p className="dim">
                Target {s.training.targetM.toFixed(0)} m · band ±{s.training.passBandM} m
              </p>
            )}
            {s.phase === 'flight' && s.predDistanceM !== null && s.training.targetM !== null && (
              <p data-testid="hud-drill-live">
                ≈ {s.predDistanceM.toFixed(1)} m ·{' '}
                {Math.abs(s.predDistanceM - s.training.targetM) <= (s.training.passBandM ?? 0)
                  ? 'on target'
                  : `${(s.predDistanceM - s.training.targetM > 0 ? '+' : '−') + Math.abs(s.predDistanceM - s.training.targetM).toFixed(1)} m`}
              </p>
            )}
            {s.training.verdict && (
              <p
                className={s.training.verdict.pass ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-drill-verdict"
              >
                {s.training.verdict.pass ? '✓ PASS' : '✗ MISS'} · {s.training.verdict.metricText}
                {s.training.streak > 1 ? ` · streak ${s.training.streak}` : ''}
              </p>
            )}
          </div>
        )}

        {ch && (
          <div className="training" data-testid="hud-challenge">
            <h3>Extreme challenge — {s.hillName}</h3>
            <p className="drill-instr">{ch.label}</p>
            {ch.verdict && (
              <p
                className={ch.verdict.pass ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-challenge-verdict"
              >
                {ch.verdict.label}
              </p>
            )}
            <p className="dim">Extreme jumps stay out of the record book</p>
          </div>
        )}

        {s.ghostAllowed && !s.theater && (!clean || !running) && (
          <div className="training" data-testid="hud-ghost">
            <h3>Ghost opponent</h3>
            {s.ghost ? (
              <p data-testid="hud-ghost-active">
                Racing {s.ghost.player}
                {s.ghost.distanceM !== null ? ` — ${s.ghost.distanceM.toFixed(1)} m` : ''}
              </p>
            ) : (
              <p className="dim">Ghost off — fly a recorded jump alongside your own</p>
            )}
            {s.ghost?.deltaM != null && (
              <p
                className={s.ghost.deltaM >= 0 ? 'drill-pass' : 'drill-fail'}
                data-testid="hud-ghost-delta"
              >
                {s.ghost.deltaM >= 0 ? '+' : '−'}
                {Math.abs(s.ghost.deltaM).toFixed(1)} m vs ghost
              </p>
            )}
            <div className="sandbox-presets">
              <button
                type="button"
                data-testid="hud-ghost-last"
                onClick={() => engine.ghostFromLast()}
              >
                {s.ghostLast?.sameHill && s.ghostLast.distanceM !== null
                  ? `Race last jump (${s.ghostLast.distanceM.toFixed(1)} m)`
                  : 'Ghost: last jump'}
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
                  Ghost off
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
            <p className="dim">Visual pacing only — physics and records untouched</p>
          </div>
        )}

        {sb && (!clean || !running) && (
          <div className="training sandbox" data-testid="hud-sandbox">
            <h3>Sandbox physics</h3>
            <p className="dim">Applies on the next jump · records quarantined</p>
            {(Object.keys(SANDBOX_LIMITS) as SandboxKey[]).map((k) => (
              <label key={k} className="sandbox-row">
                {SANDBOX_LABELS[k]}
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
                  {p.label}
                </button>
              ))}
            </div>
            <div className="sandbox-proc" data-testid="hud-sandbox-proc">
              <p className="dim">
                Procedural hills: seed-generated fiction (provenance 'seed'), realistic physics,
                K-point band approximate
              </p>
              <label className="sandbox-row">
                seed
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
                  Fly seed {s.procSeed}
                </button>
                <button
                  type="button"
                  data-testid="hud-sandbox-roll"
                  onClick={() => engine.rollProcSeed()}
                >
                  Roll dice
                </button>
              </div>
              {s.proceduralSeed !== null && (
                <p data-testid="hud-sandbox-proc-active">
                  Flying {s.hillName} — seed {s.proceduralSeed}, HS {s.hsM} / K {s.kM}
                </p>
              )}
            </div>
          </div>
        )}

        {(mpOpen || s.mp.code !== null || s.mp.error !== null) && (
          <div className="training mp" data-testid="hud-mp">
            <h3>Multiplayer</h3>
            {s.mp.code === null ? (
              <>
                <label>
                  Name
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
                    onClick={() => mpGo((name) => engine.mp.createRoom(name, mpRounds))}
                  >
                    Create room
                  </button>
                  <button type="button" data-testid="hud-mp-join" onClick={mpTryJoin}>
                    Join
                  </button>
                </div>
                <label>
                  Room code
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
                  Rounds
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
                {mpJoinNote && (
                  <p className="drill-fail" data-testid="hud-mp-join-note">
                    {mpJoinNote}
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
                  Share the code with one other device — it joins here and the match starts when
                  both press Ready
                </p>
              </>
            ) : (
              <>
                <p>
                  Room <code data-testid="hud-mp-room">{s.mp.code}</code>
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
                  …or open <b>{window.location.host}</b> on the other device and type code{' '}
                  <code>{s.mp.code}</code>
                </p>
                <p data-testid="hud-mp-count">
                  {s.mp.players.length} jumping · {s.mp.spectators.length} watching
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
                        ? ' (connection lost — board kept)'
                        : p.id === s.mp.youId
                          ? ' (you)'
                          : ''}
                    </p>
                  ))}
                  {s.mp.spectators.map((p) => (
                    <p key={p.id} className="dim">
                      {p.name} (watching)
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
                    Leave
                  </button>
                </div>
              </>
            )}
            {/* M34 persistent history, read from the server store — visible in
                the lobby and in a room alike. Fetched when the panel opens,
                when the hill changes, and when a match reaches FINAL. */}
            {s.mp.records && (
              <div className="mp-records" data-testid="hud-mp-records">
                <h4>{`Hill records — ${s.mp.records.hill === s.hillId ? s.hillName : s.mp.records.hill}`}</h4>
                {s.mp.records.top.length === 0 ? (
                  <p className="dim">No verified jumps here yet — finish a match.</p>
                ) : (
                  s.mp.records.top
                    .slice(0, 5)
                    .map((c, i) => (
                      <p key={`${c.pilot}-${c.finishedAt}-${i}`}>
                        {`${i + 1}. ${c.pilot} — ${c.distanceM.toFixed(1)} m · ${c.points.toFixed(1)} pt · ${c.outcome}`}
                      </p>
                    ))
                )}
                {s.mp.records.recent.length > 0 && (
                  <p
                    className="dim"
                    data-testid="hud-mp-recent"
                  >{`Finished matches: ${s.mp.records.recent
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
              {s.meetFinal ? 'FINAL — competition result' : `Round ${s.meetRound}/${s.meetRounds}`}
            </h3>
            {s.meet.map((r, i) => (
              <p key={r.name} className={r.isPlayer ? 'me-you' : ''}>
                <span className="me-pos">{i + 1}</span>
                <span className="me-name" title={`${r.name}${r.country ? ` ${r.country}` : ''}`}>
                  {r.name}
                  {r.country ? ` ${r.country}` : ''}
                </span>
                <span className="me-dist">{lastDist(r.dist)}</span>
                <span className="me-pts">{rowPts(r, s.meetRounds > 1)}</span>
              </p>
            ))}
          </div>
        )}

        {s.career && (!clean || !running) && <CareerPanel career={s.career} engine={engine} />}

        {s.tour && (!clean || !running) && <TourBoard tour={s.tour} />}

        {s.phase === 'stopped' && s.attribution && (
          <div className="attrib" data-testid="hud-attrib">
            <h3>Where did the meters go?</h3>
            <p className="attrib-ref">
              Same-wind perfect pilot: <b>{s.attribution.refDistanceM.toFixed(1)} m</b>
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
              {s.takeoff ? `Takeoff ${s.takeoff.qualityPct}%` : ''}
              {s.landing && s.landing.outcome === 'telemark' ? ' · telemark stuck' : ''}
            </p>
          </div>
        )}
      </div>

      {s.stats && (
        <div className="panel panel-stats" data-testid="hud-stats">
          <h2>Record book</h2>
          <p className="stats-summary" data-testid="hud-stats-summary">
            {s.stats.summary.jumps} jumps · {s.stats.summary.telemarks} telemarks ·{' '}
            {s.stats.summary.jumpOuts} jump-outs · {s.stats.summary.falls} falls ·{' '}
            {Math.round(s.stats.summary.totalDistanceM)} m flown · {s.stats.summary.hillsVisited}{' '}
            hills
          </p>
          {s.stats.summary.longestRankedM !== null && (
            <p className="stats-best">
              ★ Longest jump {s.stats.summary.longestRankedM.toFixed(1)} m
              {s.stats.summary.bestRankedPoints !== null &&
                ` · best ${s.stats.summary.bestRankedPoints.toFixed(1)} pts`}
            </p>
          )}
          {s.stats.summary.assistedJumps > 0 && (
            <p className="label-deviation">
              {s.stats.summary.assistedJumps} assisted jumps kept as history — medals are clean-only
            </p>
          )}
          {s.stats.summary.quarantinedJumps > 0 && (
            <p className="label-deviation" data-testid="hud-stats-quarantined">
              {s.stats.summary.quarantinedJumps} extreme/sandbox jumps kept as history — medals are
              competitive-only
            </p>
          )}
          <div className="stats-medals">
            {s.stats.medals.length === 0 && <p className="dim">No medals yet — go fly.</p>}
            {s.stats.medals.map((m) => (
              <p className="stats-medal" key={m.hillId}>
                <span className="stats-hill">{m.name}</span>
                {m.bests.length === 0 && <span className="dim"> no clean jump</span>}
                {m.bests.map((b, i) => (
                  <span className="stats-entry" key={b.profileId}>
                    {i > 0 ? ' · ' : ' '}
                    {b.distanceM.toFixed(1)} m · {b.points.toFixed(1)} pts
                    {recordTags(b).map((t) => (
                      <em className="stats-tag" key={t}>
                        {' '}
                        {t}
                      </em>
                    ))}
                  </span>
                ))}
                {m.historyBest && (
                  <em className="stats-tag">
                    {' '}
                    (best quarantined/assisted {m.historyBest.distanceM.toFixed(1)} m)
                  </em>
                )}
              </p>
            ))}
          </div>
          {s.stats.recent.length > 0 && (
            <div className="stats-recent">
              <h3>Recent</h3>
              {s.stats.recent.map((r, i) => (
                <p key={i} className="stats-entry">
                  {new Date(r.entry.tsMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  {r.hillName} — {r.entry.distanceM.toFixed(1)} m · {r.entry.points.toFixed(1)} pts
                  · {r.entry.outcome}
                  {recordTags(r.entry).map((t) => (
                    <em className="stats-tag" key={t}>
                      {' '}
                      {t}
                    </em>
                  ))}
                </p>
              ))}
            </div>
          )}
          <p className="dim">P closes · records are local to this browser</p>
        </div>
      )}

      {th && (
        <div className="theater" data-testid="hud-theater">
          <div className="theater-head">
            <span className="theater-title" data-testid="theater-title">
              Replay · {th.distanceM.toFixed(1)} m · {th.outcome}
            </span>
            <span className="dim">
              {th.phase} · {th.timeS.toFixed(1)} s · {((th.tick / th.totalTicks) * 100).toFixed(0)}{' '}
              %
            </span>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-close"
              onClick={() => engine.closeTheater()}
            >
              ✕ close ({kb('theater')})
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
              aria-label="replay timeline"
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
              {th.playing ? '⏸ pause' : '▶ play'}
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-step-back"
              onClick={() => engine.theaterStep(-1)}
              title="Frame step back (←; Shift ×10)"
            >
              ⏮ −1
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-step-fwd"
              onClick={() => engine.theaterStep(1)}
              title="Frame step forward (→; Shift ×10)"
            >
              +1 ⏭
            </button>
            <span className="theater-speeds" role="group" aria-label="playback speed">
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
              trajectory
            </button>
            {s.ghostAllowed && (
              <button
                type="button"
                className="theater-btn"
                data-testid="theater-fly"
                title="Arm this replay as a ghost opponent and return to a live run"
                onClick={() => engine.ghostFromTheater()}
              >
                fly against
              </button>
            )}
            <button type="button" className="theater-btn" onClick={() => saveReplay()}>
              ⤓ save .esjreplay
            </button>
            <button
              type="button"
              className="theater-btn"
              data-testid="theater-load"
              onClick={() => fileRef.current?.click()}
            >
              ⤒ open .esjreplay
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
            SPACE play/pause · ←/→ frame-step (Shift ×10) · {kb('cycleCamera')} / {kb('camera1')}–
            {kb('camera6')} cameras · {kb('overlay')} vectors · {kb('theater')} close
          </p>
        </div>
      )}

      <div
        className={`panel panel-br dim${s.theater || clean ? ' is-hidden' : ''}`}
        data-testid="hud-keys"
      >
        {`${kb('crouch')} go · jump · telemark · `}
        {s.balanceOn
          ? s.balanceControl === 'keys'
            ? `${kb('pitchUp')} ${kb('pitchDown')} balance`
            : 'mouse up/down = balance'
          : s.flightControl === 'hold' || s.flightControl === 'keyboard'
            ? `${kb('pitchUp')} ${kb('pitchDown')} ${s.flightControl === 'hold' ? 'trim' : 'pitch'}`
            : s.flightControl === 'follow'
              ? 'aim the ribbon with the mouse (centre = ride it)'
              : 'mouse up/down = pitch rate'}
        {s.controls.v === 'manual' ? ` · ${kb('vOpen')} style` : ''}
        {` · ${kb('telemark')} telemark · ${kb('restart')} restart · ${kb('cycleCamera')} camera · ${kb('overlay')} debug · ${kb('mute')} sound`}
        {s.muted ? ' · MUTED' : ''} · {kb('stats')} record book
        {s.replayAvailable ? ` · ${kb('theater')} replay` : ''}
        <br />
        cameras 1–{CAMERA_MODES.length}: side · chase · cockpit · TV · fan POV · overview
      </div>

      {dropping && (
        <div className="drop-overlay" data-testid="hud-drop">
          Drop a .esjreplay to watch it — then fly against it
        </div>
      )}
    </>
  );
}

export default Hud;
