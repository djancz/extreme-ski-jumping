import { useRef } from 'react';
import { BALANCE_LEVELS, BALANCE_PASS_SHARE, PASSES_TO_ADVANCE } from '../game/balance-drill.ts';
import type { GameEngine, HudSnapshot } from '../game/engine.ts';
import type { SandboxKey } from '../game/sandbox.ts';
import { SANDBOX_LIMITS, SANDBOX_PRESETS } from '../game/sandbox.ts';
import { SANDBOX_LABELS } from './text.ts';
import { fx, t } from '../i18n.ts';

/** Balance drill: the wind level, the running share, and what to change. */
function BalanceCoach({
  b,
  streak,
}: {
  b: NonNullable<NonNullable<HudSnapshot['training']>['balance']>;
  streak: number;
}) {
  const top = b.level === BALANCE_LEVELS.length - 1;
  return (
    <>
      {b.levelUp && (
        <p className="drill-pass" data-testid="hud-balance-levelup">
          {t('▲ Next level: {i} · {label}', {
            i: b.level + 1,
            label: t(BALANCE_LEVELS[b.level]!.label),
          })}
        </p>
      )}
      {b.tip && <p data-testid="hud-balance-tip">{b.tip}</p>}
      {b.livePct !== null && (
        <p className="drill-live" data-testid="hud-balance-live">
          {t('{pct} % in balance', { pct: b.livePct })}
        </p>
      )}
      {!b.levelUp && (
        <p className="dim" data-testid="hud-balance-goal">
          {t('Wind {i}/{all} · goal {pct} %', {
            i: b.level + 1,
            all: BALANCE_LEVELS.length,
            pct: BALANCE_PASS_SHARE * 100,
          })}
          {!top &&
            ` · ${t('{n} more in a row for the next level', { n: PASSES_TO_ADVANCE - streak })}`}
        </p>
      )}
    </>
  );
}
export function TrainingPanel({ s }: { s: HudSnapshot }) {
  if (!s.training) return null;
  return (
    <div className="training" data-testid="hud-training">
      <h3>
        {t('Training')} — {t(s.training.label)}
      </h3>
      <p className="drill-instr">{t(s.training.instruction)}</p>
      {s.training.targetM !== null && (
        <p className="dim">
          {t('Target {m} m · band ±{b} m', {
            m: s.training.targetM.toFixed(0),
            b: s.training.passBandM ?? 0,
          })}
        </p>
      )}
      {s.phase === 'flight' && s.predDistanceM !== null && s.training.targetM !== null && (
        <p data-testid="hud-drill-live">
          ≈ {fx(s.predDistanceM, 1)} m ·{' '}
          {Math.abs(s.predDistanceM - s.training.targetM) <= (s.training.passBandM ?? 0)
            ? t('on target')
            : `${(s.predDistanceM - s.training.targetM > 0 ? '+' : '−') + fx(Math.abs(s.predDistanceM - s.training.targetM), 1)} m`}
        </p>
      )}
      {s.training.verdict && (
        <p
          className={s.training.verdict.pass ? 'drill-pass' : 'drill-fail'}
          data-testid="hud-drill-verdict"
        >
          {s.training.verdict.pass ? t('✓ PASS') : t('✗ MISS')} · {s.training.verdict.metricText}
          {s.training.streak > 1 ? ` · ${t('streak {i}', { i: s.training.streak })}` : ''}
        </p>
      )}
      {s.training.balance && <BalanceCoach b={s.training.balance} streak={s.training.streak} />}
    </div>
  );
}

export function ChallengePanel({ s }: { s: HudSnapshot }) {
  const ch = s.challenge;
  if (!ch) return null;
  return (
    <div className="training" data-testid="hud-challenge">
      <h3>
        {t('Extreme challenge')} — {s.hillName}
      </h3>
      <p className="drill-instr">{ch.label}</p>
      {ch.verdict && (
        <p
          className={ch.verdict.pass ? 'drill-pass' : 'drill-fail'}
          data-testid="hud-challenge-verdict"
        >
          {ch.verdict.label}
        </p>
      )}
      <p className="dim">{t('Extreme jumps stay out of the record book')}</p>
    </div>
  );
}

