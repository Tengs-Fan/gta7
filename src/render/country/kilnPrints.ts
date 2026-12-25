// The four commissions of Kiln Point's printmaking festival, painted along the studios' alley as if each were pulled from a
// block: a linocut (a bear, a hydrant and a bee), a screenprint (otters in the kelp), a woodcut (the bridge under a comet)
// and a poster in flat inks (the last sailing cargo). One sheet of four bands, a wall to each, from the top down.
//
// Every picture is drawn in its own band's px, W by H, and runs on PAD px past what panel() shows, so that the smaller mips
// mix a picture's edge with more of itself and not with its neighbour. Shared marks are Press's; the rest is each artist's.

import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { bakedSheet, canvas, toTexture } from '../textures/misc';

const W = 2048;
const H = 464;
const PAD = 8;
const TAU = Math.PI * 2;

type P = readonly [number, number];
/** A stroke of the gouge: its middle, length, direction and width. */
type Cut = readonly [x: number, y: number, long: number, turn: number, wide: number];
type Bar = readonly [a: P, b: P, width: number];
/** A point of a line, the way the line runs there, and how far along it is (0 to 1). */
interface Rib { x: number; y: number; tx: number; ty: number; t: number }

const range = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

/** A smooth line through the points; a point given twice is a corner. */
function curve(p: readonly P[], closed = false, per = 12): P[] {
  const n = p.length;
  const at = (i: number): P => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  const out: P[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    if (b[0] === c[0] && b[1] === c[1]) continue;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(p[n - 1]);
  return out;
}

function ribs(points: readonly P[], per = 12): Rib[] {
  const p = curve(points, false, per);
  let run = 0;
  const out = p.map(([x, y], i): Rib => {
    const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i) run += Math.hypot(x - a[0], y - a[1]);
    return { x, y, tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l, t: run };
  });
  for (const r of out) r.t /= run || 1;
  return out;
}

/** The value at t of stops [t, value]. */
function table(stops: readonly P[], t: number): number {
  const i = Math.max(1, stops.findIndex((s) => s[0] >= t));
  const [[a, p], [b, q]] = [stops[i - 1], stops[i]];
  return p + (q - p) * Math.min(1, Math.max(0, (t - a) / (b - a)));
}

class Press {
  constructor(readonly c: CanvasRenderingContext2D, readonly rng: Rng) {
    c.lineCap = c.lineJoin = 'round';
  }

  private trace(p: readonly P[], close: boolean): void {
    this.c.beginPath();
    p.forEach(([x, y], i) => (i ? this.c.lineTo(x, y) : this.c.moveTo(x, y)));
    if (close) this.c.closePath();
  }
  rect(x: number, y: number, w: number, h: number, fill: string): void {
    this.c.fillStyle = fill;
    this.c.fillRect(x, y, w, h);
  }
  oval(x: number, y: number, rx: number, ry: number, fill: string, turn = 0): void {
    this.c.beginPath();
    this.c.ellipse(x, y, rx, ry, turn, 0, TAU);
    this.c.fillStyle = fill;
    this.c.fill();
  }
  flat(fill: string, p: readonly P[]): void {
    this.trace(p, true);
    this.c.fillStyle = fill;
    this.c.fill();
  }
  shape(fill: string, p: readonly P[]): void {
    this.flat(fill, curve(p, true));
  }
  line(color: string, width: number, p: readonly P[], close = false): void {
    this.trace(p, close);
    this.c.strokeStyle = color;
    this.c.lineWidth = width;
    this.c.stroke();
  }
  wire(color: string, width: number, p: readonly P[]): void {
    this.line(color, width, curve(p));
  }
  /** A smooth shape with a line left standing round it. */
  keyed(fill: string, edge: string, width: number, p: readonly P[]): void {
    const q = curve(p, true);
    this.line(edge, width, q, true);
    this.flat(fill, q);
  }
  inside(p: readonly P[], draw: () => void): void {
    this.c.save();
    this.trace(p, true);
    this.c.clip();
    draw();
    this.c.restore();
  }
  placed(x: number, y: number, turn: number, sx: number, sy: number, draw: () => void): void {
    this.c.save();
    this.c.translate(x, y);
    this.c.rotate(turn);
    this.c.scale(sx, sy);
    draw();
    this.c.restore();
  }

  /** Everything under a line across the whole wall, given by its heights at even steps. */
  land(fill: string, ...y: number[]): void {
    this.flat(fill, [...curve(y.map((h, i): P => [(i * W) / (y.length - 1), h])), [W, H], [0, H]]);
  }
  cuts(color: string, list: readonly Cut[]): void {
    const c = this.c;
    c.beginPath();
    for (const [x, y, long, turn, wide] of list) {
      const [ux, uy] = [(Math.cos(turn) * long) / 2, (Math.sin(turn) * long) / 2];
      const [vx, vy] = [-Math.sin(turn) * wide, Math.cos(turn) * wide];
      c.moveTo(x - ux, y - uy);
      c.quadraticCurveTo(x + vx, y + vy, x + ux, y + uy);
      c.quadraticCurveTo(x - vx, y - vy, x - ux, y - uy);
    }
    c.fillStyle = color;
    c.fill();
  }
  /** `n` level cuts strewn over a rectangle. */
  strew(color: string, n: number, x0: number, x1: number, y0: number, y1: number, long: number, wide: number): void {
    this.cuts(color, range(n, () => [this.rng.range(x0, x1), this.rng.range(y0, y1), long * this.rng.range(0.4, 1.3), this.rng.range(-0.03, 0.03), wide * this.rng.range(0.6, 1.2)]));
  }
  /** Cuts that lie along a line, up to `depth` px to the right of its course (left, if negative), closest beside it. */
  fur(color: string, back: readonly P[], n: number, depth: number, long: number, wide = 4): void {
    const r = ribs(back, 5);
    this.cuts(color, range(n, () => {
      const q = this.rng.pick(r);
      const d = depth * this.rng.next() ** 1.5;
      return [q.x - q.ty * d, q.y + q.tx * d, long * this.rng.range(0.5, 1.3), Math.atan2(q.ty, q.tx) + this.rng.range(-0.13, 0.13), wide * this.rng.range(0.6, 1.2)];
    }));
  }
  /** A stroke whose half width changes along it. */
  taper(fill: string, p: readonly P[], half: (t: number) => number, per = 10): void {
    const r = ribs(p, per);
    const side = (s: number) => r.map((q): P => [q.x - q.ty * s * half(q.t), q.y + q.tx * s * half(q.t)]);
    this.flat(fill, [...side(1), ...side(-1).reverse()]);
  }
  /** Ruled lines across a shape. */
  hatch(p: readonly P[], color: string, gap: number, turn: number, wide: number): void {
    const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const r = Math.hypot(x1 - x0, y1 - y0) / 2;
    this.inside(p, () => this.placed((x0 + x1) / 2, (y0 + y1) / 2, turn, 1, 1, () => {
      for (let y = -r; y < r; y += gap) this.rect(-r, y, 2 * r, wide, color);
    }));
  }
  /** Steel: all the bars' edges first, then all their faces, so that they join. */
  struts(color: string, edge: string, bars: readonly Bar[], grow = 6): void {
    for (const [a, b, w] of bars) this.line(edge, w + grow, [a, b]);
    for (const [a, b, w] of bars) this.line(color, w, [a, b]);
  }
  /** Buildings side by side from x0 to x1, about as tall as `tall` says, and their lit windows. */
  skyline(x0: number, x1: number, base: number, tall: (x: number) => number, walls: readonly string[], lights: readonly string[], lit: number): void {
    const { c, rng } = this;
    for (let x = x0, i = 0; x < x1; i++) {
      const w = rng.range(30, 60);
      const h = tall(x + w / 2) * rng.range(0.74, 1.12);
      const [top, wall] = [base - h, walls[i % walls.length]];
      if (i % 3 === 0) this.rect(x + w * 0.25, top - 9, w * 0.4, 10, wall);
      else if (i % 3 === 1) this.flat(wall, [[x, top + 1], [x, top - 13], [x + w, top + 1]]);
      this.rect(x, top, w + 1, h, wall);
      this.rect(x + w * 0.74, top, w * 0.26 + 1, h, 'rgba(10,12,50,0.24)');
      c.beginPath();
      for (let v = top + 8; v < base - 8; v += 12) for (let u = x + 6; u < x + w - 8; u += 9) if (rng.chance(lit)) c.rect(u, v, 5, 6.5);
      c.fillStyle = rng.pick(lights);
      c.fill();
      x += w;
    }
  }
  /** What the ink missed and where it spattered, then the artist's name. */
  finish(name: string, x: number, color: string): void {
    const { c, rng } = this;
    for (const [n, fill] of [[380, 'rgba(255,246,222,0.34)'], [260, 'rgba(16,10,30,0.26)']] as const) {
      c.beginPath();
      for (let i = 0; i < n; i++) c.rect(rng.range(0, W), rng.range(0, H), rng.range(1, 4.5), rng.range(1, 2.4));
      c.fillStyle = fill;
      c.fill();
    }
    c.font = 'italic 15px Georgia, "Times New Roman", serif';
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = color;
    c.fillText(name, x, H - PAD - 8);
  }
}

