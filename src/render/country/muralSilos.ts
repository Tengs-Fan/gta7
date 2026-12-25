// The mural silos of Kiln Point: five concrete grain silos in a row, their conveyor gallery, headhouse and pipes still on
// them, painted all the way round. The storm has driven the stars out of the sky and the animals go down after them. To the
// water (north) one whale dives across four silos with the night sky on its back; to the street (south) an octopus gathers
// the stars that sank into the kelp. It is one picture 120 m long, joined to itself at both ends of the row.
//
// Its bay is half a silo: five to the north read from east to west, then five to the south from west to east, each on a tenth
// of the sheet. Between the unrolled wall and the flat view from afar the sheet takes a middle course (WRAP), so that the
// picture runs on over the clefts between the silos and yet is not smeared where one stands beside them.
//
// Four draws: the walls, the works that cast a shadow, the ironwork too fine to, and the floodlights' spill on the ground.
// The floodlights are baked: every vertex carries in aFlood the light it takes from them, which the material gives back in
// its own colour after dark (CityMaterials.facadeWalls). No lamp of the scene's is used. Nothing but the pipes in the clefts
// stands outside the silos under 5.5 m.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { pitched, tri } from './parts';

/** A silo's radius and height, how far apart they stand, and the clefts between them (m). */
const R = 6;
const TALL = 31;
const PITCH = 12;
const SILOS = [-2, -1, 0, 1, 2] as const;
const CLEFTS = [-18, -6, 6, 18] as const;
/** The deck on top, inside its steel band. */
const ROOF = 31.3;
/** How the sheet lies on a half silo: this much of it flat to the view, the rest unrolled. */
const WRAP = 0.45;
/** Steps round half a silo, and the heights of its rings, closer where the light changes fast. */
const SEG = 16;
const RINGS = [0, 1.5, 3.5, 6, 9, 13, 17.5, 22, 26, 29, TALL] as const;

const lin = (css: string): RGB => {
  const c = new THREE.Color(css);
  return [c.r, c.g, c.b];
};
const CONCRETE = lin('#a39c8f');
const BAND = lin('#6d4a38');
const SHEET_A = lin('#8b9a98');
const SHEET_B = lin('#7b8a89');
const RUSTED = lin('#7e5a45');
const ROOFING = lin('#5f6b6d');
const IRON = lin('#3a4145');
const GALVANISED = lin('#9aa3a3');
const SAFETY = lin('#d79a26');
const PANE = lin('#46575c');
/** The pipes wear the mural's own paints. */
const PIPES = [lin('#d9523a'), lin('#1f8c88'), lin('#e0a02c'), GALVANISED] as const;
const UV = texel(0, 0);

/** The light of their own that lenses, windows, the beacon and the star have after dark, by the builder's seed. */
const LENS = 1;
const WINDOW = 2;
const BEACON = 3;
const STAR = 4;
const OWN: readonly RGB[] = [[0, 0, 0], [2.1, 1.9, 1.55], [14, 7.5, 3.2], [4, 0.4, 0.3], [1.7, 1.55, 1.2]];

const smooth = (a: number, b: number, x: number): number => THREE.MathUtils.smoothstep(x, a, b);

// ---------------------------------------------------------------------------
// The picture

const [W, H] = [4096, 1024];
const BAY = W / 10;
const TAU = Math.PI * 2;
/** Where the paint ends and the bare foot of the walls begins (px from the top). */
const FOOT = 964;

type P = readonly [number, number];
type Fill = string | CanvasGradient;

const INK = '#111c48';
const NIGHT = '#0b1334';
const CREAM = '#f7e8c6';
const CORAL = '#f2553a';
const CRIMSON = '#bb2c40';
const GOLD = '#f8ac28';
const AQUA = '#7fdccf';
const BLUE = '#2c55d4';
const MAGENTA = '#d2387c';

/** The value at t of stops [t, value], eased from one to the next. */
function table(stops: readonly P[], t: number): number {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [[a, p], [b, q]] = [stops[i - 1], stops[i]];
    if (t <= b) return p + (q - p) * smooth(a, b, t);
  }
  return stops[stops.length - 1][1];
}

/** A smooth line through the points. */
function curve(p: readonly P[], per = 12): P[] {
  const out: P[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** A point of a creature's back line: where it is, the way off it to the right of its course, and how far along (0 to 1). */
interface Rib { x: number; y: number; nx: number; ny: number; t: number }

function spine(points: readonly P[], per = 14): Rib[] {
  const p = curve(points, per);
  let run = 0;
  const ribs = p.map(([x, y], i): Rib => {
    const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i > 0) run += Math.hypot(x - a[0], y - a[1]);
    return { x, y, nx: (a[1] - b[1]) / l, ny: (b[0] - a[0]) / l, t: run };
  });
  for (const r of ribs) r.t /= run || 1;
  return ribs;
}

/** The point `off` px beside the line at t. */
function beside(ribs: readonly Rib[], t: number, off: number): P {
  const q = ribs.find((r) => r.t >= t) ?? ribs[ribs.length - 1];
  return [q.x + q.nx * off, q.y + q.ny * off];
}

type Along = (t: number) => number;

/** What lies between two lines beside the back line, from t0 to t1. */
function strip(ribs: readonly Rib[], a: Along, b: Along, t0 = 0, t1 = 1): P[] {
  const part = ribs.filter((r) => r.t >= t0 && r.t <= t1);
  const line = (off: Along) => part.map((r): P => [r.x + r.nx * off(r.t), r.y + r.ny * off(r.t)]);
  return [...line(a), ...line(b).reverse()];
}

/** A body `left` and `right` px wide either side of its line, rounded off at its end. */
function hull(ribs: readonly Rib[], left: Along, right: Along): P[] {
  const sides = strip(ribs, (t) => -left(t), right);
  const end = ribs[ribs.length - 1];
  const [l, r] = [left(1), right(1)];
  const [half, mid] = [(l + r) / 2, (r - l) / 2];
  const cap = [-60, -30, 0, 30, 60].map((deg): P => {
    const [s, c] = [Math.sin((deg * Math.PI) / 180) * half + mid, Math.cos((deg * Math.PI) / 180) * half];
    return [end.x + end.nx * s + end.ny * c, end.y + end.ny * s - end.nx * c];
  });
  return [...sides.slice(0, ribs.length), ...cap, ...sides.slice(ribs.length)];
}

const WHALE: readonly P[] = [[225, 235], [255, 370], [390, 500], [640, 588], [930, 640], [1200, 705], [1440, 800]];
const BACK: readonly P[] = [[0, 20], [0.1, 26], [0.25, 62], [0.4, 104], [0.55, 128], [0.7, 132], [0.82, 118], [0.92, 84], [1, 28]];
const BELLY: readonly P[] = [[0, 20], [0.1, 26], [0.25, 58], [0.4, 100], [0.55, 140], [0.7, 168], [0.82, 160], [0.92, 112], [1, 36]];
/** Where the dark of the whale's side ends and its pale throat begins, as a share of BELLY. */
const JAW: readonly P[] = [[0, 1], [0.32, 1], [0.5, 0.62], [0.72, 0.34], [0.88, 0.2], [1, 0.05]];
/** Half the flukes, from the notch out to the tip and back to the tail. */
const FLUKE: readonly P[] = [[0, -66], [34, -98], [92, -126], [150, -140], [196, -132], [168, -92], [112, -46], [58, -12], [22, 30]];
/** The stars on the whale's side: along it, and across it from the back (-1) to the belly (1); then which of them are joined. */
const STARS: readonly P[] = [
  [0.2, -0.2], [0.27, 0.12], [0.34, -0.3], [0.42, 0.02], [0.47, -0.42], [0.55, -0.08], [0.62, -0.4], [0.7, -0.12], [0.77, -0.42], [0.46, 0.34], [0.59, 0.24],
];
const JOINED: readonly P[] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [3, 9], [5, 10]];

/** The octopus's right arms from between its eyes, and what each has curled round. The left are their mirror image, nearly. */
const ARMS: ReadonlyArray<{ path: readonly P[]; star: readonly [number, number, number] }> = [
  { path: [[45, 30], [180, 150], [360, 190], [520, 150], [600, 60], [570, 0], [515, 20], [525, 65]], star: [560, 42, 23] },
  { path: [[50, 10], [220, 80], [400, 70], [530, -10], [585, -115], [545, -185], [480, -165], [490, -110]], star: [534, -136, 29] },
  { path: [[20, 40], [70, 170], [180, 245], [330, 250], [430, 205], [420, 140], [355, 140], [362, 185]], star: [393, 173, 21] },
  { path: [[30, -10], [150, 20], [290, -30], [390, -130], [380, -225], [300, -235], [285, -165], [330, -150]], star: [333, -192, 27] },
];
const MANTLE: readonly P[] = [
  [0, 60], [70, 40], [98, -20], [84, -80], [112, -150], [118, -225], [70, -288], [0, -306], [-76, -290], [-124, -222], [-116, -148], [-84, -80], [-98, -20], [-70, 40], [0, 60],
];
/** Where the whale's and the octopus's eyes are: the weather keeps off them. */
const FACES: readonly P[] = [[1270, 740], [3072, 610]];

