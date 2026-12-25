// Westwind Air's two travel posters, one for each end of the route. Flat inks as if from cut blocks: a stepped halo round a low
// sun, the destination along the foot of the picture, and the airline's seaplane banking across all of it.
//
// The seaplane is a small solid model seen through a lens, so both posters show one aircraft in true proportion. Everything
// else is drawn straight onto the 768 by 1024 sheet. Nothing here touches the DOM or runs before drawWestwindPoster() is called.

const [W, H] = [768, 1024];
/** The picture, inside the ivory border. */
const [LEFT, TOP, RIGHT, FOOT] = [28, 28, 740, 996];
const TAU = Math.PI * 2;

const PAPER = '#fff3d9';
const KEY = '#0a2a36';
const [VERMILION, FLAME, BRICK] = ['#f04a1c', '#ff8144', '#bd2f16'];
const [IVORY, SAND, UMBER] = ['#fff0cf', '#dfc598', '#b3966f'];
const [PETROL, LAGOON] = ['#07485a', '#1f7f8c'];

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
/** A burin stroke: from, to, its width in the middle, and how far the middle bows to the right of its course. */
type Cut = readonly [x0: number, y0: number, x1: number, y1: number, wide: number, bow?: number];

const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
/** Points spread evenly over the unit square, the same every time. */
const spread = (i: number): P => [(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.569840291) % 1];

// ---------------------------------------------------------------------------
// The press

function fill(c: Ctx, ink: string, d: string): void {
  c.fillStyle = ink;
  c.fill(new Path2D(d));
}

function line(c: Ctx, ink: string, wide: number, d: string): void {
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke(new Path2D(d));
}

function box(c: Ctx, ink: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = ink;
  c.fillRect(x, y, w, h);
}

function disc(c: Ctx, ink: string, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = ink;
  c.fill();
}

function trace(c: Ctx, shapes: ReadonlyArray<readonly P[]>): void {
  c.beginPath();
  for (const shape of shapes) {
    shape.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }
}

function poly(c: Ctx, ink: string, shape: readonly P[]): void {
  trace(c, [shape]);
  c.fillStyle = ink;
  c.fill();
}

function engrave(c: Ctx, ink: string, cuts: readonly Cut[]): void {
  c.beginPath();
  for (const [x0, y0, x1, y1, wide, bow = 0] of cuts) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const [nx, ny, mx, my] = [(y0 - y1) / l, (x1 - x0) / l, (x0 + x1) / 2, (y0 + y1) / 2];
    const [near, far] = [2 * bow + wide, 2 * bow - wide];
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx * near, my + ny * near, x1, y1);
    c.quadraticCurveTo(mx + nx * far, my + ny * far, x0, y0);
  }
  c.fillStyle = ink;
  c.fill();
}

