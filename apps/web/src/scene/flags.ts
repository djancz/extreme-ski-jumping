/**
 * National flags as data, drawn from plain shapes: one description serves the
 * canvas atlas of the flags in the crowd and the SVG badges of the HUD. Coats of
 * arms are left out or reduced to a plain shield; at these sizes the colours and
 * the layout are what tells the flags apart. Coordinates run 0..3 × 0..2.
 */
export type FlagShape =
  | { k: 'rect'; x: number; y: number; w: number; h: number; c: string }
  | { k: 'disc'; x: number; y: number; r: number; c: string }
  | { k: 'poly'; p: readonly (readonly [number, number])[]; c: string };

export const FLAG_W = 3;
export const FLAG_H = 2;

const rect = (x: number, y: number, w: number, h: number, c: string): FlagShape => ({
  k: 'rect',
  x,
  y,
  w,
  h,
  c,
});

/** Horizontal stripes of equal height, top to bottom. */
const rows = (...c: string[]): FlagShape[] =>
  c.map((q, i) => rect(0, (FLAG_H * i) / c.length, FLAG_W, FLAG_H / c.length, q));

/** Vertical stripes of equal width, hoist to fly. */
const cols = (...c: string[]): FlagShape[] =>
  c.map((q, i) => rect((FLAG_W * i) / c.length, 0, FLAG_W / c.length, FLAG_H, q));

/** Nordic cross: field, cross, optional inner cross. */
const nordic = (field: string, cross: string, inner?: string): FlagShape[] => {
  const out = [
    rect(0, 0, FLAG_W, FLAG_H, field),
    rect(0.82, 0, 0.5, FLAG_H, cross),
    rect(0, 0.75, FLAG_W, 0.5, cross),
  ];
  if (inner) out.push(rect(0.95, 0, 0.24, FLAG_H, inner), rect(0, 0.88, FLAG_W, 0.24, inner));
  return out;
};

const shield = (x: number, y: number, s: number, c: string): FlagShape => ({
  k: 'poly',
  p: [
    [x - s, y - s],
    [x + s, y - s],
    [x + s, y + s * 0.3],
    [x, y + s * 1.2],
    [x - s, y + s * 0.3],
  ],
  c,
});

const usa = (): FlagShape[] => [
  ...rows(...Array.from({ length: 13 }, (_, i) => (i % 2 ? '#ffffff' : '#b22234'))),
  rect(0, 0, 1.2, (FLAG_H * 7) / 13, '#3c3b6e'),
  ...Array.from({ length: 9 }, (_, i): FlagShape => {
    return {
      k: 'disc',
      x: 0.22 + (i % 3) * 0.38,
      y: 0.2 + Math.floor(i / 3) * 0.34,
      r: 0.07,
      c: '#ffffff',
    };
  }),
];

export const FLAGS = {
  AUT: rows('#c8102e', '#ffffff', '#c8102e'),
  BUL: rows('#ffffff', '#00966e', '#d62612'),
  CAN: [
    ...cols('#d80621', '#ffffff', '#ffffff', '#d80621'),
    {
      k: 'poly',
      p: [
        [1.5, 0.35],
        [1.68, 0.72],
        [2.02, 0.68],
        [1.85, 1.1],
        [1.95, 1.3],
        [1.55, 1.28],
        [1.55, 1.65],
        [1.45, 1.65],
        [1.45, 1.28],
        [1.05, 1.3],
        [1.15, 1.1],
        [0.98, 0.68],
        [1.32, 0.72],
      ],
      c: '#d80621',
    },
  ],
  CHN: [
    rect(0, 0, 3, 2, '#de2910'),
    { k: 'disc', x: 0.5, y: 0.5, r: 0.24, c: '#ffde00' },
    { k: 'disc', x: 1, y: 0.3, r: 0.08, c: '#ffde00' },
    { k: 'disc', x: 1, y: 0.75, r: 0.08, c: '#ffde00' },
  ],
  CZE: [
    ...rows('#ffffff', '#d7141a'),
    {
      k: 'poly',
      p: [
        [0, 0],
        [1.5, 1],
        [0, 2],
      ],
      c: '#11457e',
    },
  ],
  DEN: nordic('#c8102e', '#ffffff'),
  EST: rows('#0072ce', '#111111', '#ffffff'),
  FIN: nordic('#ffffff', '#003580'),
  FRA: cols('#0055a4', '#ffffff', '#ef4135'),
  GER: rows('#111111', '#dd0000', '#ffce00'),
  ISL: nordic('#02529c', '#ffffff', '#dc1e35'),
  ITA: cols('#009246', '#ffffff', '#ce2b37'),
  JPN: [rect(0, 0, 3, 2, '#ffffff'), { k: 'disc', x: 1.5, y: 1, r: 0.6, c: '#bc002d' }],
  KAZ: [rect(0, 0, 3, 2, '#00abc2'), { k: 'disc', x: 1.5, y: 0.95, r: 0.42, c: '#ffec2d' }],
  NOR: nordic('#ba0c2f', '#ffffff', '#00205b'),
  POL: rows('#ffffff', '#dc143c'),
  ROU: cols('#002b7f', '#fcd116', '#ce1126'),
  SLO: [...rows('#ffffff', '#005da4', '#ed1c24'), shield(0.75, 0.66, 0.26, '#003a70')],
  SUI: [
    rect(0, 0, 3, 2, '#d52b1e'),
    rect(1.3, 0.4, 0.4, 1.2, '#ffffff'),
    rect(0.9, 0.8, 1.2, 0.4, '#ffffff'),
  ],
  SVK: [...rows('#ffffff', '#0b4ea2', '#ee1c25'), shield(0.95, 0.95, 0.45, '#ee1c25')],
  SWE: nordic('#006aa7', '#fecc00'),
  TUR: [
    rect(0, 0, 3, 2, '#e30a17'),
    { k: 'disc', x: 1.15, y: 1, r: 0.5, c: '#ffffff' },
    { k: 'disc', x: 1.28, y: 1, r: 0.4, c: '#e30a17' },
    { k: 'disc', x: 1.85, y: 1, r: 0.16, c: '#ffffff' },
  ],
  UKR: rows('#0057b7', '#ffd700'),
  USA: usa(),
} satisfies Record<string, readonly FlagShape[]>;

export type Nation = keyof typeof FLAGS;

/** Codes in a fixed order: the atlas cell of a flag is its index here. */
export const NATIONS = Object.keys(FLAGS) as Nation[];

export function isNation(v: unknown): v is Nation {
  return typeof v === 'string' && Object.hasOwn(FLAGS, v);
}

/** Atlas layout: cells per row and column. */
export const FLAG_ATLAS = { cols: 6, rows: Math.ceil(NATIONS.length / 6) } as const;

/** Draw one flag into a cell of a 2-D canvas. */
export function drawFlag(
  ctx: CanvasRenderingContext2D,
  code: Nation,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const sx = w / FLAG_W;
  const sy = h / FLAG_H;
  for (const s of FLAGS[code] as readonly FlagShape[]) {
    ctx.fillStyle = s.c;
    ctx.beginPath();
    if (s.k === 'rect') ctx.rect(x + s.x * sx, y + s.y * sy, s.w * sx, s.h * sy);
    else if (s.k === 'disc') ctx.arc(x + s.x * sx, y + s.y * sy, s.r * sx, 0, Math.PI * 2);
    else
      s.p.forEach(([a, b], i) =>
        i ? ctx.lineTo(x + a * sx, y + b * sy) : ctx.moveTo(x + a * sx, y + b * sy),
      );
    ctx.fill();
  }
}
