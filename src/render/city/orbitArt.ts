// Club Orbit's four screenprints, for its front on East Elm and its red velvet room: the house bill, and one for each headliner.
//
// Each is pulled in four flat inks over an off-white stock, on a 512 by 768 sheet. The colour plates sit a little out of register
// with the key, so a sliver of bare stock shows down one side of a shape and the ink runs under the line on the other. Lettering
// is always printed once, in register. Every sheet has a ringed planet on it somewhere. Nothing runs before drawOrbitPoster().

import { Rng } from '../../core/rng';

const [W, H] = [512, 768];
const SHEET = `M0,0 H${W} V${H} H0 Z`;
const TAU = Math.PI * 2;
const PAPER = '#fdf1da';

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
type Dot = readonly [x: number, y: number, r: number];
/** A tapering stroke: from, to, its width in the middle, and how far the middle bows to the right of its course. */
type Cut = readonly [x0: number, y0: number, x1: number, y1: number, wide: number, bow?: number];
/** A point on a line, its normal, the half width there, and how far along it is (0 to 1). */
interface Rib { x: number; y: number; nx: number; ny: number; half: number; t: number }

const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

// ---------------------------------------------------------------------------
// The press

const oval = (x: number, y: number, rx: number, ry = rx, sweep = 1) => `M${x - rx},${y} a${rx},${ry} 0 1 ${sweep} ${2 * rx},0 a${rx},${ry} 0 1 ${sweep} ${-2 * rx},0 Z`;
const outline = (p: readonly P[]) => `M${p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')} Z`;

function fill(c: Ctx, ink: string, d: string): void {
  c.fillStyle = ink;
  c.fill(new Path2D(d));
}

function line(c: Ctx, ink: string, wide: number, d: string): void {
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke(new Path2D(d));
}

function place(c: Ctx, x: number, y: number, k: number, turn: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(k, k);
  draw();
  c.restore();
}