function inside(c: Ctx, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

function place(c: Ctx, x: number, y: number, k: number, turn: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(k, k);
  draw();
  c.restore();
}

/** `n` strokes out from a point, between two radii and two angles. */
const fan = (x: number, y: number, r0: number, r1: number, a0: number, a1: number, n: number, wide: number): Cut[] => times(n, (i) => {
  const a = a0 + ((a1 - a0) * i) / Math.max(1, n - 1);
  const [u, v] = [Math.cos(a), Math.sin(a)];
  return [x + u * r0, y + v * r0, x + u * r1, y + v * r1, wide];
});

/** The sun broken up on water: level strokes about x, from y0 down to y1, their length going from w0 to w1. */
const glints = (x: number, y0: number, y1: number, w0: number, w1: number, n: number, wide: number): Cut[] => times(n, (i) => {
  const t = i / Math.max(1, n - 1);
  const [y, w] = [y0 + (y1 - y0) * t, w0 + (w1 - w0) * t];
  const mid = x + (i % 2 ? 0.14 : -0.14) * w;
  return [mid - w / 2, y, mid + w / 2, y, wide];
});

/** `n` level strokes strewn right across the picture between two heights. */
const strew = (n: number, y0: number, y1: number, long: number, wide: number): Cut[] => times(n, (i) => {
  const [u, v] = spread(i + 1);
  const [x, y, l] = [LEFT - 30 + u * (RIGHT - LEFT), y0 + v * (y1 - y0), long * (0.6 + 0.8 * ((u * 7) % 1))];
  return [x, y, x + l, y, wide];
});

/** The whole sky, then its halo from the widest disc in to the sun itself, with the light scored between the discs. */
function sky(c: Ctx, ink: string, x: number, y: number, halo: ReadonlyArray<readonly [r: number, ink: string]>): void {
  box(c, ink, LEFT, TOP, RIGHT - LEFT, FOOT - TOP);
  halo.forEach(([r, tint], i) => {
    if (i < halo.length - 1) engrave(c, tint, fan(x, y, r - 4, r + 44, Math.PI * 1.01, Math.PI * 1.99, 61 - i * 6, 4.6));
    disc(c, tint, x, y, r);
  });
}

// ---------------------------------------------------------------------------
// Lettering

const DISPLAY = (px: number) => `400 ${px}px Anton, Impact, "Arial Black", sans-serif`;
const SMALL = (px: number) => `700 ${px}px Rajdhani, "Arial Narrow", sans-serif`;

/**
 * A line of capitals `cap` high, or less if it would not fit in `room`. Spare room goes between the letters, up to `loose` each,
 * and what is left after that to both ends, or all to the right if the line is `flush`. Returns where the last letter stops.
 */
function letters(c: Ctx, ink: string, face: (px: number) => string, text: string, x: number, base: number, room: number, cap: number, loose: number, flush = false): number {
  const glyphs = [...text];
  const widths = () => glyphs.map((g) => c.measureText(g).width);
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
  c.font = face(100);
  const tall = c.measureText('H').actualBoundingBoxAscent || 80;
  c.font = face(Math.min((100 * cap) / tall, (100 * room) / sum(widths())));
  const set = widths();
  const bare = sum(set);
  const gap = Math.min(loose, (room - bare) / Math.max(1, set.length - 1));
  const long = bare + gap * (set.length - 1);
  let at = flush ? x : x + (room - long) / 2;
  c.fillStyle = ink;
  glyphs.forEach((g, i) => {
    c.fillText(g, at, base);
    at += set[i] + gap;
  });
  return at - gap;
}

/** The airline's mark: a wing folded from one sheet, in front of an orange sun. */
function mark(c: Ctx, x: number, y: number): void {
  place(c, x, y, 1, 0, () => {
    disc(c, PAPER, 0, 0, 43);
    disc(c, '#ff8a1f', 0, 0, 39);
    engrave(c, '#ffc25a', times(4, (i): Cut => [-30 + i * 3, 17 + i * 5.4, 30 - i * 3, 17 + i * 5.4, 2.6]));
    const [upper, fold, under] = ['M-47,-6 L48,-31 L4,7 Z', 'M4,7 L48,-31 L20,27 Z', 'M-24,9 L4,7 L20,27 Z'];
    for (const d of [upper, fold, under]) line(c, KEY, 5, d);
    fill(c, PAPER, upper);
    fill(c, '#f2bd83', fold);
    fill(c, PETROL, under);
  });
}

/** Mark and name together, 300 wide and 104 high from its top left corner. */
function brand(c: Ctx, x: number, y: number, accent: string): void {
  mark(c, x + 46, y + 52);
  const [name, room] = [x + 104, 196];
  letters(c, PAPER, DISPLAY, 'WESTWIND', name, y + 47, room, 44, 4, true);
  const end = letters(c, PAPER, DISPLAY, 'AIR', name, y + 104, 90, 44, 4, true);
  for (const [i, ink] of [PAPER, accent, PAPER].entries()) box(c, ink, end + 14, y + 62 + i * 16, name + room - end - 14, 7);
}

/** What stands on the deep water at the foot: the destination, then the route and its fare. */
function caption(c: Ctx, name: string, shade: string, accent: string): void {
  for (const [ink, d] of [[shade, 5], [PAPER, 0]] as const) letters(c, ink, DISPLAY, name, 56 + d, 906 + d, 656, 106, 15);

  letters(c, PAPER, SMALL, 'PIER TO PIER', 56, 968, 262, 27, 7, true);
  c.save();
  c.setLineDash([0.1, 12]);
  line(c, accent, 5.5, 'M352,964 Q450,922 548,964');
  c.restore();
  for (const x of [346, 554]) {
    disc(c, PAPER, x, 966, 9);
    disc(c, VERMILION, x, 966, 5);
  }
  fill(c, VERMILION, 'M598,926 H712 V980 H582 Z');
  letters(c, PAPER, DISPLAY, '$45', 602, 973, 98, 40, 4);
}

// ---------------------------------------------------------------------------
// The seaplane. In its own metres: x to port, y up from the waterline, z forward.

type V3 = readonly [x: number, y: number, z: number];
/** A cross-section of a hull: how far along, half its width, and the heights of its bottom and top. */
type Station = readonly [z: number, half: number, low: number, high: number];

interface Pose {
  x: number;
  y: number;
  /** Pixels to the metre at the middle of the cabin. */
  k: number;
  /** 1 flies to the left of the sheet, -1 to the right. */
  course: 1 | -1;
  /** How far the viewer stands round from abeam toward the nose, how far below, and the tilt of the whole view (radians). */
  round: number;
  below: number;
  tilt: number;
}

function lens({ x, y, k, course, round, below, tilt }: Pose): (p: V3) => P {
  const [sr, cr, sb, cb, st, ct] = [round, below, tilt].flatMap((a) => [Math.sin(a), Math.cos(a)]);
  const RANGE = 24;
  return ([px, py, pz]) => {
    const [side, up] = [px * cr + pz * sr, py - 2.2];
    const [u, v] = [px * sr - pz * cr, side * sb + up * cb];
    const f = (k * RANGE) / (RANGE - side * cb + up * sb);
    return [x + course * f * (u * ct - v * st), y - f * (u * st + v * ct)];
  };
}

/** Half of the cabin's section from keel to crown, across and up; the flat of the side carries the pinstripe and the windows. */
const CABIN: readonly P[] = [[0, 0], [0.55, 0.02], [0.88, 0.13], [1, 0.3], [1, 0.41], [1, 0.5], [1, 0.8], [0.94, 0.92], [0.7, 0.985], [0, 1]];
const CABIN_INKS = [UMBER, UMBER, SAND, IVORY, PETROL, IVORY, IVORY, IVORY, IVORY];
const FUSELAGE: readonly Station[] = [
  [-5.5, 0.06, 2.55, 2.85], [-4.7, 0.22, 2.33, 3], [-3.4, 0.45, 1.95, 3.15], [-2, 0.74, 1.55, 3.32], [-1.2, 0.9, 1.36, 3.42],
  [2.35, 0.92, 1.27, 3.42], [3, 0.84, 1.3, 2.85], [3.75, 0.76, 1.36, 2.83], [4.05, 0.6, 1.5, 2.7],
];
/** The stations between which the wing shades the roof, and between which the windscreen slopes. */
const [SHADED, WINDSCREEN] = [4, 5];

/** A float has a V bottom up to its chine, and a step in the keel. */
const FLOAT_SECTION: readonly P[] = [[0, 0], [1, 0.42], [1, 0.78], [0.7, 1], [0, 1]];
const FLOAT_INKS = ['#4c7c8a', '#c3d6d2', '#f1f6ea', '#f1f6ea'];
const FLOAT: readonly Station[] = [
  [-3.9, 0.1, 0.22, 0.5], [-2, 0.3, -0.02, 0.52], [0.15, 0.38, -0.16, 0.55], [0.2, 0.38, -0.34, 0.55], [2.6, 0.38, -0.3, 0.56],
  [3.6, 0.28, -0.08, 0.55], [4.15, 0.1, 0.2, 0.46],
];

/** Outlines of half a wing past its root, and of half the tailplane, as span and station. */
const WING: readonly P[] = [[5.6, 2.25], [6.6, 2.02], [7.02, 1.5], [7, 0.8], [6.5, 0.4], [5.6, 0.28]];
const TAILPLANE: readonly P[] = [[0.1, -4.15], [2.15, -4.55], [2.52, -4.9], [2.48, -5.4], [2.1, -5.65], [0.1, -5.6]];

function seaplane(c: Ctx, pose: Pose): void {
  const at = lens(pose);
  // Every piece leaves an outline, so that one ivory line can stand round the whole aircraft and a dark one round each piece.
  const pieces: { edge: ReadonlyArray<readonly P[]>; draw: () => void }[] = [];
  const add = (edge: ReadonlyArray<readonly P[]>, draw: () => void) => pieces.push({ edge, draw });
  const panel = (ink: string, shape: readonly V3[]) => poly(c, ink, shape.map(at));
  const score = (ink: string, wide: number, a: V3, b: V3) => engrave(c, ink, [[...at(a), ...at(b), wide]]);

  const rod = (ink: string, wide: number, a: V3, b: V3) => {
    const [[ax, ay], [bx, by]] = [at(a), at(b)];
    const s = wide / 2 / (Math.hypot(bx - ax, by - ay) || 1);
    const [nx, ny] = [(ay - by) * s, (bx - ax) * s];
    const bar: P[] = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
    add([bar], () => poly(c, ink, bar));
  };

  /** The skin of a hull, only where it faces the viewer. */
  const hull = (stations: readonly Station[], section: readonly P[], middle: number, ink: (i: number, j: number) => string, trim?: () => void) => {
    const skin: { ink: string; shape: P[] }[] = [];
    for (const s of [-1, 1]) {
      const rings = stations.map(([z, half, low, high]) => section.map(([u, v]) => at([middle + s * u * half, low + v * (high - low), z])));
      for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j + 1 < section.length; j++) {
        const shape = [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]];
        const area = shape.reduce((sum, [x, y], n) => sum + x * shape[(n + 1) % 4][1] - shape[(n + 1) % 4][0] * y, 0);
        if (area * s * pose.course > 0) skin.push({ ink: ink(i, j), shape });
      }
    }
    add(skin.map((q) => q.shape), () => {
      c.lineWidth = 1;
      for (const q of skin) {
        poly(c, q.ink, q.shape);
        // Its own ink over the seam to the next one.
        c.strokeStyle = q.ink;
        c.stroke();
      }
      trim?.();
    });
  };

  /** A thin surface out to one side: its underside, and the leading edge standing up behind that. */
  const surface = (s: number, outline: readonly P[], height: (span: number) => number, thick: number, inks: readonly [under: string, edge: string], trim?: () => void) => {
    const [under, upper] = [0, thick].map((d) => outline.map(([x, z]) => at([s * x, height(x) + d, z])));
    add([under, upper], () => {
      poly(c, inks[1], upper);
      poly(c, inks[0], under);
      trim?.();
    });
  };

  const wing = (s: 1 | -1) => {
    // The far half runs on over the cabin roof.
    const root = s * 0.35;
    const rise = (x: number) => 3.5 + 0.05 * x;
    const on = (x: number, z: number): V3 => [s * x, rise(x), z];
    surface(s, [[root, 2.25], ...WING, [root, 0.25]], rise, 0.25, [VERMILION, FLAME], () => {
      panel(BRICK, [on(root, 0.92), on(6.93, 0.92), on(7, 0.8), on(6.5, 0.4), on(5.6, 0.28), on(root, 0.25)]);
      for (let x = 1.1; x < 6.6; x += 0.72) score(BRICK, 1.8, on(x, 2.12), on(x, 0.92));
      panel(IVORY, [on(5.05, 2.25), on(5.45, 2.25), on(5.45, 0.28), on(5.05, 0.27)]);
      score(FLAME, 3, on(1, 1.95), on(4.9, 1.95));
    });
  };
  const wingStruts = (s: number) => {
    const foot: V3 = [s * 0.92, 1.72, 1];
    rod(IVORY, 5.5, foot, [s * 4.1, 3.68, 0.5]);
    rod(IVORY, 7.5, foot, [s * 4.1, 3.68, 1.55]);
  };
  const floatStruts = (s: number) => {
    for (const [top, deck] of [[2.3, 2.5], [2.1, -0.7], [-0.9, -1.1]]) rod(SAND, 6, [s * 0.72, 1.44, top], [s * 1.55, 0.54, deck]);
  };
  const float = (s: number) => hull(FLOAT, FLOAT_SECTION, s * 1.55, (_, j) => FLOAT_INKS[j]);
  const tailplane = (s: number) => surface(s, TAILPLANE, () => 2.95, 0.12, [PETROL, LAGOON], () => {
    score(LAGOON, 2.6, [s * 0.3, 2.95, -5.1], [s * 2.45, 2.95, -5.15]);
  });

  /** A circle on the cabin's near side, or facing forward round the propeller shaft. */
  const port = (z: number, r: number) => times(28, (i): V3 => [0.93, 2.7 + r * Math.sin((i * TAU) / 28), z + r * Math.cos((i * TAU) / 28)]);
  const hoop = (z: number, r: number) => times(36, (i): V3 => [r * Math.cos((i * TAU) / 36), 2.1 + r * Math.sin((i * TAU) / 36), z]);

  const cabinTrim = () => {
    const GLINT = '#a9dedb';
    for (const z of [-0.9, -0.05, 0.8]) {
      panel(PETROL, port(z, 0.315));
      panel('#0b2f3d', port(z, 0.235));
      panel(GLINT, port(z, 0.2).slice(3, 13));
    }
    panel(PETROL, [[0.93, 2.4, 1.3], [0.9, 2.4, 2.66], [0.92, 3.03, 2.36], [0.93, 3.03, 1.3]]);
    panel('#0b2f3d', [[0.93, 2.47, 1.38], [0.9, 2.47, 2.52], [0.92, 2.96, 2.3], [0.93, 2.96, 1.38]]);
    panel(GLINT, [[0.93, 2.72, 1.42], [0.92, 2.6, 2.4], [0.92, 2.92, 2.26], [0.93, 2.92, 1.42]]);
    score(UMBER, 2, [0.93, 1.75, 1.24], [0.93, 2.36, 1.24]);
    score(UMBER, 2, [0.86, 1.65, 3.02], [0.84, 2.6, 3.02]);
    panel(PETROL, hoop(4.05, 0.63));
    panel(KEY, hoop(4.06, 0.47));
  };

  const propeller = () => {
    panel('rgba(255,246,218,0.36)', hoop(4.2, 1.32));
    trace(c, [hoop(4.2, 1.32).map(at)]);
    c.strokeStyle = PAPER;
    c.lineWidth = 2.6;
    c.stroke();
    for (const a of [1.05, 1.05 + Math.PI]) {
      const blade = (r: number, w: number): V3 => [r * Math.cos(a) - w * Math.sin(a), 2.1 + r * Math.sin(a) + w * Math.cos(a), 4.2];
      panel(KEY, [blade(0.1, 0.07), blade(0.75, 0.13), blade(1.27, 0.06), blade(1.27, -0.06), blade(0.75, -0.1), blade(0.1, -0.07)]);
      panel(FLAME, [blade(1.08, 0.09), blade(1.27, 0.06), blade(1.27, -0.06), blade(1.08, -0.07)]);
    }
    const [tip, collar] = [at([0, 2.1, 4.62]), hoop(4.2, 0.23).map(at)];
    for (let i = 0; i < collar.length; i++) poly(c, VERMILION, [collar[i], collar[(i + 1) % collar.length], tip]);
    disc(c, FLAME, tip[0], tip[1], 3.4);
  };

  // Back to front.
  tailplane(-1);
  wing(-1);
  wingStruts(-1);
  floatStruts(-1);
  float(-1);
  for (const z of [2.5, -1.1]) rod(SAND, 5, [-1.3, 0.36, z], [1.5, 0.36, z]);
  const fin: V3[] = [[0, 3.05, -3.3], [0, 3.75, -4.25], [0, 4.95, -5], [0, 5.08, -5.4], [0, 4.85, -5.9], [0, 2.72, -5.85], [0, 2.6, -5.4]];
  add([fin.map(at)], () => {
    panel(PETROL, fin);
    panel(VERMILION, [[0, 4.3, -4.6], [0, 4.62, -4.8], [0, 4.62, -5.89], [0, 4.3, -5.88]]);
    score(LAGOON, 3, [0, 4.98, -5.36], [0, 2.8, -5.36]);
  });
  hull(FUSELAGE, CABIN, 0, (i, j) => (j < 6 ? CABIN_INKS[j] : i === WINDSCREEN ? '#8fd0cf' : i === SHADED ? SAND : IVORY), cabinTrim);
  add([], propeller);
  floatStruts(1);
  float(1);
  tailplane(1);
  wing(1);
  wingStruts(1);

  c.strokeStyle = PAPER;
  c.lineWidth = 12;
  for (const { edge } of pieces) {
    trace(c, edge);
    c.stroke();
  }
  for (const { edge, draw } of pieces) {
    trace(c, edge);
    c.strokeStyle = KEY;
    c.lineWidth = 5;
    c.stroke();
    draw();
  }
}

