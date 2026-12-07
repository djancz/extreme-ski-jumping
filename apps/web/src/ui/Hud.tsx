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

      {s.landing && (
        <div className={`distance ${landingFresh ? 'show' : 'final'}`} data-testid="hud-distance">
          <span className="big">{s.landing.distanceM.toFixed(1)}</span>
          <span className="unit">m</span>
          <div className="outcome" data-testid="hud-outcome">
            {OUTCOME_TEXT[s.landing.outcome] ?? s.landing.outcome}
          </div>
          {s.phase === 'stopped' && <div className="retry">Press R to jump again</div>}
        </div>
      )}

      <div className="panel panel-br dim">
        SPACE crouch/takeoff · ↑↓ pitch · V style · L telemark · R restart · C camera · O debug
      </div>
    </>
  );
}

export default Hud;