// ---------------------------------------------------------------------------
// 0. The linocut: a city bear, one paw on a hydrant, after a bee

const BEAR = '#14172f';
const LEAF = '#0d3d3e';
const SPIRES = [['#5a46b8', '#b9a4f2'], ['#d02f7d', '#ffa3c4']] as const;
type Bloom = 'spire' | 'umbel' | 'poppy' | 'daisy';

/** A wildflower on its stem, its head at (x, y). */
function bloom(b: Press, kind: Bloom, x: number, y: number, s: number, hue: number): void {
  const lean = ((x * 7) % 50) - 25;
  const stem: P[] = [[x + lean, H + 12], [x + lean * 0.9, (y + H) / 2 + 20], [x, y + (kind === 'umbel' ? 46 * s : 6)]];
  b.taper(LEAF, stem, () => 5 * s);
  b.taper('#6fbb5c', stem, () => 2.4 * s);
  const foot = Math.min(H - 20, y + 170 * s);
  b.cuts('#3f9c5f', [-1, 1].map((d) => [x + lean * 0.7 + d * 26 * s, foot - d * 9, 66 * s, d * -0.75, 13 * s]));
  if (kind === 'spire') {
    const [deep, pale] = SPIRES[hue];
    b.taper(LEAF, [[x, y - 12 * s], [x, y + 160 * s]], (t) => (4 + 34 * Math.min(1, t * 1.25)) * s);
    for (let j = 0; j < 12; j++) for (let i = -2; i <= 2; i++) {
      const half = Math.min(31, 3 + j * 3.3) * s;
      b.oval(x + (i / 2) * half, y + (j * 13 + Math.abs(i) * 4) * s, 8.4 * s, 5.8 * s, (i + j + 2) % 3 ? deep : pale, i * 0.35);
    }
  } else if (kind === 'umbel') {
    for (let i = 0; i < 13; i++) {
      const a = -Math.PI * (0.06 + (0.88 * i) / 12);
      const [ex, ey] = [x + Math.cos(a) * 66 * s, y + (46 + Math.sin(a) * 52) * s];
      b.wire('#2b7a57', 2.4 * s, [[x, y + 46 * s], [(x + ex) / 2, y + (30 + Math.sin(a) * 30) * s], [ex, ey]]);
      for (let j = 0; j < 7; j++) b.oval(ex + Math.cos(j * 0.9) * (j ? 9.5 : 0) * s, ey + Math.sin(j * 0.9) * (j ? 6.5 : 0) * s, 4.6 * s, 4 * s, (i + j) % 4 ? '#fff6dc' : '#f3c9b8');
    }
  } else if (kind === 'poppy') b.placed(x, y, lean * 0.008, s, s, () => {
    b.keyed('#c93a1f', LEAF, 7, [[-34, -4], [-34, -36], [-8, -50], [22, -46], [36, -24], [32, 2], [0, 12]]);
    for (const d of [-1, 1]) {
      const petal: P[] = [[d * 2, 16], [d * 26, 18], [d * 44, -4], [d * 38, -28], [d * 16, -20], [d * -4, -4]];
      b.keyed(d < 0 ? '#ff7a2f' : '#f4592a', LEAF, 5, petal);
      b.cuts('#ffc05a', range(4, (i) => [d * (16 + i * 5), 2 - i * 6, 22, d * (0.5 - i * 0.42), 3]));
    }
    b.oval(0, -12, 8, 6, LEAF);
    b.cuts('#ffe07a', range(7, (i) => [Math.cos(i * 0.52 + 3.14) * 13, -13 + Math.sin(i * 0.52 + 3.14) * 11, 9, i * 0.52, 3]));
  });
  else b.placed(x, y, lean * 0.01, s, s * 0.82, () => {
    b.oval(0, 0, 38, 38, LEAF);
    b.cuts('#fff9e6', range(16, (i) => [Math.cos((i * TAU) / 16) * 23, Math.sin((i * TAU) / 16) * 23, 33, (i * TAU) / 16, 9]));
    b.oval(0, 0, 12, 12, '#e88a1a');
    b.oval(-2, -3, 8.5, 7.5, '#ffd23f');
  });
}

function hydrant(b: Press, x: number, y: number): void {
  b.placed(x, y, 0, 1, 1, () => {
    const box = (l: number, t: number, w: number, h: number, fill: string) => {
      b.line(BEAR, 6, [[l, t], [l + w, t], [l + w, t + h], [l, t + h]], true);
      b.rect(l, t, w, h, fill);
    };
    for (const l of [-46, 26]) box(l, -76, 20, 24, '#b8321f');
    b.keyed('#e84b2c', BEAR, 6, [[-29, -90], [-29, -90], [-24, -112], [0, -120], [24, -112], [29, -90], [29, -90]]);
    box(-26, -90, 52, 84, '#e84b2c');
    b.rect(8, -90, 18, 84, '#a92a20');
    box(-35, -96, 70, 10, '#ffb347');
    box(-37, -10, 74, 12, '#b8321f');
    b.oval(-3, -54, 17, 17, BEAR);
    b.oval(-3, -54, 13, 13, '#ffb347');
    b.oval(-3, -54, 5, 5, BEAR);
    b.cuts('#ff9d78', range(5, (i) => [-20, -82 + i * 16, 15, Math.PI / 2, 4]));
  });
}

function bee(b: Press, x: number, y: number, s: number): void {
  b.placed(x, y, 0.14, -s, s, () => {
    for (const p of [[[4, -14], [-2, -56], [-32, -86], [-56, -70], [-38, -34]], [[12, -16], [26, -58], [10, -92], [-12, -82], [-6, -40]]] as const) {
      b.keyed('#e6fbf3', BEAR, 6, p);
      const [root, , tip] = p;
      b.wire('#4c9299', 2, [root, [(root[0] + tip[0]) / 2 - 5, (root[1] + tip[1]) / 2], [tip[0], tip[1] + 14]]);
    }
    for (const [dx, d] of [[-6, -1], [10, 0.4], [22, 1]]) b.wire(BEAR, 3.4, [[dx, 12], [dx + d * 6, 28], [dx + d * 6 - 7, 40]]);
    const tail = curve([[4, -14], [-28, -20], [-62, -4], [-76, 18], [-52, 28], [-14, 20]], true);
    b.line(BEAR, 7, tail, true);
    b.flat('#ffb21e', tail);
    b.inside(tail, () => [-14, -34, -54, -71].forEach((u, i) => b.wire(BEAR, 9.5 - i, [[u + 5, -30], [u - 5, 4], [u + 1, 36]])));
    b.oval(10, -2, 24, 22, BEAR);
    b.oval(10, -2, 20, 18, '#f28c18');
    b.cuts('#ffe08a', range(18, (i) => [10 + Math.cos(i * 2.4) * (4 + (i % 4) * 4), -2 + Math.sin(i * 2.4) * (3 + (i % 4) * 4), 10, i * 2.4, 3]));
    b.oval(37, 2, 14, 13, BEAR);
    b.oval(41, -1, 4.5, 6, '#fff0b3');
    for (const u of [0, 9]) b.wire(BEAR, 3, [[42, -8], [50 + u, -22], [64 + u, -20 + u]]);
  });
}