// ---------------------------------------------------------------------------
// Westbound: Cedar Harbour at sunrise

const SUN_X = 384;
const SHORE = 712;

/** A snow summit, w wide to either side at its base. Its face toward the sun is the lit one. */
function peak(c: Ctx, x: number, y: number, w: number): void {
  const [SNOW, SHADE, ROCK] = ['#fff4dc', '#649fae', '#2a6779'];
  const [h, sunward] = [SHORE - y, x < SUN_X ? 1 : -1];
  const on = (u: number, t: number): P => [x + sunward * w * u, y + h * t];
  const flank = (d: number) => ([[0.13, 0.2], [0.32, 0.38], [0.45, 0.6], [0.78, 0.8], [1, 1]] as const).map(([u, t]) => on(d * u, t));
  const lee = flank(-1);
  poly(c, SNOW, [on(0, 0), ...flank(1), ...[...lee].reverse()]);
  poly(c, SHADE, [on(0, 0), ...lee, on(0.12, 1), on(-0.16, 0.8), on(0.1, 0.62), on(-0.1, 0.46), on(0.05, 0.3), on(-0.04, 0.16)]);
  const cuts = (d: number, n: number, wide: number) => times(n, (i): Cut => {
    const [t, u] = [0.2 + (0.6 * i) / n, d * (0.2 + 0.55 * spread(i + 3)[0])];
    return [...on(u * t, t), ...on(u * (t + 0.16) * 1.1, t + 0.17), wide];
  });
  engrave(c, SHADE, cuts(1, 13, 6));
  engrave(c, ROCK, cuts(-1, 15, 6));
}

