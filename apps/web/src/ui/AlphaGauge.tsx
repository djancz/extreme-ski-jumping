import type { HudSnapshot } from '../game/engine.ts';
import { t } from '../i18n.ts';

/** The style corridor in the air, on its own right-centre anchor. */
export function AlphaGauge({ s }: { s: HudSnapshot }) {
  return (
    <div className="alpha-dock">
      {(s.overlayOn ||
        (!s.balanceOn &&
          (s.flightControl === 'keyboard' || s.flightControl === 'hold' || !s.ribbonVisible))) &&
        s.phase === 'flight' &&
        (() => {
          // Style corridor gauge (M16): α needle, the rising efficiency
          // band, the stall edge, and a wobble column — the flight meter
          // that turns the corridor into something you can actually fly.
          const lo = 10;
          const span = 40;
          const at = (deg: number) =>
            `${(Math.min(1, Math.max(0, (deg - lo) / span)) * 100).toFixed(1)}%`;
          const frac = (deg: number) => `${((deg / span) * 100).toFixed(1)}%`;
          const inBand = Math.abs(s.alphaDeg - s.bandDeg) <= s.bandHalfDeg;
          const danger = s.alphaDeg > s.stallDeg - 3 || s.alphaDeg < s.bandDeg - s.bandHalfDeg - 4;
          const state = danger ? 'bad' : inBand ? 'ok' : 'warn';
          return (
            <div className="alpha-gauge" data-testid="hud-alpha" aria-label={t('style corridor')}>
              <div className="ag-track">
                <div
                  className="ag-band"
                  style={{
                    bottom: at(s.bandDeg - s.bandHalfDeg),
                    height: frac(2 * s.bandHalfDeg),
                  }}
                />
                <div className="ag-stall" style={{ bottom: at(s.stallDeg) }} />
                {s.attitudeTargetDeg !== null && (
                  <div
                    className="ag-target"
                    data-testid="hud-alpha-target"
                    style={{ bottom: at(s.attitudeTargetDeg) }}
                  />
                )}
                <div
                  className={`ag-needle ag-${state}`}
                  data-testid="hud-alpha-needle"
                  style={{ bottom: at(s.alphaDeg) }}
                />
              </div>
              <div className="ag-wobble" style={{ height: `${(s.wobble * 100).toFixed(0)}%` }} />
              <span className="ag-read">α {s.alphaDeg.toFixed(0)}°</span>
            </div>
          );
        })()}
    </div>
  );
}
