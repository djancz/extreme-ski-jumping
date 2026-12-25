import type { GameEngine, HudSnapshot, SeasonLine } from '../game/engine.ts';
import { SHOW_SPEEDS } from '../game/broadcast.ts';
import { fx, t } from '../i18n.ts';
import { Flag } from './Flag.tsx';
import { outcomeWord } from './outcome.ts';

/**
 * Television graphics: who is jumping, the line to beat, the result with the
 * judges' marks, a short leaderboard, and the buttons that steer the show.
 */
export function Broadcast({
  engine,
  s,
  skipKey,
  allKey,
}: {
  engine: GameEngine;
  s: HudSnapshot;
  skipKey: string;
  allKey: string;
}) {
  const show = s.show;
  if (!show) return null;
  const res = show.result;
  const slow = show.kind === 'highlight';
  const leaders = (s.tour?.rows ?? []).filter((r) => r.revealed).slice(0, 5);
  const totals = s.tour?.showOverall ?? false;
  return (
    <>
      {leaders.length > 0 && !slow && (
        <ol className="tv-board" data-testid="tv-board">
          {leaders.map((r) => (
            <li key={r.bib} className={r.isPlayer ? 'tv-me' : undefined}>
              <span className="tv-place">{r.rank}</span>
              <Flag nation={r.country} />
              <span className="tv-who">
                {r.isPlayer && !r.team ? s.active.name || t('YOU') : r.name}
              </span>
              <span>{fx(totals ? r.total : (r.pts ?? 0), 1)}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="tv-foot">
        <div className="tv-lower" data-testid="tv-lower" role="status">
          <div className="tv-name">
            <span className="tv-bib">{show.bib}</span>
            <Flag nation={show.nation} />
            <b>{show.name}</b>
            <span className="tv-nation">{show.nation}</span>
            {show.gate > 0 && !slow && (
              <span className="tv-gate">{t('gate −{n}', { n: show.gate })}</span>
            )}
            {slow && <span className="tv-slow">{t('Slow motion')}</span>}
          </div>
          {res ? (
            <div className="tv-result" data-testid="tv-result">
              <span className="tv-dist">{fx(res.distanceM, 1)} m</span>
              {(res.outcome === 'fall' || res.outcome === 'crash') && (
                <span className="tv-fall">{outcomeWord(res.outcome)}</span>
              )}
              <span className="tv-marks" aria-label={t('judges')}>
                {marksOf(res.marks, res.droppedLow, res.droppedHigh).map((m, i) => (
                  <i key={i} className={m.dropped ? 'tv-dropped' : undefined}>
                    {fx(m.mark, 1)}
                  </i>
                ))}
              </span>
              <span className="tv-wind">
                {t('wind {pts}', {
                  pts: `${res.windPoints > 0 ? '+' : res.windPoints < 0 ? '−' : ''}${fx(Math.abs(res.windPoints), 1)}`,
                })}
              </span>
              {res.gatePoints > 0 && (
                <span className="tv-wind">{t('gate +{pts}', { pts: fx(res.gatePoints, 1) })}</span>
              )}
              <span className="tv-total">{fx(res.total, 1)}</span>
              <span className={`tv-rank${res.rank === 1 ? ' tv-first' : ''}`}>{res.rank}.</span>
            </div>
          ) : (
            show.leadM !== null && (
              <div className="tv-lead">
                <i className="tv-line" /> {t('To lead: {m} m', { m: fx(show.leadM, 1) })}
              </div>
            )
          )}
        </div>

        <div className="tv-bar" data-testid="tv-bar">
          <span className="dim">
            {slow
              ? t('Your jump once more')
              : t('Jump {i} of {all}', { i: show.index, all: show.of })}
          </span>
          {!slow && (
            <span className="theater-speeds" role="group" aria-label={t('playback speed')}>
              {SHOW_SPEEDS.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`theater-btn ${show.speed === v ? 'active' : ''}`}
                  data-testid={`tv-speed-${v}`}
                  aria-pressed={show.speed === v}
                  onClick={() => engine.show.setSpeed(v)}
                >
                  {v}×
                </button>
              ))}
            </span>
          )}
          {!slow && (
            <select
              aria-label={t("Rivals' jumps")}
              data-testid="tv-level"
              value={s.showLevel}
              onChange={(e) => engine.show.setLevel(e.target.value)}
            >
              <option value="all">{t('show all of them')}</option>
              <option value="key">{t('only the important ones')}</option>
              <option value="off">{t('just the board')}</option>
            </select>
          )}
          <button
            type="button"
            className="theater-btn"
            data-testid="tv-skip"
            onClick={() => engine.show.skipOne()}
          >
            {t('Next jump')} {!s.touch && <kbd>{skipKey}</kbd>}
          </button>
          <button
            type="button"
            className="theater-btn"
            data-testid="tv-skip-all"
            onClick={() => engine.show.skipAll()}
          >
            {s.score === null ? t('Straight to me') : t('Straight to the result')}{' '}
            {!s.touch && <kbd>{allKey}</kbd>}
          </button>
        </div>
      </div>
    </>
  );
}

/** The five marks with one lowest and one highest struck out. */
function marksOf(
  marks: readonly number[],
  low: number,
  high: number,
): { mark: number; dropped: boolean }[] {
  const lo = marks.indexOf(low);
  const hi = marks.lastIndexOf(high);
  return marks.map((mark, i) => ({ mark, dropped: i === lo || i === hi }));
}

function Table({ rows, unit }: { rows: SeasonLine[]; unit: 'cup' | 'four' }) {
  return (
    <ol className="se-table">
      {rows.map((r) => (
        <li key={`${r.place}-${r.name}`} className={r.isPlayer ? 'tv-me' : undefined}>
          <span className="tv-place">{r.place}</span>
          <Flag nation={r.nation} />
          <span className="tv-who">{r.name}</span>
          <span>{unit === 'four' ? fx(r.points, 1) : r.points}</span>
        </li>
      ))}
    </ol>
  );
}

/** World Cup season: standing, the Four Hills while they last, the calendar. */
export function SeasonPanel({
  engine,
  season,
}: {
  engine: GameEngine;
  season: NonNullable<HudSnapshot['season']>;
}) {
  const leader = season.standings[0]!;
  return (
    <div className="season" data-testid="hud-season">
      <h3>
        {season.women ? t('World Cup — women') : t('World Cup — men')}
        <span className="dim">
          {' '}
          {season.done}/{season.of}
        </span>
      </h3>
      {season.over && (
        <p className="se-champion" data-testid="hud-season-champion">
          {leader.isPlayer
            ? t('You have won the World Cup!')
            : t('{name} has won the World Cup', { name: leader.name })}
        </p>
      )}
      <Table rows={season.standings} unit="cup" />
      {season.fourHills && (
        <>
          <h4>{t('Four Hills Tournament')}</h4>
          <Table rows={season.fourHills.slice(0, 6)} unit="four" />
        </>
      )}
      <details>
        <summary>{t('Calendar')}</summary>
        <ul className="se-calendar">
          {season.calendar.map((e, i) => (
            <li key={e.hill} className={i === season.done ? 'se-next' : undefined}>
              <span>
                {i + 1}. {e.hill} {e.night && <span title={t('under floodlights')}>☾</span>}
              </span>
              <span className="dim">
                {e.myPlace !== null && t('{p}. place', { p: e.myPlace })}
                {e.winner && ` · ${t('winner {name}', { name: e.winner })}`}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <button
        type="button"
        className="btn"
        data-testid="hud-season-reset"
        onClick={() => {
          if (season.done === 0 || window.confirm(t('Throw this season away and start a new one?')))
            engine.resetSeason();
        }}
      >
        {t('New season')}
      </button>
    </div>
  );
}
