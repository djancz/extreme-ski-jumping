import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import type { BindAction } from '../game/bindings.ts';
import { StartGate } from './StartGate.tsx';
import { TurnHint } from './Touch.tsx';
import { t } from '../i18n.ts';

/** The card on the start bar: the hill, what to press, and the go button. */
export function StartCard({
  s,
  engine,
  kb,
  upright = false,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
  /** A phone held upright: first it has to be turned. */
  upright?: boolean;
}) {
  const later = (s.tour?.stageIdx ?? 0) > 0 || s.meetRound > 1;
  return (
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
          {t('K {k} is the construction point · HS {hs} the hill size — land near K or beyond', {
            k: s.kM,
            hs: s.hsM,
          })}
        </p>
        {s.daily && s.daily.left > 0 && (
          <p className="sc-turn" data-testid="hud-daily-left">
            {t('{n} attempts left', { n: s.daily.left })}
          </p>
        )}
        {s.autoGoS !== null && (
          <p className="sc-turn" data-testid="hud-auto-go">
            {t('Your turn — the run starts by itself in {s} s', { s: Math.ceil(s.autoGoS) })}
          </p>
        )}
      </div>
      {s.startGate && <StartGate g={s.startGate} engine={engine} kb={kb} />}
      {/* From the second round on nobody needs to be told the keys. */}
      {!later && (
        <ul>
          {!s.touch && (
            <li>
              <kbd>{kb('crouch')}</kbd> {t('push off the bar')}
            </li>
          )}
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
              s.balanceControl === 'keys' || s.hand ? (
                <>
                  <kbd>{kb('pitchUp')}</kbd> <kbd>{kb('pitchDown')}</kbd>{' '}
                  {t('keep your balance in the air')}
                </>
              ) : (
                <>
                  <kbd>{t('Mouse')}</kbd> {t('up and down to keep your balance in the air')}
                </>
              )
            ) : !s.hand && (s.flightControl === 'follow' || s.flightControl === 'drag') ? (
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
            <kbd>{s.touch ? t('Telemark') : kb('crouch')}</kbd>{' '}
            {t('just before touchdown — telemark')}
          </li>
        </ul>
      )}
      {upright && s.daily?.left !== 0 ? (
        <TurnHint />
      ) : s.daily?.left === 0 ? (
        <p className="sc-done" data-testid="hud-daily-done">
          {s.daily.isToday
            ? t('Three attempts are all there is. The next hill waits tomorrow.')
            : t('Three attempts are all there is.')}
        </p>
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => engine.go()}>
          {s.startGate?.light && s.startGate.light.color !== 'green'
            ? s.startGate.armed
              ? t('Wait after all')
              : s.touch
                ? t('Go on green')
                : t('{key} — go on green', { key: kb('crouch') })
            : s.touch
              ? t('Go!')
              : t('Press {key} to go', { key: kb('crouch') })}
        </button>
      )}
    </div>
  );
}
