import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { recordTags } from '../game/stats.ts';
import type { BindAction } from '../game/bindings.ts';
import { outcomeWord } from './outcome.ts';
import { fx, t } from '../i18n.ts';

/** Record book (M21): the local jump archive. */
export function StatsBook({
  s,
  engine,
  kb,
}: {
  s: HudSnapshot;
  engine: GameEngine;
  kb: (a: BindAction) => string;
}) {
  if (!s.stats) return null;
  return (
    <div className="panel panel-stats" data-testid="hud-stats">
      <h2>{t('Record book')}</h2>
      <button
        type="button"
        className="btn stats-close"
        data-testid="hud-stats-close"
        onClick={() => engine.toggleStats()}
      >
        ✕ {t('close')}
      </button>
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
            {m.lowered && (
              <span className="stats-entry" data-testid="hud-stats-lowered">
                {' · '}
                {fx(m.lowered.distanceM, 1)} m · {t('{pts} pts', { pts: fx(m.lowered.points, 1) })}{' '}
                <em className="stats-tag">{t('gate −{n}', { n: m.lowered.gate! })}</em>
              </span>
            )}
            {m.older && (
              <span className="stats-entry dim" data-testid="hud-stats-older">
                {' · '}
                {fx(m.older.distanceM, 1)} m · {t('{pts} pts', { pts: fx(m.older.points, 1) })}{' '}
                <em className="stats-tag">{t('older points')}</em>
              </span>
            )}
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
        {s.touch
          ? t('Records are local to this browser')
          : t('{key} closes · records are local to this browser', { key: kb('stats') })}
      </p>
    </div>
  );
}