function inside(c: Ctx, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

/** One shape off two plates: bare stock, its ink slipped out of register, then the key line where it belongs. */
function plate(c: Ctx, ink: string, key: string, wide: number, d: string): void {
  fill(c, PAPER, d);
  place(c, 2.6, -1.8, 1, 0, () => fill(c, ink, d));
  line(c, key, wide, d);
}

const dots = (c: Ctx, ink: string, list: readonly Dot[]) => fill(c, ink, list.map(([x, y, r]) => oval(x, y, r)).join(' '));

/** Four-pointed twinkles. */
const sparks = (c: Ctx, ink: string, list: readonly Dot[]) => fill(c, ink, list.map(([x, y, r]) => {
  return `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} Z`;
}).join(' '));

const engrave = (c: Ctx, ink: string, cuts: readonly Cut[]) => fill(c, ink, cuts.map(([x0, y0, x1, y1, wide, bow = 0]) => {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  const middle = (off: number) => `${(x0 + x1) / 2 + ((y0 - y1) / l) * off},${(y0 + y1) / 2 + ((x1 - x0) / l) * off}`;
  return `M${x0},${y0} Q${middle(2 * bow + wide)} ${x1},${y1} Q${middle(2 * bow - wide)} ${x0},${y0} Z`;
}).join(' '));

/** A halftone within `r` of a point, on a screen turned 45 degrees; `size` gives each dot's radius, none if it is not positive. */
function tone(c: Ctx, ink: string, x: number, y: number, r: number, size: (dx: number, dy: number) => number): void {
  const n = Math.ceil(r / 4);
  dots(c, ink, times((2 * n + 1) * (n + 1), (i): Dot => {
    const row = Math.floor(i / (n + 1));
    const [dx, dy] = [(i % (n + 1)) * 8 + (row % 2) * 4 - r, row * 4 - r];
    return [x + dx, y + dy, Math.min(4.4, size(dx, dy))];
  }).filter((d) => d[2] > 0.3));
}

/** A ring about the origin, `r` by `ry` outside and `q` by `qy` inside: the half behind a planet, or the half in front of it. */
function ring(c: Ctx, front: boolean, ink: string, key: string, r: number, ry: number, q: number, qy: number): void {
  inside(c, front ? 'M-300,-0.6 H300 V300 H-300 Z' : 'M-300,0.6 H300 V-300 H-300 Z', () => {
    plate(c, ink, key, 3.4, `${oval(0, 0, r, ry)} ${oval(0, 0, q, qy, 0)}`);
  });
}

/** A smooth line through points that each carry a half width. */
function spine(p: readonly Dot[], per: number): Rib[] {
  const last = p.length - 1;
  return times(last * per + 1, (i) => {
    const k = Math.min(last - 1, Math.floor(i / per));
    const s = i / per - k;
    const [a, b, d, e] = [p[Math.max(0, k - 1)], p[k], p[k + 1], p[Math.min(last, k + 2)]];
    const axis = (j: 0 | 1): P => {
      const [u, v, w] = [d[j] - a[j], 2 * a[j] - 5 * b[j] + 4 * d[j] - e[j], 3 * (b[j] - d[j]) + e[j] - a[j]];
      return [b[j] + (s / 2) * (u + s * (v + s * w)), u + s * (2 * v + 3 * s * w)];
    };
    const [[x, tx], [y, ty]] = [axis(0), axis(1)];
    const l = Math.hypot(tx, ty) || 1;
    return { x, y, nx: -ty / l, ny: tx / l, half: b[2] + (d[2] - b[2]) * s, t: i / (last * per) };
  });
}

const DISPLAY = '400 100px Anton, Impact, "Arial Black", sans-serif';
const SMALL = '700 100px Rajdhani, "Arial Narrow", sans-serif';

/** A line of capitals `cap` high from x. It fills `room`, but its letters are never widened by more than a fifth or so. */
function word(c: Ctx, text: string, x: number, base: number, room: number, cap: number, face = DISPLAY, turn = 0): void {
  c.font = face;
  const ky = cap / (c.measureText('H').actualBoundingBoxAscent || 80);
  const kx = Math.min(room / c.measureText(text).width, ky * 1.22);
  place(c, x, base, 1, turn, () => {
    c.scale(kx, ky);
    c.fillStyle = PAPER;
    c.fillText(text, 0, 0);
  });
}

/** Pinholes where the squeegee ran dry. They go on before the lettering, to leave that clean. */
const wear = (c: Ctx, rng: Rng) => dots(c, PAPER, times(150, (): Dot => [rng.range(0, W), rng.range(0, H), rng.range(0.3, 1.15)]));

// ---------------------------------------------------------------------------
// 0. The house bill: a microphone with a ring round it, planted in the town, and a star going up behind

const [INK, RED, BRASS, SILVER] = ['#19172b', '#e5321f', '#f2ab2e', '#a3b5b3'];

const SHELL = 'M-84,-30 C-84,-78.6 -46.4,-118 0,-118 S84,-78.6 84,-30 L80,62 C80,92.9 44.2,118 0,118 S-80,92.9 -80,62 Z';
/** Half the shell's width at a height, to run the grille round it. */
const girth = (y: number) => (y < -30 ? 84 * Math.sqrt(1 - ((y + 30) / 88) ** 2) : y > 62 ? 80 * Math.sqrt(1 - ((y - 62) / 56) ** 2) : 84 - (y + 30) / 23);
/** A slot down the grille, `u` of the way from the middle to the side. */
const slot = (u: number, y0: number, y1: number, wide: number) => {
  const side = (s: number) => times(13, (i): P => {
    const y = y0 + ((y1 - y0) * i) / 12;
    return [u * girth(y) + s * wide * (i % 12 ? 0.5 : 0.2), y];
  });
  return outline([...side(1), ...side(-1).reverse()]);
};

function microphone(c: Ctx): void {
  plate(c, SILVER, INK, 5, 'M-24,104 H24 L17,152 H-17 Z');
  plate(c, SILVER, INK, 6, SHELL);
  inside(c, SHELL, () => {
    // The light comes from the left: a bright flank there, and hatching round the other side.
    fill(c, PAPER, slot(-0.9, -76, 92, 10));
    for (const u of times(7, (i) => (i - 3) * 0.27)) {
      const [wide, sag] = [14 * (1 - 0.45 * u * u), 10 * (1 - u * u)];
      const pair = (at: number) => `${slot(at, 22 * u * u - 104, sag - 25, wide)} ${slot(at, 27 + sag, 104 - 18 * u * u, wide)}`;
      fill(c, PAPER, pair(u - 0.075));
      fill(c, INK, pair(u));
    }
    engrave(c, INK, times(30, (i) => i * 6.4 - 88).map((y, i): Cut => [girth(y) + 2, y, girth(y) * (i % 2 ? 0.8 : 0.72), y + 3, 3.4]));
    plate(c, RED, INK, 4, 'M-92,-19 Q0,3 92,-19 V13 Q0,35 -92,13 Z');
    line(c, PAPER, 2.6, 'M-76,-7 Q0,13 60,-3');
    // What the ring shades.
    fill(c, INK, 'M-92,46 Q0,72 92,46 V55 Q0,86 -92,55 Z');
  });
}

/** A building standing on the origin: a flat roof with its water tank, a stepped tower with a mast, or a raked roof. */
function building(c: Ctx, rng: Rng, w: number, h: number, kind: number, ink: string): void {
  const [a, b] = [w / 2, w * 0.3];
  fill(c, ink, [
    `M${-a},9 V${-h} H${a} V9 Z M${-b},${-h} v-5 h${b} v-9 l5,-4 l5,4 v14 Z`,
    `M${-a},9 V${-h * 0.68} H${-b} V${-h * 0.87} H${-b / 2} V${-h} H-1.4 V${-h - 17} H1.4 V${-h} H${b / 2} V${-h * 0.87} H${b} V${-h * 0.68} H${a} V9 Z`,
    `M${-a},9 V${-h * 0.8} L${a},${-h} V9 Z`,
  ][kind]);
  const cols = Math.floor((w - 5) / 7);
  c.fillStyle = BRASS;
  for (let y = -h * (kind === 1 ? 0.62 : 0.76); y < -7; y += 9) for (let i = 0; i < cols; i++) {
    if (rng.chance(0.68)) c.fillRect((i - (cols - 1) / 2) * 7 - 1.8, y, 3.6, 5);
  }
}

/** The town along its horizon: degrees round from the top, width, height and kind of roof. */
const TOWN = [
  [-21, 34, 40, 0], [-17.6, 28, 66, 1], [-14.6, 26, 44, 2], [-11.4, 34, 58, 0], [-8, 26, 82, 1], [-5.4, 24, 38, 2], [-0.6, 34, 52, 0],
  [2.8, 32, 88, 1], [6, 28, 48, 2], [9, 30, 66, 0], [12.4, 34, 44, 2], [15.8, 32, 76, 1], [19.4, 36, 46, 0],
];

function houseBill(c: Ctx, rng: Rng): void {
  fill(c, BRASS, SHEET);
  const moon = oval(292, 222, 170);
  fill(c, PAPER, moon);
  inside(c, moon, () => tone(c, BRASS, 292, 222, 172, (x, y) => (Math.hypot(x + 30, y + 26) - 132) / 17));
  sparks(c, INK, [[58, 74, 17], [104, 122, 7], [46, 236, 8], [470, 372, 12], [414, 420, 6]]);

  plate(c, RED, INK, 4, 'M18,474 C160,424 316,262 410,104 L458,124 C360,292 196,444 18,474 Z');
  fill(c, PAPER, 'M74,450 C200,392 330,256 424,120 L433,124 C344,268 212,402 74,450 Z');
  engrave(c, INK, [[92, 456, 330, 278, 4, 15], [220, 398, 414, 190, 3.4, 12]]);
  place(c, 438, 92, 1, 0.3, () => {
    plate(c, RED, INK, 5, outline(times(10, (i): P => [Math.sin((i * TAU) / 10) * (i % 2 ? 21 : 47), -Math.cos((i * TAU) / 10) * (i % 2 ? 21 : 47)])));
    engrave(c, PAPER, [[-3, -32, -13, -12, 5], [-34, -11, -16, -8, 5]]);
  });

  // The stand is the tallest thing in town.
  plate(c, SILVER, INK, 4, 'M213,372 H227 V520 H213 Z');
  plate(c, RED, INK, 4, 'M207,416 H233 V434 H207 Z');
  TOWN.forEach(([at, w, h, kind], i) => place(c, 256, 1130, 1, (at * Math.PI) / 180, () => {
    c.translate(0, -640);
    building(c, rng, w, h, kind, i % 5 === 3 ? RED : INK);
  }));
  fill(c, INK, oval(256, 1130, 640));

  place(c, 268, 232, 1.04, 0.32, () => {
    for (const front of [false, true]) {
      if (front) microphone(c);
      ring(c, front, PAPER, INK, 198, 52, 152, 33);
      ring(c, front, RED, INK, 144, 30, 130, 24);
    }
    dots(c, INK, [[0, 148, 13]]);
    dots(c, BRASS, [[-1.5, 146.5, 6]]);
  });

  wear(c, rng);
  word(c, 'CLUB ORBIT', 36, 636, 440, 92);
  fill(c, RED, 'M36,656 H230 V684 A11,11 0 0 0 230,706 V734 H36 V706 A11,11 0 0 0 36,684 Z');
  word(c, 'OPEN MIC', 53, 717, 160, 44);
  word(c, 'NIGHTLY • 8 PM', 248, 683, 228, 25, SMALL);
  word(c, 'EAST ELM', 248, 734, 228, 38);
}

// ---------------------------------------------------------------------------
// 1. Road Work: a taxi on a highway that has come loose from the ground

const [MIDNIGHT, ORANGE, CAB, BLUE] = ['#0f1a3a', '#f0641b', '#ffc42c', '#3d64ad'];

/** The taxi from its near side, heading right, with its wheels on y = 0. */
function taxi(c: Ctx): void {
  fill(c, MIDNIGHT, oval(-6, 4, 134, 10));
  engrave(c, PAPER, times(7, (i) => i - 3).map((i): Cut => [132, i * 1.4 - 41, 226 - Math.abs(i) * 9, i * 14 - 30, 5]));
  engrave(c, PAPER, [[-140, -62, -214, -66, 5], [-138, -44, -236, -49, 6], [-140, -26, -200, -30, 4]]);
  plate(c, PAPER, MIDNIGHT, 3, 'M-19,-94 L-14,-109 H16 L21,-94 Z');
  fill(c, ORANGE, 'M-9,-104 H11 L13,-98 H-11 Z');
  plate(c, CAB, MIDNIGHT, 4.5, 'M-124,-25 C-129,-46 -121,-56 -104,-59 C-90,-62 -78,-62 -66,-62 C-58,-80 -44,-95 -20,-96 H22 C41,-95 51,-81 59,-63 C86,-63 108,-59 119,-49 C127,-42 128,-30 124,-20 L-118,-15 C-122,-17 -124,-20 -124,-25 Z');
  const glass = 'M-54,-63 C-47,-78 -36,-88 -18,-88 H-5 V-63 Z M4,-88 H20 C32,-87 41,-77 48,-63 H4 Z';
  fill(c, MIDNIGHT, glass);
  inside(c, glass, () => engrave(c, BLUE, [[-44, -58, -20, -92, 8], [10, -58, 34, -92, 8]]));
  // Its checks, the doors, and the chrome.
  fill(c, PAPER, 'M-54,-55 H51 V-45 H-54 Z');
  fill(c, MIDNIGHT, times(21, (i) => `M${i * 5 - 54},${i % 2 ? -55 : -50} h5 v5 h-5 Z`).join(' '));
  line(c, MIDNIGHT, 2, 'M-1,-88 V-17 M-49,-62 C-46,-46 -44,-36 -40,-24 M48,-62 V-36 M-14,-38 H-6 M34,-38 H42');
  line(c, PAPER, 3.4, 'M-40,-91 C-30,-97 8,-97 24,-93 M70,-58 C88,-58 102,-55 110,-50');
  const REAR = 'M-38,-19 C-40,-44 -56,-54 -76,-53 C-104,-51 -122,-42 -125,-23 L-98,-18 C-96,-36 -86,-42 -73,-42 C-60,-42 -52,-34 -50,-18 Z';
  const FRONT = 'M42,-18 C44,-46 60,-55 82,-54 C108,-52 124,-42 126,-22 L100,-19 C98,-36 88,-42 76,-42 C64,-42 56,-34 54,-18 Z';
  plate(c, CAB, MIDNIGHT, 3, `${REAR} ${FRONT}`);
  for (const [ink, r] of [[MIDNIGHT, 20], [PAPER, 13.5], [MIDNIGHT, 9.5], [CAB, 6]] as const) dots(c, ink, [[-73, -19, r], [77, -19, r]]);
  line(c, PAPER, 3, 'M-110,-41 C-96,-49 -76,-50 -62,-45 M60,-46 C76,-52 94,-49 106,-43');
  line(c, MIDNIGHT, 10, 'M-129,-19 H-108 M106,-19 H131');
  line(c, PAPER, 5.5, 'M-129,-20 H-108 M106,-20 H131');
  plate(c, PAPER, MIDNIGHT, 3, oval(119, -41, 6, 8));
  fill(c, ORANGE, oval(-122, -41, 3.6, 6));
}

/** The highway: each part of it runs between two offsets, in half widths, and may be let down by `drop` of them. */
function highway(c: Ctx): void {
  const road = spine([[500, 190, 1.5], [446, 250, 4], [330, 301, 7], [176, 322, 10], [64, 350, 14], [42, 402, 18], [130, 447, 24], [300, 474, 30], [440, 494, 37], [570, 544, 52]], 16);
  const strip = (r: readonly Rib[], a: number, b: number, drop = 0) => {
    const edge = (f: number) => r.map((q): P => [q.x + q.nx * f * q.half, q.y + (q.ny * f + drop) * q.half]);
    return outline([...edge(a), ...edge(b).reverse()]);
  };
  fill(c, MIDNIGHT, strip(road, -1.25, 1.25, 0.3));
  fill(c, BLUE, strip(road, -1, 1, 0.42));
  // Girders, where the underside is near enough to show them.
  line(c, MIDNIGHT, 1.8, road.filter((_, i) => i > 86 && i % 3 === 0).map((q) => `M${q.x},${q.y + q.half} v${q.half * 0.42}`).join(' '));
  fill(c, ORANGE, strip(road, -1, 1));
  fill(c, PAPER, `${strip(road, 0.8, 0.9)} ${strip(road, -0.9, -0.8)}`);
  fill(c, PAPER, times(15, (i) => strip(road.slice(i * 9 + 4, i * 9 + 9), -0.07, 0.07)).join(' '));
}

function roadWork(c: Ctx, rng: Rng): void {
  fill(c, MIDNIGHT, SHEET);
  sparks(c, PAPER, [[352, 58, 9], [486, 60, 12], [470, 214, 7], [398, 372, 10], [482, 420, 15], [22, 300, 8], [332, 566, 8], [24, 492, 11]]);
  dots(c, CAB, times(46, (): Dot => [rng.range(0, W), rng.range(20, 650), rng.range(0.8, 1.9)]));

  place(c, 424, 122, 1, -0.42, () => {
    const crescent = 'M24,-57 A62,62 0 1 0 24,57 A60,60 0 0 1 24,-57 Z';
    fill(c, CAB, crescent);
    place(c, -2.6, 1.8, 1, 0, () => fill(c, PAPER, crescent));
    inside(c, crescent, () => tone(c, ORANGE, 0, 0, 66, (x, y) => (y - x * 0.5 - 22) / 14));
  });

  place(c, 158, 566, 1, -0.28, () => {
    const globe = oval(0, 0, 85);
    ring(c, false, PAPER, MIDNIGHT, 148, 34, 114, 23);
    plate(c, BLUE, MIDNIGHT, 5, globe);
    inside(c, globe, () => {
      for (const y of [-58, -24, 22, 52]) fill(c, ORANGE, `M-100,${y - 12} C-50,${y + 12} 30,${y + 14} 100,${y - 10} V${y + 2} C40,${y + 20} -40,${y + 26} -100,${y} Z`);
      tone(c, MIDNIGHT, 0, 0, 90, (x, y) => (Math.hypot(x + 34, y + 26) - 62) / 11);
      fill(c, MIDNIGHT, 'M-100,20 Q0,52 100,20 V30 Q0,68 -100,30 Z');
    });
    ring(c, true, PAPER, MIDNIGHT, 148, 34, 114, 23);
  });

  highway(c);
  for (const [x, y, k, turn] of [[116, 388, 0.8, -0.6], [384, 556, 0.62, 0.7]]) {
    place(c, x, y, k, turn, () => {
      fill(c, ORANGE, 'M-6,-34 H6 L17,6 H26 V13 H-26 V6 H-17 Z');
      fill(c, PAPER, 'M-10.6,-18 H10.6 L13.8,-6 H-13.8 Z');
    });
  }
  place(c, 296, 473, 1.04, 0.13, () => taxi(c));

  wear(c, rng);
  word(c, 'ROAD', 34, 154, 274, 112);
  word(c, 'WORK', 34, 279, 274, 112);
  word(c, 'CLUB ORBIT', 318, 640, 160, 36);
  word(c, 'LENNY QUILL', 34, 738, 444, 74);
}

// ---------------------------------------------------------------------------
// 2. Low Tide: a gull makes off with the chips

const [DEEP, PEACOCK, CORAL, CHIP] = ['#073b4b', '#0f8290', '#f4644a', '#f7b53c'];

/** Chips, each about its middle: where, how long, and which way it has turned. */
function chips(c: Ctx, list: ReadonlyArray<readonly [x: number, y: number, long: number, turn: number]>): void {
  for (const [x, y, long, turn] of list) place(c, x, y, 1, turn, () => {
    plate(c, CHIP, DEEP, 2.6, `M-4.5,${-long / 2} H4.5 V${long / 2} H-4.5 Z`);
    line(c, PAPER, 2, `M-1.6,${3 - long / 2} V${long / 2 - 3}`);
  });
}

/** Feathers from root to tip: pointed at the root, `wide` to either side near a blunt tip, with a quill. */
function feathers(c: Ctx, ink: string, wide: number, list: ReadonlyArray<readonly [x: number, y: number, x1: number, y1: number]>): void {
  for (const [x, y, x1, y1] of list) {
    const [dx, dy, k] = [x1 - x, y1 - y, wide / Math.hypot(x1 - x, y1 - y)];
    const at = (t: number, s: number) => `${x + dx * t - dy * k * s},${y + dy * t + dx * k * s}`;
    plate(c, ink, DEEP, 3, `M${x},${y} C${at(0.3, 1)} ${at(0.96, 1.1)} ${x1},${y1} C${at(0.96, -1.1)} ${at(0.3, -1)} ${x},${y} Z`);
    engrave(c, DEEP, [[x, y, x + dx * 0.86, y + dy * 0.86, 1.8]]);
  }
}

/** The gull and its catch, flying left, about its near shoulder. */
function gull(c: Ctx): void {
  // The far wing, the tail, and the feet tucked up under it.
  feathers(c, PEACOCK, 12, [[-24, -30, -8, -128], [-34, -30, -34, -138], [-46, -30, -62, -141], [-58, -30, -90, -136], [-68, -30, -114, -122]]);
  feathers(c, PAPER, 13, [[96, 24, 182, 22], [96, 28, 184, 42], [92, 34, 172, 60]]);
  for (const [ink, wide] of [[DEEP, 9], [CORAL, 5]] as const) line(c, ink, wide, 'M52,56 C72,74 92,80 116,78 M30,62 C48,82 66,90 90,90');
  plate(c, CORAL, DEEP, 2.6, 'M112,76 L140,68 L136,78 L144,84 L132,86 L134,94 Z M86,88 L114,82 L110,91 L117,98 L105,99 L106,107 Z');

  const BODY = 'M-148,-18 C-148,-46 -122,-55 -100,-46 C-78,-38 -58,-32 -30,-33 C24,-36 84,-10 126,22 C132,36 126,46 112,52 C66,70 -10,66 -56,36 C-82,18 -104,14 -124,10 C-141,6 -148,-4 -148,-18 Z';
  plate(c, PAPER, DEEP, 5, BODY);
  inside(c, BODY, () => {
    engrave(c, PEACOCK, times(17, (i): Cut => [-74 + i * 11, 72, -56 + i * 11, 30 + Math.abs(i - 8) * 1.4, 4, 2]));
    engrave(c, CORAL, [[-92, 8, -72, -26, 9, 4], [-80, 14, -58, -20, 7, 4]]);
  });

  // The near wing, from its primaries in to the coverts.
  feathers(c, CHIP, 14, [[34, -112, 142, -56], [36, -116, 166, -84], [36, -120, 186, -114], [34, -124, 202, -146], [30, -128, 212, -178], [24, -132, 216, -210]]);
  feathers(c, CORAL, 14, [[-8, -18, 62, 22], [0, -34, 82, 6], [8, -52, 102, -13], [18, -70, 118, -34], [26, -90, 130, -58]]);
  feathers(c, PEACOCK, 11, [[-14, -30, 40, 2], [-8, -48, 56, -18], [0, -68, 74, -42], [6, -88, 92, -70], [12, -108, 112, -100], [14, -124, 126, -130]]);
  plate(c, PAPER, DEEP, 4.5, 'M-48,-10 C-46,-66 -22,-120 22,-148 C54,-166 92,-176 130,-176 C112,-150 84,-128 62,-98 C46,-74 34,-42 14,-10 C-8,8 -36,8 -48,-10 Z');
  engrave(c, DEEP, [[-34, -31, -18, -21, 2.6, 5], [-21, -20, -5, -10, 2.6, 5], [-17, -58, -1, -48, 2.6, 5], [-4, -47, 12, -37, 2.6, 5], [0, -85, 16, -75, 2.6, 5], [13, -74, 29, -64, 2.6, 5], [17, -112, 33, -102, 2.6, 5], [30, -101, 46, -91, 2.6, 5], [34, -139, 50, -129, 2.6, 5]]);

  // It knows what it has done.
  dots(c, CORAL, [[-121, -24, 11]]);
  dots(c, DEEP, [[-122, -23, 7.5]]);
  dots(c, PAPER, [[-125, -26, 2.4]]);
  line(c, DEEP, 5, 'M-138,-32 L-108,-39');

  // The beak shuts on the rim of the carton: half of it behind the card, half in front.
  plate(c, CHIP, DEEP, 3, 'M-140,-4 C-158,-4 -174,2 -182,12 C-168,15 -150,10 -138,4 Z');
  place(c, -197, 12, 1, -0.25, () => {
    chips(c, [[-36, -14, 52, -0.3], [-24, -22, 58, -0.1], [-12, -16, 50, 0.14], [2, -12, 40, -0.08], [31, -4, 34, 0.2]]);
    const card = 'M-45,0 C-20,15 20,15 45,0 L33,88 H-33 Z';
    plate(c, PAPER, DEEP, 4.5, card);
    inside(c, card, () => {
      fill(c, CORAL, [-34, -6, 22].map((u) => `M${u},0 h13 L${(u + 13) * 0.76},90 H${u * 0.76} Z`).join(' '));
      engrave(c, DEEP, times(9, (i): Cut => [48, 22 + i * 8, 24, 25 + i * 8, 3]));
    });
  });
  plate(c, CHIP, DEEP, 3.4, 'M-143,-28 C-162,-33 -186,-27 -194,-10 C-197,0 -193,8 -187,9 C-184,-2 -164,-6 -142,-5 Z');
}

/** The pier on its stilts. Whatever is behind its glass halls shows between their bars. */
function pier(c: Ctx): void {
  const vault = 'M-74,0 V-14 C-74,-42 -42,-54 0,-54 S74,-42 74,-14 V0 Z';
  for (const [x, k] of [[412, 1], [266, 0.62]]) place(c, x, 452, k, 0, () => {
    inside(c, vault, () => {
      fill(c, PEACOCK, 'M-56,-60 h16 V0 h-16 Z M-8,-60 h16 V0 h-16 Z M40,-60 h16 V0 h-16 Z');
      engrave(c, PAPER, [[-66, 0, -34, -56, 7], [-6, 0, 24, -56, 9], [46, 0, 70, -46, 6]]);
      line(c, PAPER, 2.6, `${times(8, (i) => `M${-56 + i * 16},0 V-56`).join(' ')} M-80,-17 H80 M-80,-36 H80`);
    });
    line(c, PAPER, 5, vault);
    line(c, PAPER, 3, 'M0,-54 V-61 M-11,-64 L11,-70');
    dots(c, PAPER, [[0, -67, 6]]);
  });
  fill(c, PAPER, `M200,451 H${W} V459 H200 Z`);
  line(c, PAPER, 4, times(9, (i) => `M${216 + i * 37},456 V506`).join(' '));
  line(c, PAPER, 1.8, times(8, (i) => `M${216 + i * 37},462 l37,34 m0,-34 l-37,34`).join(' '));
}

/** The wave, breaking to the right under the falling chips. */
function breaker(c: Ctx, rng: Rng): void {
  fill(c, PEACOCK, 'M-10,448 C40,418 118,422 152,456 C178,482 180,516 152,532 C158,506 138,494 118,506 C94,522 98,566 134,596 C172,628 110,672 -10,666 Z');
  const swell = 'M-6,482 C44,448 98,450 116,478 M-6,516 C36,482 72,484 82,516 C84,560 100,592 126,614 M-6,556 C28,526 48,534 54,564 C62,606 82,632 108,646 M-6,602 C16,588 26,598 32,618 C40,640 56,652 74,656';
  line(c, DEEP, 6, swell);
  line(c, PAPER, 1.8, swell);
  const crest = spine([[-12, 450, 9], [44, 426, 13], [100, 428, 15], [146, 454, 15], [170, 490, 12], [154, 528, 7]], 7);
  engrave(c, PAPER, crest.filter((_, i) => i > 8 && i % 2 === 0).map((q): Cut => [q.x, q.y, q.x - 20 + q.t * 8, q.y + 34 - q.t * 12, 10, 4]));
  dots(c, PAPER, crest.map((q): Dot => [q.x + rng.range(-3, 3), q.y + rng.range(-4, 3), q.half * rng.range(0.55, 1.05)]));
  dots(c, PEACOCK, crest.filter((_, i) => i % 3 === 1).map((q): Dot => [q.x - 2, q.y + 3, q.half * 0.28]));
  dots(c, PAPER, times(24, (): Dot => [rng.range(150, 214), rng.range(424, 540), rng.range(1, 3.6)]));
  dots(c, PAPER, times(30, (i): Dot => [i * 6.4, 666 + Math.sin(i * 1.3) * 3, rng.range(3, 7)]));
}

function lowTide(c: Ctx, rng: Rng): void {
  fill(c, PEACOCK, SHEET);
  const sun = oval(328, 326, 152);
  fill(c, CORAL, sun);
  inside(c, sun, () => tone(c, CHIP, 328, 326, 152, (_, y) => (-34 - y) / 26));
  engrave(c, PAPER, [[20, 208, 122, 208, 6], [44, 221, 104, 221, 4], [410, 296, 520, 296, 7], [440, 310, 506, 310, 4]]);
  pier(c);
  fill(c, DEEP, `M0,498 H${W} V${H} H0 Z`);
  engrave(c, CORAL, [[232, 505, 420, 505, 5], [270, 513, 470, 513, 5], [240, 521, 350, 521, 4]]);
  engrave(c, PEACOCK, [[214, 676, 356, 676, 6], [330, 684, 486, 684, 4], [388, 672, 512, 672, 4]]);
  breaker(c, rng);
  place(c, 270, 312, 1, 0, () => gull(c));
  chips(c, [[142, 372, 36, 0.9], [126, 412, 32, -0.5], [28, 440, 34, 0.7], [74, 464, 36, -1], [186, 408, 30, 0.2]]);

  wear(c, rng);
  word(c, 'LOW', 32, 154, 212, 118);
  word(c, 'TIDE', 232, 662, 246, 128);
  word(c, 'MAE BELL', 34, 738, 226, 50);
  word(c, 'CLUB ORBIT', 298, 738, 180, 38);
}

// ---------------------------------------------------------------------------
// 3. Last Call: the receiver off its hook, over the rooftops

const [NIGHT, VIOLET, RASPBERRY, GOLD] = ['#1c0c36', '#5d2b92', '#d81f63', '#f9b745'];

/** The receiver's coiled cord. Each turn is laid over the one before it, with its own dark edge. */
function cord(c: Ctx): void {
  const TURNS = 66;
  const path = spine([[405, 172, 0], [464, 196, 0], [480, 286, 0], [404, 354, 0], [264, 388, 0], [126, 394, 0], [38, 348, 0], [22, 262, 0], [62, 188, 0], [-30, 132, 0]], 110);
  const coiled = path.map(({ x, y, nx, ny, t }) => {
    const r = 11 * Math.min(1, t * 22);
    const [u, v] = [r * Math.cos(t * TURNS * TAU), r * 0.72 * Math.sin(t * TURNS * TAU)];
    return `${(x + nx * u + ny * v).toFixed(1)},${(y + ny * u - nx * v).toFixed(1)}`;
  });
  for (let i = 0; i + 1 < coiled.length; i += 15) {
    const turn = `M${coiled.slice(i, i + 16).join(' L')}`;
    line(c, NIGHT, 8.5, turn);
    line(c, GOLD, 4.4, turn);
  }
}

/** The receiver about its middle, 340 long, seen a little from below. */
function receiver(c: Ctx): void {
  const HANDSET = 'M-168,8 C-173,-34 -147,-59 -108,-57 C-60,-54 -40,-44 0,-44 C40,-44 60,-54 108,-57 C147,-59 173,-34 168,8 C167,34 152,46 128,46 H98 C78,46 72,28 65,12 C57,-6 30,-10 0,-10 C-30,-10 -57,-6 -65,12 C-72,28 -78,46 -98,46 H-128 C-152,46 -167,34 -168,8 Z';
  const ends = (rx: number, ry: number) => `${oval(-116, 44, rx, ry)} ${oval(116, 44, rx, ry)}`;
  line(c, PAPER, 17, `${HANDSET} ${ends(47, 18)}`);
  plate(c, RASPBERRY, NIGHT, 5, HANDSET);
  inside(c, HANDSET, () => {
    fill(c, NIGHT, 'M-66,20 C-58,-20 -30,-22 0,-22 C30,-22 58,-20 66,20 Z');
    engrave(c, NIGHT, times(12, (i): Cut => [172, 34 - i * 6.5, 142 - (i % 2) * 8, 30 - i * 6.5, 3.8]));
    line(c, NIGHT, 3, 'M-172,16 Q-116,40 -62,16 M172,16 Q116,40 62,16');
  });
  line(c, PAPER, 7, 'M-146,-24 C-138,-42 -118,-46 -98,-44 C-60,-40 -36,-33 -4,-33 M14,-33 L34,-35');
  plate(c, GOLD, NIGHT, 4, ends(47, 18));
  line(c, NIGHT, 2, ends(36, 12));
  const holes = times(8, (i) => (i * TAU) / 8);
  fill(c, NIGHT, [-116, 116].flatMap((x) => [oval(x, 44, 4, 2.4), ...holes.map((a) => oval(x + 21 * Math.cos(a), 44 + 7.4 * Math.sin(a), 3.4, 2))]).join(' '));
}

/** A rooftop sign board from its four corners, with bulbs round its edge. */
function board(c: Ctx, ink: string, corners: readonly P[]): void {
  fill(c, NIGHT, outline(corners.map(([x, y]): P => [x + 10, y + 11])));
  plate(c, ink, NIGHT, 5, outline(corners));
  const inset = corners.map(([x, y], i): P => [x + (i % 3 ? -9 : 9), y + (i < 2 ? 9 : -9)]);
  const bulbs = inset.flatMap(([x, y], i) => {
    const [x1, y1] = inset[(i + 1) % 4];
    const n = Math.round(Math.hypot(x1 - x, y1 - y) / 15);
    return times(n, (k): Dot => [x + ((x1 - x) * k) / n, y + ((y1 - y) * k) / n, 3.7]);
  });
  dots(c, NIGHT, bulbs.map(([x, y, r]): Dot => [x + 1, y + 1.4, r + 1]));
  dots(c, GOLD, bulbs);
}

function lastCall(c: Ctx, rng: Rng): void {
  fill(c, VIOLET, SHEET);
  // Towers with stars for windows.
  for (const [x, w, top] of [[-8, 74, 306], [82, 62, 214], [160, 104, 322], [282, 74, 188], [372, 58, 276], [444, 84, 158]]) {
    fill(c, NIGHT, `M${x},${H} V${top} H${x + w * 0.22} V${top - 14} H${x + w * 0.78} V${top} H${x + w} V${H} Z M${x + w / 2 - 1.5},${top} v-34 h3 v34 Z`);
    const windows: Dot[] = [];
    for (let y = top + 14; y < 700; y += 17) for (let u = x + 11; u < x + w - 5; u += 14) if (rng.chance(0.58)) windows.push([u, y, rng.range(4.4, 8)]);
    sparks(c, GOLD, windows.filter((_, i) => i % 4));
    sparks(c, PAPER, windows.filter((_, i) => i % 4 === 0));
  }
  sparks(c, PAPER, [[404, 40, 8], [40, 154, 13], [216, 160, 9], [250, 186, 5], [420, 120, 7]]);
  dots(c, PAPER, times(36, (): Dot => [rng.range(0, W), rng.range(10, 210), rng.range(0.7, 1.8)]));
  place(c, 444, 74, 1, -0.35, () => {
    ring(c, false, PAPER, NIGHT, 46, 12, 34, 7);
    plate(c, RASPBERRY, NIGHT, 3, oval(0, 0, 24));
    engrave(c, GOLD, [[-20, -8, 20, -8, 5, -3], [-18, 11, 18, 11, 4, -3]]);
    ring(c, true, PAPER, NIGHT, 46, 12, 34, 7);
  });

  // The roof: its scaffold, a planet in neon tube, and the two boards.
  line(c, GOLD, 3, 'M46,552 V704 M122,552 V704 M198,552 V704 M46,566 L122,632 L46,698 M122,566 L46,632 L122,698 M122,566 L198,632 L122,698 M198,566 L122,632 L198,698 M46,632 H198 M378,508 V556 M390,508 V556');
  place(c, 384, 480, 1, -0.24, () => {
    const tube = `${oval(0, 0, 29)} M-29,-9 C-66,-14 -62,15 0,15 S66,-14 29,-9`;
    for (const [ink, wide] of [[NIGHT, 20], [RASPBERRY, 11], [GOLD, 4]] as const) line(c, ink, wide, tube);
  });
  board(c, RASPBERRY, [[28, 424], [286, 416], [290, 554], [30, 560]]);
  board(c, VIOLET, [[212, 556], [472, 548], [476, 688], [214, 692]]);
  fill(c, NIGHT, `M0,698 H${W} V${H} H0 Z`);
  line(c, RASPBERRY, 4, `M0,701 H${W}`);

  place(c, 262, 268, 1.05, -0.55, () => receiver(c));
  cord(c);

  wear(c, rng);
  word(c, 'RAFI CRUZ', 34, 114, 344, 76);
  word(c, 'LAST', 54, 537, 212, 92, DISPLAY, -0.027);
  word(c, 'CALL', 238, 669, 212, 92, DISPLAY, -0.025);
  word(c, 'CLUB ORBIT', 34, 750, 200, 37);
}

// ---------------------------------------------------------------------------

/** The bills in order, and how much bare stock each leaves round its edge. */
const BILLS: ReadonlyArray<readonly [draw: (c: Ctx, rng: Rng) => void, margin: number]> = [[houseBill, 13], [roadWork, 0], [lowTide, 13], [lastCall, 0]];

/**
 * Poster `i` over the whole of a 512 by 768 sheet at the origin, opaque when done: 0 the house bill, 1 Road Work, 2 Low Tide,
 * 3 Last Call. Anton and Rajdhani must have loaded; the lines are fitted to their room in any other face.
 */
export function drawOrbitPoster(c: CanvasRenderingContext2D, i: number): void {
  const [draw, margin] = BILLS[i];
  c.save();
  c.clip(new Path2D(SHEET));
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.shadowColor = 'transparent';
  c.setLineDash([]);
  c.lineCap = c.lineJoin = 'round';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  draw(c, new Rng(5150 + i));
  if (margin) line(c, PAPER, margin * 2, SHEET);
  c.restore();
}
