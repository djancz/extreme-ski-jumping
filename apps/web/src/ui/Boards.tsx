import { useLayoutEffect, useRef } from 'react';
import type { GameEngine, HudSnapshot, TourRowView } from '../game/engine.ts';
import { Flag } from './Flag.tsx';
import { outcomeWord } from './outcome.ts';
import { attribRows, lastDist, meterText, playerLabel, rowPts } from './text.ts';
import { fx, t } from '../i18n.ts';

/** M36: index where the qualification cut separator goes on the tour board. */
function tourCutIdx(tour: NonNullable<HudSnapshot['tour']>): number {
  if (tour.cutTo === null) return tour.rows.length;
  const cut = tour.cutTo;
  const i = tour.rows.findIndex((r) => !r.revealed || (r.rank ?? 0) > cut);
  return i === -1 ? tour.rows.length : i;
}
/** A nation: its place and points, and under them the last jump of each member. */
function TeamRowLine({ r }: { r: TourRowView & { team: NonNullable<TourRowView['team']> } }) {
  return (
    <p className={`to-nation${r.isPlayer ? ' me-you' : ''}${r.revealed ? '' : ' to-wait'}`}>
      <span className="me-pos">{r.rank ?? '·'}</span>
      <span className="me-name">
        <Flag nation={r.country} /> {r.name}
      </span>
      <span className="to-total">{fx(r.total, 1)}</span>
      <span className="to-team">
        {r.team.map((m, i) => (
          <i key={i} className={m.isPlayer ? 'is-me' : undefined} title={m.name}>
            {m.dist === null ? '·' : fx(m.dist, 1)}
          </i>
        ))}
      </span>
    </p>
  );
}

function TourRowLine({ r, you, showTotal }: { r: TourRowView; you: string; showTotal: boolean }) {
  const name = r.isPlayer ? you : r.name;
  return (
    <p className={`${r.isPlayer ? 'me-you' : ''}${r.revealed ? '' : ' to-wait'}`}>
      <span className="me-pos">{r.rank !== null ? r.rank : r.bib}</span>
      <span className="me-name" title={`${name} ${r.country}${r.isPlayer ? '' : ' — AI'}`}>
        {name}
        {r.country ? ` ${r.country}` : ''}
        {!r.isPlayer && (
          <span
            className="to-ai"
            title={t('Simulated AI athlete — deterministic keyboard-human skill model')}
          >
            AI
          </span>
        )}
      </span>
      <span className="me-dist">{r.revealed && r.dist !== null ? `${fx(r.dist, 1)} m` : '·'}</span>
      <span className="me-pts">{r.revealed && r.pts !== null ? fx(r.pts, 1) : '·'}</span>
      {showTotal && <span className="to-total">{fx(r.total, 1)}</span>}
    </p>
  );
}