function bear(b: Press): void {
  const [far, key, blue] = ['#2b3160', '#f8f0cf', '#7389cf'];
  const part = (fill: string, p: readonly P[]) => b.keyed(fill, key, 8, p);
  // The far side: a hind foot, and the arm stretched out for the bee.
  part(far, [[716, 330], [728, 384], [744, 420], [740, 446], [740, 446], [800, 452], [848, 448], [852, 432], [820, 418], [808, 392], [822, 350], [790, 312]]);
  const arm: P[] = [[930, 210], [986, 204], [1046, 214], [1112, 200], [1160, 170], [1190, 138], [1216, 126], [1238, 138], [1236, 164], [1214, 192], [1160, 234], [1090, 264], [1010, 276], [936, 268]];
  b.cuts(BEAR, [[1226, 116, 32, -1.05, 8], [1241, 123, 34, -0.7, 8], [1250, 138, 34, -0.3, 8], [1250, 155, 30, 0.1, 8]]);
  part(far, arm);
  b.inside(curve(arm, true), () => b.fur(blue, [[940, 216], [1046, 220], [1120, 204], [1200, 142]], 46, 44, 28));

  const back: P[] = [[572, 350], [612, 268], [690, 214], [780, 168], [880, 128], [956, 104]];
  const body: P[] = [[1010, 150], [956, 104], [880, 128], [780, 168], [690, 214], [612, 268], [572, 322], [556, 344], [568, 362], [590, 404], [700, 396], [800, 346], [900, 296], [990, 220]];
  part(BEAR, body);
  b.inside(curve(body, true), () => {
    b.fur('#3f4c94', back, 130, 170, 40, 5);
    b.fur(blue, back, 90, 84, 34);
    b.fur(key, back, 34, 22, 26, 3.4);
  });
  const thigh: P[] = [[600, 296], [570, 350], [584, 402], [598, 426], [594, 450], [594, 450], [644, 456], [704, 454], [718, 438], [694, 420], [680, 402], [716, 370], [740, 326], [716, 282], [656, 264]];
  part(BEAR, thigh);
  b.inside(curve(thigh, true), () => b.fur(blue, [[588, 390], [582, 340], [614, 292], [672, 274], [720, 300]], 52, 62, 30));
  b.cuts(key, [[708, 446, 20, 0.2, 6], [698, 451, 20, 0.25, 6], [686, 453, 18, 0.3, 6]]);

  hydrant(b, 966, 454);
  const fore: P[] = [[850, 186], [834, 246], [846, 300], [880, 330], [930, 336], [970, 334], [994, 322], [990, 304], [966, 294], [932, 290], [922, 268], [942, 228], [934, 186], [892, 164]];
  part(BEAR, fore);
  b.inside(curve(fore, true), () => b.fur(blue, [[858, 318], [846, 250], [862, 190], [900, 176]], 44, 60, 28));
  b.cuts(key, [[996, 314, 20, 0.5, 6], [990, 324, 20, 0.7, 6], [979, 330, 20, 0.9, 6], [966, 333, 18, 1.1, 6]]);

  b.placed(985, 140, -0.22, 1, 1, () => {
    b.oval(10, -62, 23, 22, key);
    b.oval(10, -62, 19, 18, far);
    const head: P[] = [[-64, -8], [-34, -54], [6, -61], [38, -40], [80, -24], [108, -18], [119, -4], [110, 15], [94, 28], [58, 40], [18, 54], [-32, 58], [-68, 34]];
    part(BEAR, head);
    b.inside(curve(head, true), () => {
      b.shape('#d99a5b', [[42, -28], [82, -28], [124, -20], [124, 24], [92, 36], [54, 44], [36, 20]]);
      b.cuts('#f6cf93', range(9, (i) => [56 + (i % 3) * 15, -16 + Math.floor(i / 3) * 11, 18, 0.1, 3]));
      b.fur(blue, [[-64, 16], [-46, -36], [0, -56], [36, -38]], 36, 40, 22);
      b.wire(BEAR, 4, [[108, 14], [86, 20], [62, 14]]);
    });
    b.oval(109, -7, 13, 11, BEAR);
    b.oval(106, -12, 5, 2.6, '#cfe4f2', 0.2);
    b.oval(29, -16, 8.5, 7.5, key);
    b.oval(31, -17, 5, 5.4, BEAR);
    b.cuts(blue, [[26, -30, 26, 0.2, 5]]);
    b.oval(-36, -50, 25, 24, key);
    b.oval(-36, -50, 21, 20, BEAR);
    b.oval(-33, -47, 11, 11, '#c9684a');
  });
}

function meadow(b: Press): void {
  const { rng } = b;
  b.rect(0, 0, W, H, '#6fcac4');
  b.land('#98dccd', 116, 84, 128, 96, 134, 90, 120);
  b.land('#c9ecd0', 214, 190, 220, 182, 214, 196, 210);
  b.strew('#eefadd', 80, 0, W, 16, 230, 110, 5);
  // The sun, right behind what the bear wants.
  b.cuts('#ffcb45', range(52, (i) => [1345 + Math.cos((i * TAU) / 52) * 158, 160 + Math.sin((i * TAU) / 52) * 158, i % 2 ? 46 : 26, (i * TAU) / 52, 8]));
  b.oval(1345, 160, 132, 132, '#ffcb45');
  b.oval(1345, 160, 112, 112, '#fff1b5');

  b.skyline(-10, W, 322, (x) => 58 + 96 * Math.exp(-(((x - 330) / 230) ** 2)) + 92 * Math.exp(-(((x - 1700) / 210) ** 2)), ['#559fa5', '#458b97', '#68afae'], ['#f8f3c4', '#c9ecd0'], 0.62);
  b.land('#63b868', 304, 290, 300, 314, 298, 304, 288);
  b.strew('#a5d873', 150, 0, W, 306, 350, 60, 5);
  b.land('#2f8f60', 346, 336, 352, 362, 342, 354, 338);
  for (let i = 0; i < 190; i++) b.oval(rng.range(0, W), rng.range(350, 404), rng.range(3, 6.5), rng.range(2.4, 4.4), rng.pick(['#ff9ac0', '#ffd23f', '#fff6dc', '#f4592a', '#b9a4f2']));
  b.land('#17604f', 408, 396, 412, 416, 402, 410, 398);
  b.cuts('#3f9c5f', range(170, () => [rng.range(0, W), rng.range(412, 456), rng.range(24, 56), -Math.PI / 2 + rng.range(-0.4, 0.4), 6]));

  // The way the bee has come.
  const flown = ribs([[1930, 96], [1850, 210], [1748, 190], [1770, 90], [1660, 60], [1560, 150], [1470, 190], [1400, 140]], 9);
  b.cuts('#1c7470', flown.filter((_, i) => i % 3 === 0).map((q) => [q.x, q.y, 17, Math.atan2(q.ty, q.tx), 6]));

  bear(b);
  bee(b, 1360, 142, 1.12);

  const BED: ReadonlyArray<readonly [Bloom, number, number, number, number]> = [
    ['spire', 64, 120, 1.15, 0], ['umbel', 168, 92, 1.1, 0], ['spire', 262, 84, 1.3, 1], ['spire', 372, 170, 1.05, 0], ['umbel', 456, 196, 0.9, 0], ['poppy', 120, 262, 1.15, 0],
    ['poppy', 322, 298, 1.2, 0], ['daisy', 212, 336, 1.1, 0], ['poppy', 505, 326, 0.95, 0], ['daisy', 418, 380, 1, 0], ['daisy', 58, 378, 1.1, 0],
    ['daisy', 800, 404, 0.7, 0], ['daisy', 1062, 394, 0.8, 0], ['spire', 1215, 306, 0.75, 1], ['poppy', 1134, 366, 0.85, 0], ['umbel', 1294, 326, 0.75, 0], ['poppy', 1372, 376, 0.9, 0], ['daisy', 1444, 384, 0.9, 0],
    ['spire', 1510, 196, 1.05, 1], ['umbel', 1604, 126, 1.05, 0], ['spire', 1700, 100, 1.25, 0], ['spire', 1812, 156, 1.1, 1], ['umbel', 1908, 110, 1.15, 0], ['spire', 1994, 176, 1.1, 0],
    ['poppy', 1640, 286, 1.15, 0], ['poppy', 1758, 330, 1.05, 0], ['daisy', 1872, 312, 1.15, 0], ['poppy', 1952, 362, 1.1, 0], ['daisy', 1576, 372, 1, 0], ['daisy', 1690, 396, 0.95, 0],
  ];
  for (const plant of BED) bloom(b, ...plant);
  for (const [n, color, tall] of [[110, LEAF, 84], [80, '#3f9c5f', 66], [44, '#c4dc5e', 54]] as const) {
    b.cuts(color, range(n, () => [rng.range(0, W), rng.range(450, 466), tall * rng.range(0.6, 1.3), -Math.PI / 2 + rng.range(-0.42, 0.42), 9]));
  }
  b.finish('O. Tessereau', 1890, '#f8f0cf');
}

