// The four screenprints in Tideglass's round gallery, across from the projected orcas: a mother and calf under the peaks of
// Glass Inlet, a rockfish in the bull kelp, a giant Pacific octopus and a sea nettle at dusk. One sheet, two by two.
//
// Every print is drawn in its own W by H px. The paper runs on PAD px past what panel() shows, so that the smaller mips mix a
// print's edge with its own paper. Animals are cut as outlines and scored with tapering burin strokes; the seas behind them are
// flat inks that meet in a halftone.

import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { bakedSheet, canvas, toTexture } from '../textures/misc';

const W = 768;
const H = 960;
const PAD = 8;
/** The picture's frame. The title stands on the paper below it. */
const [LEFT, TOP, RIGHT, FOOT] = [28, 28, 740, 812];
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
type Dot = readonly [x: number, y: number, r: number];
/** A burin stroke: from, to, how far its middle bows to the right of its course, and its width there. */
type Cut = readonly [x0: number, y0: number, x1: number, y1: number, bow: number, wide: number];
/** A point on a line, the normal to the right of its course, and how far along it is (0 to 1). */
interface Rib { x: number; y: number; nx: number; ny: number; t: number }
type Along = (t: number) => number;

const times = <V>(n: number, make: (i: number) => V): V[] => Array.from({ length: n }, (_, i) => make(i));

// ---------------------------------------------------------------------------
// The press

function place(c: Ctx, x: number, y: number, turn: number, k: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(k, k);
  draw();
  c.restore();
}

/** An outline in one ink, with a key line left standing round it if asked. */
function shape(c: Ctx, d: string, ink: string, key = '', wide = 4): void {
  const p = new Path2D(d);
  if (key) {
    c.strokeStyle = key;
    c.lineWidth = wide * 2;
    c.stroke(p);
  }
  c.fillStyle = ink;
  c.fill(p);
}

function line(c: Ctx, d: string, ink: string, wide: number): void {
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke(new Path2D(d));
}

function inside(c: Ctx, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

function poly(c: Ctx, ink: string, p: readonly P[]): void {
  c.beginPath();
  for (const [x, y] of p) c.lineTo(x, y);
  c.fillStyle = ink;
  c.fill();
}

function oval(c: Ctx, ink: string, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
  c.fillStyle = ink;
  c.fill();
}

function dots(c: Ctx, ink: string, list: readonly Dot[]): void {
  c.beginPath();
  for (const [x, y, r] of list) {
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, TAU);
  }
  c.fillStyle = ink;
  c.fill();
}

