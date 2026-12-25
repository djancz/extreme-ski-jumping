import { TEAM_NATIONS } from '@esj/athletes';
import { getHill } from '@esj/hills';
import { CHAMP_IDS, CHAMP_LABELS, FLYING_HILLS } from '../game/championship.ts';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { NATION_NAMES } from '../game/nations.ts';
import { isTeamKind, TEAM_KINDS, TEAM_LABELS } from '../game/team.ts';
import { fx, t } from '../i18n.ts';
import { Flag } from './Flag.tsx';

/** Team events and championships (Phase 19): choices, medals, and the podium. */

export function EventOptions({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const p = s.teamPrefs;
  if (!p) return null;
  const settled = s.champ !== null && s.champ.begun && !s.champ.over;
  const nations = [...TEAM_NATIONS].sort((a, b) =>
    t(NATION_NAMES[a]!).localeCompare(t(NATION_NAMES[b]!)),
  );
  return (
    <>
      {s.champ ? (
        <>
          <label>
            {t('Championship')}
            <select
              data-testid="hud-champ-select"
              disabled={settled}
              value={s.champ.id}
              onChange={(e) => engine.setChamp(e.target.value)}
            >
              {CHAMP_IDS.map((id) => (
                <option key={id} value={id}>
                  {t(CHAMP_LABELS[id])}
                </option>
              ))}
            </select>
          </label>
          {s.champ.id === 'flying' && (
            <label>
              {t('Held on')}
              <select
                data-testid="hud-champ-hill"
                disabled={settled}
                value={s.champ.hillId}
                onChange={(e) => engine.setChamp(s.champ!.id, e.target.value)}
              >
                {FLYING_HILLS.map((id) => (
                  <option key={id} value={id}>
                    {getHill(id).name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <label>
          {t('Event')}
          <select
            data-testid="hud-team-kind"
            value={p.kind}
            onChange={(e) => {
              if (isTeamKind(e.target.value)) engine.setTeam({ kind: e.target.value });
            }}
          >
            {TEAM_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(TEAM_LABELS[k])}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t('Team')}
        <select
          data-testid="hud-team-nation"
          disabled={settled}
          value={p.nation}
          onChange={(e) => engine.setTeam({ nation: e.target.value })}
        >
          {nations.map((n) => (
            <option key={n} value={n}>
              {t(NATION_NAMES[n]!)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('Jump for')}
        <select
          data-testid="hud-team-role"
          disabled={settled}
          value={p.role}
          onChange={(e) => engine.setTeam({ role: e.target.value === 'all' ? 'all' : 'one' })}
        >
          <option value="one">{t('yourself, as the last one')}</option>
          <option value="all">{t('the whole team')}</option>
        </select>
      </label>
    </>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'] as const;

/** The three best, once everybody has been on the air. */
export function Podium({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const p = s.podium;
  if (!p) return null;
  return (
    <div className="podium" data-testid="hud-podium" role="status">
      <h3>{p.event}</h3>
      <ol>
        {p.rows.map((r) => (
          <li key={r.place} className={r.isMe ? 'is-me' : undefined}>
            <span aria-label={`${r.place}.`}>{MEDALS[r.place - 1]}</span>
            <Flag nation={r.nation} />
            <b>{r.name}</b>
            <span>{fx(r.total, 1)}</span>
          </li>
        ))}
      </ol>
      {p.myPlace > 3 && (
        <p className="dim" data-testid="hud-podium-mine">
          {p.isTeam
            ? t('Your team finished in place {p}', { p: p.myPlace })
            : t('You finished in place {p}', { p: p.myPlace })}
        </p>
      )}
      {s.eventIdle && (
        <button type="button" className="btn btn-primary" onClick={() => engine.go()}>
          {s.retryHint}
        </button>
      )}
    </div>
  );
}

/** Programme and medal table of the championship. */
export function ChampPanel({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const c = s.champ;
  if (!c) return null;
  return (
    <div className="career champ" data-testid="hud-champ">
      <h3>{c.name}</h3>
      <ol className="champ-events">
        {c.events.map((e, i) => (
          <li key={i} className={`is-${e.state}`}>
            <span>
              {e.name} · {e.hill}
              {e.night ? ' ☾' : ''}
            </span>
            <span>
              {e.winner !== null ? `${e.winner} · ${t('you {p}.', { p: e.myPlace ?? '?' })}` : ''}
            </span>
          </li>
        ))}
      </ol>
      {c.medals.length > 0 && (
        <table className="champ-medals">
          <tbody>
            {c.medals.map((m) => (
              <tr key={m.nation} className={m.isMine ? 'is-me' : undefined}>
                <td>
                  <Flag nation={m.nation} /> {t(NATION_NAMES[m.nation] ?? m.nation)}
                </td>
                {m.medals.map((n, i) => (
                  <td key={i} title={MEDALS[i]}>
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {c.begun && !c.over && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm(t('Throw this championship away and start over?')))
              engine.resetChamp();
          }}
        >
          {t('Start this championship over')}
        </button>
      )}
    </div>
  );
}