/** How far down the storm hangs along the strip (0 to 1): it opens over the flukes and the sun. */
const STORM: readonly P[] = [
  [0, 0.55], [90, 0.12], [370, 0.1], [560, 0.85], [900, 1], [1250, 0.95], [1560, 0.55], [1720, 0.15], [1930, 0.15], [2060, 0.8],
  [2330, 0.45], [2680, 0.9], [3072, 0.4], [3450, 0.95], [3800, 0.6], [4096, 0.55],
];

function paintMural(half: boolean): THREE.CanvasTexture {
  const k = half ? 0.5 : 1;
  const [sheet, c] = canvas(W * k, H * k);
  c.scale(k, k);
  c.lineCap = c.lineJoin = 'round';

  const trace = (p: readonly P[], close: boolean) => {
    c.beginPath();
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (close) c.closePath();
  };
  const poly = (fill: Fill, p: readonly P[]) => {
    trace(p, true);
    c.fillStyle = fill;
    c.fill();
  };
  const line = (color: Fill, width: number, p: readonly P[], close = false) => {
    trace(p, close);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: Fill, turn = 0) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, turn, 0, TAU);
    c.fillStyle = fill;
    c.fill();
  };
  const arc = (x: number, y: number, rx: number, ry: number, a: number, b: number, color: Fill, width: number) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, a, b);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  const placed = (x: number, y: number, sx: number, sy: number, turn: number, draw: () => void) => {
    c.save();
    c.translate(x, y);
    c.scale(sx, sy);
    c.rotate(turn);
    draw();
    c.restore();
  };
  const inside = (p: readonly P[], draw: () => void) => {
    c.save();
    trace(p, true);
    c.clip();
    draw();
    c.restore();
  };
  /** Draws three times, a whole strip apart, so that what runs off either end of the strip comes in again at the other. */
  const looped = (draw: () => void) => {
    for (const dx of [-W, 0, W]) placed(dx, 0, 1, 1, 0, draw);
  };
  /** The north's colour turning into the south's round the two ends of the row. */
  const tide = (north: string, south: string): CanvasGradient => {
    const g = c.createLinearGradient(0, 0, W, 0);
    const mid = `#${new THREE.Color(north).lerp(new THREE.Color(south), 0.5).getHexString()}`;
    const e = 110 / W;
    for (const [t, color] of [[0, mid], [e, north], [0.5 - e, north], [0.5, mid], [0.5 + e, south], [1 - e, south], [1, mid]] as const) g.addColorStop(t, color);
    return g;
  };
  /** Waves that meet themselves at the strip's end. */
  const swell = (x: number, n: number, phase: number) => Math.sin((TAU * n * x) / W + phase);
  const level = (y: (x: number) => number): P[] => Array.from({ length: W / 16 + 1 }, (_, i): P => [i * 16, y(i * 16)]);
  const below = (y: (x: number) => number, fill: Fill) => poly(fill, [...level(y), [W, H], [0, H]]);
  const waterline = (x: number) => 322 + 13 * swell(x, 9, 0.6) + 7 * swell(x, 23, 0);

  const star = (x: number, y: number, r: number, fill: string, core = CREAM, turn = 0.2) => {
    const points = (q: number) => Array.from({ length: 10 }, (_, i): P => {
      const [a, d] = [turn + (i / 10) * TAU - Math.PI / 2, i % 2 ? q * 0.45 : q];
      return [x + Math.cos(a) * d, y + Math.sin(a) * d];
    });
    poly(fill, points(r));
    if (r > 9) poly(core, points(r * 0.48));
  };
  /** A star on its way down, drawn out along the rain's slant. */
  const sinking = (x: number, y: number, r: number, long: number) => {
    for (const [w, l, color] of [[0.62, 1, CORAL], [0.3, 0.72, GOLD]] as const) poly(color, [[x - r * w, y - r * 0.2], [x + r * w, y + r * 0.1], [x + long * l * 0.38, y - long * l * 0.92]]);
    oval(x, y, r * 1.35, r * 1.35, INK);
    star(x, y, r, GOLD);
  };

  // ---- The storm

  const DUSK = [['#2a1747', '#0c1233'], ['#5c1f5e', '#121d4c'], ['#a62a5a', '#182c68'], ['#e0443f', '#1d4083'], ['#f4713a', '#24599a'], ['#fbb544', '#2f7bab']] as const;
  DUSK.forEach(([north, south], i) => below((x) => (i ? 12 + i * 47 + (10 - i) * swell(x, 6 + i, i * 1.7) : 0), tide(north, south)));

  // The sun, half down behind the last silo to the west.
  for (const [r, color] of [[138, '#f7913a'], [112, GOLD], [84, '#fdd07a'], [54, CREAM]] as const) oval(1843, 262, r, r, color);

  looped(() => {
    const rng = new Rng(7101);
    for (let x = 0; x < W; x += 21) {
      const y = 150 + rng.range(0, 90);
      const long = rng.range(50, 130);
      if (table(STORM, x) > 0.5) line(x < W / 2 ? 'rgba(247,232,198,0.5)' : 'rgba(127,220,207,0.42)', rng.range(2, 4), [[x, y], [x - long * 0.4, y + long]]);
    }
  });

  /** A bank of cloud: round lobes hung from the top of the walls, a rim round the whole and arcs within each. */
  const bank = (seed: number, base: number, hang: number, r0: number, r1: number, step: number, fill: Fill, rim: Fill, arcs: Fill | null) => {
    const rng = new Rng(seed);
    const own = Array.from({ length: Math.floor(W / step) }, (_, i) => {
      const x = (i + rng.range(0.2, 0.8)) * step;
      return [x, base + hang * table(STORM, x) + rng.range(-14, 14), rng.range(r0, r1)] as const;
    });
    // (Not looped(): every rim goes under every lobe, those from round the strip's ends too.)
    const lobes = [-W, 0, W].flatMap((dx) => own.map(([x, y, r]) => [x + dx, y, r] as const));
    for (const [grow, color] of [[8, rim], [0, fill]] as const) for (const [x, y, r] of lobes) {
      oval(x, y, r + grow, r + grow, color);
      c.fillRect(x - r - grow, -40, 2 * (r + grow), y + 40);
    }
    if (arcs) for (const [x, y, r] of lobes) for (const q of [0.76, 0.5]) arc(x, y, r * q, r * q, 0.12 * Math.PI, (0.62 + q * 0.3) * Math.PI, arcs, 5);
  };
  bank(31, -60, 170, 76, 104, 128, tide('#7d2a6e', '#2b4a96'), tide('#f08a4a', '#5b8fd0'), null);
  // One stroke of lightning, out of the middle of the bank into the sea.
  const bolt: P[] = [[1012, 100], [1066, 100], [1030, 205], [1068, 205], [962, 345], [998, 240], [962, 240]];
  line(CREAM, 14, bolt, true);
  poly(GOLD, bolt);
  bank(57, -60, 130, 70, 98, 117, tide('#43256f', '#1c2f73'), tide('#a83a78', '#3f6db8'), tide('#7d3a86', '#3a62ad'));
  bank(83, -52, 82, 58, 84, 102, tide('#171c46', '#0a1030'), tide('#e8603f', '#7fdccf'), tide('#41509a', '#28407f'));

  // ---- The sea

  const DEPTHS = [
    [0, '#7ad9cb', '#2f9db4'], [52, '#43c2ba', '#2377a6'], [120, '#1ba3a4', '#1b5596'], [205, '#12829d', '#173b80'], [320, '#136495', '#15306e'], [440, '#17437f', '#13386f'], [540, '#16306a', '#12506f'],
  ] as const;
  DEPTHS.forEach(([d, north, south], i) => below((x) => waterline(x) * (1 - i * 0.12) + 322 * i * 0.12 + d + (i ? 11 * swell(x, 5 + i * 2, i * 2.3) : 0), tide(north, south)));
  for (let i = 0; i < 9; i++) {
    const w = (96 - i * 8) * (i % 2 ? 0.7 : 1);
    line(i % 3 ? GOLD : CREAM, 7, [[1843 - w + (i % 2) * 24, 352 + i * 13], [1843 + w, 352 + i * 13]]);
  }
  line(CREAM, 9, level(waterline));
  line(tide('#ffffff', AQUA), 4, level((x) => waterline(x) + 19 + 3 * swell(x, 31, 1)));
  looped(() => {
    for (let i = 0; i < 30; i++) {
      const x = 40 + (i * W) / 30;
      const y = waterline(x);
      for (const [q, color] of [[1, CREAM], [0.62, i % 2 ? '#1ba3a4' : AQUA]] as const) {
        c.beginPath();
        c.moveTo(x - 62 * q, y + 5);
        c.quadraticCurveTo(x - 14 * q, y - 4, x + 20 * q, y - 36 * q);
        c.quadraticCurveTo(x + 6 * q, y - 12 * q, x + 46 * q, y + 5);
        c.fillStyle = color;
        c.fill();
      }
    }
  });

  // ---- The kelp

  const blade = (x: number, y: number, side: number, long: number, rise: number, color: string, vein: string, s: number) => {
    const r = spine([[x, y], [x + side * long * 0.32, y - rise], [x + side * long * 0.68, y - rise * 0.9], [x + side * long, y + rise * 0.35]], 6);
    const w: Along = (t) => table([[0, 3], [0.28, 15], [0.62, 12], [1, 1.5]], t) * s * (1 + 0.16 * Math.sin(t * 26));
    poly(color, hull(r, w, w));
    if (vein) line(vein, 2.5 * s, r.filter((q) => q.t < 0.86).map((q): P => [q.x, q.y]));
  };
  const kelp = (seed: number, x: number, top: number, lean: number, s: number, stem: string, leaves: readonly string[], vein: string) => {
    const rng = new Rng(seed);
    const r = spine(Array.from({ length: 7 }, (_, j): P => [x + (lean * j) / 6 + Math.sin(j * 1.15 + seed) * 20 * s, 975 + ((top - 975) * j) / 6]), 8);
    const n = Math.round((975 - top) / (40 * s));
    for (let i = 1; i < n; i++) {
      const [px, py] = beside(r, i / n, 0);
      blade(px, py, i % 2 ? 1 : -1, rng.range(85, 135) * s, rng.range(20, 46) * s, rng.pick(leaves), vein, s);
    }
    line(stem, 9 * s, r.map((q): P => [q.x, q.y]));
    // The float that holds it up, and the blades that stream from it.
    const [hx, hy] = beside(r, 1, 0);
    for (const [side, long, rise] of [[-1, 120, 40], [1, 128, 34], [-1, 82, 78], [1, 76, 86]] as const) blade(hx, hy - 8 * s, side, long * s, rise * s, leaves[0], vein, s);
    oval(hx, hy, 14 * s, 18 * s, stem);
    if (vein) oval(hx - 4 * s, hy - 6 * s, 4 * s, 6 * s, vein);
  };
  // Far off, in the water's own colours; it leaves the whale its room.
  for (const [x, top, s] of [[90, 640, 1], [1320, 900, 0.7], [1590, 560, 1], [1700, 760, 0.8]] as const) kelp(x, x, top, 24, s, '#11587f', ['#11587f', '#146a8c'], '');
  for (const [x, top, s] of [[2340, 420, 1.1], [2610, 520, 1], [2880, 500, 1.1], [3270, 480, 1], [3540, 440, 1.1], [3830, 400, 1.1], [3985, 520, 0.9]] as const) kelp(x, x, top, -26, s, '#1d4a94', ['#1d4a94', '#205aa0'], '');

  below((x) => 916 + 12 * swell(x, 8, 0.3) + 5 * swell(x, 19, 2), tide('#1f7f8f', '#1a8088'));
  below((x) => 928 + 11 * swell(x, 11, 1.9) + 4 * swell(x, 27, 0), tide(INK, NIGHT));

  // ---- The dive, to the north

  const STARFALL: ReadonlyArray<readonly [number, number, number, number]> = [
    [640, 402, 17, 110], [815, 432, 23, 170], [1045, 468, 28, 190], [1250, 500, 32, 210], [1415, 575, 24, 170], [1545, 650, 18, 130],
    [2440, 430, 25, 170], [2560, 372, 15, 100], [3575, 380, 17, 110], [3705, 455, 27, 180], [4022, 560, 20, 150],
  ];
  for (const s of STARFALL) sinking(...s);

  /** The whale; its calf is the same at a third of the size, with one star to its name. */
  const whale = (grown: boolean) => {
    const r = spine(WHALE, 16);
    const back: Along = (t) => table(BACK, t);
    const belly: Along = (t) => table(BELLY, t);
    const jaw: Along = (t) => belly(t) * table(JAW, t);
    const skin = hull(r, back, belly);
    const fin = curve([beside(r, 0.51, -back(0.51) + 14), beside(r, 0.46, -back(0.46) - 34), beside(r, 0.395, -back(0.395) - 66), beside(r, 0.415, -back(0.415) - 20), beside(r, 0.4, -back(0.4) + 14)], 8);
    const flukes = curve([...FLUKE, ...FLUKE.slice(1).reverse().map(([x, y]): P => [-x, y]), FLUKE[0]], 8).map(([x, y]): P => [225 + x + y * 0.05, 235 + y - x * 0.05]);
    for (const p of [flukes, fin, skin]) line(CREAM, grown ? 28 : 44, p, true);
    for (const p of [flukes, fin, skin]) poly(INK, p);
    inside(flukes, () => {
      for (const s of [-1, 1]) for (const [y0, y1, w, color] of [[-26, -112, 13, CORAL], [2, -76, 8, BLUE]] as const) line(color, w, curve([[225 + s * 20, 235 + y0], [225 + s * 84, 235 + (y0 + y1) / 2 - 12], [225 + s * 152, 235 + y1]], 8));
    });
    inside(skin, () => {
      poly(BLUE, strip(r, (t) => -back(t) - 40, (t) => -back(t) * 0.7, 0.05));
      poly(CORAL, strip(r, (t) => -back(t) * 0.7, (t) => -back(t) * 0.59, 0.1, 0.985));
      poly(CREAM, strip(r, jaw, (t) => belly(t) + 40, 0.3));
      for (let i = 0; i < 9; i++) {
        const f = 0.1 + i * 0.1;
        line('#20408f', 6, r.filter((q) => q.t > 0.44 + f * 0.08 && q.t < 0.975).map((q) => beside(r, q.t, jaw(q.t) + (belly(q.t) - jaw(q.t)) * f)));
      }
      const across = ([t, f]: P): P => beside(r, t, f < 0 ? f * back(t) : f * belly(t));
      if (grown) {
        for (const [a, b] of JOINED) line(AQUA, 3.5, [across(STARS[a]), across(STARS[b])]);
        const rng = new Rng(4401);
        for (let i = 0; i < 70; i++) {
          const [x, y] = across([rng.range(0.14, 0.92), rng.range(-0.52, 0.16)]);
          oval(x, y, rng.range(1.6, 4), rng.range(1.6, 4), rng.pick([CREAM, AQUA, GOLD]));
        }
        STARS.forEach((s, i) => star(...across(s), [16, 11, 20, 13, 24, 15, 21, 14, 18, 11, 12][i], GOLD, CREAM, i));
      } else star(...across([0.52, -0.05]), 46, GOLD);
      for (const [t, off] of [[0.9, -40], [0.93, -48], [0.95, -20], [0.972, -32], [0.985, -8], [0.915, -14]] as const) oval(...beside(r, t, off), 6, 6, AQUA);
    });
    const [ex, ey] = beside(r, 0.862, jaw(0.862) - 27);
    placed(ex, ey, 1, 1, 0.34, () => {
      oval(0, 0, 25, 16, CREAM);
      oval(1, 0, 13, 13, GOLD);
      oval(2, 0, 8, 9, INK);
      oval(-2, -4, 3, 3, '#ffffff');
      arc(0, 4, 36, 28, 1.12 * Math.PI, 1.84 * Math.PI, AQUA, 5);
    });
    const arm = spine([[1096, 742], [1046, 818], [972, 876], [884, 902]], 10);
    const w: Along = (t) => table([[0, 28], [0.28, 44], [0.62, 33], [1, 8]], t);
    line(CREAM, 18, hull(arm, w, w), true);
    poly(BLUE, hull(arm, w, w));
    poly(INK, strip(arm, (t) => -w(t) * 0.12, (t) => w(t) + 1));
    for (let i = 0; i < 7; i++) oval(...beside(arm, 0.2 + i * 0.11, -w(0.2 + i * 0.11) * 0.55), 6 - i * 0.4, 6 - i * 0.4, CREAM);
  };
  placed(330, 650, 0.3, 0.3, 0, () => whale(false));
  whale(true);
  // The hole it leaves in the water.
  for (const [rx, ry, w] of [[56, 12, 8], [98, 20, 6], [142, 29, 4]] as const) arc(240, 330, rx, ry, 0.04 * Math.PI, 0.96 * Math.PI, CREAM, w);
  {
    const rng = new Rng(230);
    for (let i = 0; i < 30; i++) {
      const [a, d] = [rng.range(-2.7, -0.45), rng.range(48, 130)];
      const q = rng.range(2.5, 7);
      oval(238 + Math.cos(a) * d, 326 + Math.sin(a) * d * 0.7, q, q * 1.3, CREAM);
    }
  }

  // Herring, wound into a ball under the sun.
  {
    let turn = 0.4;
    for (let i = 0; i < 48; i++) {
      const d = 46 + i * 3.2;
      turn += 58 / d;
      const [body, stripe] = ([[CREAM, CORAL], [AQUA, INK], [GOLD, CRIMSON]] as const)[i % 3];
      const l = 38 + i * 0.45;
      placed(1843 + Math.cos(turn) * d * 1.12, 670 + Math.sin(turn) * d, 1, 1, turn + Math.PI / 2, () => {
        poly(body, [[-l * 0.36, 0], [-l * 0.7, -l * 0.2], [-l * 0.58, 0], [-l * 0.7, l * 0.2]]);
        c.beginPath();
        c.moveTo(-l / 2, 0);
        c.quadraticCurveTo(0, -l * 0.36, l / 2, 0);
        c.quadraticCurveTo(0, l * 0.32, -l / 2, 0);
        c.fillStyle = body;
        c.fill();
        line(stripe, 2.6, [[-l * 0.32, 0], [l * 0.16, 0]]);
        oval(l * 0.31, -l * 0.03, 2.8, 2.8, INK);
      });
    }
  }

  // ---- The gathering, to the south

  const jelly = (x: number, y: number, s: number, bell: string, inner: string, seed: number) => placed(x, y, s, s, 0.12, () => {
    for (let i = 0; i < 8; i++) {
      const x0 = -77 + i * 22;
      const long = 230 + ((i * 53 + seed * 31) % 130);
      const w: Along = (t) => 6.5 - 5 * t;
      poly(i % 2 ? inner : AQUA, hull(spine(Array.from({ length: 7 }, (_, j): P => [x0 + Math.sin(j * 1.25 + i * 0.9 + seed) * 15, -4 + (j * long) / 6]), 6), w, w));
    }
    for (const q of [-1, 1]) {
      const w: Along = (t) => (17 - 13 * t) * (1 + 0.35 * Math.sin(t * 30));
      poly(CREAM, hull(spine([[q * 16, -6], [q * 30, 60], [q * 8, 130], [q * 24, 205]], 14), w, w));
    }
    const dome = (g: number) => {
      c.beginPath();
      c.moveTo(-98 - g, 0);
      c.bezierCurveTo(-106 - g, -124 - g * 1.3, 106 + g, -124 - g * 1.3, 98 + g, 0);
      for (let i = 0; i < 6; i++) c.quadraticCurveTo(81.7 - i * 32.7, 26 + g, 65.3 - i * 32.7 - (i === 5 ? g : 0), 0);
      c.closePath();
    };
    dome(9);
    c.fillStyle = NIGHT;
    c.fill();
    dome(0);
    c.fillStyle = bell;
    c.fill();
    for (const i of [-1.5, -0.5, 0.5, 1.5]) oval(i * 34, -42 + Math.abs(i) * 9, 11, 27, inner, i * 0.42);
    arc(0, 0, 84, 80, 1.14 * Math.PI, 1.5 * Math.PI, CREAM, 6);
  });
  jelly(2400, 640, 0.58, '#e8743f', GOLD, 4);
  jelly(2255, 505, 1.12, MAGENTA, '#f58ab0', 1);

  const [ox, oy] = [3072, 665];
  const arms = ARMS.flatMap(({ path, star: held }, i) => [1, -1].map((side) => {
    const move = ([x, y]: P, j: number): P => (side > 0 ? [ox + x, oy + y] : [ox - x * 1.03, oy + y + 11 * Math.sin(j * 1.3 + i * 2)]);
    return { side, line: spine(path.map(move), 12), at: move([held[0], held[1]], 5.5), r: held[2] };
  }));
  for (const a of arms) {
    const w: Along = (t) => 46 * (1 - t) ** 0.8 + 6;
    const skin = hull(a.line, w, w);
    line(NIGHT, 18, skin, true);
    poly(CORAL, skin);
    // The side away from the curl in shadow, the suckers on the other.
    poly(CRIMSON, strip(a.line, (t) => a.side * w(t) * 0.42, (t) => a.side * w(t)));
    for (let t = 0.13; t < 0.96; t += 0.021 + 0.034 * (1 - t)) {
      const q = w(t) * 0.27;
      const [x, y] = beside(a.line, t, -a.side * w(t) * 0.52);
      oval(x, y, q, q, CREAM);
      oval(x, y, q * 0.45, q * 0.45, CRIMSON);
    }
    oval(...a.at, a.r * 1.28, a.r * 1.28, '#1f3f8c');
    star(...a.at, a.r, GOLD);
  }
  placed(ox, oy, 1, 1, 0, () => {
    const mantle = curve(MANTLE, 8);
    line(NIGHT, 20, mantle, true);
    poly(CRIMSON, mantle);
    inside(mantle, () => {
      poly(CORAL, mantle.map(([x, y]): P => [x + 22, y - 9]));
      for (const [x, y, q] of [[-44, -232, 25], [28, -256, 18], [62, -196, 25], [2, -188, 15], [-62, -164, 15], [22, -134, 13], [-22, -112, 9], [78, -132, 9], [-14, -284, 9]] as const) {
        oval(x, y, q, q * 1.12, GOLD);
        oval(x, y, q * 0.58, q * 0.66, CRIMSON);
      }
    });
    for (const s of [-1, 1]) {
      oval(s * 54, -36, 33, 25, NIGHT, s * 0.25);
      oval(s * 54, -36, 28, 20, CREAM, s * 0.25);
      oval(s * 52, -35, 17, 17, GOLD);
      oval(s * 52, -34, 13, 5.5, INK);
      arc(s * 54, -34, 42, 36, (s < 0 ? 1.1 : 1.22) * Math.PI, (s < 0 ? 1.78 : 1.9) * Math.PI, CRIMSON, 8);
    }
  });

  const salmon = (x: number, y: number, s: number, turn: number) => placed(x, y, -s, s, turn, () => {
    const r = spine([[-112, 0], [-52, -7], [18, -5], [86, 3], [116, 9]], 10);
    const back: Along = (t) => table([[0, 8], [0.32, 25], [0.62, 32], [0.86, 22], [1, 7]], t);
    const belly: Along = (t) => table([[0, 8], [0.32, 22], [0.62, 31], [0.86, 21], [1, 6]], t);
    const skin = hull(r, back, belly);
    const fins: P[][] = [[[-104, 0], [-152, -40], [-138, 0], [-152, 38]], [[-12, -28], [-34, -58], [20, -32]], [[-56, 18], [-76, 42], [-34, 24]], [[38, 24], [10, 52], [58, 26]]];
    for (const p of [...fins, skin]) line(NIGHT, 13, p, true);
    for (const p of fins) poly(CORAL, p);
    poly(AQUA, skin);
    inside(skin, () => {
      poly('#1f8c88', strip(r, (t) => -back(t) - 9, (t) => -back(t) * 0.36));
      poly(CREAM, strip(r, (t) => belly(t) * 0.42, (t) => belly(t) + 9));
      line(CORAL, 8, r.filter((q) => q.t < 0.8).map((q): P => [q.x, q.y + 3]));
      for (let i = 0; i < 9; i++) oval(-84 + i * 15, -20 - (i % 3) * 4, 3.4, 3.4, INK);
      arc(74, 2, 13, 26, -0.45 * Math.PI, 0.45 * Math.PI, INK, 4);
    });
    oval(95, -3, 6.5, 6.5, CREAM);
    oval(96, -3, 3.6, 3.6, INK);
  });
  for (const [x, y, sx, sy] of [[3925, 455, 0.92, 1.02], [3840, 610, 1.08, 0.94], [3945, 745, 0.86, 1.08]] as const) salmon(x, y, sx, sy);

  // The near kelp, gold and green, tallest where the two sides of the picture meet.
  const [OLIVE, WRACK] = [['#e2a42a', '#c9801f', '#f0bd4a'], ['#2fae8c', '#1c8a7c', '#56c49a']];
  looped(() => {
    for (const [x, top, lean, s] of [[52, 610, 30, 0.95], [1690, 852, 14, 0.7], [2030, 455, 26, 1.05], [2600, 742, -22, 0.85], [3560, 770, 18, 0.8], [4060, 420, 24, 1.05]] as const) {
      kelp(x + 7, x, top, lean, s, '#8a5418', OLIVE, '#fbe0a0');
    }
    for (const [x, top, lean, s] of [[142, 766, -14, 0.75], [1975, 690, -26, 0.85], [2118, 640, 20, 0.9], [3700, 640, -20, 0.95], [4000, 800, -14, 0.7]] as const) {
      kelp(x + 3, x, top, lean, s, '#0f5a5a', WRACK, '#b9efcf');
    }
  });
  // Along the bottom: stars that have landed, and urchins.
  {
    const rng = new Rng(915);
    for (let i = 0; i < 44; i++) {
      const [x, y] = [30 + i * 93 + rng.range(-24, 24), rng.range(936, 956)];
      if (i % 3) star(x, y, rng.range(9, 18), [GOLD, CORAL, MAGENTA, GOLD][i % 4], CREAM, rng.range(0, 1));
      else {
        for (let q = 0; q < 13; q++) line('#8a4aa0', 2.5, [[x, y], [x + Math.cos((q / 13) * TAU) * 17, y + Math.sin((q / 13) * TAU) * 14]]);
        oval(x, y, 9, 8, '#4d2470');
      }
    }
  }

  // ---- What the walls and the weather did to it

  const rng = new Rng(1931);
  const fade = (x: number, y: number, w: number, h: number, rgb: string, a: number) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
  };
  const nearFace = (x: number, y: number, d: number) => FACES.some(([a, b]) => Math.hypot(a - x, b - y) < d);

  // The bare foot, tarred at the ground: the paint stops at a ragged edge and has run in places.
  const edge: P[] = [];
  for (let x = 0; x <= W; x += 13) edge.push([x, FOOT + (x % W ? rng.range(-4, 4) : 0)]);
  poly('#958e81', [...edge, [W, H], [0, H]]);
  const drips = tide(INK, NIGHT);
  for (let i = 0; i < 90; i++) {
    const x = rng.range(4, W - 4);
    line(drips, rng.range(2, 5), [[x, FOOT - 6], [x, FOOT + rng.range(6, 30)]]);
  }
  for (let i = 0; i < 260; i++) {
    c.fillStyle = `rgba(${rng.chance(0.6) ? '52,46,40' : '205,198,184'},${rng.range(0.06, 0.2).toFixed(3)})`;
    c.fillRect(rng.range(0, W), rng.range(FOOT + 2, H), rng.range(6, 60), rng.range(1, 5));
  }
  const tar = c.createLinearGradient(0, H - 34, 0, H);
  tar.addColorStop(0, 'rgba(26,23,22,0)');
  tar.addColorStop(1, 'rgba(26,23,22,0.85)');
  c.fillStyle = tar;
  c.fillRect(0, H - 34, W, 34);

  // Chalked by the sun, in patches.
  for (let i = 0; i < 16; i++) {
    const [x, y, r] = [rng.range(130, W - 130), rng.range(60, 860), rng.range(60, 130)];
    if (nearFace(x, y, 230)) continue;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(214,206,188,0.2)');
    g.addColorStop(1, 'rgba(214,206,188,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // The joints of the pours, 1.2 m apart, and the ties' plugged holes.
  for (let y = 26, row = 0; y < H; y += 39.6, row++) {
    c.fillStyle = 'rgba(20,16,26,0.16)';
    c.fillRect(0, y, W, 1.6);
    c.fillStyle = 'rgba(255,248,228,0.1)';
    c.fillRect(0, y + 1.6, W, 1.4);
    for (let x = 51 + (row % 2) * 51; x < W; x += 102.4) oval(x, y + 19, 1.7, 1.7, 'rgba(24,20,28,0.3)');
  }
  // Soot and lime run down from the band, rust from its bolts and in the clefts.
  for (let i = 0; i < 190; i++) {
    const x = rng.range(0, W - 20);
    if (nearFace(x, 640, 150)) continue;
    const pale = rng.chance(0.3);
    fade(x, rng.chance(0.72) ? 0 : rng.range(150, 620), rng.range(2, pale ? 8 : 17), rng.range(90, 520), pale ? '226,220,204' : '30,25,30', rng.range(0.08, pale ? 0.22 : 0.3));
  }
  for (let bay = 0; bay <= 10; bay++) for (let i = 0; i < 6; i++) fade(Math.min(W - 8, Math.max(0, bay * BAY + rng.range(-26, 22))), rng.chance(0.5) ? 0 : rng.range(180, 700), rng.range(3, 9), rng.range(120, 340), '142,68,30', rng.range(0.2, 0.42));
  // Paint gone to the concrete: by the ground, under the band and beside the clefts.
  for (let i = 0; i < 150; i++) {
    const kind = i % 3;
    const x = kind === 2 ? rng.int(0, 9) * BAY + rng.pick([22, BAY - 22]) + rng.range(-20, 20) : rng.range(26, W - 26);
    const y = kind === 0 ? FOOT - 4 - 100 * rng.next() ** 2 : kind === 1 ? 20 + 110 * rng.next() ** 2 : rng.range(60, 930);
    if (nearFace(x, y, 190)) continue;
    const r = rng.range(3, kind === 0 ? 21 : 14);
    const chip = Array.from({ length: 9 }, (_, j): P => {
      const d = r * rng.range(0.55, 1.15);
      return [x + Math.cos((j / 9) * TAU) * d * 0.8, y + Math.sin((j / 9) * TAU) * d * 1.25];
    });
    poly('rgba(18,16,28,0.5)', chip.map(([a, b]): P => [a - 1.5, b - 2]));
    poly(rng.pick(['#a59e90', '#97907f', '#b0a999']), chip);
  }
  for (let i = 0; i < 16; i++) {
    let [x, y] = [rng.range(60, W - 60), rng.range(40, 700)];
    if (nearFace(x, y + 90, 230)) continue;
    const crack: P[] = [[x, y]];
    for (let j = 0; j < 11; j++) crack.push([x += rng.range(-10, 10), y += rng.range(8, 26)]);
    line('rgba(22,18,26,0.5)', 1.6, crack);
  }

  // The silos' old numbers, 1 to 5 from the west; the riveted doors to the street; and the mural's name.
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let bay = 0; bay < 10; bay++) {
    const x = (bay + 0.5) * BAY;
    c.fillStyle = 'rgba(28,30,38,0.72)';
    c.font = '700 46px Anton, Impact, "Arial Black", sans-serif';
    c.fillText(String(bay < 5 ? 5 - bay : bay - 4), x, 994);
    if (bay < 5) continue;
    const [l, t, w, h] = [x - 118, 948, 46, 76];
    c.fillStyle = 'rgba(16,14,18,0.6)';
    c.fillRect(l - 4, t - 4, w + 8, h + 4);
    c.fillStyle = '#4c5a5c';
    c.fillRect(l, t, w, h);
    c.fillStyle = '#5d6d6e';
    c.fillRect(l + 5, t + 6, w - 10, h - 12);
    for (let j = 0; j < 9; j++) for (const s of [2.5, w - 2.5]) {
      oval(l + s, t + 5 + j * 8.2, 1.7, 1.7, '#222a2c');
      oval(l + s - 0.5, t + 4.4 + j * 8.2, 1, 1, '#aebab8');
    }
    c.fillStyle = '#1c2224';
    c.fillRect(l + w - 13, t + 36, 4, 9);
    fade(l + 4, t + 6, w - 8, 60, '142,68,30', 0.35);
  }
  c.fillStyle = 'rgba(28,30,38,0.85)';
  c.font = '700 19px Anton, Impact, "Arial Black", sans-serif';
  c.fillText('WHEN THE STARS WENT UNDER', 5.5 * BAY + 120, 984, 150);
  c.font = '700 12px Georgia, "Times New Roman", serif';
  c.fillText('KILN POINT', 5.5 * BAY + 120, 1002, 130);

  const t = toTexture(sheet);
  // It runs on round the row, but not over the top.
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------------------------------------------------------------------
// The floodlights

interface Lamp { readonly at: V; readonly tint: RGB }
const WARM: RGB = [1, 0.85, 0.66];
const COOL: RGB = [0.82, 0.94, 1];
/** The outriggers' lamps in front of the clefts, looking up, and the goosenecks' over the band, looking down. */
const OUTRIGGER = { y: 6.95, z: 9.35 } as const;
const GOOSENECK = { y: 32.2, out: 8.5 } as const;
const LAMPS: readonly Lamp[] = [
  ...[-1, 1].flatMap((d) => [
    ...CLEFTS.map((x): Lamp => ({ at: [x, OUTRIGGER.y, d * OUTRIGGER.z], tint: WARM })),
    ...SILOS.map((k): Lamp => ({ at: [k * PITCH, GOOSENECK.y, d * GOOSENECK.out], tint: COOL })),
  ]),
  ...[-1, 1].map((s): Lamp => ({ at: [s * (2 * PITCH + GOOSENECK.out), GOOSENECK.y, 0], tint: COOL })),
];

/** The floodlights' light at a point that faces n: it falls off far slower than theirs would, as if each were well aimed. */
function flooded(p: V, n: V): RGB {
  const out: [number, number, number] = [0, 0, 0];
  for (const { at, tint } of LAMPS) {
    const [dx, dy, dz] = [at[0] - p[0], at[1] - p[1], at[2] - p[2]];
    const d = Math.hypot(dx, dy, dz) + 1e-6;
    const facing = (n[0] * dx + n[1] * dy + n[2] * dz) / d;
    if (facing <= 0) continue;
    const e = (0.85 * Math.sqrt(facing)) / (1 + (d / 14) ** 2);
    for (let i = 0; i < 3; i++) out[i] += e * tint[i];
  }
  return out;
}

/** The painted walls, the picture on their uvs and in their colour the shade of the clefts, the band and the ground. */
function walls(): THREE.BufferGeometry {
  const [pos, nrm, uv, col, lit, idx]: number[][] = [[], [], [], [], [], []];
  for (let bay = 0; bay < 10; bay++) {
    // North from the east end to the west, then south from the west end to the east.
    const [silo, d] = bay < 5 ? [2 - bay, -1] : [bay - 7, 1];
    const base = pos.length / 3;
    for (const y of RINGS) for (let i = 0; i <= SEG; i++) {
      const a = Math.PI * (i / SEG - 0.5);
      const n: V = [d * Math.sin(a), 0, d * Math.cos(a)];
      const p: V = [silo * PITCH + R * n[0], y, R * n[2]];
      const cleft = Math.abs(silo + Math.sign(n[0])) <= 2 ? smooth(0.7, 1, Math.abs(n[0])) : 0;
      const shade = (1 - 0.55 * cleft) * (0.8 + 0.2 * smooth(0, 2.6, y)) * (1 - 0.25 * smooth(29.2, 30.6, y));
      pos.push(...p);
      nrm.push(...n);
      uv.push((bay + 0.5 + 0.5 * (WRAP * Math.sin(a) + (1 - WRAP) * (i / SEG - 0.5) * 2)) / 10, y / TALL);
      col.push(shade, shade, shade);
      lit.push(...scaleRgb(flooded(p, n), 1 - 0.6 * cleft));
    }
    for (let j = 0; j + 1 < RINGS.length; j++) for (let i = 0; i < SEG; i++) {
      const a = base + j * (SEG + 1) + i;
      const e = a + SEG + 1;
      idx.push(a, a + 1, e + 1, a, e + 1, e);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nrm, 3], ['uv', uv, 2], ['color', col, 3], ['aFlood', lit, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(idx);
  return g;
}

/** A builder's geometry with the floodlights' light and what glows of itself in aFlood; it has no picture, so no uvs. */
function bake(g: GeoBuilder): THREE.BufferGeometry {
  const geo = g.build();
  const [p, n, own] = ['position', 'normal', 'aSeed'].map((name) => geo.getAttribute(name));
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const seed = own.getX(i);
    // Over the band only what spills past the lamps' shades.
    const light = seed ? OWN[seed] : scaleRgb(flooded([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)]), p.getY(i) > TALL ? 0.5 : 0.8);
    out.set(light, i * 3);
  }
  geo.deleteAttribute('aSeed');
  geo.deleteAttribute('uv');
  geo.setAttribute('aFlood', new THREE.BufferAttribute(out, 3));
  return geo;
}

// ---------------------------------------------------------------------------
// The works

/** `works` casts a shadow; `fine` is too thin to. */
interface Kit { readonly works: GeoBuilder; readonly fine: GeoBuilder }

const bar = (g: GeoBuilder, a: V, b: V, w: number, color: RGB, ends = false) => strut(g, a, b, w, color, UV, ends);
const box = (g: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: RGB, skip = '') => block(g, x0, y0, z0, x1, y1, z1, color, UV, skip);

/** What `draw` adds glows of itself, as OWN has it. */
function glowing(g: GeoBuilder, own: number, draw: () => void): void {
  g.seed = own;
  draw();
  g.seed = 0;
}

/** A rivet's head on a level normal (nx, nz). */
function rivet(g: GeoBuilder, x: number, y: number, z: number, nx: number, nz: number, s: number, color: RGB): void {
  const at = (u: number, v: number): V => [x - nz * u * s, y + v * s, z + nx * u * s];
  const tip: V = [x + nx * 0.055, y, z + nz * 0.055];
  const ring = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 4];
    tri(g, p, q, tip, [(p[0] + q[0]) / 2 - x + nx * s, (p[1] + q[1]) / 2 - y, (p[2] + q[2]) / 2 - z + nz * s], color);
  });
}