function fir(x: number, top: number, base: number, half: number): string {
  const side = (d: number) => times(8, (i) => {
    const tier = Math.floor(i / 2) + 1;
    return `${x + (d * half * tier * (i % 2 ? 0.5 : 1)) / 4},${top + ((base - top) * tier) / 4.3}`;
  });
  return `M${x},${top} L${side(1).join(' L')} L${x},${base} L${side(-1).reverse().join(' L')} Z`;
}

/** A glass tower with a raked roof, the dawn caught on the face it turns to the sun. */
function glassTower(c: Ctx, x: number, w: number, top: number, rake: number): void {
  const [y0, y1] = [top + Math.max(0, rake), top + Math.max(0, -rake)];
  const d = `M${x},${y0} L${x + w},${y1} V${SHORE + 2} H${x} Z`;
  const [corner, east] = [x + w * (x < SUN_X ? 0.36 : 0.64), x < SUN_X];
  fill(c, '#69b8b0', d);
  inside(c, d, () => {
    box(c, '#155a68', east ? x : corner, top, east ? corner - x : x + w - corner, 150);
    box(c, '#ffdc8c', east ? x + w - 6 : x, top, 6, 150);
    line(c, 'rgba(255,244,214,0.55)', 1.5, times(18, (i) => `M${x},${y0 + 8 + i * 8} L${corner},${top + 11 + i * 8} L${x + w},${y1 + 8 + i * 8}`).join(' '));
  });
  line(c, '#0c4350', 2.4, `M${x},${SHORE} V${y0} L${x + w},${y1} V${SHORE}`);
}