// ---------------------------------------------------------------------------
// 1. The screenprint: otters in the kelp

const DEEP = '#0a2c4c';
const FOAM = '#eafff0';
/** Half an otter's width along it, nose to tail. */
const OTTER: readonly P[] = [[0, 32], [0.1, 32], [0.2, 38], [0.36, 48], [0.52, 50], [0.64, 40], [0.74, 25], [0.86, 14], [1, 2]];

/** An otter along a line from its head to the tip of its tail; `flip` turns its belly to the other side. */
function otter(b: Press, path: readonly P[], s: number, flip: 1 | -1, coat: string, shade: string): void {
  const r = ribs(path, 14);
  const wide = (t: number) => s * table(OTTER, t);
  const toBelly = (q: Rib, k: number): P => [q.x + flip * q.ty * k, q.y - flip * q.tx * k];
  const heading = (q: Rib) => Math.atan2(-q.ty, -q.tx);
  const rib = (t: number) => r.find((q) => q.t >= t) ?? r[r.length - 1];
  const limb = (t: number, turn: number, size: number, fill: string) => {
    const q = rib(t);
    const [x, y] = toBelly(q, wide(t) * 0.62);
    b.placed(x, y, heading(q), s * size, s * size * flip, () => {
      b.c.rotate(turn);
      b.keyed(fill, DEEP, 7, [[-16, -15], [26, -14], [58, -22], [86, -24], [100, -8], [98, 10], [82, 22], [54, 16], [24, 13], [-16, 15]]);
      b.cuts(DEEP, [-0.34, 0, 0.34].map((a) => [80, a * 26, 30, a, 4]));
    });
  };
  const atHead = (draw: () => void) => b.placed(r[0].x, r[0].y, heading(r[0]), s, s * flip, draw);
  const head = curve([[-30, -33], [4, -40], [34, -33], [58, -18], [75, -9], [80, 4], [69, 17], [44, 27], [10, 35], [-30, 33]], true);
  const body = [...r.map((q) => toBelly(q, wide(q.t))), ...[...r].reverse().map((q) => toBelly(q, -wide(q.t)))];

  limb(0.25, 0.5, 0.8, shade);
  limb(0.62, 2.0, 0.95, shade);
  atHead(() => b.line(DEEP, 11, head, true));
  b.line(DEEP, 11 * s, body, true);
  b.flat(coat, body);
  b.inside(body, () => {
    const under = r.filter((q) => q.t < 0.8);
    b.flat(shade, [...r.map((q) => toBelly(q, wide(q.t) * 0.1)), ...[...r].reverse().map((q) => toBelly(q, wide(q.t) + 4))]);
    b.flat('#f8d59a', [...under.map((q) => toBelly(q, wide(q.t) * (0.42 + 0.5 * q.t ** 2))), ...[...under].reverse().map((q) => toBelly(q, wide(q.t) + 4))]);
    const back = r.filter((_, i) => i % 4 === 0).map((q) => toBelly(q, -wide(q.t) * 0.9));
    b.fur(shade, back, 90, -flip * 62 * s, 34 * s, 4);
    b.fur('#ffb271', back, 80, -flip * 40 * s, 30 * s, 4);
    b.fur('#fff0c8', back, 26, -flip * 12 * s, 24 * s, 3);
  });
  atHead(() => {
    b.flat(coat, head);
    b.inside(head, () => {
      b.shape('#f8d59a', [[38, -8], [64, -12], [86, 0], [80, 22], [44, 32], [4, 40], [-34, 40], [-14, 16], [20, 10]]);
      b.cuts('#ffb271', range(8, (i) => [-20 + i * 8, -26 + (i % 3) * 7, 18, 0.12, 4]));
    });
    b.oval(-6, -31, 11, 8.5, DEEP, -0.3);
    b.oval(-5, -29, 6.5, 4.6, shade, -0.3);
    b.oval(75, -4, 9.5, 7.5, DEEP);
    b.oval(36, -13, 7.5, 7.5, DEEP);
    b.oval(38.5, -15.5, 2.4, 2.4, FOAM);
    b.wire(DEEP, 3, [[75, 5], [64, 13], [50, 11]]);
    for (let i = 0; i < 4; i++) b.wire(FOAM, 1.8, [[61 - i * 3, 5 + i], [50 - i * 6, 22 + i], [34 - i * 10, 36 - i * 3]]);
  });
  limb(0.2, 1.0, 0.86, coat);
  limb(0.58, 2.35, 1.05, coat);
}

/** A ribbon of kelp that turns over `turns` times on its way, its two faces in two inks. */
function ribbon(b: Press, p: readonly P[], wide: number, turns: number, front: string, back: string, vein: string): void {
  const r = ribs(p, 18);
  const e = 1.5 / r.length;
  for (let k = 0; k < turns; k++) {
    const part = r.filter((q) => q.t >= k / turns - e && q.t <= (k + 1) / turns + e);
    const side = (d: number) => part.map((q): P => {
      const h = d * (2.5 + wide * Math.abs(Math.sin(Math.PI * q.t * turns)) * (1 - 0.45 * q.t));
      return [q.x - q.ty * h, q.y + q.tx * h];
    });
    b.flat(k % 2 ? back : front, [...side(1), ...side(-1).reverse()]);
  }
  b.line(vein, 2.4, r.map((q): P => [q.x, q.y]));
}

/** A stem of kelp with its floats, and a ruffled blade from each. */
function kelp(b: Press, x: number, top: number, lean: number, s: number, stem: string, leaves: readonly string[], vein: string): void {
  const r = ribs(range(6, (i): P => [x + (lean * i) / 5 + Math.sin(i * 1.4 + x) * 22 * s, 480 + ((top - 480) * i) / 5]), 10);
  const n = Math.round((480 - top) / (38 * s));
  for (let i = 1; i <= n; i++) {
    const q = r[Math.round((i / n) * (r.length - 1))];
    const d = i % 2 ? 1 : -1;
    const long = s * b.rng.range(0.8, 1.15);
    const leaf: P[] = [[q.x, q.y], [q.x + d * 46 * long, q.y - 30 * long], [q.x + d * 98 * long, q.y - 26 * long], [q.x + d * 146 * long, q.y + 10 * long]];
    b.taper(leaves[i % leaves.length], leaf, (t) => s * (1 + 14 * Math.sin(Math.PI * t) ** 0.7) * (1 + 0.15 * Math.sin(t * 34)), 9);
    if (vein) b.wire(vein, 2 * s, leaf.slice(0, 3));
    b.oval(q.x + d * 11 * s, q.y - 7 * s, 9 * s, 6.5 * s, stem, d * -0.6);
  }
  b.line(stem, 6.5 * s, r.map((q): P => [q.x, q.y]));
}