/** The steel band round each silo's head, its rivets, the deck inside it, and the railing round all five. */
function crown({ works, fine }: Kit): void {
  const N = 24;
  const flat = 6.22 * Math.cos(Math.PI / N);
  for (const k of SILOS) {
    const x = k * PITCH;
    // (Neighbours' bands cross over the clefts: a little higher and lower, so that no two decks share a plane.)
    const top = ROOF - 0.08 - (k % 2 ? 0.03 : 0);
    prism(works, x, 0, 6, 6.22, 30.46, 30.6, N, scaleRgb(BAND, 0.8), false);
    prism(works, x, 0, 6.22, 6.22, 30.6, top, N, BAND, false);
    prism(works, x, 0, 6.22, 6.08, top, top + 0.08, N, CONCRETE);
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * TAU;
      const [nx, nz] = [Math.cos(a), Math.sin(a)];
      if (Math.abs(nx) > 0.9 && Math.abs(k + Math.sign(nx)) <= 2) continue;
      for (const u of [-0.41, 0.41]) rivet(fine, x + nx * flat - nz * u, 30.88, nz * flat + nx * u, nx, nz, 0.075, scaleRgb(BAND, 1.35));
    }
  }
  const rim = 5.85;
  const post = (k: number, deg: number, d: number): V => [k * PITCH + d * rim * Math.sin((deg * Math.PI) / 180), ROOF, d * rim * Math.cos((deg * Math.PI) / 180)];
  const round: V[] = [];
  for (const d of [1, -1]) {
    for (const k of SILOS) for (let i = 0; i < 6; i++) round.push(post(k * d, -66 + i * 26.4, d));
    round.push(post(2 * d, 90, d));
  }
  round.forEach((p, i) => {
    const q = round[(i + 1) % round.length];
    bar(fine, [p[0], ROOF - 0.05, p[2]], [p[0], ROOF + 1.1, p[2]], 0.07, SAFETY);
    for (const h of [0.55, 1.08]) bar(fine, [p[0], ROOF + h, p[2]], [q[0], ROOF + h, q[2]], 0.055, SAFETY);
  });
  // Where the railing crosses a cleft, a plate to walk on.
  for (const x of CLEFTS) for (const z of [-1.9, 1.9]) box(works, x - 1.05, ROOF - 0.05, z - 0.62, x + 1.05, ROOF + 0.04, z + 0.62, IRON);
}