function engrave(c: Ctx, ink: string, cuts: readonly Cut[]): void {
  c.beginPath();
  for (const [x0, y0, x1, y1, bow, wide] of cuts) {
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

/** `n` strokes out from a point, between two radii and two angles. */
const fan = (x: number, y: number, r0: number, r1: number, a0: number, a1: number, n: number, wide: number, bow = 0): Cut[] => times(n, (i) => {
  const a = a0 + ((a1 - a0) * i) / Math.max(1, n - 1);
  const [u, v] = [Math.cos(a), Math.sin(a)];
  return [x + u * r0, y + v * r0, x + u * r1, y + v * r1, bow, wide];
});

/** `n` level strokes strewn between two heights. */
const strew = (rng: Rng, n: number, y0: number, y1: number, long: number, wide: number): Cut[] => times(n, () => {
  const [x, y, l] = [rng.range(LEFT - 20, RIGHT), rng.range(y0, y1), long * rng.range(0.4, 1.3)];
  return [x, y, x + l, y, rng.range(-2, 2), wide * rng.range(0.6, 1.2)];
});

/** A smooth line through the points. */
function spine(p: readonly P[], per = 14): Rib[] {
  const last = p.length - 1;
  return times(last * per + 1, (i) => {
    const k = Math.min(last - 1, Math.floor(i / per));
    const s = i / per - k;
    const [a, b, c, d] = [p[Math.max(0, k - 1)], p[k], p[k + 1], p[Math.min(last, k + 2)]];
    const axis = (j: 0 | 1): P => {
      const [u, v, w] = [c[j] - a[j], 2 * a[j] - 5 * b[j] + 4 * c[j] - d[j], 3 * (b[j] - c[j]) + d[j] - a[j]];
      return [b[j] + (s / 2) * (u + s * (v + s * w)), u + s * (2 * v + 3 * s * w)];
    };
    const [[x, tx], [y, ty]] = [axis(0), axis(1)];
    const l = Math.hypot(tx, ty) || 1;
    return { x, y, nx: -ty / l, ny: tx / l, t: i / (last * per) };
  });
}

/** A band along a line between two offsets from it, which change on the way; the same to both sides if only one is given. */
function ribbon(c: Ctx, ink: string, r: readonly Rib[], a: Along, b: Along = (t) => -a(t)): void {
  const edge = (f: Along) => r.map((q): P => [q.x + q.nx * f(q.t), q.y + q.ny * f(q.t)]);
  poly(c, ink, [...edge(a), ...edge(b).reverse()]);
}

/** Flat inks, each from its height down to the foot of the picture: a swell for an edge, and a halftone `fade` px deep above it. */
function seas(c: Ctx, inks: ReadonlyArray<readonly [y: number, ink: string]>, swell: number, fade = 45): void {
  const rows = Math.round(fade / 5);
  inks.forEach(([y, ink], i) => {
    const edge = (x: number) => y + swell * (Math.sin(x / 97 + y) + 0.5 * Math.sin(x / 41 + i));
    poly(c, ink, [...times(90, (k): P => [LEFT + k * 8, edge(LEFT + k * 8)]), [RIGHT, FOOT], [LEFT, FOOT]]);
    dots(c, ink, times(rows * 73, (k): Dot => {
      const row = Math.floor(k / 73);
      const x = LEFT + (k % 73) * 10 + (row % 2) * 5;
      return [x, edge(x) - row * 5, 3.7 * (1 - row / rows)];
    }));
  });
}

/** Small fish: the nose, the length, and the way from nose to tail. */
function school(c: Ctx, ink: string, fish: ReadonlyArray<readonly [x: number, y: number, long: number, turn: number]>): void {
  engrave(c, ink, fish.flatMap(([x, y, l, a]): Cut[] => {
    const [u, v] = [Math.cos(a) * l, Math.sin(a) * l];
    const fluke = (s: number): Cut => [x + u * 0.88, y + v * 0.88, x + u * 1.24 - v * s, y + v * 1.24 + u * s, 0, l * 0.09];
    return [[x, y, x + u, y + v, 0, l * 0.27], fluke(0.15), fluke(-0.15)];
  }));
}

function bubbles(c: Ctx, ink: string, list: readonly Dot[]): void {
  c.strokeStyle = ink;
  for (const [x, y, r] of list) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.lineWidth = 1 + r * 0.1;
    c.stroke();
  }
  engrave(c, ink, list.map(([x, y, r]) => [x - r * 0.62, y + r * 0.05, x - r * 0.05, y - r * 0.62, -r * 0.16, r * 0.24]));
}

function anemone(c: Ctx, x: number, y: number, s: number, ink: string, lit: string): void {
  shape(c, `M${x - s * 0.36},${y} L${x - s * 0.44},${y + s * 1.5} L${x + s * 0.44},${y + s * 1.5} L${x + s * 0.36},${y} Z`, ink);
  engrave(c, ink, fan(x, y, 0, s * 1.08, -Math.PI, 0, 15, s * 0.2, s * 0.07));
  engrave(c, lit, fan(x, y - s * 0.06, s * 0.16, s * 0.92, -2.95, -0.19, 12, s * 0.12, -s * 0.06));
}

// ---------------------------------------------------------------------------
// 0. Home Water: a mother and her calf under the peaks of Glass Inlet

const SEA = 398;
const ORCA = '#081726';
const SNOW = '#fbf4e0';
const [SLATE, ROCK] = ['#5b8fa6', '#2b5b76'];

// An orca, nose at the origin and tail to the right. She is a cow, so her dorsal fin is short and hooked; her flukes lie flat,
// and are seen a little from above.
const BACK = 'M0,10 C4,-8 18,-20 38,-30 C80,-58 150,-82 225,-82 C330,-82 430,-50 500,-6 C530,12 552,26 572,40';
const KEEL = 'M0,20 C28,35 58,48 58,48 C115,74 210,82 300,76 C370,72 420,58 470,50';
const BODY = `${BACK} L566,60 C540,50 510,46 470,50 C420,58 370,72 300,76 C210,82 115,74 58,48 C28,35 4,28 0,10 Z`;
const DORSAL = 'M222,-72 C250,-104 270,-142 308,-164 C300,-138 298,-104 326,-66 Z';
const FLUKES = 'M548,30 C580,30 612,18 648,18 C638,34 622,46 606,54 C616,70 618,92 606,118 C592,96 574,74 546,56 Z';
const FLIPPER = 'M138,44 C130,76 140,120 172,143 C196,158 222,146 220,120 C218,94 206,72 192,54 Z';
const BELLY = 'M-6,12 C20,20 44,25 66,22 C84,34 112,44 150,50 C200,56 240,58 276,56 C320,52 350,34 386,20 C416,9 446,8 466,14 C444,22 428,32 420,44 C450,40 500,40 540,48 L560,100 L-10,100 Z';
const SADDLE = 'M300,-90 L330,-74 C362,-72 396,-60 422,-40 C396,-46 372,-44 354,-32 C348,-50 330,-64 296,-72 Z';

function orca(c: Ctx, x: number, y: number, turn: number, k: number, white: string, rim: string): void {
  place(c, x, y, turn, k, () => {
    place(c, -30, 2, 0.12, 0.94, () => shape(c, FLIPPER, '#123247', rim, 2));
    for (const part of [FLUKES, DORSAL, BODY]) shape(c, part, ORCA, rim, 3);
    for (const part of [FLUKES, DORSAL]) shape(c, part, ORCA);
    inside(c, BODY, () => {
      // The burin follows the back round the body: its own line, flattened step by step.
      c.setLineDash([74, 7, 30, 5, 48, 9]);
      for (const f of [0.93, 0.86, 0.78, 0.69, 0.59, 0.48, 0.36]) {
        c.save();
        c.scale(1, f);
        line(c, BACK, '#36657b', 2.2);
        c.restore();
      }
      shape(c, SADDLE, '#86a7b1');
      shape(c, BELLY, white);
      for (const f of [0.95, 0.89, 0.82]) {
        c.save();
        c.scale(1, f);
        line(c, KEEL, '#7d9fa3', 1.7);
        c.restore();
      }
    });
    oval(c, white, 93, -20, 32, 12.5, -0.24);
    oval(c, '#5d8798', 60, 1, 5.2, 4.4);
    oval(c, ORCA, 60, 1, 3.2);
    engrave(c, SNOW, [[57, -2, 60, -1, 0, 1.6]]);
    engrave(c, '#36657b', [[250, -86, 300, -150, -5, 3.4], [268, -84, 299, -134, -4, 2.8], [288, -82, 298, -116, -2, 2.4], [566, 48, 602, 104, -4, 3], [570, 42, 632, 24, 3, 3]]);
    shape(c, FLIPPER, ORCA, rim, 1.5);
    engrave(c, '#36657b', [[156, 62, 186, 142, 9, 3], [168, 62, 202, 138, 7, 3], [180, 64, 212, 126, 4, 2.6]]);
  });
}

/** A summit lit from the west, its flanks scored down the fall line. */
function peak(c: Ctx, rng: Rng, x: number, y: number, west: number, east: number): void {
  const on = (t: number, w: number): P => [x + w * t, y + (SEA - y) * t ** 0.86];
  const flank = (w: number) => times(8, (i): P => on((i + 1) / 8, w * rng.range(0.94, 1.06)));
  const lee = flank(east);
  const arete = times(8, (i): P => on((i + 1) / 8, east * (i % 2 ? 0.3 : 0.05)));
  poly(c, SNOW, [...flank(-west).reverse(), [x, y], ...lee]);
  poly(c, SLATE, [[x, y], ...lee, ...arete.reverse()]);
  const score = (w: number, n: number, wide: number) => times(n, (): Cut => {
    const [t, u] = [rng.range(0.1, 0.74), rng.range(0.34, 0.9)];
    return [...on(t, w * u), ...on(t + rng.range(0.08, 0.2), w * (u + 0.05)), 2, wide * rng.range(0.5, 1.3)];
  });
  engrave(c, SLATE, score(-west, 30, 6.5));
  engrave(c, ROCK, score(east, 34, 5));
  engrave(c, SNOW, score(east, 9, 4));
}

function firs(c: Ctx, rng: Rng, ink: string, tall: (x: number) => number): void {
  for (let x = LEFT - 4; x < RIGHT + 8; x += rng.range(8, 14)) {
    const h = tall(x) * rng.range(0.72, 1.15);
    const boughs = (d: number) => times(10, (i): P => {
      const tier = (Math.floor(i / 2) + 1) / 5;
      return [x + d * (2 + h * 0.19 * tier) * (i % 2 ? 0.5 : 1), SEA - h + h * 0.92 * tier];
    });
    poly(c, ink, [[x, SEA - h], ...boughs(1), [x + 2, SEA + 6], [x - 2, SEA + 6], ...boughs(-1).reverse()]);
  }
}

function homeWater(c: Ctx, rng: Rng): void {
  seas(c, [[8, '#8fbcc0'], [96, '#bcd3bf'], [174, '#f2dcae'], [262, '#f3bf8f']], 6);
  oval(c, '#e8633f', 548, 140, 58);
  engrave(c, '#f2dcae', [[474, 158, 590, 158, 1, 5], [510, 172, 628, 172, -1, 5], [492, 186, 584, 186, 0, 4]]);
  peak(c, rng, 430, 172, 190, 200);
  peak(c, rng, 668, 134, 210, 180);
  peak(c, rng, 196, 72, 230, 270);
  seas(c, [[314, '#86b3b4'], [350, '#d5e5d3']], 5);
  engrave(c, '#86b3b4', strew(rng, 16, 358, 388, 120, 3));
  // The woods stand back from the middle, where her fin comes up.
  const wood = (x: number, low: number, high: number) => low + high * Math.max(0, (Math.abs(x - 396) - 140) / 230) ** 1.5;
  firs(c, rng, '#3c7480', (x) => wood(x, 13, 176));
  firs(c, rng, '#103a4a', (x) => wood(x, 7, 124));

  seas(c, [[SEA, '#6cc2b6']], 2, 0);
  seas(c, [[462, '#48a7a6'], [556, '#2f8a95'], [660, '#206f83'], [752, '#17566d']], 7);
  for (const [x, w, lean] of [[120, 34, -90], [300, 60, -40], [470, 40, 30], [600, 70, 90]]) {
    poly(c, 'rgba(240,252,222,0.13)', [[x, SEA], [x + w, SEA], [x + w * 2.4 + lean, FOOT], [x - w + lean, FOOT]]);
  }
  engrave(c, '#bfe9d6', strew(rng, 34, 408, 446, 70, 3.4));
  engrave(c, '#1a6076', strew(rng, 40, 680, 806, 80, 3));
  const lap = times(90, (i) => `${i ? 'L' : 'M'}${LEFT + i * 8},${(SEA + 3 * Math.sin(i / 4.6) + 1.6 * Math.sin(i / 1.7)).toFixed(1)}`).join(' ');
  line(c, lap, SNOW, 5);

  orca(c, 84, 478, 0.06, 0.95, SNOW, '#c9eedb');
  // A calf's patches are apricot for its first year.
  orca(c, 268, 672, 0.11, 0.5, '#f6c48f', '#a5dccf');
  // The sea closing round her fin.
  engrave(c, SNOW, [[280, 401, 410, 401, 2, 8], [262, 411, 350, 410, 2, 4], [356, 411, 446, 409, -2, 4]]);
  school(c, '#f3a077', [[66, 706, 34, 0.1], [116, 690, 30, 0.02], [98, 730, 36, 0.12], [152, 716, 32, 0.08], [60, 758, 32, 0.02], [138, 752, 36, 0.1], [186, 744, 30, 0.14], [104, 782, 32, 0.06]]);
  bubbles(c, '#c9eedb', [[252, 640, 6], [240, 622, 4], [262, 612, 3], [74, 446, 6], [60, 428, 4]]);
}

// ---------------------------------------------------------------------------
// 1. Swaying Forest: bull kelp streaming in the current, and a rockfish holding its place against it

const REEF = '#152d2b';
interface KelpInks { key: string; stem: string; blade: string; fold: string }

/** Bull kelp: one long stipe that thickens to a single float, and all its blades from the crown of that. */
function bullKelp(c: Ctx, rng: Rng, foot: P, float: P, bend: number, long: number, ink: KelpInks): void {
  const [[fx, fy], [x, y], s] = [foot, float, long / 330];
  for (let i = 0; i < 11; i++) {
    const [u, reach, phase] = [((i * 4) % 11) / 5 - 1, long * rng.range(0.78, 1.1), rng.range(0, 2)];
    const r = spine(times(7, (k): P => {
      const t = k / 6;
      return [x + reach * t, y - 14 * s + long * (0.31 * u * Math.sin(t * 1.7) - 0.09 * Math.sin(Math.PI * t) + 0.2 * t * t + 0.05 * t * Math.sin(t * 7 + phase + u))];
    }));
    const half: Along = (t) => long * 0.037 * Math.sin(Math.PI * t ** 0.55) * (1 + 0.13 * Math.sin(t * 40 + i)) + 0.8;
    ribbon(c, ink.key, r, (t) => half(t) + 1.8 * s);
    ribbon(c, ink.blade, r, half);
    ribbon(c, ink.fold, r, half, (t) => half(t) * 0.12 * Math.sin(t * 9 + i));
    ribbon(c, ink.key, r, (t) => -half(t) * 0.42, (t) => -half(t) * 0.42 - 1.2 * s);
  }
  const stem = spine([foot, [fx + bend, fy * 0.66 + y * 0.34], [x - bend, fy * 0.3 + y * 0.7], [x, y + 12 * s]], 20);
  const half: Along = (t) => s * (3.4 + 6.5 * t ** 3);
  engrave(c, ink.key, fan(fx, fy - 6, 0, 34 * s, 0.1, Math.PI - 0.1, 9, 8 * s, 4 * s));
  ribbon(c, ink.key, stem, (t) => half(t) + 2 * s);
  ribbon(c, ink.stem, stem, half);
  ribbon(c, ink.blade, stem, (t) => half(t) * 0.55, (t) => half(t) * 0.1);
  oval(c, ink.key, x, y, 21 * s, 25 * s);
  oval(c, ink.stem, x, y, 18.5 * s, 22.5 * s);
  oval(c, ink.blade, x - 4 * s, y - 4 * s, 12 * s, 15 * s);
  engrave(c, '#fff8d2', [[x - 10 * s, y + 3 * s, x - 3 * s, y - 14 * s, -2 * s, 5 * s]]);
}

const ROCKFISH = 'M2,0 C20,-26 52,-50 92,-64 C130,-80 180,-84 220,-74 C262,-62 300,-38 330,-25 L352,-22 L352,20 C320,26 290,44 250,58 C200,74 130,76 84,60 C50,48 20,34 4,20 C-5,13 -4,5 2,0 Z';
const [GOLD, AMBER, RUSSET] = ['#f7c228', '#ea9a1f', '#b9621b'];
/** Its fins with rays: outline, then where the rays run from, how far, between which angles and how many. */
const FINS: ReadonlyArray<readonly [d: string, x: number, y: number, r: number, a0: number, a1: number, n: number]> = [
  ['M344,-22 C366,-34 390,-50 420,-56 C413,-30 411,-10 412,0 C411,16 415,40 424,58 C394,50 368,34 344,20 Z', 306, 0, 134, -0.46, 0.46, 15],
  ['M234,-62 C244,-106 276,-114 306,-94 C320,-76 324,-52 322,-22 Z', 262, -22, 100, -1.9, -0.55, 13],
  ['M246,50 C258,94 286,104 308,86 C314,64 308,44 302,30 Z', 262, 20, 92, 0.55, 1.75, 10],
  ['M116,62 C120,98 146,120 174,115 C176,92 168,76 158,66 Z', 122, 44, 92, 0.6, 1.5, 8],
];
const PECTORAL = 'M106,4 C140,-18 188,-10 203,22 C208,52 184,74 156,72 C130,66 108,48 104,30 Z';

function rockfish(c: Ctx): void {
  const crest = (x: number) => -82 + (x - 175) ** 2 * 0.0026;
  const spines = times(13, (i): P => [98 + i * 11, 28 + 24 * Math.sin((Math.PI * (i + 2)) / 15)]);
  const sail = spines.map(([x, h]) => `L${x + 11},${crest(x) - h} Q${x + 9},${crest(x) - h * 0.56} ${x + 17},${crest(x) - h * 0.52}`).join(' ');
  shape(c, `M90,-52 L92,${crest(92)} ${sail} L246,-52 Z`, AMBER, REEF, 2.6);
  engrave(c, REEF, spines.map(([x, h]) => [x, crest(x) + 8, x + 11, crest(x) - h - 3, 0, 4]));
  for (const [d, x, y, r, a0, a1, n] of FINS) {
    shape(c, d, AMBER, REEF, 2.6);
    inside(c, d, () => engrave(c, RUSSET, fan(x, y, 24, r, a0, a1, n, 3.6)));
  }
  shape(c, ROCKFISH, GOLD, REEF, 3);
  inside(c, ROCKFISH, () => {
    for (const [x, y, rx, ry] of [[128, -68, 21, 30], [188, -70, 25, 38], [254, -54, 23, 34], [316, -24, 15, 24]]) oval(c, AMBER, x, y, rx, ry, 0.3);
    shape(c, 'M-10,16 C50,50 140,60 220,48 C280,38 320,24 360,12 L360,90 L-10,90 Z', '#ffe59a');
    line(c, times(17 * 21, (k) => {
      const [row, i] = [Math.floor(k / 21), k % 21];
      const [x, y] = [104 + i * 12 + (row % 2) * 6, -76 + row * 9];
      return `M${x},${y - 5} Q${x + 7},${y} ${x},${y + 5}`;
    }).join(' '), RUSSET, 1.1);
    line(c, 'M104,-44 C170,-62 240,-42 352,-2', '#fff6d4', 2.8);
    shape(c, 'M-10,-80 L98,-80 C124,-30 120,24 92,80 L-10,80 Z', GOLD);
    shape(c, 'M-10,18 C30,34 62,40 112,34 L92,80 L-10,80 Z', '#ffe59a');
  });
  // The face: two bars back from the eye, the gill cover with its spines, and an underbite.
  engrave(c, RUSSET, [[70, -16, 108, 14, 3, 9], [58, -10, 82, 36, 4, 8], [70, -36, 104, -44, 2, 6]]);
  line(c, 'M99,-58 C122,-24 120,22 92,56', REEF, 3);
  line(c, 'M82,-30 C94,-10 94,12 80,32', RUSSET, 2.2);
  engrave(c, REEF, [[112, -20, 128, -24, 0, 5], [114, -4, 130, -4, 0, 5], [92, -2, 101, -1, 0, 4], [90, 12, 99, 15, 0, 4]]);
  line(c, 'M0,7 C16,15 32,21 48,25 C52,21 50,16 45,14', REEF, 3);
  oval(c, REEF, 24, -14, 2.6, 2, -0.6);
  oval(c, REEF, 58, -27, 17.5);
  oval(c, '#fff0b0', 58, -27, 14.5);
  oval(c, REEF, 57, -27, 9);
  engrave(c, '#ffffff', [[51, -29, 57, -34, -1, 4]]);
  shape(c, PECTORAL, AMBER, REEF, 2.6);
  inside(c, PECTORAL, () => {
    engrave(c, '#ffe59a', fan(92, 18, 20, 118, -0.36, 0.84, 15, 4));
    engrave(c, RUSSET, fan(92, 18, 14, 116, -0.32, 0.8, 14, 2.6));
  });
}

function swayingForest(c: Ctx, rng: Rng): void {
  seas(c, [[8, '#e2edba'], [118, '#bcdfaa'], [252, '#86c49c'], [404, '#50a68c'], [566, '#2a8075'], [706, '#165f5d']], 9);
  for (const [x, w] of [[70, 50], [250, 80], [500, 44], [610, 90]]) poly(c, 'rgba(252,255,216,0.2)', [[x, TOP], [x + w, TOP], [x + w * 1.7 - 90, FOOT], [x - 110, FOOT]]);
  const far: KelpInks = { key: '#4d9f86', stem: '#4d9f86', blade: '#74b893', fold: '#62ad8d' };
  bullKelp(c, rng, [300, 800], [262, 396], 26, 210, far);
  bullKelp(c, rng, [500, 800], [540, 452], -22, 190, far);
  school(c, '#1f6f68', [[574, 520, 30, 0.05], [622, 500, 26, 0], [648, 532, 30, 0.08], [690, 512, 24, 0.02], [84, 566, 26, 0.04], [62, 594, 24, 0]]);

  shape(c, 'M20,762 C70,738 120,752 168,770 C230,790 280,776 330,768 C390,758 440,784 500,782 C560,780 600,748 660,744 C700,742 730,752 750,762 L750,820 L20,820 Z', '#0d3b3d');
  engrave(c, '#2d7d73', times(46, (): Cut => {
    const [x, y] = [rng.range(LEFT, RIGHT), rng.range(780, 808)];
    return [x, y, x + rng.range(14, 44), y + rng.range(-5, 5), 2, 3];
  }));
  for (const [x, y, s] of [[196, 766, 20], [232, 774, 14], [540, 768, 18], [706, 738, 22]]) anemone(c, x, y, s, '#c8553d', '#ffc9a0');

  const near: KelpInks = { key: '#25381a', stem: '#8d7c1d', blade: '#c4ae35', fold: '#7f7a1f' };
  bullKelp(c, rng, [404, 782], [352, 140], 34, 350, { ...near, blade: '#a9a535', fold: '#5f6d22' });
  bullKelp(c, rng, [118, 774], [96, 238], -30, 390, near);
  place(c, 122, 592, 0.04, 1.25, () => rockfish(c));
  // One stipe stands in front of its tail.
  bullKelp(c, rng, [648, 766], [596, 318], 24, 300, near);
  bubbles(c, '#f4f8cf', [[96, 556, 7], [82, 528, 5], [100, 508, 9], [86, 478, 4]]);
}

// ---------------------------------------------------------------------------
// 2. Nine Minds: a giant Pacific octopus, its head thinking one thing and each arm another

const [WINE, RUST, BRICK, CORAL, SHELL] = ['#3f1026', '#cf4a2c', '#9b2b2f', '#f39468', '#fde8cb'];
// The mantle and head, the mouth's place at the origin.
const MANTLE = 'M-86,14 C-98,-22 -106,-44 -92,-78 C-98,-96 -94,-108 -88,-116 C-146,-160 -158,-250 -96,-302 C-44,-346 56,-344 102,-298 C158,-244 140,-158 88,-114 C94,-104 98,-94 92,-76 C104,-42 96,-20 86,14 C50,44 -50,44 -86,14 Z';
const WEB = 'M300,386 C284,410 262,428 232,444 C262,452 286,470 296,500 C316,488 332,496 342,522 C366,496 398,498 420,524 C432,498 450,488 470,502 C480,474 504,456 548,446 C510,430 488,410 470,386 Z';

interface Arm { way: readonly P[]; turn: 1 | -1; coil: number; hold: number; gift?: (c: Ctx) => void }

function glassFloat(c: Ctx): void {
  oval(c, WINE, 0, 0, 23);
  oval(c, '#2d8f8a', 0, 0, 20.5);
  oval(c, '#66bfae', -3, -3, 14);
  line(c, 'M-20,-4 C-8,6 8,6 20,-4 M-4,-20 C-10,-6 -8,8 2,20', WINE, 1.8);
  engrave(c, SHELL, [[-12, -3, -3, -13, -2, 5]]);
}
function scallop(c: Ctx): void {
  shape(c, 'M-6,15 C-22,4 -20,-16 0,-18 C20,-16 22,4 6,15 Z', SHELL, WINE, 2.4);
  engrave(c, RUST, fan(0, 14, 4, 30, -2.4, -0.74, 7, 3));
}
function crab(c: Ctx): void {
  engrave(c, WINE, [...fan(0, 2, 8, 27, 0.1, 1.05, 4, 5, -3), ...fan(0, 2, 8, 27, 2.1, 3.04, 4, 5, 3)]);
  shape(c, 'M-18,0 C-16,-13 16,-13 18,0 C12,12 -12,12 -18,0 Z', '#2d8f8a', WINE, 2.2);
  for (const d of [-1, 1]) engrave(c, WINE, [[d * 13, -7, d * 20, -19, d * 3, 6], [d * 20, -17, d * 11, -23, 0, 6]]);
  dots(c, SHELL, [[-5, -6, 2], [5, -6, 2]]);
}

/** Back to front. Each goes its way, then winds into a coil, round something if it has found it. */
const ARMS: readonly Arm[] = [
  { way: [[318, 420], [226, 412], [146, 360], [104, 270]], turn: 1, coil: 52, hold: 7 },
  { way: [[452, 420], [548, 412], [612, 344], [614, 244]], turn: 1, coil: 47, hold: 6 },
  { way: [[310, 440], [210, 476], [124, 454], [76, 500]], turn: -1, coil: 50, hold: 25, gift: glassFloat },
  { way: [[462, 438], [560, 470], [640, 468], [692, 518]], turn: 1, coil: 52, hold: 25, gift: crab },
  { way: [[330, 456], [266, 556], [198, 636], [106, 662]], turn: -1, coil: 50, hold: 6 },
  { way: [[444, 456], [524, 540], [578, 628], [588, 712]], turn: -1, coil: 52, hold: 7 },
  { way: [[356, 462], [352, 576], [304, 672], [296, 732]], turn: 1, coil: 44, hold: 5 },
  { way: [[410, 462], [434, 576], [404, 672], [420, 736]], turn: -1, coil: 46, hold: 21, gift: scallop },
];

function octopusArm(c: Ctx, { way, turn, coil, hold, gift }: Arm): void {
  const [[ax, ay], [bx, by]] = way.slice(-2);
  const course = Math.atan2(by - ay, bx - ax);
  const [x, y] = [bx - turn * Math.sin(course) * coil, by + turn * Math.cos(course) * coil];
  if (gift) place(c, x, y, 0, 1, () => gift(c));
  const r = spine([...way, ...times(11, (i): P => {
    const u = (i + 1) / 11;
    const [a, d] = [course + turn * (u * TAU * 1.5 - Math.PI / 2), coil + (hold - coil) * u ** 0.8];
    return [x + Math.cos(a) * d, y + Math.sin(a) * d];
  })], 24);
  // The suckers are on the outside of the coil.
  const half: Along = (t) => 33 * (1 - t) ** 1.35 + 1.6;
  const under = (k: number): Along => (t) => -turn * k * half(t);
  ribbon(c, WINE, r, (t) => half(t) + 1 + 2.4 * (1 - t));
  ribbon(c, RUST, r, half);
  ribbon(c, CORAL, r, under(1), under(0.22));
  engrave(c, BRICK, r.filter((_, i) => i % 5 === 0).map((q) => {
    const [a, b] = [under(-0.96)(q.t), under(-0.3 + 0.24 * Math.sin(q.t * 60))(q.t)];
    return [q.x + q.nx * a, q.y + q.ny * a, q.x + q.nx * b, q.y + q.ny * b, 1.5, 0.8 + half(q.t) * 0.07];
  }));
  const cups: Dot[] = [];
  let run = 0;
  for (let i = 1; i < r.length; i++) {
    const [q, h] = [r[i], half(r[i].t)];
    run += Math.hypot(q.x - r[i - 1].x, q.y - r[i - 1].y);
    if (run < h * 0.46 + 1.4) continue;
    run = 0;
    for (const [k, size] of [[0.79, 0.19], [0.41, 0.15]]) cups.push([q.x + q.nx * under(k)(q.t), q.y + q.ny * under(k)(q.t), h * size]);
  }
  dots(c, BRICK, cups.map(([u, v, d]) => [u, v, d * 1.22]));
  dots(c, SHELL, cups);
  dots(c, BRICK, cups.map(([u, v, d]) => [u, v, d * 0.42]));
}

function nineMinds(c: Ctx, rng: Rng): void {
  seas(c, [[8, '#fae3bd'], [250, '#f8d2a2'], [440, '#f4bd8c'], [630, '#eda57b']], 8);
  oval(c, '#fff5de', 424, 226, 178);
  engrave(c, '#e58a5e', fan(424, 226, 188, 206, 0, TAU * (89 / 90), 90, 3.4));
  dots(c, RUST, times(9, (i): Dot => [424 + Math.cos(Math.PI * (1.06 + i * 0.11)) * 190, 226 + Math.sin(Math.PI * (1.06 + i * 0.11)) * 190, 6.5]));
  shape(c, 'M20,770 C80,742 130,764 190,778 C260,794 330,770 400,782 C470,794 520,784 580,772 C650,756 700,768 750,752 L750,820 L20,820 Z', '#8c2f41');
  shape(c, 'M20,796 C120,780 200,800 300,798 C420,796 500,808 600,796 C660,788 700,790 750,782 L750,820 L20,820 Z', '#5a1730');
  for (const [x, y, s] of [[52, 768, 22], [92, 778, 15], [346, 778, 18], [532, 780, 20], [712, 756, 24], [676, 772, 15]]) anemone(c, x, y, s, '#b23a4a', '#ffc3a3');

  for (const arm of ARMS) octopusArm(c, arm);
  shape(c, WEB, RUST);
  engrave(c, BRICK, fan(384, 392, 60, 112, 0.5, Math.PI - 0.5, 17, 3.6));
  place(c, 384, 400, 0.22, 1, () => {
    // An eye stands out to either side of the head.
    for (const d of [-1, 1]) {
      oval(c, WINE, d * 84, -56, 33, 31);
      oval(c, RUST, d * 84, -56, 29.5, 27.5);
    }
    inside(c, 'M-200,-400 L200,-400 L200,-4 L-200,-4 Z', () => shape(c, MANTLE, RUST, WINE, 3.5));
    shape(c, MANTLE, RUST);
    inside(c, MANTLE, () => {
      shape(c, 'M34,-350 C142,-300 118,-176 52,-116 C82,-72 94,-42 98,-8 L190,-8 L190,-350 Z', '#b73a2b');
      c.setLineDash([46, 6, 20, 4, 70, 7]);
      for (const f of [-0.86, -0.68, -0.48, -0.26, 0, 0.26, 0.48, 0.68, 0.86]) {
        c.save();
        c.scale(f || 0.02, 1);
        line(c, 'M0,-334 C-70,-332 -122,-296 -130,-236 C-134,-190 -112,-146 -86,-116 C-74,-80 -84,-40 -80,20', BRICK, 2.4);
        c.restore();
      }
      const skin = times(74, (): Dot => {
        const [a, d] = [rng.range(0, TAU), Math.sqrt(rng.next())];
        return [Math.cos(a) * d * 112, -222 + Math.sin(a) * d * 98, rng.range(1.6, 6.2)];
      });
      dots(c, CORAL, skin);
      dots(c, RUST, skin.filter((s) => s[2] > 3.6).map(([x, y, r]) => [x + 0.6, y + 0.8, r * 0.52]));
      engrave(c, CORAL, [[-116, -196, -78, -300, -13, 11], [-98, -196, -66, -280, -10, 6], [-40, -20, -30, -84, -4, 5], [0, -14, 2, -88, -2, 4], [36, -20, 30, -80, 3, 4]]);
    });
    for (const d of [-1, 1]) {
      oval(c, WINE, d * 86, -58, 21);
      oval(c, '#f8c765', d * 86, -58, 17.5);
      // However the animal leans, the slit of its pupil stays level.
      place(c, d * 86, -58, -0.22, 1, () => {
        engrave(c, RUST, [...fan(0, 0, 8, 16.5, -2.7, -0.44, 9, 1.8), ...fan(0, 0, 8, 16.5, 0.44, 2.7, 9, 1.8)]);
        shape(c, 'M-14,0 C-13,-5 13,-5 14,0 C12,7 -12,7 -14,0 Z', WINE);
        engrave(c, '#ffffff', [[-9, -7, -2, -10, -1, 4]]);
      });
      engrave(c, WINE, [[d * 86 - 25, -68, d * 86 + 25, -68, -9, 7]]);
      engrave(c, CORAL, [[d * 86 - 19, -81, d * 86 + 19, -81, -3, 4]]);
    }
    shape(c, 'M-76,-16 C-104,-12 -122,6 -129,27 L-101,38 C-94,24 -80,18 -58,18 Z', '#de6440', WINE, 2);
    oval(c, WINE, -115, 32, 15, 7, 0.37);
  });
  bubbles(c, '#b5573f', [[212, 330, 9], [234, 306, 6], [218, 280, 4], [232, 250, 7], [214, 214, 4]]);
}

// ---------------------------------------------------------------------------
// 3. Lantern Adrift: a Pacific sea nettle at dusk

const [EMBER, HONEY, GLOW] = ['#b8502f', '#f2a23e', '#ffe7a8'];
/** The bell's rim, seen a little from above, at an angle round it. */
const rim = (a: number, r = 165): P => [Math.cos(a) * r, 30 + (Math.sin(a) * 34 * r) / 165];
const LAPPETS = 13;
const BELL = `M-165,30 C-172,-72 -104,-132 0,-134 C104,-132 172,-72 165,30 ${times(LAPPETS, (i) => {
  const [[x, y], [u, v]] = [rim((Math.PI * (i + 0.5)) / LAPPETS, 170), rim((Math.PI * (i + 1)) / LAPPETS)];
  return `Q${x},${y + 17} ${u},${v}`;
}).join(' ')} Z`;

/** A sea nettle, the middle of its bell at (x, y). It leans as it swims, and everything it trails follows one current. */
function nettle(c: Ctx, x: number, y: number, k: number): void {
  const LEAN = -0.28;
  const [cos, sin] = [Math.cos(LEAN), Math.sin(LEAN)];
  const trail = ([u, v]: P, long: number, loose: number, phase: number) => {
    const [x0, y0] = [u * cos - v * sin, u * sin + v * cos];
    return spine(times(9, (i): P => {
      const s = i / 8;
      return [x0 * (1 - 0.38 * s) + 140 * s + 44 * Math.sin(s * 5.2) + loose * s * Math.sin(s * 9 + phase), y0 + long * s];
    }), 22);
  };
  const threads = (from: number, ink: string) => {
    for (let i = from; i < 24; i += 2) {
      const r = trail(rim((TAU * (i + 0.5)) / 24, 158), 360 + ((i * 83) % 170), 20, i * 1.7);
      ribbon(c, ink, r, (t) => 0.7 + 2.3 * (1 - t));
      dots(c, GLOW, r.filter((_, j) => j % 11 === 5).map((q) => [q.x, q.y, 1.7 - q.t]));
    }
  };
  const lace = (u: number, long: number, phase: number, ink: string, fold: string) => {
    const r = trail([u, 26], long, 26, phase);
    const half: Along = (t) => 1 + 21 * (1 - t) ** 0.65 * (0.5 + 0.5 * Math.cos(t * 8 + phase) ** 2);
    const frill = (at: number): Along => (t) => half(t) + (1 - 0.7 * t) * 5 * Math.sin(t * 92 + at);
    const [right, left] = [frill(phase), frill(phase + 2)];
    ribbon(c, fold, r, (t) => right(t) + 2, (t) => -left(t) - 2);
    ribbon(c, ink, r, right, (t) => -left(t));
    ribbon(c, fold, r, (t) => half(t) * (0.2 + 0.3 * Math.sin(t * 15 + phase)), (t) => half(t) * (-0.16 + 0.3 * Math.sin(t * 15 + phase)));
    engrave(c, fold, r.filter((_, i) => i % 3 === 0).flatMap((q): Cut[] => [0.94, -0.94].map((d): Cut => {
      const [a, b] = [half(q.t) * d, half(q.t) * d * 0.5];
      return [q.x + q.nx * a, q.y + q.ny * a, q.x + q.nx * b, q.y + q.ny * b, 1, 1.5];
    })));
  };
  place(c, x, y, 0, k, () => {
    threads(0, '#c9524c');
    lace(-46, 400, 0.4, '#dd8f92', '#8f3f74');
    lace(48, 430, 2.2, '#dd8f92', '#8f3f74');
    lace(-14, 505, 4.1, '#fbd6b6', '#c4606f');
    lace(20, 465, 5.6, '#fff0d6', '#d9776f');
    threads(1, '#f7a45a');
    place(c, 0, 0, LEAN, 1, () => {
      shape(c, BELL, HONEY, GLOW, 3);
      inside(c, BELL, () => {
        for (const [ink, rx, ry, v] of [['#f8b953', 142, 96, -34], ['#ffd27a', 108, 72, -40], [GLOW, 66, 42, -44]] as const) oval(c, ink, 0, v, rx, ry);
        // The stomach's four pouches, folded round the root of the arms.
        line(c, 'M-58,-20 C-72,-46 -48,-62 -32,-42 M-20,-12 C-34,-40 -2,-52 4,-24 M24,-16 C22,-46 54,-52 54,-26 M-14,-60 C-20,-82 18,-84 16,-62', '#e07b46', 6);
        line(c, times(17, (i) => {
          const [u, v] = rim((Math.PI * i) / 16);
          return `M${u * 0.07},-128 C${u * 0.62},-126 ${u * 1.03},-66 ${u},${v}`;
        }).join(' '), EMBER, 1.7);
        engrave(c, EMBER, times(LAPPETS * 2, (i): Cut => {
          const [u, v] = rim((Math.PI * (i + 0.5)) / (LAPPETS * 2), 166);
          return [u, v + 10, u * 0.97, v - (i % 2 ? 58 : 34), 0, 7];
        }));
        shape(c, 'M-144,-10 C-138,-68 -92,-108 -40,-120 C-84,-94 -116,-56 -126,-8 Z', '#fff6d8');
        engrave(c, '#fff6d8', [[-22, -124, 34, -124, -3, 5], [118, -70, 140, -24, -4, 5]]);
      });
      line(c, `M-165,30 ${times(27, (i) => `L${rim(Math.PI * (1 - i / 26), 164).join(',')}`).join(' ')}`, GLOW, 2);
    });
  });
}

function lanternAdrift(c: Ctx, rng: Rng): void {
  seas(c, [[8, '#f6a76e'], [66, '#e2706f'], [128, '#ab4b80'], [212, '#6d3c87'], [336, '#47317b'], [504, '#2e2663'], [664, '#1c1a49']], 9);
  // The moon, through the surface.
  oval(c, '#fff1d0', 612, 114, 42);
  engrave(c, '#ffd9a0', strew(rng, 34, 34, 96, 90, 4));
  engrave(c, '#e2706f', [[560, 104, 668, 104, 2, 4], [556, 122, 652, 122, -2, 5], [570, 138, 664, 138, 2, 6]]);
  engrave(c, '#ffd9a0', times(9, (i): Cut => {
    const [w, y] = [46 - i * 4, 170 + i * 15];
    return [612 - w + (i % 2) * 14, y, 612 + w + (i % 2) * 14, y, i % 2 ? 2 : -2, 5 - i * 0.35];
  }));
  engrave(c, '#8a4a93', strew(rng, 26, 170, 320, 110, 3));
  engrave(c, '#3d3279', strew(rng, 34, 530, 800, 110, 3));

  // The light it carries.
  for (const r of [286, 236, 192]) oval(c, 'rgba(255,176,104,0.1)', 300, 208, r);
  dots(c, '#ffe0b0', times(120, (): Dot => [rng.range(LEFT, RIGHT), rng.range(250, FOOT), rng.range(0.8, 2.6)]));
  c.globalAlpha = 0.5;
  nettle(c, 654, 392, 0.26);
  nettle(c, 98, 566, 0.19);
  c.globalAlpha = 1;
  nettle(c, 304, 238, 1.12);
}

// ---------------------------------------------------------------------------

interface Print { draw: (c: Ctx, rng: Rng) => void; title: string; french: string; paper: string; ink: string; tide: string }
const PRINTS: readonly Print[] = [
  { draw: homeWater, title: 'HOME WATER', french: 'Eaux natales', paper: '#f5ecd6', ink: ORCA, tide: '#e8633f' },
  { draw: swayingForest, title: 'SWAYING FOREST', french: 'La forêt mouvante', paper: '#f1efd5', ink: '#14383a', tide: '#e3a51f' },
  { draw: nineMinds, title: 'NINE MINDS', french: 'Neuf esprits', paper: '#f9ecd6', ink: '#5a1730', tide: RUST },
  { draw: lanternAdrift, title: 'LANTERN ADRIFT', french: 'Lanterne à la dérive', paper: '#f1e6e4', ink: '#231d54', tide: '#ee8f3a' },
];

/** The title, its French, and the house's mark: a round glass half full of the tide. */
function caption(c: Ctx, { title, french, paper, ink, tide }: Print, id: number): void {
  const face = (size: number) => `400 ${size}px Anton, Impact, "Arial Black", sans-serif`;
  c.fillStyle = ink;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.font = face(100);
  const m = c.measureText(title);
  c.font = face(100 * Math.min(68 / m.actualBoundingBoxAscent, 560 / m.width));
  c.fillText(title, LEFT, 898);
  c.font = 'italic 27px Georgia, "Times New Roman", serif';
  c.fillText(french, LEFT + 1, 931);
  c.textAlign = 'right';
  c.font = 'italic 25px Georgia, "Times New Roman", serif';
  c.fillText(`${id + 1}/${PRINTS.length}`, RIGHT - 62, 866);
  c.font = '700 21px Rajdhani, "Arial Narrow", sans-serif';
  let x = RIGHT;
  for (const letter of [...'TIDEGLASS'].reverse()) {
    c.fillText(letter, x, 931);
    x -= c.measureText(letter).width + 3.4;
  }
  place(c, RIGHT - 25, 857, 0, 1, () => {
    oval(c, ink, 0, 0, 25);
    oval(c, paper, 0, 0, 21.5);
    shape(c, 'M-18.5,2 C-12,-7 -6,-7 0,2 C6,11 12,11 18.5,2 A18.5,18.5 0 0 1 -18.5,2 Z', tide);
  });
}

/**
 * The four prints on one opaque sheet (half the size for the software tier). panel(id) is a print's uvs from its bottom left,
 * anticlockwise: 0 the orcas, 1 the kelp and the rockfish, 2 the octopus, 3 the sea nettle.
 */
export function galleryPlates(software: boolean): { map: THREE.Texture; panel: (id: number) => number[] } {
  const k = software ? 0.5 : 1;
  const [sheet, c] = canvas(2 * W * k, 2 * H * k);
  c.scale(k, k);
  c.lineCap = c.lineJoin = 'round';
  PRINTS.forEach((print, id) => {
    const rng = new Rng(9130 + id);
    // Where the ink missed the paper, and the paper's own fibres.
    const flecks = (n: number, r: number) => times(n, (): Dot => [rng.range(0, W), rng.range(0, H), rng.range(0.4, r)]);
    c.save();
    c.translate((id % 2) * W, Math.floor(id / 2) * H);
    c.fillStyle = print.paper;
    c.fillRect(0, 0, W, H);
    dots(c, 'rgba(96,70,40,0.13)', flecks(260, 1.1));
    c.save();
    c.beginPath();
    c.rect(LEFT, TOP, RIGHT - LEFT, FOOT - TOP);
    c.clip();
    print.draw(c, rng);
    dots(c, 'rgba(255,248,226,0.4)', flecks(300, 1.3));
    c.restore();
    caption(c, print, id);
    c.restore();
  });
  return {
    map: software ? toTexture(sheet, true, false) : bakedSheet(sheet),
    panel: (id) => {
      const [col, row] = [id % 2, Math.floor(id / 2)];
      const [u0, u1] = [(col * W + PAD) / (2 * W), ((col + 1) * W - PAD) / (2 * W)];
      const [v0, v1] = [1 - ((row + 1) * H - PAD) / (2 * H), 1 - (row * H + PAD) / (2 * H)];
      return [u0, v0, u1, v0, u1, v1, u0, v1];
    },
  };
}
