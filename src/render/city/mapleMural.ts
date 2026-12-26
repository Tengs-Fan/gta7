// The mural on the wall across from the garage: a rally coupe coming off the prairies, over the bridge and down to the coast.
//
// A 1536 by 384 sheet for a wall 12 m by 3 m, in flat paint with an ink key line. The scenery is drawn straight onto the sheet.
// The coupe, the bridge deck and its railing are plotted in metres and put through see(), so they share one perspective; every
// line that runs along the road goes to its vanishing point, VANISH. Nothing runs before drawMapleMural().

const [W, H] = [1536, 384];
const TAU = Math.PI * 2;

const [INK, NIGHT, SLATE, HAZE] = ['#142f40', '#0a1c28', '#2c647c', '#4f97ad'];
const [CYAN, PALE, SEA, DEEP] = ['#6fc8dc', '#bfe5dd', '#2b8ba3', '#1c667e'];
const [IVORY, WHEAT, MUSTARD, OCHRE] = ['#f8ecd0', '#ffd768', '#e8a92e', '#bd7a28'];
const [FLAME, RED, RUST, BRICK, WINE] = ['#ff8a4c', '#ec5429', '#d03f22', '#8f2626', '#5a1830'];
const [GREEN, MINT] = ['#1d9c86', '#7fd6bd'];

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
/** Metres from the middle of the coupe: toward its nose, toward the side we see, and up from the road. */
type V3 = readonly [f: number, s: number, h: number];
/** A brush stroke that tapers to both ends: from, to, and its width in the middle. */
type Stroke = readonly [x0: number, y0: number, x1: number, y1: number, wide: number];

const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

// ---------------------------------------------------------------------------
// Brushes

function fill(c: Ctx, ink: string, d: string): void {
  c.fillStyle = ink;
  c.fill(new Path2D(d));
}

function line(c: Ctx, ink: string, wide: number, d: string): void {
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke(new Path2D(d));
}

/** A flat shape with a key line round it. */
function panel(c: Ctx, ink: string, d: string, wide = 2.5): void {
  fill(c, ink, d);
  line(c, INK, wide, d);
}