/** A clad gallery along the tops on steel trestles, a window to every other sheet of its cladding if `windows`. */
function gallery({ works }: Kit, x0: number, x1: number, y1: number, ridge: number, windows: boolean): void {
  const [y0, half] = [32.35, 2.3];
  const n = Math.round((x1 - x0) / 1.75);
  const at = (i: number) => x0 + ((x1 - x0) * i) / n;
  for (const d of [-1, 1]) {
    const z = d * half;
    for (let i = 0; i < n; i++) {
      const [a, b] = [at(i), at(i + 1)];
      face(works, [a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [0, 0, d], (i * 5) % 7 === 3 ? RUSTED : i % 2 ? SHEET_A : SHEET_B, UV);
      if (i % 2 === 0) {
        box(works, a - 0.05, y0, Math.min(z, z + d * 0.07), a + 0.05, y1, Math.max(z, z + d * 0.07), SHEET_B, d > 0 ? 'yYz' : 'yYZ');
      } else if (windows) {
        const [l, r, w] = [a + 0.32, b - 0.32, z + d * 0.03];
        glowing(works, WINDOW, () => face(works, [l, y0 + 1.5, w], [r, y0 + 1.5, w], [r, y0 + 2.5, w], [l, y0 + 2.5, w], [0, 0, d], PANE, UV));
        box(works, l - 0.08, y0 + 1.38, Math.min(z, z + d * 0.12), r + 0.08, y0 + 1.5, Math.max(z, z + d * 0.12), IRON, d > 0 ? 'z' : 'Z');
      }
    }
    for (const y of [y0 - 0.12, y1 - 0.14]) box(works, x0 - 0.06, y, Math.min(z, z + d * 0.1), x1 + 0.06, y + 0.2, Math.max(z, z + d * 0.1), IRON);
  }
  const [E, S] = [0.35, y1 - 0.01];
  pitched(works, { minX: x0, minZ: -half, maxX: x1, maxZ: half }, y1, ridge, true, E, ROOFING, SHEET_A);
  face(works, [x0 - E, S, -half - E], [x1 + E, S, -half - E], [x1 + E, S, half + E], [x0 - E, S, half + E], [0, -1, 0], IRON, UV);
  face(works, [x0, y0, -half], [x1, y0, -half], [x1, y0, half], [x0, y0, half], [0, -1, 0], IRON, UV);
  for (const [x, d] of [[x0, -1], [x1, 1]] as const) face(works, [x, y0, -half], [x, y0, half], [x, y1, half], [x, y1, -half], [d, 0, 0], SHEET_B, UV);
  const bents = Math.max(2, Math.round((x1 - x0) / 4.6));
  for (let i = 0; i <= bents; i++) {
    const x = x0 + 0.3 + ((x1 - x0 - 0.6) * i) / bents;
    for (const z of [-1.95, 1.95]) box(works, x - 0.11, ROOF - 0.1, z - 0.11, x + 0.11, y0, z + 0.11, IRON, 'yY');
    bar(works, [x, ROOF, -1.95], [x, y0, 1.95], 0.09, IRON);
  }
}

/** A five-pointed star of steel plate on the headhouse's wall: the one that stayed up. */
function plateStar(g: GeoBuilder, x: number, y: number, z: number, d: number, r: number): void {
  const at = (i: number, out: number): V => {
    const [a, q] = [(i / 10) * TAU + Math.PI / 2, i % 2 ? r * 0.44 : r];
    return [x + Math.cos(a) * q, y + Math.sin(a) * q, z + d * out];
  };
  for (let i = 0; i < 10; i++) {
    glowing(g, STAR, () => tri(g, at(i, 0.16), at(i + 1, 0.16), [x, y, z + d * 0.34], [0, 0, d], lin(GOLD)));
    const [p, q] = [at(i, 0), at(i + 1, 0)];
    face(g, p, q, at(i + 1, 0.16), at(i, 0.16), [(p[0] + q[0]) / 2 - x, (p[1] + q[1]) / 2 - y, 0], IRON, UV);
  }
}

function headhouse({ works, fine }: Kit): void {
  const [x0, x1, zh, y0, y1] = [7.4, 16.6, 3.9, ROOF - 0.1, 38.2];
  const mid = (x0 + x1) / 2;
  for (const d of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const [a, b] = [x0 + ((x1 - x0) * i) / 5, x0 + ((x1 - x0) * (i + 1)) / 5];
      face(works, [a, y0, d * zh], [b, y0, d * zh], [b, y1, d * zh], [a, y1, d * zh], [0, 0, d], i % 2 ? SHEET_A : SHEET_B, UV);
      const [l, r, z] = [a + 0.42, b - 0.42, d * (zh + 0.04)];
      glowing(works, WINDOW, () => face(works, [l, 36.7, z], [r, 36.7, z], [r, 37.6, z], [l, 37.6, z], [0, 0, d], PANE, UV));
    }
    for (let i = 0; i < 4; i++) {
      const [a, b, x] = [-zh + (zh * i) / 2, -zh + (zh * (i + 1)) / 2, d > 0 ? x1 : x0];
      face(works, [x, y0, a], [x, y0, b], [x, y1, b], [x, y1, a], [d, 0, 0], i % 2 ? SHEET_A : SHEET_B, UV);
    }
    for (const x of [x0, x1]) {
      box(works, x - 0.16, y0, d * zh - 0.16, x + 0.16, y1, d * zh + 0.16, IRON, 'yY');
      for (let i = 0; i < 7; i++) rivet(fine, x, y0 + 0.6 + i * 1.05, d * (zh + 0.16), 0, d, 0.07, scaleRgb(IRON, 1.7));
    }
    for (const y of [32.35, 36.35, 37.85]) box(works, x0, y, Math.min(d * zh, d * (zh + 0.12)), x1, y + 0.2, Math.max(d * zh, d * (zh + 0.12)), IRON);
    plateStar(works, mid, 34.4, d * (zh + 0.08), d, 1.65);
    // Spouts down to the silos either side, each into its hatch.
    for (const s of [-1, 1]) {
      const foot = mid + s * 11.4;
      tube(works, [mid + s * 4.4, 36.9, d * 3.6], [foot, ROOF + 0.35, d * 3.9], 0.28, 0.28, 8, PIPES[(s + d + 2) / 2]);
      prism(works, foot, d * 3.9, 0.55, 0.36, ROOF - 0.05, ROOF + 0.5, 8, IRON);
    }
  }
  const E = 0.4;
  pitched(works, { minX: x0, minZ: -zh, maxX: x1, maxZ: zh }, y1, 39.5, true, E, ROOFING, SHEET_A);
  face(works, [x0 - E, y1 - 0.01, -zh - E], [x1 + E, y1 - 0.01, -zh - E], [x1 + E, y1 - 0.01, zh + E], [x0 - E, y1 - 0.01, zh + E], [0, -1, 0], IRON, UV);
  prism(works, mid, 0, 0.5, 0.5, 39.1, 40, 8, GALVANISED, false);
  prism(works, mid, 0, 0.78, 0, 40, 40.4, 8, GALVANISED);
  prism(works, mid, 0, 0.5, 0.78, 39.96, 40, 8, IRON, false);
  bar(works, [x1 - 0.7, 39.2, 0], [x1 - 0.7, 40.55, 0], 0.1, IRON);
  glowing(works, BEACON, () => box(works, x1 - 0.82, 40.5, -0.12, x1 - 0.58, 40.74, 0.12, lin('#c4281c')));
}

