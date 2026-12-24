import { useEffect, useState } from 'react';
import type { AssistLevel, ProfileId } from '@esj/sim';
import { drillsFor, type DrillId } from '../game/drills.ts';
import { BALANCE_LEVELS } from '../game/balance-drill.ts';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { isGameMode } from '../game/engine.ts';
import {
  FLIGHT_MODE_LABELS,
  FLIGHT_MODES,
  flightModeHint,
  type FlightControlMode,
} from '../game/flight-control.ts';
import { DIFFICULTY_LABELS, DIFFICULTY_TIERS, type DifficultyTier } from '../game/difficulty.ts';
import { HILL_GROUP_LABELS, HILL_GROUPS } from '../game/hillgroups.ts';
import type { QualityTier } from '../scene/scene.ts';
import { RENDER_SCALES } from '../game/graphics.ts';
import { ACTION_LABELS, BIND_ACTIONS, labelList, type BindAction } from '../game/bindings.ts';
import { WEATHER_IDS, WEATHERS, type WeatherId } from '../game/weather.ts';
import type { TakeoffScheme, VScheme } from '../game/controls.ts';
import {
  BALANCE_CONTROL_LABELS,
  BALANCE_CONTROLS,
  balanceControlHint,
  type BalanceControl,
} from '../game/balance.ts';
import { EventOptions } from './Events.tsx';
import { JumperEditor } from './JumperEditor.tsx';
import { PAD, padButtonName } from '../game/gamepad.ts';
import { SoundMenu } from './SoundMenu.tsx';
import type { Side } from './Touch.tsx';
import { t } from '../i18n.ts';

/** Key capture of the Controls panel; the HUD must know while it listens. */
export function useRemap(engine: GameEngine) {
  // M42 remapping capture: while set, the panel owns the keyboard (input.ts
  // rule 6) — a press either rebinds or shows the verbatim refusal, and
  // Escape cancels. Tab stays with the browser (never bound, never captured).
  const [remapFor, setRemapFor] = useState<BindAction | null>(null);
  const [bindError, setBindError] = useState<string | null>(null);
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
  return { remapFor, setRemapFor, bindError, setBindError };
}

export type HudMode = 'clean' | 'full';

/** The settings drawer. */
export function Menu({
  s,
  engine,
  kb,
  remap,
  hudMode,
  setHudMode,
  side,
  setSide,
  mpOpen,
  openMp,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
  remap: ReturnType<typeof useRemap>;
  hudMode: HudMode;
  setHudMode: (m: HudMode) => void;
  side: Side;
  setSide: (s: Side) => void;
  mpOpen: boolean;
  openMp: () => void;
}) {
  const { remapFor, setRemapFor, bindError, setBindError } = remap;
  const hills = engine.listHills(s.mode);
  /** Fairness rule: while a room match round is live, the attempt is one
   *  shot — restarts are refused engine-side, and the settings that would
   *  silently restart (or swap the very hill being flown) are frozen here so
   *  the HUD never offers an action that does nothing. They re-arm between
   *  rounds, so the hill can still change then. */
  const mpRoundLive = s.mp.match?.phase === 'round';
  const fixedHills = ['tournament', 'career', 'season', 'champ', 'daily'].includes(s.mode);
  // The daily challenge sets hill, physics, assist, weather and gate itself.
  const ofTheDay = s.daily !== null;
  return (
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
          disabled={mpRoundLive || ofTheDay}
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
        settled={
          (s.season !== null && s.season.done > 0) || (s.champ?.begun === true && !s.champ.over)
        }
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
              {t('auto')} — ≤{s.quality === 'high' ? '2' : s.quality === 'medium' ? '1.5' : '1'}×
              dpr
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
      <SoundMenu s={s} engine={engine} kb={kb} />
      {s.touch && (
        <>
          <label>
            {t('Jump button')}
            <select
              data-testid="hud-touch-side"
              value={side}
              onChange={(e) => setSide(e.target.value === 'left' ? 'left' : 'right')}
            >
              <option value="right">{t('on the right')}</option>
              <option value="left">{t('on the left')}</option>
            </select>
          </label>
          <button type="button" className="btn" onClick={() => engine.toggleStats()}>
            {t('Record book')}
          </button>
        </>
      )}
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
        {!s.touch && (
          <>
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
          </>
        )}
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
          disabled={mpRoundLive || ofTheDay}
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
          <option value="daily">{t('Daily challenge')}</option>
          <option value="meet">{t('5-Bot Meet')}</option>
          <option value="comp">{t('2-Round Competition')}</option>
          <option value="tournament">{t('Four Hills Tournament')}</option>
          <option value="season">{t('World Cup season')}</option>
          <option value="team">{t('Team event')}</option>
          <option value="champ">{t('Championships')}</option>
          <option value="career">{t('Career Season')}</option>
          <option value="extreme">{t('Extreme Challenge')}</option>
          <option value="sandbox">{t('Sandbox')}</option>
        </select>
      </label>
      <EventOptions s={s} engine={engine} />
      {(s.meeting || (s.tour && !s.career)) && (
        <label>
          {t('Field')}
          <select
            data-testid="hud-difficulty-select"
            disabled={
              mpRoundLive || (s.season !== null && s.season.done > 0) || s.champ?.begun === true
            }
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
            onChange={(e) => engine.show.setLevel(e.target.value)}
          >
            <option value="all">{t('show all of them')}</option>
            <option value="key">{t('only the important ones')}</option>
            <option value="off">{t('just the board')}</option>
          </select>
        </label>
      )}
      <label>
        {t('Start gates')}
        <select
          data-testid="hud-gates-select"
          disabled={mpRoundLive || ofTheDay}
          value={s.gatesOn ? 'on' : 'off'}
          onChange={(e) => engine.setGates(e.target.value === 'on')}
        >
          <option value="on">{t('jury, light and lower gates')}</option>
          <option value="off">{t('always from the top')}</option>
        </select>
      </label>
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
              openMp();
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
            disabled={mpRoundLive || ofTheDay}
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
  );
}
