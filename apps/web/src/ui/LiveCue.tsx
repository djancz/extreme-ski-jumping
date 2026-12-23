import { useEffect, useRef } from 'react';
import type { GameEngine, LiveFrame } from '../game/engine.ts';
import { t } from '../i18n.ts';

/**
 * Per-frame HUD channel (Phase 7, critical review P6/P9). The React snapshot
 * refreshes at ~8 Hz — fine for scores, far too slow for timing: the old
 * "RELEASE NOW" pill could appear up to 120 ms late inside a ±50 ms window.
 * These components subscribe to the engine's live frame and write the DOM
 * directly (no re-render), so the takeoff bar and the action cue move with
 * every rendered frame.
 */

/** The action cue pill: text and urgency follow the live phase per frame. */
export function LiveCue({
  engine,
  textFor,
}: {
  engine: GameEngine;
  /** Text for a cue; called only when the cue key changes. */
  textFor: (f: LiveFrame) => string;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const textForRef = useRef(textFor);
  textForRef.current = textFor;
  useEffect(() => {
    let lastKey = '';
    return engine.subscribeLive((f) => {
      const node = el.current;
      if (!node) return;
      const text = textForRef.current(f);
      const key = `${f.cue}|${text}`;
      if (key === lastKey) return;
      lastKey = key;
      node.textContent = text;
      node.className = `cue cue-${f.cue}${
        f.cue === 'telemark' ? ' cue-alert' : f.cue === 'release' ? ' cue-release' : ''
      }`;
      node.style.visibility = text ? 'visible' : 'hidden';
    });
  }, [engine]);
  return <div ref={el} className="cue" data-testid="hud-cue" aria-live="polite" />;
}

/**
 * Takeoff timing bar: a marker slides toward the ideal release point; the
 * green zone is where the sim grades ≥ 60 % push quality. Shows only in the
 * last ~1.4 s before the gate.
 */
export function TimingBar({ engine, keyLabel }: { engine: GameEngine; keyLabel: string }) {
  const root = useRef<HTMLDivElement | null>(null);
  const marker = useRef<HTMLDivElement | null>(null);
  const zone = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let shown = false;
    return engine.subscribeLive((f) => {
      const r = root.current;
      if (!r || !marker.current || !zone.current) return;
      const bar = f.timingBar;
      if (!bar) {
        if (shown) {
          r.style.display = 'none';
          shown = false;
        }
        return;
      }
      if (!shown) {
        r.style.display = 'block';
        shown = true;
      }
      // Track spans 0 → 1.25 of progress; the ideal point sits at 80 %.
      const pct = (p: number): string => `${(Math.min(1.25, Math.max(0, p)) / 1.25) * 100}%`;
      marker.current.style.left = pct(bar.progress);
      const halfP = bar.zoneHalfS / bar.leadS;
      zone.current.style.left = pct(1 - halfP);
      zone.current.style.width = `${((2 * halfP) / 1.25) * 100}%`;
      r.dataset['state'] = bar.pressed ? 'done' : 'live';
    });
  }, [engine]);
  return (
    <div ref={root} className="timing-bar" data-testid="hud-timing-bar" style={{ display: 'none' }}>
      <div className="tb-track">
        <div ref={zone} className="tb-zone" />
        <div className="tb-ideal" />
        <div ref={marker} className="tb-marker" />
      </div>
      <div className="tb-label">
        <kbd>{keyLabel}</kbd> {t('at the gate')}
      </div>
    </div>
  );
}