/** Dust cyclones beside the gallery: a drum over a cone, on legs, a duct in from the wall. */
function cyclones({ works }: Kit): void {
  for (const [x, z] of [[-13.6, -3.75], [-10.4, -3.75], [-20.4, 3.75]] as const) {
    prism(works, x, z, 0.9, 0.9, 34.1, 36.3, 12, GALVANISED);
    prism(works, x, z, 0.18, 0.9, 32.3, 34.1, 12, scaleRgb(GALVANISED, 0.9), false);
    prism(works, x, z, 0.18, 0.18, ROOF - 0.05, 32.3, 6, IRON, false);
    tube(works, [x, 35.6, z], [x, 35, Math.sign(z) * 2.2], 0.32, 0.32, 8, GALVANISED);
    for (const s of [-1, 1]) bar(works, [x + s * 0.95, ROOF - 0.05, z], [x + s * 0.88, 34.7, z], 0.1, IRON);
  }
}

/** Half the width of a cleft, z m out from the row's middle line. */
const cleftHalf = (z: number): number => R - Math.sqrt(R * R - z * z);

/** What hangs in the clefts: a downpipe in each, platforms and a ladder in some, an outrigger with two floodlights before all. */
function clefts({ works, fine }: Kit): void {
  CLEFTS.forEach((x, i) => {
    for (const d of [-1, 1]) {
      // Touching both silos, too deep in the cleft for anyone to walk into.
      const [r, color] = [0.2, PIPES[(i + (d > 0 ? 2 : 0)) % 4]];
      const z = d * Math.sqrt((R + r) ** 2 - R * R);
      prism(fine, x, z, r, r, 0, ROOF + 0.1, 8, color, false);
      for (const y of [5.6, 14.6, 24]) {
        prism(fine, x, z, r, r + 0.08, y, y + 0.09, 8, scaleRgb(color, 0.6), false);
        prism(fine, x, z, r + 0.08, r, y + 0.09, y + 0.18, 8, scaleRgb(color, 0.75), false);
      }
      tube(fine, [x, ROOF + 0.05, z], [x, 33.1, d * 2.25], r, r, 8, color);

      const { y, z: out } = OUTRIGGER;
      box(works, x - 0.62, 6.35, d * 2.55 - 0.1, x + 0.62, 6.65, d * 2.55 + 0.1, IRON);
      bar(works, [x, 6.5, d * 2.5], [x, 6.75, d * out], 0.14, IRON, true);
      bar(works, [x, 8.7, d * 2.1], [x, 6.72, d * 7.4], 0.06, IRON);
      bar(works, [x - 0.6, 6.75, d * out], [x + 0.6, 6.75, d * out], 0.1, IRON, true);
      for (const s of [-1, 1]) lampHead(works, [x + s * 0.5, y, d * out], [x + s * 6, 17, d * 6], 0.2);
    }
  });
  for (const [x, y, d] of [[-6, 11.5, 1], [-6, 21.5, 1], [18, 16, 1], [-18, 20.5, -1]] as const) platform(fine, x, y, d);
  // The ladder to the top, on the street side, from over the outrigger.
  const [x, z] = [-6, 2.66];
  for (const s of [-0.24, 0.24]) bar(fine, [x + s, 7.4, z], [x + s, ROOF + 1.1, z], 0.06, SAFETY);
  for (let y = 7.7; y < ROOF; y += 0.62) bar(fine, [x - 0.24, y, z], [x + 0.24, y, z], 0.04, GALVANISED);
}

