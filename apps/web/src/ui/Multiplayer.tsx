import { useState } from 'react';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import { outcomeWord } from './outcome.ts';
import { fx, msg, t } from '../i18n.ts';

/** M30 match strip inside the multiplayer panel: phase, turn, standings. */
function MpMatch({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const m = s.mp.match;
  if (!m) return null;
  const turnName = s.mp.players.find((p) => p.id === m.turnId)?.name ?? '…';
  const meReady = m.ready.includes(s.mp.youId ?? '');
  const online = s.mp.players.filter((p) => p.connected !== false).length;
  // Waiting clarity: name who the room still waits for, not a fraction.
  const notReady = s.mp.players.filter((p) => !m.ready.includes(p.id) && p.connected !== false);
  return (
    <div className="mp-match" data-testid="hud-mp-match">
      {m.phase === 'waiting' && (
        <p className="dim" data-testid="hud-mp-phase">
          {t('Ready {ready}/{online}', { ready: m.ready.length, online })} ·{' '}
          {m.rounds > 1 ? t('{n} rounds', { n: m.rounds }) : t('1 round')}
          {notReady.length > 0
            ? ` · ${t('waiting for {names}', { names: notReady.map((p) => p.name).join(', ') })}`
            : ''}
          {s.mp.players.some((p) => p.connected === false)
            ? ` · ${t('offline pilots are not waited for')}`
            : ''}
        </p>
      )}
      {m.phase === 'round' && (
        <p className={m.turnId === s.mp.youId ? 'drill-pass' : 'dim'} data-testid="hud-mp-phase">
          {t('Round {i}/{all}', { i: m.round, all: m.rounds })} —{' '}
          {m.turnId === s.mp.youId
            ? t('YOUR turn — submits on landing')
            : m.turnId === null
              ? t('board updating — jumps are being scored')
              : t('{name} is up — waiting for their jump', { name: turnName })}
        </p>
      )}
      {m.phase === 'final' && (
        <p className="drill-pass" data-testid="hud-mp-phase">
          {t('FINAL')}
        </p>
      )}
      {s.mpLive && (
        <p className={s.mpLive.stalled ? 'drill-fail' : 'drill-pass'} data-testid="hud-mp-live">
          {s.mpLive.stalled
            ? t(
                'Watching {name} — feed lost {s}s ago; holding the last position, standings keep updating',
                { name: s.mpLive.name, s: Math.round(s.mpLive.staleMs / 1000) },
              )
            : t('Watching {name} live', { name: s.mpLive.name })}
        </p>
      )}
      {m.phase === 'waiting' && (
        <div className="mp-actions">
          <button
            type="button"
            data-testid="hud-mp-ready"
            className={meReady ? 'ready' : undefined}
            onClick={() => engine.mp.ready()}
          >
            {meReady ? t('Ready ✓') : t('Ready')}
          </button>
        </div>
      )}
      {m.phase === 'final' && (
        <div className="mp-actions">
          <button type="button" data-testid="hud-mp-rematch" onClick={() => engine.mp.rematch()}>
            {t('Rematch')}
          </button>
        </div>
      )}
      {m.rows.map((r, i) => (
        <p
          key={r.playerId}
          className={`mp-row${r.playerId === s.mp.youId ? ' me-you' : ''}${r.connected === false ? ' dim' : ''}`}
        >
          <span className="mp-pos">{i + 1}</span>
          <span className="mp-name" title={r.name}>
            {r.playerId === m.turnId ? `▸ ${r.name}` : r.name}
          </span>
          <span className="mp-dists">
            {r.entries.map((e) => (e ? fx(e.distanceM, 1) : '–')).join(' ')}
          </span>
          <span className="mp-pts">{fx(r.total, 1)}</span>
        </p>
      ))}
      <p className="dim">{t('Server re-simulates every jump and recomputes every score')}</p>
    </div>
  );
}
const MP_ERROR_TEXT: Record<string, string> = {
  'bad-message': msg('Protocol error — server rejected the frame'),
  'unknown-room': msg('No room with that code on this server'),
  'room-full': msg('Room is full'),
  'already-in-room': msg('Already in a room — leave first'),
  offline: msg('Multiplayer server offline (start with pnpm dev:server)'),
  connecting: msg('Connecting…'),
  reconnecting: msg('Connection lost — retrying, your seat and board are kept'),
  'bad-config': msg('Server refused: jump did not come from standard settings'),
  'resim-mismatch': msg('Server refused: the replay did not re-simulate faithfully'),
  'bad-replay': msg('Server refused: the replay could not be read'),
  'bad-session': msg('That seat no longer exists on the server'),
  'seat-taken': msg('Seat taken over by a newer connection of yours'),
};

/** The restart diagnosis is client-local, so its wording carries the room
 *  code at hand: the one we tried to join, or the one we sit (sat) in. */
function mpErrorText(err: string, roomCode: string | null, serverNote?: string | null): string {
  if (err === 'room-gone-restart')
    return roomCode
      ? t(
          'Server restarted — rooms live only while the server runs, so room {code} is gone. Hill records survived; join a fresh code.',
          { code: roomCode },
        )
      : t(
          'Server restarted — rooms live only while the server runs, so your room is gone. Hill records survived; join a fresh code.',
        );
  if (err === 'resim-mismatch' || err === 'bad-replay' || err === 'bad-config') {
    // The server names its own reason on the wire; the pilot deserves it,
    // plus the one action that recovers: the room kept the turn.
    const note = serverNote ? ` — ${serverNote}` : '';
    const advice =
      err === 'bad-config'
        ? t('Standard settings only — reset sandbox tweaks, then jump again.')
        : t('Jump again — your turn stands.');
    return `${t(MP_ERROR_TEXT[err]!)}${note} ${advice}`;
  }
  return t(MP_ERROR_TEXT[err] ?? err);
}

/** M29 multiplayer lobby: the form is local to the panel, presence lives in s.mp. */
export function MultiplayerPanel({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const [mpName, setMpName] = useState(() => {
    try {
      return localStorage.getItem('esj-mp-name') || s.active.name || 'Pilot';
    } catch {
      return 'Pilot';
    }
  });
  const [mpCode, setMpCode] = useState(
    () => new URLSearchParams(window.location.search).get('room') ?? '',
  );
  const [mpRounds, setMpRounds] = useState(3);
  const [mpTraits, setMpTraits] = useState(false);
  // Local join hint: an empty code field must answer instantly, without a
  // server round trip that a player cannot tell apart from a stale code.
  const [mpJoinNote, setMpJoinNote] = useState<string | null>(null);
  const mpGo = (fn: (name: string) => void): void => {
    const name = mpName.trim() || 'Pilot';
    try {
      localStorage.setItem('esj-mp-name', name);
    } catch {
      /* private mode */
    }
    fn(name);
  };
  /** The join path, shared by the button and Enter in either field — in a
   *  text field Enter completes the form, it does not fire game keys. */
  const mpTryJoin = (): void => {
    if (!mpCode.trim()) {
      setMpJoinNote(msg('Type the 5-character room code shown on the host screen'));
      return;
    }
    setMpJoinNote(null);
    mpGo((name) => engine.mp.joinRoom(mpCode.trim().toUpperCase(), name));
  };

  return (
    <div className="training mp" data-testid="hud-mp">
      <h3>{t('Multiplayer')}</h3>
      {s.mp.code === null ? (
        <>
          <label>
            {t('Name')}
            <input
              type="text"
              data-testid="hud-mp-name"
              value={mpName}
              maxLength={24}
              onChange={(e) => setMpName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && mpTryJoin()}
            />
          </label>
          <div className="mp-actions">
            <button
              type="button"
              data-testid="hud-mp-create"
              onClick={() => mpGo((name) => engine.mp.createRoom(name, mpRounds, mpTraits))}
            >
              {t('Create room')}
            </button>
            <button type="button" data-testid="hud-mp-join" onClick={mpTryJoin}>
              {t('Join')}
            </button>
          </div>
          <label>
            {t('Room code')}
            <input
              type="text"
              data-testid="hud-mp-code"
              value={mpCode}
              maxLength={5}
              placeholder="ABCDE"
              onChange={(e) => {
                setMpCode(e.target.value.toUpperCase());
                setMpJoinNote(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && mpTryJoin()}
            />
          </label>
          <label>
            {t('Rounds')}
            <input
              type="number"
              data-testid="hud-mp-rounds"
              min={1}
              max={5}
              value={mpRounds}
              onChange={(e) => setMpRounds(Math.max(1, Math.min(5, Number(e.target.value) || 3)))}
            />
          </label>
          <label className="mp-traits">
            <input
              type="checkbox"
              data-testid="hud-mp-traits"
              checked={mpTraits}
              onChange={(e) => setMpTraits(e.target.checked)}
            />
            {t('Jumpers keep their abilities')}
          </label>
          {mpJoinNote && (
            <p className="drill-fail" data-testid="hud-mp-join-note">
              {t(mpJoinNote)}
            </p>
          )}
          {s.mp.error && (
            <p
              className={
                s.mp.error === 'connecting' || s.mp.error === 'room-gone-restart'
                  ? 'dim'
                  : 'drill-fail'
              }
              data-testid="hud-mp-error"
            >
              {mpErrorText(s.mp.error, mpCode.trim().toUpperCase() || null)}
            </p>
          )}
          <p className="dim">
            {t(
              'Share the code with one other device — it joins here and the match starts when both press Ready',
            )}
          </p>
        </>
      ) : (
        <>
          <p>
            {t('Room')} <code data-testid="hud-mp-room">{s.mp.code}</code>
          </p>
          {s.mp.error && (
            <p className="dim" data-testid="hud-mp-conn">
              {mpErrorText(s.mp.error, s.mp.code, s.mp.errorNote)}
            </p>
          )}
          <p
            className="dim mp-invite"
            data-testid="hud-mp-invite"
          >{`${window.location.origin}/?room=${s.mp.code}`}</p>
          <p className="dim">
            {t('…or open')} <b>{window.location.host}</b> {t('on the other device and type code')}{' '}
            <code>{s.mp.code}</code>
          </p>
          {s.mp.traits && (
            <p className="dim" data-testid="hud-mp-traits-on">
              {t('Jumpers keep their abilities')}
            </p>
          )}
          <p data-testid="hud-mp-count">
            {t('{a} jumping · {b} watching', {
              a: s.mp.players.length,
              b: s.mp.spectators.length,
            })}
          </p>
          <div data-testid="hud-mp-roster">
            {s.mp.players.map((p) => (
              <p
                key={p.id}
                className={p.connected === false ? 'dim' : p.id === s.mp.youId ? 'me-you' : ''}
              >
                {p.name}
                {p.connected === false
                  ? ` ${t('(connection lost — board kept)')}`
                  : p.id === s.mp.youId
                    ? ` ${t('(you)')}`
                    : ''}
              </p>
            ))}
            {s.mp.spectators.map((p) => (
              <p key={p.id} className="dim">
                {p.name} {t('(watching)')}
              </p>
            ))}
          </div>
          <MpMatch s={s} engine={engine} />
          <div className="mp-actions">
            <button type="button" data-testid="hud-mp-leave" onClick={() => engine.mp.leave()}>
              {t('Leave')}
            </button>
          </div>
        </>
      )}
      {/* M34 persistent history, read from the server store — visible in
                the lobby and in a room alike. Fetched when the panel opens,
                when the hill changes, and when a match reaches FINAL. */}
      {s.mp.records && (
        <div className="mp-records" data-testid="hud-mp-records">
          <h4>{`${t('Hill records')} — ${s.mp.records.hill === s.hillId ? s.hillName : s.mp.records.hill}`}</h4>
          {s.mp.records.top.length === 0 ? (
            <p className="dim">{t('No verified jumps here yet — finish a match.')}</p>
          ) : (
            s.mp.records.top
              .slice(0, 5)
              .map((c, i) => (
                <p key={`${c.pilot}-${c.finishedAt}-${i}`}>
                  {`${i + 1}. ${c.pilot} — ${fx(c.distanceM, 1)} m · ${t('{pts} pt', { pts: fx(c.points, 1) })} · ${outcomeWord(c.outcome)}`}
                </p>
              ))
          )}
          {s.mp.records.recent.length > 0 && (
            <p
              className="dim"
              data-testid="hud-mp-recent"
            >{`${t('Finished matches:')} ${s.mp.records.recent
              .slice(0, 3)
              .map((m) => `${m.code} · ${m.standings[0]?.name ?? '?'}`)
              .join(' · ')}`}</p>
          )}
        </div>
      )}
    </div>
  );
}