export function GhostPanel({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const ghostFileRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="training" data-testid="hud-ghost">
      <h3>{t('Ghost opponent')}</h3>
      {s.ghost ? (
        <p data-testid="hud-ghost-active">
          {t('Racing {name}', { name: s.ghost.player })}
          {s.ghost.distanceM !== null ? ` — ${fx(s.ghost.distanceM, 1)} m` : ''}
        </p>
      ) : (
        <p className="dim">{t('Ghost off — fly a recorded jump alongside your own')}</p>
      )}
      {s.ghost?.deltaM != null && (
        <p
          className={s.ghost.deltaM >= 0 ? 'drill-pass' : 'drill-fail'}
          data-testid="hud-ghost-delta"
        >
          {s.ghost.deltaM >= 0 ? '+' : '−'}
          {t('{m} m vs ghost', { m: fx(Math.abs(s.ghost.deltaM), 1) })}
        </p>
      )}
      <div className="sandbox-presets">
        <button type="button" data-testid="hud-ghost-last" onClick={() => engine.ghostFromLast()}>
          {s.ghostLast?.sameHill && s.ghostLast.distanceM !== null
            ? t('Race last jump ({m} m)', { m: fx(s.ghostLast.distanceM, 1) })
            : t('Ghost: last jump')}
        </button>
        <button
          type="button"
          data-testid="hud-ghost-open"
          onClick={() => ghostFileRef.current?.click()}
        >
          ⤒ .esjreplay…
        </button>
        {s.ghost && (
          <button type="button" data-testid="hud-ghost-off" onClick={() => engine.clearGhost()}>
            {t('Ghost off')}
          </button>
        )}
        <input
          ref={ghostFileRef}
          type="file"
          accept=".esjreplay,application/json"
          className="hidden-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((t) => engine.ghostLoadJson(t));
            e.target.value = '';
          }}
        />
      </div>
      {s.ghostError && (
        <p className="theater-error" data-testid="hud-ghost-error">
          {s.ghostError}
        </p>
      )}
      <p className="dim">{t('Visual pacing only — physics and records untouched')}</p>
    </div>
  );
}

export function SandboxPanel({ s, engine }: { s: HudSnapshot; engine: GameEngine }) {
  const sb = s.sandbox;
  if (!sb) return null;
  return (
    <div className="training sandbox" data-testid="hud-sandbox">
      <h3>{t('Sandbox physics')}</h3>
      <p className="dim">{t('Applies on the next jump · records quarantined')}</p>
      {(Object.keys(SANDBOX_LIMITS) as SandboxKey[]).map((k) => (
        <label key={k} className="sandbox-row">
          {t(SANDBOX_LABELS[k])}
          <input
            type="range"
            data-testid={`hud-sandbox-${k}`}
            min={SANDBOX_LIMITS[k][0]}
            max={SANDBOX_LIMITS[k][1]}
            step={k === 'massKg' ? 1 : k === 'headwindMs' ? 0.5 : 0.01}
            value={sb[k]}
            onChange={(e) => engine.setSandbox({ [k]: Number(e.target.value) })}
          />
          <span>{sb[k]}</span>
        </label>
      ))}
      <div className="sandbox-presets">
        {SANDBOX_PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => engine.setSandbox(p.patch)}>
            {t(p.label)}
          </button>
        ))}
      </div>
      <div className="sandbox-proc" data-testid="hud-sandbox-proc">
        <p className="dim">
          {t(
            "Procedural hills: seed-generated fiction (provenance 'seed'), realistic physics, K-point band approximate",
          )}
        </p>
        <label className="sandbox-row">
          {t('seed')}
          <input
            type="number"
            data-testid="hud-sandbox-seed"
            min={0}
            max={4294967295}
            step={1}
            value={s.procSeed}
            onChange={(e) => engine.setProcSeed(Number(e.target.value))}
          />
        </label>
        <div className="sandbox-presets">
          <button
            type="button"
            data-testid="hud-sandbox-fly"
            onClick={() => engine.flyProcedural()}
          >
            {t('Fly seed {seed}', { seed: s.procSeed })}
          </button>
          <button
            type="button"
            data-testid="hud-sandbox-roll"
            onClick={() => engine.rollProcSeed()}
          >
            {t('Roll dice')}
          </button>
        </div>
        {s.proceduralSeed !== null && (
          <p data-testid="hud-sandbox-proc-active">
            {t('Flying {hill} — seed {seed}, HS {hs} / K {k}', {
              hill: s.hillName,
              seed: s.proceduralSeed,
              hs: s.hsM,
              k: s.kM,
            })}
          </p>
        )}
      </div>
    </div>
  );
}