/** The Narrows bridge from side to side of the picture, its two towers at REACH from the middle. */
function narrowsBridge(c: Ctx): void {
  const [GREEN, LIT, REACH, CROWN] = ['#07573f', '#4fc08a', 272, 578];
  const out = (x: number) => Math.abs(x - SUN_X) / REACH;
  const cable = (x: number) => (out(x) <= 1 ? 706 - (706 - CROWN) * out(x) ** 2 : CROWN + 124 * ((out(x) - 1) / 0.31) ** 0.86);
  const deck = (x: number) => 726 + 7 * out(x) ** 2;
  const run = (y: (x: number) => number, step = 8) => `M${times((RIGHT - LEFT) / step + 1, (i) => `${LEFT + i * step},${y(LEFT + i * step).toFixed(1)}`).join(' L')}`;

  line(c, GREEN, 2, times(55, (i) => LEFT + 5 + i * 13).map((x) => `M${x},${cable(x)} V${deck(x)}`).join(' '));
  for (const x of [SUN_X - REACH, SUN_X + REACH]) {
    box(c, '#f3dfb8', x - 21, 774, 42, 12);
    box(c, '#8fa79c', x - 21, 781, 42, 6);
    const at = (d: number, y: number) => `${x + d * (9 + ((y - CROWN) / 200) * 6)},${y}`;
    const brace = (a: number, b: number) => `M${at(-1, a)} L${at(1, b)} M${at(1, a)} L${at(-1, b)} M${at(-1, b)} L${at(1, b)}`;
    line(c, GREEN, 3.4, [brace(588, 632), brace(632, 678), brace(738, 772)].join(' '));
    line(c, GREEN, 8.5, `M${at(-1, 776)} L${at(-1, CROWN)} M${at(1, 776)} L${at(1, CROWN)} M${at(-1, CROWN + 4)} L${at(1, CROWN + 4)}`);
    line(c, LIT, 2.6, `M${at(-1.12, 774)} L${at(-1.12, CROWN)} M${at(0.88, 774)} L${at(0.88, CROWN)}`);
  }
  line(c, GREEN, 6, run(cable));
  line(c, LIT, 1.8, run((x) => cable(x) - 1.4));
  line(c, GREEN, 11, run(deck));
  line(c, LIT, 3, run((x) => deck(x) - 4));
  line(c, LIT, 1.4, run((x) => deck(x) + (Math.round((x - LEFT) / 8) % 2 ? 4 : 0)));
}