/** A platform let into a cleft on two brackets, a railing along its front. */
function platform(g: GeoBuilder, x: number, y: number, d: number): void {
  const [z0, z1] = [2.1, 4.7];
  const [a, b] = [cleftHalf(z0), cleftHalf(z1) - 0.03];
  const deck = (h: number): [V, V, V, V] => [[x - a, h, d * z0], [x + a, h, d * z0], [x + b, h, d * z1], [x - b, h, d * z1]];
  face(g, ...deck(y), [0, 1, 0], IRON, UV);
  face(g, ...deck(y - 0.1), [0, -1, 0], scaleRgb(IRON, 0.7), UV);
  box(g, x - b, y - 0.18, d * z1 - 0.05, x + b, y + 0.1, d * z1 + 0.05, SAFETY);
  for (const s of [-1, 1]) bar(g, [x + s * 1.25, y - 0.1, d * (z1 - 0.3)], [x + s * 0.4, y - 1.9, d * 2.1], 0.1, IRON);
  for (const s of [-1, 0, 1]) bar(g, [x + s * (b - 0.12), y, d * z1], [x + s * (b - 0.12), y + 1.1, d * z1], 0.07, SAFETY);
  for (const h of [0.55, 1.08]) bar(g, [x - b, y + h, d * z1], [x + b, y + h, d * z1], 0.055, SAFETY);
}

