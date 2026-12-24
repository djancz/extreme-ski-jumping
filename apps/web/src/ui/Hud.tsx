import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { GameEngine } from '../game/engine.ts';
import { mileReached } from '../game/extreme.ts';
import { CAMERA_MODES } from '../scene/scene.ts';
import { labelList, type BindAction } from '../game/bindings.ts';
import { Broadcast, SeasonPanel } from './Broadcast.tsx';
import { PAD, padButtonName, padLabel } from '../game/gamepad.ts';
import { padMenu } from './pad-menu.ts';
import { BalanceGauge } from './BalanceGauge.tsx';
import { LiveCue, TimingBar } from './LiveCue.tsx';
import { AlphaGauge } from './AlphaGauge.tsx';
import { DailyPanel } from './DailyPanel.tsx';
import { ChampPanel, Podium } from './Events.tsx';
import { Attribution, CareerPanel, MeetBoard, TourBoard } from './Boards.tsx';
import { Menu, useRemap, type HudMode } from './Menu.tsx';
import { MultiplayerPanel } from './Multiplayer.tsx';
import { ChallengePanel, GhostPanel, SandboxPanel, TrainingPanel } from './Panels.tsx';
import { Result } from './Result.tsx';
import { StartCard } from './StartCard.tsx';
import { StatsBook } from './StatsBook.tsx';
import { TheaterBar } from './TheaterBar.tsx';
import { cueText, keyLegend, PHASE_TEXT, playerLabel, takeoffText, windText } from './text.ts';
import { fx, isLang, LANG_LABELS, LANGS, t } from '../i18n.ts';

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

function Hud({ engine }: { engine: GameEngine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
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
  // M42 live key labels; with a controller in hand, its buttons (Phase 15).
  const kb = (a: BindAction): string => (s.pad && padLabel(a, s.pad)) ?? labelList(s.bindings, a);
  // The per-frame cue reads the freshest snapshot/labels without re-subscribing.
  const snapRef = useRef(s);
  snapRef.current = s;
  const kbRef = useRef(kb);
  kbRef.current = kb;
  const remap = useRemap(engine);
  // Phase 7 HUD (critical review H1–H3): 'clean' (default) folds the settings
  // into a menu drawer that auto-hides during runs and keeps the flight view
  // free of boards; 'full' is the pre-Phase-7 dense layout, kept as an option.
  const [hudMode, setHudMode] = useState<HudMode>(() => {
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
  engine.menuOpen = clean && menuOpen;
  const runKey = s.atStart ? 'start' : running ? 'run' : 'rest';
  const prevRunKey = useRef('');
  const midEvent = useRef(false);
  midEvent.current =
    s.tour !== null
      ? s.tour.phase === 'playing' && s.tour.stageIdx > 0
      : s.meeting && s.meetRound > 1;
  useEffect(() => {
    if (runKey === prevRunKey.current) return;
    prevRunKey.current = runKey;
    // Parked: the menu is where choices live. In the middle of an event there is
    // nothing left to choose, and the light is waiting.
    if (runKey === 'start') setMenuOpen(!midEvent.current);
    if (runKey === 'run') setMenuOpen(false); // the run owns the screen
  }, [runKey]);
  const escRef = useRef({ theater: false, remap: false });
  escRef.current = { theater: s.theater !== null, remap: remap.remapFor !== null };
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
  // M29 multiplayer lobby: panel state is UI-local; presence lives in s.mp.
  // Arriving via an invite link (?room=) shows the panel immediately — a
  // hidden join result reads as "not working".
  const [mpOpen, setMpOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('room'),
  );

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
        <Menu
          s={s}
          engine={engine}
          kb={kb}
          remap={remap}
          hudMode={hudMode}
          setHudMode={setHudMode}
          mpOpen={mpOpen}
          openMp={() => setMpOpen(true)}
        />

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
      <AlphaGauge s={s} />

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

      {s.podium && !s.theater && !s.jumperPreview && <Podium s={s} engine={engine} />}
      {s.atStart && !s.eventIdle && !s.theater && !s.jumperPreview && (
        <StartCard s={s} engine={engine} kb={kb} />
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

      {s.landing && !s.theater && <Result s={s} engine={engine} kb={kb} />}

      {/* Right column: one flex-stack — the old
          fixed-pixel anchors collided once the mp match strip grew. */}
      <div className="panel-r">
        {s.training && <TrainingPanel s={s} />}
        {s.challenge && <ChallengePanel s={s} />}
        {s.ghostAllowed && !s.theater && (!s.daily || s.ghost) && (!clean || !running) && (
          <GhostPanel s={s} engine={engine} />
        )}
        {s.sandbox && (!clean || !running) && <SandboxPanel s={s} engine={engine} />}
        {(mpOpen || s.mp.code !== null || s.mp.error !== null) && (
          <MultiplayerPanel s={s} engine={engine} />
        )}
        {s.meeting && s.meet.length > 0 && (!clean || !running) && <MeetBoard s={s} />}
        {s.career && (!clean || !running) && (
          <CareerPanel career={s.career} you={playerLabel(s)} engine={engine} />
        )}
        {s.season && (!clean || !running) && <SeasonPanel season={s.season} engine={engine} />}

        {s.daily && (!clean || !running) && <DailyPanel daily={s.daily} engine={engine} />}
        {s.champ && (!clean || !running) && <ChampPanel s={s} engine={engine} />}
        {s.tour && (!clean || !running) && <TourBoard tour={s.tour} you={playerLabel(s)} />}

        {s.phase === 'stopped' && s.attribution && <Attribution s={s} />}
      </div>

      {s.stats && <StatsBook s={s} kb={kb} />}

      {s.theater && <TheaterBar s={s} engine={engine} kb={kb} />}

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