function gull(c: Ctx, x: number, y: number, k: number, turn: number): void {
  const wings = 'M-34,-9 C-24,-18 -9,-13 0,-1 C8,-15 23,-22 38,-17 C25,-12 11,-3 5,7 Q0,11 -6,6 C-12,-2 -22,-8 -34,-9 Z';
  place(c, x, y, k, turn, () => {
    line(c, KEY, 4, wings);
    fill(c, PAPER, wings);
    engrave(c, KEY, [[38, -17, 21, -15, 5], [-34, -9, -20, -11, 5]]);
    fill(c, '#ff9a2e', 'M-4,8 L-13,14 L-7,4 Z');
  });
}

function cedarHarbour(c: Ctx): void {
  sky(c, '#083d4c', SUN_X, 652, [[560, '#0e5864'], [452, '#217d83'], [350, '#5ea89a'], [262, '#efc474'], [184, '#ffdc92'], [104, '#fff5d6']]);
  engrave(c, '#8fc4ae', [[34, 398, 134, 398, 7], [28, 410, 98, 410, 5], [648, 398, 760, 398, 7], [676, 411, 752, 411, 5], [470, 246, 566, 246, 5]]);
  engrave(c, '#fff0c4', [[210, 588, 336, 588, 6], [232, 600, 312, 600, 4], [446, 598, 566, 598, 6], [470, 610, 540, 610, 4]]);

  peak(c, 236, 604, 136);
  peak(c, 536, 598, 142);
  peak(c, 736, 556, 150);
  peak(c, 36, 566, 130);
  peak(c, 104, 526, 172);
  peak(c, 672, 502, 190);
  const wood = (ink: string, n: number, low: number, high: number, half: number) => fill(c, ink, times(n, (i) => {
    const x = LEFT + ((RIGHT - LEFT) * (i + 0.2 + 0.6 * spread(i)[0])) / n;
    return fir(x, low - high * Math.max(0, (Math.abs(x - SUN_X) - 150) / 206) - 9 * spread(i + 2)[1], SHORE + 8, half);
  }).join(' '));
  wood('#2f7f80', 58, 694, 40, 11);
  for (const [x, w, top, rake] of [
    [206, 30, 654, 8], [240, 28, 628, -8], [274, 34, 606, 12], [452, 32, 612, -12], [490, 30, 634, 8], [526, 34, 652, -7],
    [312, 28, 636, -7], [418, 30, 640, 8], [346, 30, 616, 10], [382, 34, 594, -14],
  ] as const) glassTower(c, x, w, top, rake);
  wood('#0a4a50', 44, 706, 34, 13);

  box(c, '#2f9696', LEFT, SHORE, RIGHT - LEFT, 90);
  box(c, '#17737c', LEFT, 750, RIGHT - LEFT, 60);
  engrave(c, '#a5dccb', strew(26, SHORE + 6, 762, 84, 4));
  engrave(c, '#0c5865', strew(26, 744, 790, 96, 5));
  engrave(c, '#ffe6a0', glints(SUN_X, SHORE + 7, 788, 210, 96, 9, 8));
  narrowsBridge(c);
  fill(c, PAPER, 'M236,778 V742 L258,778 Z M232,778 V750 L218,778 Z');
  fill(c, VERMILION, 'M212,781 H262 L254,790 H220 Z');

  fill(c, '#063746', `M${LEFT},796 Q117,784 206,794 T384,793 T562,794 T${RIGHT},792 V${FOOT} H${LEFT} Z`);
  engrave(c, '#0c5362', strew(20, 912, 990, 120, 4));
  for (const [x, y, k, turn] of [[86, 250, 1.15, -0.1], [146, 214, 0.72, 0.08], [66, 330, 0.62, 0.05], [676, 262, 0.95, -0.2], [626, 226, 0.6, 0.02], [58, 474, 0.6, -0.12]]) {
    gull(c, x, y, k, turn);
  }
}

// ---------------------------------------------------------------------------
// Eastbound: Saint-Azur at sunset

const BOARDS = 716;
const [DUSK, GOLD, AQUA] = ['#2a1550', '#ffc84f', '#35c0b5'];