function bubble(b: Press, x: number, y: number, r: number): void {
  b.oval(x, y, r, r, FOAM);
  b.oval(x, y, r * 0.84, r * 0.84, '#48c2c4');
  b.oval(x + r * 0.14, y + r * 0.16, r * 0.62, r * 0.6, '#83e2d2');
  b.cuts(FOAM, [[x - r * 0.38, y - r * 0.4, r * 0.7, -0.8, r * 0.28]]);
}

function kelpForest(b: Press): void {
  const { c, rng } = b;
  b.rect(0, 0, W, H, '#a6efd4');
  b.land('#66d8c8', 44, 66, 40, 72, 48, 64, 38);
  b.land('#2fbcbb', 126, 150, 118, 156, 128, 146, 120);
  b.land('#1896a9', 226, 250, 214, 246, 232, 252, 220);
  b.land('#12708f', 322, 344, 316, 340, 326, 346, 318);
  b.land('#0f4f77', 398, 414, 392, 410, 400, 416, 394);
  for (const [x, w] of [[180, 70], [520, 44], [900, 96], [1340, 60], [1700, 90]]) b.flat('rgba(240,255,220,0.17)', [[x, 0], [x + w, 0], [x + w * 2.3 - 190, H], [x - 230, H]]);
  // The halftone: fine at the surface, coarse in the deep.
  c.beginPath();
  for (let j = 0, y = 176; y < H; j++, y += 10) for (let x = j % 2 ? 10 : 0; x < W; x += 20) {
    const q = 0.8 + (4.4 * (y - 176)) / 288;
    c.moveTo(x + q, y);
    c.arc(x, y, q, 0, TAU);
  }
  c.fillStyle = 'rgba(8,48,86,0.42)';
  c.fill();

  for (const [x, top, lean, s] of [[470, 40, 40, 0.9], [960, 60, -30, 0.8], [1290, 20, 30, 0.9], [1760, 30, -40, 0.95]]) kelp(b, x, top, lean, s, '#128096', ['#128096', '#1a8fa0'], '');
  for (const [x, w] of [[660, 17], [1120, 14], [1890, 18]]) ribbon(b, range(6, (i): P => [x + Math.sin(i * 1.7 + x) * 46, 480 - i * 100]), w, 7, '#4f9f62', '#26756a', '#a8d97c');
  // Herring, turning together.
  const school = range(44, (i): Cut => {
    const [a, d] = [-0.5 + (i % 11) * 0.13, 150 + Math.floor(i / 11) * 24 + (i % 3) * 7];
    return [540 + Math.cos(a) * d, 20 + Math.sin(a + 0.55) * d * 0.7, 34, a + 1.25, 9];
  });
  b.cuts('#fff0b8', school);
  b.cuts('#fff0b8', school.map(([x, y, l, a]) => [x - Math.cos(a) * l * 0.55, y - Math.sin(a) * l * 0.55, 13, a + Math.PI / 2, 6]));
  b.cuts('#ef7c4a', school.map(([x, y, , a]) => [x, y, 16, a, 3]));

  b.land(DEEP, 440, 424, 446, 430, 448, 428, 442);
  for (const [x, s] of [[70, 1], [205, 0.8], [600, 1.05], [724, 0.75], [1010, 0.8], [1330, 1], [1560, 0.8], [1700, 1.1], [1960, 0.9]]) {
    for (let i = 0; i < 13; i++) {
      const a = -Math.PI * (0.05 + (0.9 * i) / 12);
      b.wire(i % 2 ? '#ff7f72' : '#ffb7a0', 5 * s, [[x + Math.cos(a) * 8 * s, 446], [x + Math.cos(a) * 28 * s, 440 + Math.sin(a) * 26 * s], [x + Math.cos(a) * 36 * s + 6, 440 + Math.sin(a) * 46 * s]]);
    }
    b.oval(x, 452, 24 * s, 16 * s, '#b83a66');
  }

  otter(b, [[1782, 326], [1816, 258], [1876, 188], [1950, 128], [2080, 60]], 0.66, -1, '#d9793a', '#8c3f35');
  otter(b, [[1010, 292], [1102, 332], [1226, 318], [1350, 238], [1480, 152], [1630, 158], [1722, 232]], 1.14, 1, '#d9682f', '#8a3034');
  otter(b, [[848, 178], [748, 176], [610, 236], [452, 306], [302, 290], [174, 190], [92, 84]], 1.16, 1, '#b9512b', '#6e2734');
  // Lunch, held on the belly of the one on its back.
  b.placed(1102, 222, -0.3, 1, 1, () => {
    b.keyed('#fff0c8', DEEP, 7, [[-30, 10], [-30, 10], [-26, -14], [0, -27], [26, -14], [30, 10], [30, 10], [0, 20]]);
    for (let i = -2; i <= 2; i++) b.wire('#d9682f', 2.6, [[i * 2, 14], [i * 7, -4], [i * 10, -16 + Math.abs(i) * 4]]);
  });

  // The near kelp keeps to the tails and the ends of the wall.
  const [OLIVE, GOLD] = [['#dfe04c', '#a9bd36'], ['#ffc244', '#e79327']];
  kelp(b, 26, 90, 34, 1.05, '#7a5a1c', GOLD, '#fff0b8');
  kelp(b, 1590, 210, -26, 0.85, '#5d6d1e', OLIVE, '#fbffc4');
  kelp(b, 2020, 262, -14, 0.85, '#7a5a1c', GOLD, '#fff0b8');
  ribbon(b, [[300, 480], [352, 390], [296, 290], [350, 180], [300, 80], [346, -20]], 25, 7, '#dfe04c', '#7f9a2b', '#fbffc4');
  ribbon(b, [[1480, 480], [1440, 400], [1500, 310], [1546, 210], [1500, 110], [1556, -20]], 24, 7, '#ffc244', '#c96f1f', '#fff3c0');

  for (const [x, y, r] of [[962, 128, 15], [990, 88, 22], [968, 44, 12], [1020, 38, 17], [944, 158, 8], [886, 268, 10], [858, 300, 16], [880, 344, 9], [1200, 150, 26], [1246, 96, 15], [1212, 56, 10], [1716, 382, 9], [1690, 340, 14], [1712, 296, 8], [420, 120, 20], [462, 78, 11]]) bubble(b, x, y, r);
  for (let i = 0; i < 64; i++) b.oval(rng.range(0, W), rng.range(10, 420), rng.range(1.8, 4.4), rng.range(1.8, 4.4), FOAM);
  b.finish('M. Lindqvist-Roy', 1150, FOAM);
}

// ---------------------------------------------------------------------------
// 2. The woodcut: snow, a bridge, a city and a comet

const NIGHT = '#101244';
const VERMILION = '#ff6242';
const LAMPS = ['#ffd277', '#fff0c0', '#8feae0', '#ffad7a'] as const;

/** A snow peak lit from the left, its rock standing through. */
function peak(b: Press, x: number, y: number, left: number, right: number, lit: string, shade: string, rock: string): void {
  const { rng } = b;
  const base = 306;
  const h = base - y;
  const flank = (w: number) => range(8, (i): P => {
    const t = (i + 1) / 8;
    return [x + w * t, y + h * t ** 0.82 + (i < 7 ? rng.range(-0.05, 0.05) * h : 0)];
  });
  const skin: P[] = [...flank(-left).reverse(), [x, y], ...flank(right)];
  b.flat(shade, skin);
  b.inside(skin, () => {
    const spur = range(8, (i): P => [x + right * 0.26 * ((i + 1) / 8) + (i % 2 ? 1 : -1) * left * 0.045, y + (h * (i + 1)) / 8]);
    b.flat(lit, [[x, y - 4], ...spur, [x - left - 9, base], [x - left - 9, y - 4]]);
    for (const [side, w, color] of [[-1, left, rock], [1, right, lit]] as const) for (let i = 0; i < 17; i++) {
      const t = 0.1 + (0.8 * i) / 17;
      const px = x + side * w * t * rng.range(0.12, 0.92) + (side > 0 ? right * 0.2 * t : 0);
      const py = y + h * (t + rng.range(0, 0.1));
      const long = h * rng.range(0.14, 0.3);
      b.flat(color, [[px, py], [px + side * long * 0.95, py + long], [px + side * long * 0.45, py + long * 1.08], [px + side * long * 0.4, py + long * 0.62]]);
    }
  });
}