/** A floodlight at `at` that looks to `to`: a square can and its lens. */
function lampHead(g: GeoBuilder, at: V, to: V, half: number): void {
  const dir = new THREE.Vector3(to[0] - at[0], to[1] - at[1], to[2] - at[2]).normalize();
  const step = (k: number): V => [at[0] + dir.x * k, at[1] + dir.y * k, at[2] + dir.z * k];
  bar(g, step(-0.2), step(0.2), half * 2, IRON, true);
  const s = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(half * 0.84);
  const t = new THREE.Vector3().crossVectors(dir, s);
  const o = step(0.21);
  const corner = (p: number, q: number): V => [o[0] + s.x * p + t.x * q, o[1] + s.y * p + t.y * q, o[2] + s.z * p + t.z * q];
  glowing(g, LENS, () => face(g, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), [dir.x, dir.y, dir.z], [1, 0.93, 0.8], UV));
}

/** The goosenecks over the band: one before each silo on either side, and one at each end of the row. */
function goosenecks({ works }: Kit): void {
  const neck = (x: number, nx: number, nz: number) => {
    const at = (out: number, y: number): V => [x + nx * out, y, nz * out];
    bar(works, at(6, 30.95), at(7.6, 32.6), 0.1, IRON);
    bar(works, at(7.6, 32.6), at(GOOSENECK.out, GOOSENECK.y + 0.2), 0.1, IRON);
    lampHead(works, at(GOOSENECK.out, GOOSENECK.y), at(6, 14), 0.23);
  };
  for (const k of SILOS) for (const d of [-1, 1]) neck(k * PITCH, 0, d);
  for (const s of [-1, 1]) neck(s * 2 * PITCH, s, 0);
}