/** A brick tower in three setbacks under a copper crown, lit from the left where the sun is. */
function decoTower(c: Ctx, x: number, w: number, top: number, cols: number): void {
  const [BODY, LIT, DARK] = ['#cf3a2c', '#ff7a4c', '#7d1a38'];
  const [mid, tall] = [x + w / 2, BOARDS - top];
  c.save();
  c.lineCap = 'butt';
  for (const [share, drop] of [[1, 0.36], [0.76, 0.17], [0.48, 0.04]]) {
    const [half, y] = [(w * share) / 2, top + tall * drop];
    const d = `M${mid - half},${y} H${mid + half} V${BOARDS} H${mid - half} Z`;
    line(c, DUSK, 3, d);
    fill(c, BODY, d);
    box(c, DARK, mid + half * 0.42, y, half * 0.58, BOARDS - y);
    box(c, LIT, mid - half, y, 3.4, BOARDS - y);
    // Piers run the whole height, with the lit windows stacked between them.
    const n = Math.max(2, Math.round(cols * share));
    const bay = (i: number) => mid - half + 4 + ((2 * half - 7) * i) / n;
    line(c, DARK, 1.6, times(n + 1, (i) => `M${bay(i)},${y + 5} V${BOARDS}`).join(' '));
    c.setLineDash([6, 6.5]);
    line(c, '#ffdb80', 3.6, times(n, (i) => `M${bay(i + 0.5)},${y + 11 + (i % 2) * 12.5} V${BOARDS}`).join(' '));
    c.setLineDash([]);
    box(c, PAPER, mid - half - 1.5, y - 2, half * 2 + 3, 4);
    fill(c, AQUA, `M${mid - half},${y - 2} L${mid - half * 0.7},${y - 7} H${mid + half * 0.7} L${mid + half},${y - 2} Z`);
  }
  c.restore();
  const cap = top + tall * 0.04;
  fill(c, AQUA, `M${mid - w * 0.17},${cap - 6} L${mid},${top - 12} L${mid + w * 0.17},${cap - 6} Z`);
  line(c, PAPER, 2.4, `M${mid},${top - 10} V${top - 26}`);
}

function ferrisWheel(c: Ctx, x: number, y: number, r: number): void {
  const on = (i: number, n: number, d: number): P => [x + Math.cos((i * TAU) / n) * d, y + Math.sin((i * TAU) / n) * d];
  const hoop = (wide: number, d: number) => line(c, DUSK, wide, `M${x + d},${y} A${d},${d} 0 1 1 ${x - d},${y} A${d},${d} 0 1 1 ${x + d},${y}`);
  line(c, DUSK, 8, `M${x - r * 0.5},${BOARDS} L${x},${y} L${x + r * 0.5},${BOARDS}`);
  line(c, DUSK, 2.2, times(16, (i) => `M${x},${y} L${on(i, 16, r)}`).join(' '));
  line(c, DUSK, 2, `M${times(48, (i) => on(i, 48, i % 2 ? r : r * 0.86)).join(' L')} Z`);
  for (const [wide, d] of [[3.4, r * 0.86], [6.5, r], [2.4, r * 0.4]]) hoop(wide, d);
  for (let i = 0; i < 12; i++) {
    const [u, v] = on(i + 0.5, 12, r);
    const car = `M${u - 7.5},${v + 2} H${u + 7.5} V${v + 8} Q${u + 7},${v + 14} ${u},${v + 14} Q${u - 7},${v + 14} ${u - 7.5},${v + 8} Z`;
    line(c, DUSK, 4, car);
    fill(c, [FLAME, PAPER, AQUA][i % 3], car);
    fill(c, DUSK, `M${u - 9},${v + 3} Q${u},${v - 8} ${u + 9},${v + 3} Z`);
  }
  for (let i = 0; i < 24; i++) disc(c, '#fff3c0', ...on(i, 24, r), 3.3);
  disc(c, DUSK, x, y, 13);
  engrave(c, '#fff3c0', fan(x, y, 2, 12, 0, (TAU * 7) / 8, 8, 4));
}

/** The boardwalk along the head of the beach, with its lamps, tents and railing. */
function boardwalk(c: Ctx): void {
  line(c, DUSK, 5, times(20, (i) => `M${LEFT + 12 + i * 37},${BOARDS + 4} V${BOARDS + 24}`).join(' '));
  for (const [x, stripe] of [[272, VERMILION], [326, '#1c9f9d'], [444, VERMILION]] as const) {
    box(c, DUSK, x - 17, BOARDS - 22, 34, 22);
    box(c, '#ffdb80', x - 6, BOARDS - 16, 12, 16);
    fill(c, PAPER, `M${x - 24},${BOARDS - 20} L${x},${BOARDS - 46} L${x + 24},${BOARDS - 20} Z`);
    fill(c, stripe, [[-24, -14], [-5, 5], [14, 24]].map(([a, b]) => `M${x},${BOARDS - 46} L${x + a},${BOARDS - 20} H${x + b} Z`).join(' '));
    line(c, DUSK, 2, `M${x},${BOARDS - 46} V${BOARDS - 58}`);
    fill(c, stripe, `M${x},${BOARDS - 59} L${x + 13},${BOARDS - 54} L${x},${BOARDS - 50} Z`);
  }
  for (const x of [50, 236, 384, 500, 640]) {
    line(c, DUSK, 3, `M${x},${BOARDS} V${BOARDS - 38}`);
    disc(c, DUSK, x, BOARDS - 41, 7);
    disc(c, '#fff3c0', x, BOARDS - 41, 4.8);
  }
  line(c, DUSK, 1.8, `M${LEFT},${BOARDS - 12} H${RIGHT} ${times(60, (i) => `M${LEFT + i * 12},${BOARDS - 12} V${BOARDS}`).join(' ')}`);
  box(c, DUSK, LEFT, BOARDS, RIGHT - LEFT, 10);
  box(c, '#ff9d55', LEFT, BOARDS, RIGHT - LEFT, 3.6);
}

function parasol(c: Ctx, x: number, y: number, k: number, ink: string): void {
  place(c, x, y, k, -0.14, () => {
    engrave(c, '#c97b3a', [[-8, 21, 34, 21, 6]]);
    line(c, DUSK, 2.4, 'M0,0 V21');
    fill(c, ink, 'M-19,2 C-17,-17 17,-17 19,2 Z');
    fill(c, PAPER, 'M-8,2 C-8,-6 -4,-12 0,-12.4 C4,-12 8,-6 8,2 Z');
  });
}

