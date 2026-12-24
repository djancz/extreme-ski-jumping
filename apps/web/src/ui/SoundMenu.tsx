import type { Volumes } from '../game/audio.ts';
import type { BindAction } from '../game/bindings.ts';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { msg, t } from '../i18n.ts';

const ROWS: readonly { key: keyof Volumes; label: string }[] = [
  { key: 'master', label: msg('Volume') },
  { key: 'crowd', label: msg('Crowd') },
  { key: 'voice', label: msg('Announcer') },
];

/** Volumes of the game, its crowd and its announcer. */
export function SoundMenu({
  s,
  engine,
  kb,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
}) {
  return (
    <details className="gfx-adv" data-testid="hud-sound">
      <summary>
        {t('Sound')}
        {s.muted && <span className="gfx-custom">{t('off|sound')}</span>}
      </summary>
      <label className="sound-row">
        {t('Sound on')} ({kb('mute')})
        <input
          type="checkbox"
          data-testid="hud-sound-on"
          checked={!s.muted}
          onChange={() => engine.toggleMute()}
        />
      </label>
      {ROWS.map(({ key, label }) => (
        <label className="sound-row" key={key}>
          {t(label)}
          <input
            type="range"
            data-testid={`hud-sound-${key}`}
            min={0}
            max={100}
            step={5}
            disabled={s.muted || (key === 'voice' && !s.voiceAvailable)}
            value={Math.round(s.volumes[key] * 100)}
            onChange={(e) => engine.setVolumes({ [key]: Number(e.target.value) / 100 })}
          />
          <span>{Math.round(s.volumes[key] * 100)}</span>
        </label>
      ))}
      <p className="dim" data-testid="hud-voice-note">
        {s.voiceAvailable
          ? t(
              'The announcer calls jumpers and results in competitions, with the voice of this device.',
            )
          : t('This device has no voice for this language, so the announcer keeps silent.')}
      </p>
    </details>
  );
}