function inside(c: Ctx, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

const oval = (x: number, y: number, rx: number, ry = rx) => `M${x - rx},${y} a${rx},${ry} 0 1 1 ${2 * rx},0 a${rx},${ry} 0 1 1 ${-2 * rx},0 Z`;

const strokes = (c: Ctx, ink: string, list: readonly Stroke[]) => fill(c, ink, list.map(([x0, y0, x1, y1, wide]) => {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [mx, my, nx, ny] = [(x0 + x1) / 2, (y0 + y1) / 2, ((y0 - y1) / l) * wide, ((x1 - x0) / l) * wide];
  return `M${x0},${y0} Q${mx + nx},${my + ny} ${x1},${y1} Q${mx - nx},${my - ny} ${x0},${y0} Z`;
}).join(' '));

/** A speed stroke in halftone: rows of dots leaving a point, biggest there and gone at the far end. */
function halftone(c: Ctx, ink: string, x: number, y: number, turn: number, cols: number, rows: number, r: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  fill(c, ink, times(cols * rows, (n) => {
    const [i, j] = [Math.floor(n / rows), (n % rows) - (rows - 1) / 2];
    return oval(i * r * 1.9, (j + (i % 2) / 2) * r * 1.9, r * (1 - i / cols) * (1 - Math.abs(j) / rows));
  }).join(' '));
  c.restore();
}

// ---------------------------------------------------------------------------
// The lens

/** Where the middle of the coupe falls on the sheet, pixels to the metre there, and how far off and how high the eye is. */
const EYE = { x: 1074, y: 114, scale: 212, range: 5.5, height: 0.85, sin: 0.766, cos: 0.643 };
const VANISH = EYE.x + (EYE.scale * EYE.range * EYE.cos) / EYE.sin;

function see([f, s, h]: V3): P {
  const k = (EYE.scale * EYE.range) / (EYE.range - f * EYE.sin - s * EYE.cos);
  return [EYE.x + (s * EYE.sin - f * EYE.cos) * k, EYE.y - (h - EYE.height) * k];
}

/** A line along the road that crosses the left edge of the sheet at height `left`: its height at x. */
const along = (left: number, x: number) => EYE.y + (left - EYE.y) * (1 - x / VANISH);
const KERB = 332;

/** A smooth line through points, starting at the first. */
const curve = (points: readonly V3[]) => points.map(see).map((p, i, all) => {
  const a = all[i - 1] ?? p;
  const [before, after] = [all[i - 2] ?? a, all[i + 1] ?? p];
  const at = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
  if (i === 0) return at(...p);
  return `C${at(a[0] + (p[0] - before[0]) / 6, a[1] + (p[1] - before[1]) / 6)} ${at(p[0] - (after[0] - a[0]) / 6, p[1] - (after[1] - a[1]) / 6)} ${at(...p)}`;
}).join(' ');
const open = (...points: V3[]) => `M${curve(points)}`;
/** A closed shape of smooth runs, with a corner wherever one run meets the next. */
const solid = (...runs: ReadonlyArray<readonly V3[]>) => `M${runs.map(curve).join(' L')} Z`;
const facet = (...points: V3[]) => solid(...points.map((p) => [p]));

/** Part of a circle in the plane of the coupe's side, from angle a to b; 0 is toward the nose. */
const arc = (f: number, s: number, h: number, rf: number, rh: number, a: number, b: number) => times(25, (i): V3 => {
  const t = a + ((b - a) * i) / 24;
  return [f + rf * Math.cos(t), s, h + rh * Math.sin(t)];
});
const disc = (f: number, s: number, h: number, rf: number, rh = rf) => solid(arc(f, s, h, rf, rh, 0, TAU));

// ---------------------------------------------------------------------------
// The view: sunset over the coast on the left, prairie on the right

const SUN: P = [250, 150];
/** The rings round the sun, outermost first. Each unrolls from the top of the sun into a racing stripe across the sky. */
const RINGS: ReadonlyArray<readonly [r: number, ink: string]> = [[130, IVORY], [112, MUSTARD], [94, RED], [76, WINE]];

function sky(c: Ctx): void {
  fill(c, CYAN, `M0,0 H${W} V${H} H0 Z`);
  fill(c, PALE, `M0,132 C300,96 620,140 900,104 S1380,118 ${W},84 V260 H0 Z`);
  halftone(c, HAZE, 6, 14, 0, 24, 7, 6);
  const [x, y] = SUN;
  for (const [r, ink] of RINGS) fill(c, ink, oval(x, y, r));
  fill(c, WHEAT, oval(x, y, 58));
  RINGS.forEach(([r, ink], i) => {
    const edge = (n: number) => ({ from: y - r + 18 * (n - i), bend: 22 * n - 34, to: 26 * n - 22 });
    const [top, foot] = [edge(i), edge(i + 1)];
    fill(c, ink, `M${x},${top.from} C720,${top.from} 980,${top.bend} ${W},${top.to} V${foot.to} C980,${foot.bend} 720,${foot.from} ${x},${foot.from} Z`);
  });
  halftone(c, RED, 1532, 17, Math.PI + 0.02, 24, 3, 4.4);
  strokes(c, IVORY, [[1330, 104, 1560, 90, 6], [470, 118, 660, 112, 6], [30, 128, 176, 128, 6]]);
  strokes(c, RED, [[176, 156, 330, 156, 6], [204, 170, 372, 170, 5]]);
}

const SHORE = 188;

function peak(c: Ctx, x: number, top: number, half: number): void {
  const shape = (ink: string, list: readonly P[]) => fill(c, ink, `M${list.map(([u, t]) => `${x + u * half},${top + (SHORE - top) * t}`).join(' L')} Z`);
  shape(SLATE, [[-1, 1], [0, 0], [1, 1]]);
  shape(HAZE, [[-1, 1], [0, 0], [-0.05, 0.35], [0.1, 0.6], [-0.02, 1]]);
  shape(IVORY, [[0, 0], [-0.52, 0.52], [-0.36, 0.48], [-0.28, 0.68], [-0.16, 0.46], [-0.06, 0.62], [0.02, 0.34], [-0.04, 0.2]]);
  shape(PALE, [[0, 0], [0.44, 0.44], [0.29, 0.38], [0.2, 0.56], [0.1, 0.32], [0.02, 0.34], [-0.04, 0.2]]);
}

function fir(x: number, foot: number, tall: number, half: number): string {
  const side = (d: number) => times(10, (i) => {
    const tier = Math.floor(i / 2) + 1;
    return `${x + (d * half * tier * (i % 2 ? 0.45 : 1)) / 5},${foot - tall + tall * 0.18 * tier - (i % 2 ? tall * 0.03 : 0)}`;
  });
  return `M${x},${foot - tall} L${side(1).join(' L')} V${foot} H${x - half * 0.09} L${side(-1).reverse().join(' L')} Z`;
}

function land(c: Ctx): void {
  for (const [x, top, half] of [[40, 88, 120], [960, 88, 130], [820, 70, 150], [690, 92, 120], [395, 100, 104], [560, 66, 150]] as const) peak(c, x, top, half);

  fill(c, SEA, `M0,${SHORE - 4} H${W} V345 H0 Z`);
  fill(c, DEEP, 'M0,262 C160,246 330,268 640,250 V345 H0 Z');
  strokes(c, HAZE, times(9, (i): Stroke => [90 + ((i * 97) % 300), 204 + i * 13, 220 + ((i * 97) % 300), 204 + i * 13, 4]));
  strokes(c, WHEAT, times(9, (i): Stroke => [172 + i * 7 + (i % 2) * 16, 198 + i * 12, 316 - i * 7 + (i % 2) * 16, 198 + i * 12, 6]));

  // Wooded islands, then the hills: gold all the way back to the prairie.
  fill(c, HAZE, `M0,196 V182 Q110,170 250,180 T520,176 V196 Z ${times(30, (i) => fir(i * 17.5, 190, 24 + ((i * 11) % 17), 9)).join(' ')}`);
  fill(c, OCHRE, `M452,200 C590,138 740,150 900,146 S1250,128 1380,102 S1500,88 ${W},92 V260 H452 Z`);
  fill(c, MUSTARD, `M386,228 C520,174 620,166 720,176 S1200,170 1340,132 S1490,116 ${W},122 V300 H520 C480,262 440,240 386,228 Z`);
  strokes(c, WHEAT, [[452, 218, 640, 184, 8], [500, 242, 660, 208, 9], [548, 268, 690, 232, 9], [1380, 134, 1560, 126, 7], [1390, 152, 1560, 140, 8]]);
  strokes(c, OCHRE, [[470, 232, 650, 196, 5], [520, 256, 676, 220, 6], [1385, 143, 1560, 133, 5], [1400, 163, 1560, 150, 5]]);
  fill(c, SLATE, ([[498, 232, 58, 17], [526, 226, 72, 20], [556, 230, 54, 17], [584, 222, 64, 19], [612, 226, 46, 15]] as const).map(([x, y, h, w]) => fir(x, y, h, w)).join(' '));

  // Big timber at the near end, with the last of the sun down one side.
  for (const [x, foot, tall, half] of [[140, 330, 122, 32], [90, 334, 186, 42], [28, 340, 270, 56]] as const) {
    fill(c, FLAME, fir(x + 4, foot, tall, half));
    fill(c, INK, fir(x, foot, tall, half));
  }
}

// ---------------------------------------------------------------------------
// The bridge

function tower(c: Ctx, x: number, top: number, half: number): void {
  const foot = along(KERB, x);
  const at = (side: number, t: number) => `${x + side * half * (0.8 + 0.2 * t)},${top + (foot - top) * t}`;
  const beams = [0.05, 0.3, 0.56, 0.84];
  const legs = [-1, 1].map((d) => `M${at(d, 1)} L${at(d, -0.03)}`).join(' ');
  const across = beams.map((t) => `M${at(-1, t)} L${at(1, t)}`).join(' ');
  const braces = beams.slice(1).map((t) => `M${at(-1, t - 0.25)} L${at(1, t)} M${at(1, t - 0.25)} L${at(-1, t)}`).join(' ');
  for (const [ink, grow] of [[INK, half * 0.14], [GREEN, 0]] as const) {
    line(c, ink, half * 0.15 + grow, braces);
    line(c, ink, half * 0.28 + grow, across);
    line(c, ink, half * 0.42 + grow, legs);
  }
  line(c, MINT, half * 0.1, [-1.1, 0.9].map((d) => `M${at(d, 1)} L${at(d, 0)}`).join(' '));
}

function bridge(c: Ctx): void {
  const hang = (a: P, b: P, d: P, n: number) => times(n + 1, (i): P => {
    const t = i / n;
    const mix = (u: number, v: number, w: number) => (1 - t) ** 2 * u + 2 * t * (1 - t) * v + t * t * w;
    return [mix(a[0], b[0], d[0]), mix(a[1], b[1], d[1])];
  });
  const cables = [hang([440, 22], [225, 170], [-24, 226], 16), hang([440, 22], [930, 300], [1482, 62], 36), hang([1482, 62], [1512, 108], [1560, 142], 5)];
  line(c, GREEN, 2.2, cables.flat().map(([x, y]) => `M${x},${y} V${along(KERB, x)}`).join(' '));
  for (const [ink, wide] of [[INK, 9], [GREEN, 5.5], [MINT, 1.8]] as const) line(c, ink, wide, cables.map((p) => `M${p.join(' L')}`).join(' '));
  tower(c, 1482, 58, 13);
  tower(c, 440, 18, 32);
}

/** The deck under the coupe, its far railing, and the paint and the speed on it. */
function road(c: Ctx): void {
  fill(c, WINE, `M0,${KERB} L${W},${along(KERB, W)} V${H} H0 Z`);
  const rail = (h: number, deep: number) => facet([3.8, -2.6, h], [-16, -2.6, h], [-16, -2.6, h - deep], [3.8, -2.6, h - deep]);
  const posts = times(46, (i) => 3.6 - i * 0.4).map((f) => facet([f, -2.6, 0], [f, -2.6, 0.36], [f - 0.05, -2.6, 0.36], [f - 0.05, -2.6, 0]));
  const railing = [...posts, rail(0.38, 0.045), rail(0.19, 0.03), rail(0.05, 0.07)].join(' ');
  line(c, INK, 4, railing);
  fill(c, GREEN, railing);
  line(c, MINT, 2, open([3.8, -2.6, 0.375], [-16, -2.6, 0.375]));

  const dash = (left: number, x0: number, x1: number, wide: number): Stroke => [x0, along(left, x0), x1, along(left, x1), wide];
  strokes(c, IVORY, [dash(352, -80, 560, 6), dash(420, 110, 700, 11), dash(760, 1290, 1610, 13), dash(430, 1390, 1600, 5)]);
  strokes(c, RED, [dash(374, -120, 620, 12), dash(456, 280, 720, 9), dash(640, 1180, 1610, 11)]);
  strokes(c, MUSTARD, [dash(395, 20, 640, 8), dash(480, 430, 780, 7), dash(900, 1250, 1590, 10)]);
  strokes(c, CYAN, [dash(560, 1330, 1590, 7), dash(406, 60, 420, 4)]);
}

// ---------------------------------------------------------------------------
// The coupe

const [FRONT, REAR] = [1.25, -1.2];
/** The crest of the near wing, back along the door to the tail; the far wing mirrors its first four. */
const SHOULDER: readonly V3[] = [[1.95, 0.64, 0.64], [1.7, 0.76, 0.74], [1.25, 0.83, 0.85], [0.6, 0.8, 0.9], [-0.2, 0.8, 0.9], [-1, 0.84, 0.95], [-1.6, 0.8, 0.95], [-1.98, 0.7, 0.93]];
const WING = SHOULDER.slice(0, 4);
const drop = (by: number) => SHOULDER.map(([f, s, h]): V3 => [f, s, h - by]);

/** A line down the bonnet from its nose to the windscreen, s out from the middle. */
const ridge = (s: number): V3[] => [[2 - 0.12 * s * s, s, 0.66], [1.65, s, 0.765], [1.25, s, 0.84], [0.62, s, 0.925]];
/** A point on the bowed front, and a strip across it. */
const face = (s: number, h: number): V3 => [2 - 0.12 * s * s, s, h];
const band = (s0: number, s1: number, low: number, high: number) => {
  const run = (h: number) => times(7, (i) => face(s0 + ((s1 - s0) * i) / 6, h));
  return solid(run(high), run(low).reverse());
};

const ROOF: readonly V3[] = [[-0.15, 0.53, 1.27], [-0.5, 0.53, 1.29], [-0.9, 0.53, 1.26], [-1.35, 0.6, 1.12], [-1.75, 0.66, 0.95]];
const CABIN = solid([[0.5, -0.7, 0.88], [-0.15, -0.53, 1.27]], [[-0.15, -0.53, 1.27], [-0.08, 0, 1.3], [-0.15, 0.53, 1.27]], ROOF, [[-1.7, 0.74, 0.88], [0.5, 0.74, 0.86]]);
const SPOILER = facet([-1.66, 0.8, 0.93], [-2.1, 0.72, 1.04], [-2.05, 0.7, 0.92]);
const BONNET = solid([face(-0.64, 0.64), face(0, 0.66), face(0.64, 0.64)], WING, [[0.6, 0.8, 0.9], [0.62, 0, 0.925], [0.6, -0.8, 0.9]], WING.map(([f, s, h]): V3 => [f, -s, h]).reverse());
const SIDE = solid(SHOULDER, [[-2, 0.7, 0.45], [-1.95, 0.72, 0.3]], [[-1.5, 0.8, 0.22]], [[0.8, 0.82, 0.2]], [[1.6, 0.8, 0.17]], [[1.95, 0.66, 0.16]]);
const NOSE = solid([face(-0.64, 0.64), face(0, 0.66), face(0.64, 0.64)], [face(0.66, 0.16), face(0, 0.15), face(-0.66, 0.16)]);
/** A tyre from its inner wall to its outer one. */
const tread = (f: number) => times(9, (i) => disc(f, 0.66 + i * 0.03, 0.32, 0.32)).join(' ');

function cabin(c: Ctx): void {
  panel(c, RED, CABIN);
  line(c, FLAME, 4, open([-0.16, 0.53, 1.25], [-0.5, 0.53, 1.27], [-0.9, 0.53, 1.24], [-1.35, 0.6, 1.1]));

  const screen = solid([[0.46, -0.62, 0.95], [-0.1, -0.5, 1.22]], [[-0.1, -0.5, 1.22], [-0.03, 0, 1.245], [-0.1, 0.5, 1.22]], [[0.46, 0.62, 0.95], [0.58, 0, 0.955], [0.46, -0.62, 0.95]]);
  panel(c, SLATE, screen, 4);
  inside(c, screen, () => {
    for (const [s, r, shell, stripe] of [[-0.33, 14, WHEAT, INK], [0.3, 17, IVORY, RED]] as const) {
      const [x, y] = see([0.1, s, 1.07]);
      fill(c, NIGHT, oval(x, y + r * 2.3, r * 1.7, r * 1.6));
      panel(c, shell, oval(x, y, r, r * 1.08));
      fill(c, stripe, `M${x - 3},${y - r} h6 v${r * 0.8} h-6 Z`);
      fill(c, NIGHT, `M${x - r},${y - 2} H${x + r * 0.7} V${y + r * 0.55} H${x - r * 0.9} Z`);
    }
    c.globalAlpha = 0.6;
    fill(c, CYAN, 'M930,104 L1010,20 H1034 L962,104 Z M1066,104 L1140,20 H1149 L1077,104 Z');
  });

  const window = facet([0.3, 0.73, 0.94], [-0.2, 0.58, 1.215], [-0.85, 0.58, 1.2], [-1.3, 0.69, 0.985]);
  panel(c, NIGHT, window, 4);
  inside(c, window, () => fill(c, HAZE, 'M1176,96 L1232,28 H1252 L1204,96 Z M1282,96 L1312,28 H1322 L1296,96 Z'));
  line(c, RED, 7, open([-0.52, 0.69, 0.95], [-0.58, 0.58, 1.21]));
}

function bonnet(c: Ctx): void {
  fill(c, FLAME, BONNET);
  inside(c, BONNET, () => {
    // The near wing falls away from the sun.
    fill(c, RED, solid(ridge(0.44), [...WING].reverse()));
    for (const s of [-0.16, 0.16]) fill(c, IVORY, solid(ridge(s - 0.09), ridge(s + 0.09).reverse()));
    for (const s of [-0.44, 0.44]) line(c, BRICK, 2.5, open(...ridge(s)));
    for (const f of [1.32, 1.42, 1.52]) line(c, INK, 3.5, open([f, 0.3, 0.8 + (1.35 - f) * 0.22], [f - 0.03, 0.4, 0.8 + (1.35 - f) * 0.22]));
  });
  line(c, INK, 2.5, BONNET);
}

function flank(c: Ctx): void {
  fill(c, RUST, SIDE);
  inside(c, SIDE, () => {
    fill(c, BRICK, facet([2, 0.8, 0.43], [-2.1, 0.8, 0.47], [-2.1, 0.8, 0.1], [2, 0.8, 0.1]));
    fill(c, FLAME, solid(drop(0.045), drop(0.105).reverse()));
    for (const [ink, high] of [[IVORY, 0.4], [MUSTARD, 0.325]] as const) fill(c, ink, facet([0.9, 0.82, high], [-0.9, 0.82, high], [-0.9, 0.82, high - 0.055], [0.9, 0.82, high - 0.055]));
    line(c, INK, 2.5, `${open([0.55, 0.81, 0.89], [0.58, 0.82, 0.6], [0.55, 0.82, 0.25])} ${open([-0.6, 0.81, 0.9], [-0.63, 0.82, 0.6], [-0.55, 0.82, 0.25])}`);
  });
  line(c, INK, 2.5, SIDE);
  line(c, IVORY, 4, open([-0.44, 0.82, 0.79], [-0.55, 0.82, 0.79]));
  panel(c, IVORY, facet([1.94, 0.67, 0.385], [1.68, 0.8, 0.385], [1.68, 0.8, 0.31], [1.94, 0.67, 0.31]));
  panel(c, MUSTARD, facet([1.88, 0.71, 0.53], [1.75, 0.77, 0.54], [1.75, 0.77, 0.47], [1.88, 0.71, 0.46]), 2);

  // Number seven, sat square on the door.
  panel(c, IVORY, disc(-0.02, 0.82, 0.56, 0.33, 0.27), 4);
  line(c, RED, 3, disc(-0.02, 0.82, 0.56, 0.285, 0.233));
  const seven: readonly P[] = [[-0.18, 0.16], [0.18, 0.16], [0.18, 0.085], [0, -0.17], [-0.115, -0.17], [0.05, 0.07], [-0.18, 0.07]];
  fill(c, INK, facet(...seven.map(([u, v]): V3 => [-0.02 - u, 0.82, 0.56 + v])));
}

function nose(c: Ctx): void {
  panel(c, RED, NOSE);
  for (const s of [-0.16, 0.16]) fill(c, IVORY, `${band(s - 0.09, s + 0.09, 0.62, 0.66)} ${band(s - 0.09, s + 0.09, 0.16, 0.32)}`);
  panel(c, NIGHT, `${band(-0.56, -0.3, 0.19, 0.27)} ${band(0.3, 0.56, 0.19, 0.27)}`);
  const grille = band(-0.61, 0.61, 0.4, 0.62);
  fill(c, NIGHT, grille);
  line(c, SLATE, 2.2, [0.44, 0.48, 0.52, 0.56].map((h) => open(...times(7, (i) => face(i * 0.2 - 0.6, h)))).join(' '));
  line(c, IVORY, 3, grille);
  panel(c, IVORY, band(-0.66, 0.66, 0.31, 0.385));

  const lamp = (s: number, r: number) => solid(times(25, (i) => face(s + r * Math.cos((i * TAU) / 24), 0.51 + r * Math.sin((i * TAU) / 24))));
  for (const s of [-0.2, 0.2]) {
    panel(c, MUSTARD, lamp(s, 0.085), 3);
    fill(c, WHEAT, lamp(s, 0.055));
  }
  for (const s of [-0.47, 0.47]) {
    panel(c, IVORY, lamp(s, 0.12), 4);
    fill(c, WHEAT, lamp(s, 0.098));
    fill(c, '#fffbea', lamp(s, 0.072));
  }
}

function wheel(c: Ctx, f: number): void {
  const [low, high] = [-0.3, Math.PI + 0.3];
  const arch = solid(arc(f, 0.86, 0.32, 0.4, 0.4, low, high));
  fill(c, NIGHT, arch);
  inside(c, arch, () => fill(c, INK, tread(f)));
  const flare = solid(arc(f, 0.82, 0.32, 0.47, 0.47, low, high), arc(f, 0.87, 0.32, 0.395, 0.395, high, low));
  panel(c, RED, flare);
  line(c, FLAME, 3.5, open(...arc(f, 0.86, 0.32, 0.435, 0.435, 0.5, 2.5)));

  const spoke = (i: number) => (from: number, to: number) => {
    const [u, v] = [Math.cos((i * TAU) / 8 + 0.2), Math.sin((i * TAU) / 8 + 0.2)];
    const at = (r: number, w: number): V3 => [f + r * u - w * v, 0.89, 0.32 + r * v + w * u];
    return facet(at(0.05, from * 0.7), at(0.222, from), at(0.222, to), at(0.05, to * 0.7));
  };
  const spokes = times(8, spoke);
  panel(c, '#27495a', disc(f, 0.9, 0.32, 0.32), 3);
  line(c, IVORY, 2.4, disc(f, 0.9, 0.32, 0.278));
  panel(c, IVORY, disc(f, 0.9, 0.32, 0.24));
  fill(c, NIGHT, disc(f, 0.89, 0.32, 0.212));
  fill(c, IVORY, spokes.map((cut) => cut(-0.034, 0.034)).join(' '));
  fill(c, MUSTARD, spokes.map((cut) => cut(-0.034, -0.008)).join(' '));
  panel(c, RED, disc(f, 0.91, 0.32, 0.062));
}

function coupe(c: Ctx): void {
  fill(c, NIGHT, facet([1.85, 0.55, 0], [1.45, 0.98, 0], [-1.5, 1.04, 0], [-2.4, 0.7, 0], [-2.5, -0.7, 0], [1.9, -0.85, 0]));
  const mirrors = [-0.78, 0.78].map((s) => {
    const [[x, y], [u, v]] = [see([1, s, 1]), see([0.94, s, 0.86])];
    return { stalk: `M${x},${y} L${u},${v}`, shell: oval(x, y, 11, 7) };
  });

  // One ivory line round the whole car lifts it off the view, and a key line inside that.
  const outline = [CABIN, SPOILER, BONNET, SIDE, NOSE, tread(FRONT), tread(REAR), ...mirrors.map((m) => m.shell)].join(' ');
  line(c, IVORY, 15, outline);
  line(c, INK, 7, outline);

  fill(c, INK, `${tread(FRONT)} ${tread(REAR)}`);
  cabin(c);
  panel(c, FLAME, SPOILER);
  bonnet(c);
  for (const { stalk, shell } of mirrors) {
    line(c, INK, 5, stalk);
    panel(c, FLAME, shell);
  }
  flank(c);
  nose(c);
  wheel(c, REAR);
  wheel(c, FRONT);
}

/** The headlights' beams, which go on before the car, and the glare, which goes on after. */
function beams(c: Ctx): void {
  for (const s of [-0.47, 0.47]) {
    const [x, y] = see(face(s, 0.51));
    fill(c, 'rgba(255,232,160,0.24)', `M${x},${y - 28} L${x - 430},${y - 48} L${x - 400},${y + 108} L${x},${y + 28} Z`);
  }
}

function glare(c: Ctx): void {
  for (const s of [-0.47, 0.47]) {
    const [x, y] = see(face(s, 0.51));
    for (const r of [58, 40]) fill(c, 'rgba(255,226,140,0.2)', oval(x, y, r));
    strokes(c, IVORY, [[x - 96, y + 8, x + 64, y - 6, 5], [x, y - 58, x, y + 58, 4], [x - 26, y - 26, x + 26, y + 26, 3], [x - 26, y + 26, x + 26, y - 26, 3]]);
  }
}

// ---------------------------------------------------------------------------

/** A few summers of weather: small flakes gone from the paint, and scuffs along the foot of the wall. */
function wear(c: Ctx): void {
  const spread = (i: number): P => [((0.5 + i * 0.7548776662) % 1) * W, ((0.5 + i * 0.569840291) % 1) * H];
  const flakes = (from: number, n: number) => times(n, (i) => {
    const [[x, y], r] = [spread(from + i), 0.8 + ((i * 7) % 5) * 0.4];
    return `M${x - r},${y} l${r},${-r} l${r * 1.4},${r * 0.7} l${-r},${r} Z`;
  }).join(' ');
  fill(c, 'rgba(248,236,208,0.5)', flakes(1, 90));
  fill(c, 'rgba(20,47,64,0.32)', flakes(200, 60));
  strokes(c, 'rgba(248,236,208,0.16)', times(22, (i): Stroke => {
    const [[x], y] = [spread(i + 40), H - 3 - ((i * 5) % 17)];
    return [x - 50, y, x + 50, y - 2, 2.5];
  }));
}

/** Paints the whole of a 1536 by 384 sheet at the origin, opaque from corner to corner. */
export function drawMapleMural(c: CanvasRenderingContext2D): void {
  c.save();
  c.clip(new Path2D(`M0,0 H${W} V${H} H0 Z`));
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.shadowColor = 'transparent';
  c.setLineDash([]);
  c.lineCap = c.lineJoin = 'round';

  sky(c);
  land(c);
  bridge(c);
  road(c);
  halftone(c, FLAME, 640, 338, Math.PI - 0.13, 26, 5, 6);
  beams(c);
  halftone(c, MUSTARD, 1398, 246, -0.18, 16, 7, 6.4);
  coupe(c);
  glare(c);
  wear(c);
  c.restore();
}
