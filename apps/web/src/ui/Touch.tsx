import { useEffect, useState, useSyncExternalStore } from 'react';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { readPref, storePref } from '../game/prefs.ts';
import { t } from '../i18n.ts';

/** Buttons for fingers (Phase 21, ADR-0023), and what a small screen shows when. */

/** Small enough for one thing at a time: a phone either way round. */
const COMPACT = '(max-width: 600px), (max-height: 480px)';
/** A phone held upright: the hill does not fit. */
const UPRIGHT = '(orientation: portrait) and (max-width: 600px)';

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
  );
}

export const useCompact = (): boolean => useMedia(COMPACT);
export const useUpright = (): boolean => useMedia(UPRIGHT);

export type Side = 'left' | 'right';
export const readSide = (): Side => (readPref('esj-touch-side') === 'left' ? 'left' : 'right');
export const storeSide = (s: Side): void => void storePref('esj-touch-side', s);

/** The big button under the thumb: takeoff on the inrun, telemark in the air. */
export function JumpButton({
  s,
  engine,
  side,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  side: Side;
}) {
  const flying = s.phase === 'flight';
  if (s.atStart || s.theater || !(flying || s.phase === 'inrun')) return null;
  return (
    <button
      type="button"
      className={`touch-main is-${side}${flying ? ' is-land' : ''}`}
      data-testid="touch-main"
      // The press itself counts, not the click that follows when the finger lifts.
      onPointerDown={(e) => {
        e.preventDefault();
        engine.tapPrimary(true);
      }}
      onPointerUp={() => engine.tapPrimary(false)}
      onPointerCancel={() => engine.tapPrimary(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {flying ? t('Telemark') : t('Jump')}
    </button>
  );
}

const ICONS = {
  boards: 'M4 6h16M4 12h16M4 18h10',
  again: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
  camera: 'M3 8h11v9H3zM14 11l6-3v9l-6-3',
  sound: 'M4 10v4h3l5 4V6L7 10zM15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 10v4h3l5 4V6L7 10zM16 9.5l5 5M21 9.5l-5 5',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Everything that otherwise has only a key. */
export function TouchBar({
  s,
  engine,
  boards,
  onBoards,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  /** Open or closed on a small screen; null = the boards have a place of their own. */
  boards: boolean | null;
  onBoards: () => void;
}) {
  const full = useFullscreen();
  const running = !s.atStart && s.phase !== 'stopped' && !s.landing;
  return (
    <div className="touch-bar" data-testid="touch-bar" role="toolbar" aria-label={t('Buttons')}>
      {boards !== null && !running && (
        <button
          type="button"
          data-testid="touch-boards"
          aria-pressed={boards}
          aria-label={t('Boards')}
          onClick={onBoards}
        >
          <Icon name="boards" />
        </button>
      )}
      {!s.atStart && !s.theater && !s.show && (
        <button
          type="button"
          data-testid="touch-restart"
          aria-label={t('Again')}
          onClick={() => engine.restart()}
        >
          <Icon name="again" />
        </button>
      )}
      <button
        type="button"
        data-testid="touch-camera"
        aria-label={t('Camera: {name}', { name: s.cameraLabel })}
        onClick={() => engine.cycleCamera()}
      >
        <Icon name="camera" />
      </button>
      <button
        type="button"
        data-testid="touch-sound"
        aria-label={t('Sound')}
        onClick={() => engine.toggleMute()}
      >
        <Icon name={s.muted ? 'mute' : 'sound'} />
      </button>
      {full.possible && (
        <button
          type="button"
          data-testid="touch-full"
          aria-label={t('Full screen')}
          aria-pressed={full.on}
          onClick={full.toggle}
        >
          <Icon name="full" />
        </button>
      )}
    </div>
  );
}

/** Full screen, held sideways where the phone allows it (iPhones know neither). */
function useFullscreen(): { possible: boolean; on: boolean; toggle: () => void } {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const changed = (): void => setOn(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const toggle = (): void => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    const turn = screen.orientation as ScreenOrientation & {
      lock?: (to: string) => Promise<void>;
    };
    void document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => turn.lock?.('landscape'))
      .catch(() => undefined); // refused, or a tablet that will not be told
  };
  return { possible: document.fullscreenEnabled === true, on, toggle };
}

/** A phone held upright is asked to turn before the jump. */
export function TurnHint() {
  return (
    <p className="turn-hint" data-testid="touch-turn">
      <span aria-hidden="true">📱↻</span> {t('Turn the phone sideways to jump')}
    </p>
  );
}
