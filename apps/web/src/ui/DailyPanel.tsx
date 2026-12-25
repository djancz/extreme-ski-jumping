import { useRef, useState } from 'react';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { fx, t } from '../i18n.ts';
import { Flag } from './Flag.tsx';
import { outcomeWord } from './outcome.ts';

/** The daily challenge: attempts, friends, the calendar, and what to send them. */
export function DailyPanel({
  daily,
  engine,
}: {
  daily: NonNullable<HudSnapshot['daily']>;
  engine: GameEngine;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [copied, setCopied] = useState(false);
  const tries = [0, 1, 2].map((i) => daily.attempts[i]);
  return (
    <div className="training daily" data-testid="hud-daily">
      <h3>{t('Daily challenge {date}', { date: daily.dateText })}</h3>
      {!daily.isToday && (
        <button type="button" onClick={() => engine.openDaily()} data-testid="hud-daily-today">
          {t('Back to today')}
        </button>
      )}
      <ol className="dy-tries" data-testid="hud-daily-tries">
        {tries.map((a, i) => (
          <li key={i} className={a?.isBest ? 'is-me' : undefined}>
            <span>{t('Attempt {i}', { i: i + 1 })}</span>
            <span>
              {a === undefined
                ? t('to come')
                : a === null
                  ? t('no result')
                  : `${fx(a.distanceM, 1)} m · ${fx(a.points, 1)}${
                      a.outcome === 'fall' || a.outcome === 'crash'
                        ? ` · ${outcomeWord(a.outcome)}`
                        : ''
                    }`}
            </span>
          </li>
        ))}
      </ol>

      {daily.table.length > 0 && (
        <ol className="dy-table" data-testid="hud-daily-table">
          {daily.table.map((r, i) => (
            <li key={`${r.name}-${i}`} className={r.isMe ? 'is-me' : undefined}>
              <span>{i + 1}.</span>
              <Flag nation={r.nation} />
              <span className="dy-name">{r.name}</span>
              <span>{fx(r.points, 1)}</span>
              {r.race !== null && daily.left > 0 ? (
                <button
                  type="button"
                  title={t('Fly against this jump')}
                  aria-label={t('Fly against {name}', { name: r.name })}
                  onClick={() => engine.raceDaily(r.race!)}
                >
                  👻
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ol>
      )}

      <div className="sandbox-presets">
        <button
          type="button"
          data-testid="hud-daily-share"
          disabled={!daily.canShare}
          onClick={() => void share(engine)}
        >
          {t('Send my jump')}
        </button>
        <button
          type="button"
          data-testid="hud-daily-copy"
          disabled={!daily.canShare}
          onClick={() => {
            const text = engine.dailyMessage();
            if (text) void copy(text).then(setCopied);
          }}
        >
          {copied ? t('Copied') : t('Copy the message')}
        </button>
        <button type="button" data-testid="hud-daily-open" onClick={() => fileRef.current?.click()}>
          {t("Open a friend's file")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".esjday,application/json"
          className="hidden-file"
          data-testid="hud-daily-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((json) => engine.takeFriend(json));
            e.target.value = '';
          }}
        />
      </div>
      {daily.note && (
        <p
          className={daily.note.good ? 'drill-pass' : 'drill-fail'}
          role="status"
          data-testid="hud-daily-note"
        >
          {daily.note.text}
        </p>
      )}

      <div className="dy-calendar" data-testid="hud-daily-calendar">
        {daily.calendar.map((c) => (
          <button
            key={c.date}
            type="button"
            className={`${c.points === null ? '' : 'is-done'}${c.shown ? ' is-shown' : ''}`}
            title={`${c.date}${c.points === null ? '' : ` · ${fx(c.points, 1)}`}`}
            aria-label={c.date}
            aria-pressed={c.shown}
            onClick={() => engine.openDaily(c.date)}
          >
            {Number(c.date.slice(8))}
          </button>
        ))}
      </div>
      <p className="dim">
        {daily.streak > 0 && `${t('{n} days in a row', { n: daily.streak })} · `}
        {t('Same hill, wind and gate for everybody; no abilities, no assist.')}
      </p>
    </div>
  );
}

/** The system's own share sheet where it takes files, else a download. */
async function share(engine: GameEngine): Promise<void> {
  const f = engine.dailyFile();
  if (!f) return;
  const file = new File([f.json], f.name, { type: 'application/json' });
  const data = { files: [file], text: engine.dailyMessage() ?? '' };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // changed their mind
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = f.name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Clipboard, with the old way for pages opened over plain http in a home network. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}
