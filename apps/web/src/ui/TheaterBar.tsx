import { useRef } from 'react';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import type { BindAction } from '../game/bindings.ts';
import { THEATER_SPEEDS } from '../game/theater.ts';
import { outcomeWord } from './outcome.ts';
import { PHASE_TEXT } from './text.ts';
import { fx, t } from '../i18n.ts';

/** Replay Theater (M24): the transport under a recorded jump. */
export function TheaterBar({
  s,
  engine,
  kb,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const th = s.theater; // const: keeps non-null narrowing inside JSX callbacks
  const saveReplay = (): void => {
    const json = engine.theaterJson();
    if (!json || !s.theater) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `esj-${s.theater.hillId}-${s.theater.distanceM.toFixed(1)}m.esjreplay`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (!th) return null;
  return (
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
  );
}