function firs(b: Press, color: string, y: (x: number) => number, tall: number, step: number): void {
  const p: P[] = [[0, H]];
  for (let x = -step; x < W + step; x += step) {
    const h = tall * b.rng.range(0.55, 1.2);
    p.push([x, y(x)], [x + step * 0.3, y(x) - h * 0.45], [x + step * 0.22, y(x) - h * 0.45], [x + step * 0.5, y(x) - h], [x + step * 0.78, y(x) - h * 0.45], [x + step * 0.7, y(x) - h * 0.45]);
  }
  b.flat(color, [...p, [W, H]]);
}

function suspension(b: Press): void {
  const TOWERS = [560, 1290] as const;
  const MID = (TOWERS[0] + TOWERS[1]) / 2;
  const [TOP, REACH] = [150, 390];
  const deck = (x: number) => 334 - 16 * Math.max(0, 1 - ((x - MID) / 1000) ** 2);
  const cable = (x: number): number => {
    const out = Math.max(TOWERS[0] - x, x - TOWERS[1]) / REACH;
    if (out <= 0) return 302 + (TOP - 302) * ((x - MID) / (TOWERS[1] - MID)) ** 2;
    return TOP + (deck(x) - TOP) * (out + 0.35 * out * (1 - out));
  };
  const [x0, x1] = [TOWERS[0] - REACH, TOWERS[1] + REACH];
  const steps = Math.round((x1 - x0) / 10);
  const hung = range(steps + 1, (i): P => [x0 + ((x1 - x0) * i) / steps, 0]).map(([x]): P => [x, cable(x)]);
  for (const [i, [x, y]] of hung.entries()) if (i % 2 === 0) b.line('#ffb096', 2.2, [[x, y], [x, deck(x)]]);
  const road = range(65, (i): P => [i * 32, deck(i * 32)]);
  b.line(NIGHT, 26, road.map(([x, y]) => [x, y + 6]));
  b.line('#c93a3f', 2.6, range(129, (i): P => [i * 16, deck(i * 16) + (i % 2 ? 14 : 3)]));
  b.line('#c93a3f', 3.5, road.map(([x, y]) => [x, y + 15]));
  b.line(VERMILION, 8, road);
  b.cuts('#fff0c0', range(34, (i) => [30 + i * 61, deck(30 + i * 61) - 7, i % 3 ? 16 : 28, 0, 5]));
  b.line(NIGHT, 13, hung);
  b.line(VERMILION, 7, hung);
  for (const [i, [x, y]] of hung.entries()) if (i % 5 === 2) b.oval(x, y - 1, 4, 4, '#fff0c0');

  for (const x of TOWERS) {
    b.rect(x - 48, 398, 96, 24, '#383c96');
    b.rect(x - 54, 394, 108, 8, '#7f8ee0');
    const leg = (y: number) => 19 + (9 * (y - 138)) / 262;
    const across = [156, 216, 276, 352, 390];
    const bars: Bar[] = [-1, 1].map((d): Bar => [[x + d * leg(138), 138], [x + d * leg(396), 396], 13]);
    for (const y of across) bars.push([[x - leg(y), y], [x + leg(y), y], 9]);
    for (const [y, z] of [[156, 216], [216, 276], [352, 390]]) bars.push([[x - leg(y), y], [x + leg(z), z], 4], [[x + leg(y), y], [x - leg(z), z], 4]);
    b.struts(VERMILION, NIGHT, bars);
    for (const d of [-1, 1]) {
      b.line('#ffb096', 3, [[x + d * leg(144) - 3, 144], [x + d * leg(390) - 3, 390]]);
      b.flat('#fff0c0', [[x + d * 19 - 6, 134], [x + d * 19, 112], [x + d * 19 + 6, 134]]);
    }
  }
}

function comet(b: Press): void {
  const [x, y] = [330, 128];
  b.taper('#2d2f98', [[x, y], [640, 84], [960, 48], [1330, 30]], (t) => 26 - 25 * t + 54 * Math.sin(Math.PI * t));
  const strands = ['#ff7f9c', '#ffd277', '#8feae0', '#fff5d6', '#ff9a70', '#fff5d6', '#ffd277', '#8feae0', '#ff7f9c'];
  strands.forEach((color, i) => {
    const u = (i - 4) / 4;
    const long = 1190 - Math.abs(i - 3) * 74 + (i % 2) * 60;
    b.taper(color, [[x + 6, y + u * 14], [600, 90 + u * 27], [880, 57 + u * 42], [long, 40 + u * 58]], (t) => 0.6 + 7.4 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)));
  });
  for (const [r, color] of [[36, '#ff9a70'], [28, '#ffd277'], [19, '#fff5d6']] as const) b.oval(x, y, r, r, color);
  b.cuts('#ffd277', range(11, (i) => {
    const a = Math.PI * (0.55 + i * 0.085);
    return [x + Math.cos(a) * 54, y + Math.sin(a) * 54, i % 2 ? 26 : 16, a, 6];
  }));
}

function underTheComet(b: Press): void {
  const { rng } = b;
  b.rect(0, 0, W, H, '#15154f');
  b.land('#211f70', 58, 84, 50, 78, 62, 80, 52);
  b.land('#3a2d8e', 122, 142, 112, 138, 126, 144, 116);
  b.land('#6a3e9f', 176, 192, 168, 190, 178, 194, 172);
  b.land('#b3559f', 220, 234, 216, 230, 222, 236, 218);
  b.land('#f0869a', 256, 264, 250, 262, 256, 266, 252);
  b.strew('#4a45b4', 130, 0, W, 6, 190, 130, 5);
  for (let i = 0; i < 120; i++) b.oval(rng.range(0, W), rng.range(8, 190), rng.range(1.2, 2.8), rng.range(1.2, 2.8), rng.pick(['#fff5d6', '#ffd277', '#bfe6ff']));
  b.cuts('#fff5d6', ([[96, 58, 26], [176, 130, 18], [500, 34, 22], [704, 142, 16], [1332, 118, 20], [1700, 48, 30], [1790, 96, 18], [1960, 62, 24]] as const).flatMap(([x, y, l]): Cut[] => [[x, y, l, 0, 5], [x, y, l * 1.5, Math.PI / 2, 5]]));
  comet(b);

  peak(b, 1850, 128, 330, 330, '#b7cdfb', '#5f78cf', '#4b5cb4');
  peak(b, 980, 156, 320, 300, '#b7cdfb', '#5f78cf', '#4b5cb4');
  peak(b, 690, 194, 250, 260, '#a9c0f5', '#566cc4', '#4553a8');
  peak(b, 200, 200, 290, 300, '#a9c0f5', '#566cc4', '#4553a8');
  peak(b, 1480, 62, 430, 410, '#f3f8ff', '#7d99ea', '#5468c2');
  firs(b, '#343b96', (x) => 296 + 8 * Math.sin(x / 130), 26, 17);
  firs(b, '#20266f', (x) => 318 + 6 * Math.sin(x / 170 + 2), 30, 22);

  // The city: low along the far shore, tall at both ends, there in front of the bridge as well.
  const ends = (x: number) => 118 * Math.exp(-((x / 260) ** 2)) + 128 * Math.exp(-(((x - 1960) / 230) ** 2));
  b.skyline(-14, W, 380, (x) => 32 + ends(x), ['#1a1f63', '#141850', '#262c7a'], LAMPS, 0.5);
  b.rect(0, 378, W, H, '#141a5c');
  b.land('#1c2a80', 404, 412, 400, 410, 404, 414, 402);
  b.land('#141a5c', 436, 444, 434, 442, 436, 446, 434);
  suspension(b);
  const front = ['#0d0f3c', '#171b58', '#101347'];
  b.skyline(-14, 190, 398, (x) => 112 + 40 * Math.cos(x / 60), front, LAMPS, 0.6);
  b.skyline(1690, W, 398, (x) => 128 + 46 * Math.sin(x / 70), front, LAMPS, 0.6);
  for (const [x, w] of [[-10, 226], [1676, 390]]) b.rect(x, 396, w, 9, '#7f8ee0');

  // All of it again, broken up on the water.
  b.strew('#4a62c8', 120, 0, W, 402, 460, 80, 5);
  for (const color of LAMPS) {
    b.strew(color, 20, 0, 330, 410, 456, 46, 5);
    b.strew(color, 20, 1640, W, 410, 456, 46, 5);
    b.strew(color, 12, 330, 1640, 386, 456, 40, 4);
  }
  for (const [x, color, y0] of [[560, VERMILION, 428], [1290, VERMILION, 428], [330, '#fff5d6', 412]] as const) b.cuts(color, range(6, (i) => [x + (i % 2 ? 12 : -12), y0 + i * 6.5, 74 - i * 7, 0, 7]));
  b.finish('E. Vankerk', 1010, '#cfdcff');
}

