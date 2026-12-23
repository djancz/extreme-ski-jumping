import { useEffect, useRef } from 'react';
import type { GameEngine } from '../game/engine.ts';
import { t } from '../i18n.ts';

/**
 * Balance gauge (Phase 8): rides beside the jumper so the eyes stay on the
 * flight. The dot is the body — up means leaning back, down leaning forward,
 * the ends mean tipping over. The arrow says which way to lean, the chip below
 * announces the next gust. Written straight to the DOM every rendered frame
 * (see LiveCue.tsx for why).
 */
const HALF_PX = 62;

export function BalanceGauge({
  engine,
  upKey,
  downKey,
}: {
  engine: GameEngine;
  upKey: string;
  downKey: string;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const dot = useRef<HTMLDivElement | null>(null);
  const gust = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let shown = false;
    return engine.subscribeLive((f) => {
      const r = root.current;
      if (!r || !dot.current || !gust.current) return;
      const b = f.balance;
      if (!b) {
        if (shown) r.style.display = 'none';
        shown = false;
        return;
      }
      if (!shown) r.style.display = 'block';
      shown = true;
      // Behind the jumper, but never off the screen or under the top panels.
      const x = Math.min(0.95, Math.max(0.16, b.x));
      const y = Math.min(0.74, Math.max(0.24, b.y));
      r.style.transform = `translate(${(x * window.innerWidth - 104).toFixed(1)}px, ${(y * window.innerHeight).toFixed(1)}px)`;
      dot.current.style.transform = `translateY(${(-b.pos * HALF_PX).toFixed(1)}px)`;
      r.dataset['zone'] = b.zone;
      r.dataset['lean'] = b.correct ?? '';
      gust.current.style.opacity = b.gust ? (0.45 + 0.55 * b.gust.strength).toFixed(2) : '0';
      if (b.gust) r.dataset['gust'] = b.gust.push;
    });
  }, [engine]);
  return (
    <div ref={root} className="balance" data-testid="hud-balance" style={{ display: 'none' }}>
      <div className="bl-track" aria-hidden="true">
        <div className="bl-safe" />
        <div ref={dot} className="bl-dot" />
      </div>
      <div className="bl-key bl-key-back" aria-hidden="true">
        <kbd>{upKey}</kbd>
      </div>
      <div className="bl-key bl-key-forward" aria-hidden="true">
        <kbd>{downKey}</kbd>
      </div>
      <div ref={gust} className="bl-gust" data-testid="hud-gust">
        {t('gust')}
      </div>
    </div>
  );
}
