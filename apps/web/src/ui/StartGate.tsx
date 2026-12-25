import type { BindAction } from '../game/bindings.ts';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { fx, t } from '../i18n.ts';

type View = NonNullable<HudSnapshot['startGate']>;

/** Traffic light, wind down the slope and the start gate, on the start card. */
export function StartGate({
  g,
  engine,
  kb,
}: {
  g: View;
  engine: GameEngine;
  kb: (a: BindAction) => string;
}) {
  const total = g.jury + g.request;
  return (
    <div className="start-gate" data-testid="hud-start-gate">
      {g.light && (
        <p className="sg-light" data-testid="hud-start-light" data-light={g.light.color}>
          {(['red', 'yellow', 'green'] as const).map((c) => (
            <i key={c} className={`sg-lamp sg-${c}${g.light!.color === c ? ' on' : ''}`} />
          ))}
          <span role="status">{lightText(g)}</span>
        </p>
      )}
      <WindProfile g={g} />
      <div className="sg-row">
        <span>
          {t('Start gate')}{' '}
          <b data-testid="hud-start-gate-value">{total === 0 ? '0' : `−${total}`}</b>
        </span>
        {g.max > 0 && (
          <span className="sg-buttons">
            <button
              type="button"
              className="btn"
              data-testid="hud-gate-lower"
              disabled={g.request >= g.max}
              title={kb('gateLower')}
              onClick={() => engine.setStartRequest(g.request + 1)}
            >
              {t('▼ lower')}
            </button>
            <button
              type="button"
              className="btn"
              data-testid="hud-gate-raise"
              disabled={g.request === 0}
              title={kb('gateRaise')}
              onClick={() => engine.setStartRequest(g.request - 1)}
            >
              {t('▲ back up')}
            </button>
          </span>
        )}
      </div>
      <p className="dim" data-testid="hud-start-gate-note">
        {gateText(g)}
      </p>
    </div>
  );
}

function lightText(g: View): string {
  const { color, leftS } = g.light!;
  if (color === 'green')
    return leftS === null ? t('Go when you are ready') : t('Go! {s} s', { s: Math.ceil(leftS) });
  if (g.armed) return t('You go on the green light');
  return color === 'yellow' ? t('Get ready') : t('Too much wind, wait');
}

function gateText(g: View): string {
  const parts: string[] = [];
  if (g.official && g.jury > 0)
    parts.push(
      t('The jury started from −{n}: +{pts} pts for everybody.', {
        n: g.jury,
        pts: fx(g.juryPoints, 1),
      }),
    );
  if (g.request > 0)
    parts.push(
      t('Your lower gate: +{pts} pts, but only from {m} m.', {
        pts: fx(g.requestPoints, 1),
        m: fx(g.reachM, 1),
      }),
    );
  if (parts.length === 0) parts.push(t('A lower gate is slower and earns points.'));
  return parts.join(' ');
}

/** Head- and tailwind at five places from the table to the hill size. */
function WindProfile({ g }: { g: View }) {
  if (g.wind.length === 0) return null;
  const [lo, hi] = g.corridor;
  const span = Math.max(3, ...g.wind.map(Math.abs), Math.abs(lo), Math.abs(hi));
  const y = (ms: number): number => 20 - (ms / span) * 17;
  return (
    <svg
      className="sg-wind"
      viewBox="0 0 150 40"
      role="img"
      aria-label={t('wind down the slope: {list} m/s', {
        list: g.wind.map((w) => fx(w, 1)).join(' · '),
      })}
      data-testid="hud-slope-wind"
    >
      {g.light && (
        <rect x={0} width={150} y={y(hi)} height={y(lo) - y(hi)} className="sg-corridor" />
      )}
      <line x1={0} x2={150} y1={20} y2={20} className="sg-zero" />
      {g.wind.map((w, i) => (
        <rect
          key={i}
          x={8 + i * 29}
          width={18}
          y={Math.min(20, y(w))}
          height={Math.max(1, Math.abs(y(w) - 20))}
          className={w >= 0 ? 'sg-head' : 'sg-tail'}
        />
      ))}
    </svg>
  );
}