// ---------------------------------------------------------------------------
// 3. The poster: the last sailing cargo comes ashore

const PLUM = '#32143c';
const AMBER = '#ffb41f';
const QUAY = 386;

/** The bars of a tapering lattice boom. */
function lattice(a: P, b: P, half: number, n: number): Bar[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  const node = (i: number, side: number): P => {
    const t = i / n;
    const w = side * half * Math.min(1, 0.3 + t * 4) * (1 - 0.72 * t);
    return [a[0] + (b[0] - a[0]) * t + nx * w, a[1] + (b[1] - a[1]) * t + ny * w];
  };
  return range(n, (i): Bar[] => [
    [node(i, -1), node(i + 1, -1), 5], [node(i, 1), node(i + 1, 1), 5], [node(i, i % 2 ? 1 : -1), node(i + 1, i % 2 ? -1 : 1), 3],
  ]).flat();
}

/** A harbour crane on its portal at x, turned to `dir`, its boom up to `tip` and its hook let down to `hook`. */
function crane(b: Press, x: number, dir: 1 | -1, s: number, tip: P, hook: number, ink: string, pale: string): void {
  const at = (u: number, v: number): P => [x + dir * u * s, QUAY - v * s];
  const w = (k: number) => k * s;
  b.struts(ink, PLUM, [
    [at(-66, 4), at(-40, 94), w(12)], [at(66, 4), at(40, 94), w(12)], [at(-54, 46), at(54, 46), w(6)], [at(-54, 46), at(38, 90), w(4)], [at(54, 46), at(-38, 90), w(4)],
    [at(-50, 94), at(50, 94), w(14)], [at(0, 100), at(0, 118), w(34)],
    [at(-26, 172), at(-6, 262), w(8)], [at(26, 172), at(-6, 262), w(8)], [at(-16, 216), at(10, 216), w(5)],
    [at(-6, 262), tip, w(3)], [at(-6, 262), at(-84, 158), w(4)], [at(-30, 142), at(-88, 142), w(12)],
    ...lattice(at(34, 146), tip, 17 * s, Math.max(9, Math.round(Math.hypot(tip[0] - x, tip[1] - QUAY + 146 * s) / 26))),
  ]);
  for (const u of [-66, 66]) for (const d of [-9, 9]) b.oval(...at(u + d, 2), w(7), w(7), PLUM);
  const slab = (p: readonly P[], fill: string) => {
    b.line(PLUM, 6, p, true);
    b.flat(fill, p);
  };
  slab([at(-104, 130), at(-68, 130), at(-68, 172), at(-104, 172)], '#d9413f');
  const house = [at(-42, 118), at(36, 118), at(36, 160), at(22, 178), at(-42, 178)];
  slab(house, ink);
  b.hatch([at(-42, 118), at(-8, 118), at(-8, 178), at(-42, 178)], '#b5541f', 8 * s, dir * 0.8, 3 * s);
  slab([at(4, 138), at(32, 138), at(32, 158), at(20, 170), at(4, 170)], '#bff0e2');
  b.line(PLUM, w(3), [at(17, 138), at(17, 170)]);
  b.line(pale, w(3), [at(-38, 174), at(18, 174)]);
  for (const d of [-1, 1]) b.line(pale, w(3), [at(d * 66 - 3, 10), at(d * 42 - 3, 88)]);
  b.line(pale, w(3), [at(-44, 98), at(44, 98)]);
  b.oval(...tip, w(9), w(9), PLUM);
  b.oval(...tip, w(5), w(5), pale);
  if (hook > tip[1]) {
    for (const d of [-3, 3]) b.line(PLUM, 2.6, [[tip[0] + d, tip[1]], [tip[0] + d, hook]]);
    b.rect(tip[0] - 8, hook - 6, 16, 20, PLUM);
    b.rect(tip[0] - 5, hook - 3, 10, 13, ink);
  }
}

