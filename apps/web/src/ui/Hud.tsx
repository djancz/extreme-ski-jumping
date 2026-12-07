import { useSyncExternalStore } from 'react';
import type { ProfileId } from '@esj/sim';
import type { GameEngine, HudCue, HudSnapshot } from '../game/engine.ts';
import type { QualityTier } from '../scene/scene.ts';

const CUE_TEXT: Record<HudCue, string> = {
  'roll-in': 'Hold SPACE to crouch and charge the takeoff',
  crouch: 'Charge building — release SPACE just before the edge',
  release: 'RELEASE NOW',
  flight: 'Steady the skis: ↑ ↓ · V opens the style',
  telemark: 'TELEMARK — press L',
  outrun: 'Outrun — ride it out',
  crash: 'Crashed — R to jump again',
  finished: 'R to jump again',
};

const OUTCOME_TEXT: Record<string, string> = {
  telemark: 'TELEMARK',
  landed: 'LANDED',
  'jump-out': 'JUMP-OUT',
  fall: 'FALL',
  crash: 'CRASH',
};

function windText(s: HudSnapshot): string {
  const v = s.windAlongMs;
  const dir = v >= 0 ? 'head' : 'tail';
  return `${dir} ${Math.abs(v).toFixed(1)} m/s`;
}

/** Broadcast read of the landing position — what the distance means. */
function outcomeNote(distM: number, kM: number, hsM: number): string {
  const dK = distM - kM;
  if (distM >= hsM) return `${(distM - hsM).toFixed(1)} m past HS`;
  if (dK >= 0) return `over K by ${dK.toFixed(1)} m`;
  return `${Math.abs(dK).toFixed(1)} m short of K`;
}

/** Signed meters with a causal label (attribution card rows). */
function meterText(m: number): string {
  if (Math.abs(m) < 0.05) return '±0 m';
  const sign = m > 0 ? '+' : '−';
  return `${sign}${Math.abs(m).toFixed(1)} m`;
}

/** Which displayed judge marks are the dropped high/low (ICR 433 display). */
function judgeDropped(marks: number[], i: number): boolean {
  const min = Math.min(...marks);
  const max = Math.max(...marks);
  const lowIdx = marks.indexOf(min);
  const highIdx = marks.lastIndexOf(max);
  return i === lowIdx || i === highIdx;
}

interface StandingRow {
  pos: string;
  name: string;
  country: string;
  distanceM: number;
  points: string;
  isPlayer: boolean;
}

/** Bots ranked by points; the player sits among them once scored, pinned last with "…" while jumping. */
function rankedRows(s: HudSnapshot): StandingRow[] {
  const scored = s.score !== null && s.landing !== null;
  const done: StandingRow[] = s.meet
    .map((b) => ({
      name: b.name,
      country: b.country,
      distanceM: b.distanceM,
      pts: b.points,
    }))
    .sort((a, b) => b.pts - a.pts)
    .map((b, i) => ({
      pos: `${i + 1}`,
      name: b.name,
      country: b.country,
      distanceM: b.distanceM,
      points: b.pts.toFixed(1),
      isPlayer: false,
    }));
  if (scored && s.score && s.landing) {
    const me: StandingRow = {
      pos: s.rank !== null ? `${s.rank}` : '·',
      name: 'YOU',
      country: '',
      distanceM: s.landing.distanceM,
      points: s.score.totalPoints.toFixed(1),
      isPlayer: true,
    };
    const firstWorse = done.findIndex((r) => parseFloat(r.points) < s.score!.totalPoints);
    if (firstWorse === -1) done.push(me);
    else done.splice(firstWorse, 0, me);
    return done.map((r, i) => ({ ...r, pos: `${i + 1}` }));
  }
  return [
    ...done,
    { pos: '·', name: 'YOU', country: '', distanceM: 0, points: '…', isPlayer: true },
  ];
}