function saintAzur(c: Ctx): void {
  sky(c, '#2b1a58', SUN_X, 548, [[474, '#432370'],[380, '#6a2c84'], [296, '#a83f8d'], [214, GOLD], [168, '#ffdc7c']]);
  engrave(c, '#ff9f5a', [[196, 604, 372, 604, 9], [236, 620, 330, 620, 6], [404, 636, 590, 636, 9], [440, 652, 548, 652, 6], [214, 664, 330, 664, 6]]);
  engrave(c, '#d65b94', [[34, 566, 130, 566, 7], [598, 330, 752, 330, 8], [636, 344, 744, 344, 5], [28, 300, 124, 300, 7], [40, 313, 108, 313, 5]]);

  // The lake beyond the pier, under the sun.
  box(c, '#7d2c80', LEFT, 688, RIGHT - LEFT, 60);
  engrave(c, '#c9518f', strew(16, 692, 712, 90, 4));
  engrave(c, '#ffe08a', glints(SUN_X - 10, 692, 712, 210, 150, 4, 6));
  for (const [x, w, top, cols] of [[474, 48, 640, 4], [712, 60, 566, 5], [566, 50, 628, 4], [518, 54, 610, 4], [606, 56, 604, 4], [656, 68, 474, 5]] as const) {
    decoTower(c, x, w, top, cols);
  }
  ferrisWheel(c, 142, 625, 76);

  fill(c, '#ffcb62', `M${LEFT},722 H${RIGHT} V810 H${LEFT} Z`);
  engrave(c, '#ffe6a2', strew(20, 734, 758, 90, 5));
  engrave(c, '#e79a45', strew(18, 736, 762, 60, 3));
  boardwalk(c);
  const PARASOLS = [[84, 738, FLAME], [150, 742, AQUA], [226, 738, '#e23c6d'], [302, 743, FLAME], [402, 739, AQUA], [474, 744, '#e23c6d'], [560, 737, FLAME], [624, 740, AQUA], [694, 735, '#e23c6d']] as const;
  PARASOLS.forEach(([x, y, ink], i) => parasol(c, x, y, i % 2 ? 0.86 : 0.74, ink));

  // The surf comes in at a slant, over bright shallows, into the deep.
  const wave = (y: number) => `M${LEFT},${y + 6} C190,${y - 8} 300,${y + 12} 430,${y + 2} S650,${y - 14} ${RIGHT},${y - 10}`;
  const water = (ink: string, y: number) => fill(c, ink, `${wave(y)} V${FOOT} H${LEFT} Z`);
  water(PAPER, 764);
  water('#22aeb0', 769);
  engrave(c, '#a8ece0', strew(20, 774, 790, 80, 4));
  water('#4a3c9c', 787);
  water('#271650', 794);
  engrave(c, '#46297a', strew(20, 912, 990, 120, 4));
}

// ---------------------------------------------------------------------------
// The sheet

/** Where the ink missed the paper, and the grain of the block along it. */
function wear(c: Ctx): void {
  engrave(c, 'rgba(255,243,217,0.09)', strew(64, TOP, FOOT, 210, 2.2));
  c.beginPath();
  for (let i = 0; i < 260; i++) {
    const [u, v] = spread(i);
    const [x, y, r] = [LEFT + u * (RIGHT - LEFT), TOP + v * (FOOT - TOP), 0.5 + ((i * 7) % 5) * 0.17];
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, TAU);
  }
  c.fillStyle = 'rgba(255,243,217,0.36)';
  c.fill();
}

/**
 * Westwind Air's poster over the whole of a 768 by 1024 canvas, opaque when done: Cedar Harbour for the westbound flight, and
 * Saint-Azur for the eastbound. Anton and Rajdhani must have loaded; the names are fitted to their room in any other face.
 */
export function drawWestwindPoster(c: CanvasRenderingContext2D, westbound: boolean): void {
  c.save();
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.shadowColor = 'transparent';
  c.setLineDash([]);
  c.lineDashOffset = 0;
  c.lineCap = c.lineJoin = 'round';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';

  box(c, PAPER, 0, 0, W, H);
  c.save();
  c.beginPath();
  c.rect(LEFT, TOP, RIGHT - LEFT, FOOT - TOP);
  c.clip();
  if (westbound) cedarHarbour(c);
  else saintAzur(c);
  wear(c);
  // The near wing climbs into one top corner, and the airline's name has the other.
  seaplane(c, westbound
    ? { x: 395, y: 414, k: 58, course: 1, round: 0.7, below: 0.384, tilt: 0.21 }
    : { x: 384, y: 428, k: 57, course: -1, round: 0.63, below: 0.454, tilt: 0.157 });
  c.restore();

  c.strokeStyle = PAPER;
  c.lineWidth = 2.5;
  c.strokeRect(LEFT + 9, TOP + 9, RIGHT - LEFT - 18, FOOT - TOP - 18);
  brand(c, westbound ? 56 : 412, 58, westbound ? '#ffb43c' : AQUA);
  caption(c, westbound ? 'CEDAR HARBOUR' : 'SAINT-AZUR', westbound ? '#1c8088' : '#c33a83', GOLD);
  c.restore();
}
