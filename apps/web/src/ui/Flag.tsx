import { FLAG_H, FLAG_W, FLAGS, isNation, type FlagShape } from '../scene/flags.ts';

/** A national flag from the same shapes the crowd waves; nothing for unknown codes. */
export function Flag({ nation }: { nation: string }) {
  if (!isNation(nation)) return null;
  return (
    <svg
      className="flag"
      viewBox={`0 0 ${FLAG_W} ${FLAG_H}`}
      role="img"
      aria-label={nation}
      preserveAspectRatio="none"
    >
      {(FLAGS[nation] as readonly FlagShape[]).map((s, i) =>
        s.k === 'rect' ? (
          <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.c} />
        ) : s.k === 'disc' ? (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.c} />
        ) : (
          <polygon key={i} points={s.p.map((q) => q.join(',')).join(' ')} fill={s.c} />
        ),
      )}
    </svg>
  );
}