function Hud({ engine }: { engine: GameEngine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const fresh = (tS: number): boolean => s.timeS - tS < 4;
  const hills = engine.listHills();
  const landingFresh = s.landing !== null && fresh(s.landing.timeS);

  return (
    <>
      <div className="panel panel-tl" data-testid="hud-info">
        <h2>{s.hillName}</h2>
        <p>
          HS {s.hsM} · K {s.kM} · {s.phase}
        </p>
        <label>
          Hill
          <select
            data-testid="hud-hill-select"
            value={s.hillId}
            onChange={(e) => engine.setHill(e.target.value)}
          >
            {hills.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} (HS{h.hsM})
              </option>
            ))}
          </select>
        </label>
        <label>
          Physics
          <select
            data-testid="hud-profile-select"
            value={s.profileId}
            onChange={(e) => engine.setProfile(e.target.value as ProfileId)}
          >
            <option value="realistic">realistic</option>
            <option value="arcade">arcade</option>
            <option value="extreme">extreme</option>
          </select>
        </label>
        <label>
          Graphics
          <select
            data-testid="hud-quality-select"
            value={s.quality}
            onChange={(e) => engine.setQuality(e.target.value as QualityTier)}
          >
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </select>
        </label>
        <label>
          Mode
          <select
            data-testid="hud-mode-select"
            value={s.meetMode ? 'meet' : 'quick'}
            onChange={(e) => engine.setMode(e.target.value as 'quick' | 'meet')}
          >
            <option value="quick">Quick Jump</option>
            <option value="meet">5-Bot Meet</option>
          </select>
        </label>
        {s.pb && (
          <p className="pb" data-testid="hud-pb">
            ★ PB {s.pb.points.toFixed(1)} pts · {s.pb.distanceM.toFixed(1)} m
          </p>
        )}
        {s.labels.map((l) => (
          <p className="label-deviation" key={l}>
            ⚠ {l}
          </p>
        ))}
      </div>

      <div className="panel panel-tr">
        <p data-testid="hud-wind">Wind: {windText(s)}</p>
        <p>
          α {s.alphaDeg.toFixed(0)}° · wobble {(s.wobble * 100).toFixed(0)}%
        </p>
        <p className="dim">
          cam {s.cameraMode} · fps <span data-testid="hud-fps">{s.fps.toFixed(0)}</span>
          {s.overlayOn ? ' · overlay on (O)' : ''}
        </p>
      </div>

      <div className="panel panel-bl" data-testid="hud-speed">
        <span className="big">{s.speedKmh.toFixed(0)}</span>
        <span className="unit">km/h</span>
      </div>

      <div
        className={`cue ${
          s.cue === 'telemark' ? 'cue-alert' : s.cue === 'release' ? 'cue-release' : ''
        }`}
        data-testid="hud-cue"
      >
        {CUE_TEXT[s.cue]}
      </div>

      {s.takeoff && fresh(s.takeoff.timeS) && (
        <div className="toast">Takeoff {s.takeoff.qualityPct}%</div>
      )}

      {s.phase === 'flight' && s.predDistanceM !== null && (
        <div className="projection" data-testid="hud-projection">
          <span className="big">≈ {s.predDistanceM.toFixed(0)}</span>
          <span className="unit">m</span>
          <span
            className={`delta ${s.predDistanceM >= s.kM ? 'plus' : 'minus'}`}
            data-testid="hud-kdelta"
          >
            {s.predDistanceM >= s.kM ? '+' : '−'}
            {Math.abs(s.predDistanceM - s.kM).toFixed(0)} vs K
          </span>
        </div>
      )}

      {s.telemarkLocked && (
        <div className="toast toast-lock" data-testid="hud-telelock">
          ✓ TELEMARK LOCKED
        </div>
      )}

      {s.landing && (
        <div
          className={`distance outcome-${s.landing.outcome} ${landingFresh ? 'show' : 'final'}`}
          data-testid="hud-distance"
        >
          <span className="big">{s.landing.distanceM.toFixed(1)}</span>
          <span className="unit">m</span>
          <div className="outcome" data-testid="hud-outcome">
            {OUTCOME_TEXT[s.landing.outcome] ?? s.landing.outcome}
          </div>
          <div className="outcome-note">{outcomeNote(s.landing.distanceM, s.kM, s.hsM)}</div>
          {s.rank !== null && (
            <div className="rank" data-testid="hud-rank">
              P{s.rank}/{s.meet.length + 1}
            </div>
          )}
          {s.score && (
            <div className="score" data-testid="hud-points">
              {s.newRecord && (
                <div className="record" data-testid="hud-record">
                  ★ NEW HILL RECORD
                </div>
              )}
              <span className="points">{s.score.totalPoints.toFixed(1)} pts</span>
              <div className="score-parts">
                DIST {s.score.distancePoints.toFixed(1)} · STYLE {s.score.stylePoints.toFixed(1)} ·
                WIND {s.score.windPoints >= 0 ? '+' : '−'}
                {Math.abs(s.score.windPoints).toFixed(1)}
              </div>
              <div className="score-judges" data-testid="hud-judges">
                {s.score.judgeScores.map((m, i) => (
                  <span key={i} className={judgeDropped(s.score!.judgeScores, i) ? 'dropped' : ''}>
                    {m.toFixed(1)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {s.phase === 'stopped' && <div className="retry">Press R to jump again</div>}
        </div>
      )}

      {s.meetMode && s.meet.length > 0 && (
        <div className="meet" data-testid="hud-meet">
          <h3>Round standing</h3>
          {rankedRows(s).map((r) => (
            <p key={r.name} className={r.isPlayer ? 'me-you' : ''}>
              <span className="me-pos">{r.pos}</span>
              <span className="me-name">
                {r.name}
                {r.country ? ` ${r.country}` : ''}
              </span>
              <span className="me-dist">
                {r.points === '…' ? '' : `${r.distanceM.toFixed(1)} m`}
              </span>
              <span className="me-pts">{r.points}</span>
            </p>
          ))}
        </div>
      )}

      {s.phase === 'stopped' && s.attribution && (
        <div className="attrib" data-testid="hud-attrib">
          <h3>Where did the meters go?</h3>
          <p className="attrib-ref">
            Same-wind perfect pilot: <b>{s.attribution.refDistanceM.toFixed(1)} m</b>
          </p>
          <ul>
            <li>
              <span>Takeoff timing</span>
              <b className={-s.attribution.timingM < -0.05 ? 'minus' : 'plus'}>
                {meterText(-s.attribution.timingM)}
              </b>
            </li>
            <li>
              <span>Flight &amp; landing</span>
              <b className={-s.attribution.controlM < -0.05 ? 'minus' : 'plus'}>
                {meterText(-s.attribution.controlM)}
              </b>
            </li>
            <li>
              <span>Wind today</span>
              <b className={s.attribution.windM < -0.05 ? 'minus' : 'plus'}>
                {meterText(s.attribution.windM)}
              </b>
            </li>
          </ul>
          <p className="dim">
            {s.takeoff ? `Takeoff ${s.takeoff.qualityPct}%` : ''}
            {s.landing && s.landing.outcome === 'telemark' ? ' · telemark stuck' : ''}
          </p>
        </div>
      )}

      <div className="panel panel-br dim">
        SPACE crouch/takeoff · ↑↓ pitch · V style · L telemark · R restart · C camera · O debug
      </div>
    </>
  );
}

export default Hud;