/** The light that spills on the ground along both sides, brightest before the outriggers; black, so nothing, at its edges. */
function spill(): THREE.BufferGeometry {
  const [pos, col, idx]: number[][] = [[], [], []];
  const [COLS, ROWS, X] = [24, 5, 37];
  for (const d of [-1, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      const [x, z] = [-X + (2 * X * i) / COLS, 2.5 + (11 * j) / ROWS];
      const pools = 0.55 + 0.45 * Math.max(...CLEFTS.map((q) => Math.exp(-(((x - q) / 4) ** 2))));
      const k = pools * (1 - smooth(27, X, Math.abs(x))) * (1 - smooth(5.5, 13.5, z));
      pos.push(x, 0.02, d * z);
      col.push(0.26 * k, 0.21 * k, 0.15 * k);
    }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const a = base + j * (COLS + 1) + i;
      const e = a + COLS + 1;
      if (d > 0) idx.push(e, e + 1, a + 1, e, a + 1, a);
      else idx.push(a, a + 1, e + 1, a, e + 1, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------
// The materials

const NOISE = /* glsl */ `
uniform float uWet;
varying vec3 vFlood;
float siloHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float siloNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( siloHash( i ), siloHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( siloHash( i + vec2( 0.0, 1.0 ) ), siloHash( i + 1.0 ), f.x ), f.y );
}`;

/**
 * On the picture (the only one with a map) the concrete's grain, which the sheet's 3 cm texels are too coarse for, fading out
 * before it would shimmer; and the rain, which comes down the walls in runs and wets their heads first.
 */
const WEATHER = /* glsl */ `
float siloWet = uWet;
#ifdef USE_MAP
{
  vec2 k = vMapUv * vec2( ${(10 * PITCH).toFixed(1)}, ${TALL.toFixed(1)} );
  float px = max( fwidth( k.x ), fwidth( k.y ) );
  float grain = 0.6 * siloNoise( k * 26.0 ) + 0.4 * siloNoise( k * 61.0 + 7.3 );
  diffuseColor.rgb *= 1.0 + 0.3 * ( grain - 0.5 ) * ( 1.0 - smoothstep( 0.006, 0.03, px ) );
  diffuseColor.rgb *= 1.0 + 0.12 * ( siloNoise( k * vec2( 1.7, 0.6 ) ) - 0.5 );
  float runs = 0.65 * siloNoise( vec2( k.x * 2.3, k.y * 0.11 ) ) + 0.35 * siloNoise( vec2( k.x * 7.0, k.y * 0.2 + 5.0 ) );
  siloWet *= smoothstep( 0.55, 0.85, runs + 0.4 * vMapUv.y + 0.3 * uWet );
}
#endif
diffuseColor.rgb *= 1.0 - 0.3 * siloWet;`;

/** A material that weathers, wets and is floodlit after dark; walls and works differ only in their map and finish. */
function weathered(view: CountryView, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, ...params });
  const { uWet } = view.city.wet.uniforms;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = uWet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFlood;\nvarying vec3 vFlood;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlood = aFlood;');
    // (The software tier's Lambert has no roughness, and keeps the rest.)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${WEATHER}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.3, 0.85 * siloWet );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb * vFlood;');
  };
  mat.customProgramCacheKey = () => 'gta7-mural-silos';
  view.city.materials.facadeWalls.push(mat);
  return mat;
}

/** Builds the five silos in a row along x, the middle one at (x, z), on level ground at height y; their walls are the caller's colliders. */
export function buildMuralSilos(view: CountryView, x: number, z: number, y: number): void {
  const { kitTextures, nightU, software } = view.city;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow: boolean, receive = true) =>
    view.add(geo.translate(x, y, z), mat, { name, shadow, receive, split: false });

  const map = paintMural(software);
  kitTextures.push(map);
  add(walls(), weathered(view, { name: 'mural-silos', map, roughness: 0.84 }), 'mural-silos', true);

  const kit: Kit = { works: new GeoBuilder(true, true), fine: new GeoBuilder(true, true) };
  crown(kit);
  gallery(kit, -26.6, 7.4, 35.7, 36.9, true);
  gallery(kit, 16.6, 26.6, 34.8, 35.8, false);
  headhouse(kit);
  cyclones(kit);
  clefts(kit);
  goosenecks(kit);
  const steel = weathered(view, { name: 'mural-silos-works', roughness: 0.66, metalness: 0.15 });
  add(bake(kit.works), steel, 'mural-silos-works', true);
  add(bake(kit.fine), steel, 'mural-silos-fine', false);

  const light = new THREE.MeshBasicMaterial({
    name: 'mural-silos-spill', vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  light.onBeforeRender = () => {
    light.opacity = nightU.night.value;
  };
  add(spill(), light, 'mural-silos-spill', false, false);
}