export function TourBoard({ tour, you }: { tour: NonNullable<HudSnapshot['tour']>; you: string }) {
  const wide = tour.showOverall || tour.cutTo === null;
  const me = tour.rows.find((r) => r.isPlayer) ?? null;
  const cut = tourCutIdx(tour);
  const list = useRef<HTMLDivElement>(null);
  const myRank = me?.revealed ? me.rank : null;
  // Forty rows do not fit: once the jump is in, the list shows the player's row.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const row = myRank === null ? null : box.querySelector<HTMLElement>('.me-you');
    box.scrollTop = row
      ? row.offsetTop - box.offsetTop - (box.clientHeight - row.offsetHeight) / 2
      : 0;
  }, [myRank, tour.stageLabel, tour.phase]);
  const line = (rows: TourRowView[]) =>
    rows.map((r) =>
      r.team ? (
        <TeamRowLine key={r.name} r={{ ...r, team: r.team }} />
      ) : (
        <TourRowLine key={r.name} r={r} you={you} showTotal={wide} />
      ),
    );
  return (
    <div className={`tour ${wide ? 'to-wide' : ''}`} data-testid="hud-tour">
      <h3>
        {tour.phase === 'final'
          ? `${tour.format} — ${t('FINAL')}`
          : `${tour.format} — ${tour.stageLabel}`}
      </h3>
      <p className="to-hill">{`${tour.hillName} · ${t('{n} starters', { n: tour.fieldCount })}`}</p>
      {tour.phase === 'playing' && (
        <p className="to-turn" data-testid="hud-tour-turn">
          {tour.sitsOut
            ? t('Your team waits: {name} jumps in this group.', {
                name: me?.team?.[tour.stageIdx % me.team.length]?.name ?? '',
              })
            : me && me.pts !== null
              ? t('Your jump is in — P{p} of {all}', { p: me.rank ?? '?', all: tour.fieldCount })
              : t("You're up — bib {bib} of {all}", { bib: tour.bib, all: tour.fieldCount })}
        </p>
      )}
      {tour.message && (
        <p className="to-msg" data-testid="hud-tour-msg">
          {tour.message}
        </p>
      )}
      <div className="to-list" ref={list} data-testid="hud-tour-list">
        {line(tour.rows.slice(0, cut))}
        {tour.cutTo !== null && (
          <p className="to-cut">{t('— top {top} advance —', { top: tour.cutTo })}</p>
        )}
        {line(tour.rows.slice(cut))}
        {tour.ghostNote && (
          <div className="to-ghosts" data-testid="hud-tour-ghosts">
            <p className="to-ghost-note">{tour.ghostNote}</p>
            {tour.ghosts.map((g, i) => (
              <p className="to-ghost-line" key={`${g.pilot}-${i}`}>
                {`${g.pilot} — ${fx(g.distanceM, 1)} m · ${t('{pts} pts', { pts: fx(g.points, 1) })}${
                  g.outcome !== 'landed' ? ` · ${outcomeWord(g.outcome)}` : ''
                }`}
              </p>
            ))}
          </div>
        )}
        <p className="to-foot">{t('AI field — simulated athletes, deterministic per event')}</p>
      </div>
    </div>
  );
}
/** M37: the career arc — season, division, booked weekends, promotion line. */
export function CareerPanel({
  career,
  you,
  engine,
}: {
  career: NonNullable<HudSnapshot['career']>;
  you: string;
  engine: GameEngine;
}) {
  // M38 standing rows: top five, plus the player whenever that slice misses them.
  const standRows =
    career.standing === null
      ? []
      : (() => {
          const rows = career.standing.slice(0, 5);
          const mine = career.standing.find((r) => r.isPlayer);
          if (mine && !rows.includes(mine)) rows.push(mine);
          return rows;
        })();
  const achEarned = career.achievements.filter((a) => a.earned).length;
  return (
    <div className="career" data-testid="hud-career">
      <h3>
        {t('Career — Season {i} · {division}', {
          i: career.seasonNum,
          division: career.divisionName,
        })}
      </h3>
      <p className="cr-week" data-testid="hud-career-weekend">
        {t('Weekend {i} of {all} — {division} field (locked)', {
          i: career.weekend,
          all: career.weekends,
          division: career.divisionName,
        })}
      </p>
      <p className="cr-promote">{career.promoteLine}</p>
      {career.bestFinish !== null && (
        <p className="cr-best">
          {t('Best clean finish this season: P{p}', { p: career.bestFinish })}
        </p>
      )}
      {career.message && (
        <p className="cr-msg" data-testid="hud-career-msg">
          {career.message}
        </p>
      )}
      {career.history.length > 0 && (
        <div className="cr-hist" data-testid="hud-career-history">
          {career.history.map((h, i) => (
            <p className="cr-hist-line" key={`${h}-${i}`}>
              {h}
            </p>
          ))}
        </div>
      )}
      <div className="cr-stand" data-testid="hud-career-standing">
        <p className="cr-head">{t('Division standing — Season {i}', { i: career.seasonNum })}</p>
        {career.standing === null ? (
          <p className="cr-none">{t('No clean cup weekend booked yet')}</p>
        ) : (
          <>
            {standRows.map((r) => (
              <p className={`cr-stand-line${r.isPlayer ? ' cr-you' : ''}`} key={r.name}>
                {`P${r.rank} ${r.isPlayer ? you : r.name} — ${t('{pts} pts', { pts: r.pts })}`}
              </p>
            ))}
            {career.standing.length > standRows.length && (
              <p className="cr-none">
                {t('… {n} more on the board', { n: career.standing.length - standRows.length })}
              </p>
            )}
            <p className="cr-note">
              {t('Clean cup weekends only · AI field, recomputed from booked results')}
            </p>
          </>
        )}
      </div>
      <div className="cr-riv" data-testid="hud-career-rivalries">
        <p className="cr-head">{t('Rivalries — named circuit (fictional AI pros)')}</p>
        {career.rivalries.map((r) => (
          <p className="cr-riv-line" key={r.name}>
            {`${r.name} (${r.country}) — ${t('{w}W {l}L', { w: r.wins, l: r.losses })}${
              r.met > 0
                ? ` · ${t('margin {m}', { m: `${r.margin >= 0 ? '+' : ''}${fx(r.margin, 1)}` })}`
                : ''
            }`}
          </p>
        ))}
      </div>
      <div className="cr-ach" data-testid="hud-career-achievements">
        <p className="cr-head">{`${t('Achievements')} — ${achEarned}/${career.achievements.length}`}</p>
        {career.achievements.map((a) => (
          <p
            className={`cr-ach-line${a.earned ? ' cr-ach-earned' : ''}`}
            key={a.id}
            data-testid={`hud-career-ach-${a.id}`}
          >
            {a.earned ? `✓ ${t(a.name)}` : `· ${t(a.name)} — ${t(a.text)}`}
          </p>
        ))}
      </div>
      <p className="cr-foot">
        {t('Season pts {a} · career pts {b}', { a: career.seasonPts, b: career.careerPts })}
      </p>
      <p className="cr-foot">
        {career.saved
          ? t('Saved in this browser only')
          : t('NOT SAVED — storage unavailable, this season lives only in this tab')}
      </p>
      <button
        type="button"
        className="btn"
        data-testid="hud-career-reset"
        onClick={() => engine.resetCareer()}
      >
        {t('Start a new career')}
      </button>
    </div>
  );
}
export function MeetBoard({ s }: { s: HudSnapshot }) {
  return (
    <div className={`meet ${s.meetRounds > 1 ? 'me-2r' : ''}`} data-testid="hud-meet">
      <h3>
        {s.meetFinal
          ? t('FINAL — competition result')
          : t('Round {i}/{all}', { i: s.meetRound, all: s.meetRounds })}
      </h3>
      {s.meet.map((r, i) => (
        <p key={r.name} className={r.isPlayer ? 'me-you' : ''}>
          <span className="me-pos">{i + 1}</span>
          <span
            className="me-name"
            title={`${r.isPlayer ? playerLabel(s) : r.name}${r.country ? ` ${r.country}` : ''}`}
          >
            {r.isPlayer ? playerLabel(s) : r.name}
            {r.country ? ` ${r.country}` : ''}
          </span>
          <span className="me-dist">{lastDist(r.dist)}</span>
          <span className="me-pts">{rowPts(r, s.meetRounds > 1)}</span>
        </p>
      ))}
    </div>
  );
}

export function Attribution({ s }: { s: HudSnapshot }) {
  if (!s.attribution) return null;
  return (
    <div className="attrib" data-testid="hud-attrib">
      <h3>{t('Where did the meters go?')}</h3>
      <p className="attrib-ref">
        {t('Same-wind perfect pilot:')} <b>{fx(s.attribution.refDistanceM, 1)} m</b>
      </p>
      <ul>
        {attribRows(s.attribution).map((r, i) => (
          <li key={r.label} className={i === 0 ? 'attrib-head' : 'attrib-sub'}>
            <span>{r.label}</span>
            <b className={r.lost ? 'minus' : 'plus'}>{meterText(r.displayM)}</b>
          </li>
        ))}
      </ul>
      <p className="dim">
        {s.takeoff ? t('Takeoff {pct}%', { pct: s.takeoff.qualityPct }) : ''}
        {s.landing && s.landing.outcome === 'telemark' ? ` · ${t('telemark stuck')}` : ''}
      </p>
    </div>
  );
}
