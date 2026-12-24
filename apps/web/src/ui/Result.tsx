import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import type { BindAction } from '../game/bindings.ts';
import { OUTCOME_TEXT } from './outcome.ts';
import { judgeDropped, outcomeNote } from './text.ts';
import { fx, t } from '../i18n.ts';

/** The result band after landing. */
export function Result({
  s,
  engine,
  kb,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
}) {
  const landingFresh = s.landing !== null && s.timeS - s.landing.timeS < 4;
  const landedAge = s.landing ? s.timeS - s.landing.timeS : null;
  const againReady = s.phase === 'stopped' || (landedAge !== null && landedAge >= 1);
  if (!s.landing) return null;
  return (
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
            {s.score.gatePoints > 0 && ` · ${t('GATE +{pts}', { pts: fx(s.score.gatePoints, 1) })}`}
          </div>
          {s.score.gateForfeited > 0 && (
            <div className="balance-note" data-testid="hud-gate-forfeited">
              {t('Too short for the lower gate: its {pts} pts are gone.', {
                pts: fx(s.score.gateForfeited, 1),
              })}
            </div>
          )}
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
          {s.touch && s.mp.match?.phase !== 'round' ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="touch-next"
              onClick={() => engine.goOn()}
            >
              {s.showDue ? t('On with the broadcast') : t('Next')}
            </button>
          ) : (
            <span className="retry" data-testid="hud-retry">
              {s.mp.match?.phase === 'round'
                ? t('Jump stands — one attempt per round')
                : s.showDue
                  ? t('{key} — on with the broadcast', { key: kb('crouch') })
                  : `${s.retryHint} · ${t('{key} works too', { key: kb('crouch') })}`}
            </span>
          )}
          {!s.theater && s.replayAvailable && s.phase === 'stopped' && (
            <button
              type="button"
              className="btn"
              data-testid="btn-watch-replay"
              onClick={() => engine.toggleTheater()}
            >
              ▶ {t('Replay')}
              {!s.touch && ` (${kb('theater')})`}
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
  );
}