function crate(b: Press, x: number, y: number, w: number, h: number, face: string, dark: string): void {
  const box: P[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  b.line(PLUM, 6, box, true);
  b.flat(face, box);
  b.hatch([[x + w * 0.6, y], [x + w, y], [x + w, y + h], [x + w * 0.6, y + h]], dark, 6, -0.8, 2.4);
  for (const t of [0.34, 0.67]) b.line(dark, 2, [[x, y + h * t], [x + w, y + h * t]]);
  b.line(PLUM, 7, [[x + 5, y + h - 5], [x + w - 5, y + 5]]);
  b.line(face, 3.4, [[x + 5, y + h - 5], [x + w - 5, y + 5]]);
  b.line(dark, 3, [[x + 4, y + 4], [x + w - 4, y + 4], [x + w - 4, y + h - 4], [x + 4, y + h - 4]], true);
}

/** A crate hung from a hook at (x, y) by four slings. */
function slung(b: Press, x: number, y: number, w: number, h: number, face: string, dark: string): void {
  for (const u of [-0.5, -0.16, 0.16, 0.5]) b.line(PLUM, 3, [[x, y + 10], [x + u * w, y + 42]]);
  crate(b, x - w / 2, y + 42, w, h, face, dark);
  b.rect(x - w / 2 - 6, y + 42 + h, w + 12, 7, PLUM);
}

function schooner(b: Press): void {
  const sail = (p: readonly P[], fill: string, light: string, seams: number) => {
    const q = curve(p, true);
    b.line(PLUM, 7, q, true);
    b.flat(fill, q);
    const xs = q.map(([x]) => x);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    b.inside(q, () => {
      b.cuts(light, range(34, () => [b.rng.range(x0, x1), b.rng.range(110, 300), b.rng.range(26, 60), Math.PI / 2 + 0.16, 6]));
      for (let i = 1; i < seams; i++) b.wire(PLUM, 2, [[x0 + ((x1 - x0) * i) / seams + 14, 80], [x0 + ((x1 - x0) * i) / seams, 200], [x0 + ((x1 - x0) * i) / seams - 6, 320]]);
      b.cuts('#ffd59a', range(9, (i) => [x0 + ((x1 - x0) * (i + 0.5)) / 9, 262, 13, Math.PI / 2, 4]));
    });
  };
  // Standing rigging, spars, then the canvas: dark tanbark, for the sun is behind it.
  const [main, fore, sprit]: P[] = [[1040, 62], [1172, 98], [1408, 288]];
  for (const [p, q] of [[main, [772, 318]], [main, fore], [fore, sprit], [main, [1000, 334]], [main, [1078, 334]], [fore, [1134, 336]], [fore, [1210, 334]]] as const) b.line(PLUM, 2.6, [p, q]);
  for (let i = 1; i < 9; i++) for (const [[x, y], l, r, foot] of [[main, -40, 38, 334], [fore, -38, 38, 335]] as const) {
    const t = 0.3 + i * 0.075;
    b.line(PLUM, 1.8, [[x + l * t, y + (foot - y) * t], [x + r * t, y + (foot - y) * t]]);
  }
  b.taper(PLUM, [[1282, 330], sprit], (t) => 7 - 4 * t);
  for (const [x, y] of [main, fore]) {
    b.taper(PLUM, [[x, 342], [x, y - 8]], (t) => 8 - 4 * t);
    b.line('#e8743f', 2.6, [[x - 2, 336], [x - 2, y + 6]]);
  }
  sail([[1032, 128], [1032, 128], [944, 88], [944, 88], [918, 190], [902, 304], [902, 304], [966, 312], [1032, 306], [1032, 306]], '#a3263f', '#cf3d43', 4);
  sail([[1164, 156], [1164, 156], [1092, 120], [1092, 120], [1072, 210], [1062, 300], [1062, 300], [1112, 308], [1164, 304], [1164, 304]], '#bd3040', '#e25a43', 3);
  sail([[1186, 122], [1186, 122], [1292, 206], [1396, 288], [1396, 288], [1318, 292], [1246, 282], [1246, 282], [1226, 200]], '#d3443f', '#f27a48', 3);
  for (const [p, q] of [[[1036, 128], [938, 84]], [[1038, 310], [892, 308]], [[1168, 154], [1086, 116]], [[1168, 308], [1054, 304]]] as const) b.line(PLUM, 7, [p, q]);

  const hull: P[] = [[768, 318], [768, 318], [782, 356], [830, 396], [900, 410], [1190, 410], [1262, 384], [1322, 320], [1322, 320], [1226, 338], [1060, 346], [900, 338]];
  const skin = curve(hull, true);
  b.line(PLUM, 9, skin, true);
  b.flat('#0f5a68', skin);
  b.inside(skin, () => {
    b.wire('#ffe3a3', 9, [[768, 325], [900, 346], [1060, 354], [1226, 346], [1326, 326]]);
    for (let i = 0; i < 3; i++) b.wire('#0a3a4c', 2.6, [[768, 342 + i * 13], [900, 361 + i * 12], [1060, 368 + i * 11], [1226, 361 + i * 12], [1326, 340 + i * 13]]);
    b.cuts('#3fa6a0', range(46, () => [b.rng.range(800, 1290), b.rng.range(356, 392), b.rng.range(22, 64), 0.02, 4]));
    b.wire('#d9413f', 14, [[760, 392], [900, 402], [1060, 404], [1226, 402], [1330, 390]]);
  });
  for (const [x, w] of [[880, 58], [1096, 50]]) {
    b.rect(x - 3, 317, w + 6, 26, PLUM);
    b.rect(x, 320, w, 17, '#e8a04a');
    for (let i = 0; i < 3; i++) b.rect(x + 8 + i * 15, 325, 8, 8, '#fff1c4');
  }
}

function lastCargo(b: Press): void {
  const { rng } = b;
  const [SX, SY] = [1070, 292];
  b.rect(0, 0, W, H, '#2a1b58');
  const RINGS = [[1010, '#45215f'], [850, '#6b2769'], [690, '#97306c'], [540, '#c83e61'], [400, '#ea5d4d'], [280, '#ff8d42'], [188, '#ffc75c']] as const;
  for (const [r, color] of RINGS) {
    // Each ink feathers out over the one before it.
    b.oval(SX, SY, r, r * 0.86, color);
    b.cuts(color, range(Math.round(r / 7), (i) => {
      const a = Math.PI + (Math.PI * (i + rng.next())) / (r / 7);
      const d = r + rng.range(5, 34);
      return [SX + Math.cos(a) * d, SY + Math.sin(a) * d * 0.86, rng.range(46, 120), Math.atan2(0.86 * Math.cos(a), -Math.sin(a)), 7];
    }));
  }
  b.oval(SX, SY, 134, 134, '#fff1c4');
  b.land('#7b2a66', 352, 336, 350, 356, 362, 352, 340, 346);
  b.land('#54205c', 366, 358, 368, 370, 372, 368, 360, 364);

  b.rect(0, 378, W, H, '#8a2f68');
  b.land('#6a2765', 404, 398, 408, 400, 406, 398, 404);
  b.land('#451d5a', 434, 428, 438, 430, 436, 428, 434);
  b.strew('#c83e61', 90, 700, 1460, 382, 456, 90, 6);
  b.strew('#ff8d42', 60, 780, 1380, 384, 456, 80, 6);
  b.cuts('#ffe08a', range(30, (i) => [SX + rng.range(-1, 1) * (34 + i * 3), 382 + i * 2.6, rng.range(50, 130), 0, 7]));

  crane(b, 128, 1, 0.8, [318, 84], 0, '#e58a26', '#ffc75c');
  crane(b, 1940, 1, 0.8, [2032, 66], 0, '#e58a26', '#ffc75c');
  schooner(b);
  b.strew('#0f5a68', 26, 800, 1300, 414, 448, 90, 7);
  b.strew('#ffe08a', 22, 800, 1300, 410, 456, 60, 5);

  // The two quays, on their piles.
  for (const [l, r] of [[-20, 738], [1436, W + 20]]) {
    b.rect(l, QUAY, r - l, H, PLUM);
    for (let x = l + 16; x < r - 20; x += 48) {
      b.rect(x, QUAY + 20, 24, 80, '#6d2f4c');
      b.rect(x, QUAY + 20, 7, 80, '#d5653f');
      b.cuts('#32143c', range(4, (i) => [x + 14, QUAY + 32 + i * 14, 14, 0.2, 3]));
    }
    b.rect(l, QUAY, r - l, 15, '#c9573e');
    b.rect(l, QUAY, r - l, 5, '#ffc75c');
    for (let x = l; x < r; x += 36) b.rect(x, QUAY + 5, 2.6, 10, PLUM);
  }
  crane(b, 420, 1, 1.15, [846, 46], 196, AMBER, '#ffe88f');
  crane(b, 1768, -1, 1.15, [1512, 44], 212, AMBER, '#ffe88f');

  const [WOOD, TEAL, ROSE] = [['#f2a65a', '#a8512c'], ['#2f9a96', '#0f5a68'], ['#f07a68', '#a3263f']] as const;
  slung(b, 846, 196, 88, 42, ...WOOD);
  slung(b, 1512, 212, 84, 44, ...TEAL);
  for (const [x, y, w, h, hue] of [
    [560, 340, 62, 46, TEAL], [626, 340, 62, 46, WOOD], [590, 296, 60, 44, ROSE], [212, 344, 58, 42, WOOD], [274, 344, 52, 42, ROSE],
    [1470, 344, 60, 42, WOOD], [1534, 344, 60, 42, ROSE], [1600, 338, 62, 48, TEAL], [1606, 294, 54, 44, WOOD], [1862, 344, 56, 42, ROSE],
  ] as const) crate(b, x, y, w, h, hue[0], hue[1]);
  // Her lines, made fast on either side.
  for (const [x, y, u] of [[716, 780, 1], [1450, 1316, -1]]) {
    b.wire('#ffe3a3', 3.4, [[x, 374], [(x + y) / 2, 366], [y, 330]]);
    b.rect(x - 9, 366, 18, 21, PLUM);
    b.rect(x - 14, 360, 28, 9, PLUM);
    b.rect(x - 6 * u - 2, 370, 4, 15, '#d5653f');
  }
  b.finish('S. Marchetaine', 1180, '#ffe3a3');
}

// ---------------------------------------------------------------------------

const PRINTS = [meadow, kelpForest, underTheComet, lastCargo] as const;

/**
 * The four murals on one opaque sheet (half the size for the software tier). panel(id) is a mural's uvs from its bottom left,
 * anticlockwise: 0 the bear and the bee, 1 the otters, 2 the bridge and the comet, 3 the cranes and the schooner.
 */
export function kilnPrints(software: boolean): { map: THREE.Texture; panel: (id: number) => number[] } {
  const k = software ? 0.5 : 1;
  const tall = H * PRINTS.length;
  const [sheet, c] = canvas(W * k, tall * k);
  c.scale(k, k);
  PRINTS.forEach((paint, id) => {
    c.save();
    c.translate(0, id * H);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    paint(new Press(c, new Rng(7340 + id)));
    c.restore();
  });
  const [u0, u1] = [PAD / W, 1 - PAD / W];
  return {
    map: software ? toTexture(sheet, true, false) : bakedSheet(sheet),
    panel: (id) => {
      const [v0, v1] = [1 - ((id + 1) * H - PAD) / tall, 1 - (id * H + PAD) / tall];
      return [u0, v0, u1, v0, u1, v1, u0, v1];
    },
  };
}
