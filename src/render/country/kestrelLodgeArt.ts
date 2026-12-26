// Material atlas and original park illustrations shared by the lodge's four batches.
import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';

type P2 = readonly [number, number];
const SIDES = [-1,1] as const;
export type Cell = readonly [x: number, y: number, w: number, h: number];
/** A band right across the sheet (px), `row` m tall and repeating every `len` m along its grain. */
export interface Finish { readonly top: number; readonly h: number; readonly row: number; readonly len: number }
export const [W, H] = [1536, 1024];
export const GRANITE: Finish = { top: 0, h: 384, row: 2, len: 8 };
export const BOARDS: Finish = { top: 384, h: 256, row: 1.6, len: 9.6 };
export const GLULAM: Finish = { top: 640, h: 64, row: 0.32, len: 7.2 };
export const ROOFING: Finish = { top: 704, h: 128, row: 1, len: 8.8 };
export const FLAGS: Finish = { top: 832, h: 176, row: 1.375, len: 12 };
/** White, on both sheets: for what its vertex colour alone paints. */
export const PLAIN: Finish = { top: 1008, h: 16, row: 2, len: 1 };

export const SIGN: Cell = [0, 0, 1536, 210];
export const MEDALLION: Cell = [770, 212, 416, 416];
export const POSTER: Cell = [1188, 212, 348, 416];
export const ROOMS = [0, 1, 2, 3].map((i): Cell => [i * 256, 632, 256, 256]);
export const CURTAIN: Cell = [1026, 632, 94, 256];
export const TEXTILE: Cell = [1122, 632, 414, 256];
export const FRIEZE: Cell = [0, 892, 1536, 112];
/** The falcon on its sheet: its middle (px), and px to half its wingspan. */
export const BIRD_AT = { x: 384, y: 369, k: 360 } as const;

/** Half a kestrel hovering, seen from above her back, from her crown round by the wing to the tail; half the wingspan is 1. */
const HALF_BIRD: readonly P2[] = [
  [0, 0.36], [0.055, 0.34], [0.085, 0.27], [0.08, 0.2], [0.16, 0.18], [0.3, 0.27], [0.44, 0.36], [0.6, 0.4], [0.8, 0.385], [1, 0.3],
  [0.88, 0.265], [0.9, 0.195], [0.775, 0.2], [0.785, 0.115], [0.66, 0.135], [0.655, 0.045], [0.53, 0.08], [0.51, -0.01], [0.39, 0.035], [0.35, -0.055],
  [0.24, -0.005], [0.15, -0.09], [0.105, -0.2], [0.09, -0.3], [0.2, -0.6], [0.135, -0.645], [0.07, -0.665], [0, -0.67],
];
export const BIRD: readonly P2[] = [...HALF_BIRD, ...HALF_BIRD.slice(1, -1).reverse().map(([u, v]): P2 => [-u, v])];

type Ctx = CanvasRenderingContext2D;
function box(c: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function shape(c: Ctx, color: string, pts: readonly P2[]): void {
  c.fillStyle = color;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}
function disc(c: Ctx, color: string, x: number, y: number, r: number, line = 0): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = c.strokeStyle = color;
  c.lineWidth = line;
  if (line) c.stroke();
  else c.fill();
}

/** Granite, cedar boards, glulam, roofing and flagstones: also the relief, for every joint is darker than what it parts. */
export function materialSheet(): THREE.CanvasTexture {
  const rng = new Rng(1650);
  const [sheetCanvas, c] = canvas(W, H);

  box(c, '#3b3733', 0, 0, W, GRANITE.h);
  const stone = (x: number, y: number, w: number, h: number) => {
    const j = () => rng.range(2, 8);
    const pts: P2[] = [[x + 2, y + 5 + j()], [x + 4 + j(), y + 2], [x + w - 5 - j(), y + 2], [x + w - 2, y + 5 + j()], [x + w - 2, y + h - 5 - j()], [x + w - 5 - j(), y + h - 2], [x + 4 + j(), y + h - 2], [x + 2, y + h - 5 - j()]];
    c.save();
    shape(c, rng.chance(0.6) ? `hsl(${rng.int(24, 40)},${rng.int(6, 13)}%,${rng.int(46, 68)}%)` : `hsl(${rng.int(205, 222)},${rng.int(5, 10)}%,${rng.int(42, 62)}%)`, pts);
    c.clip();
    for (let k = (w * h) / 130; k > 0; k--) box(c, `rgba(${rng.pick(['28,28,32', '255,252,244', '190,140,120'])},${rng.range(0.12, 0.36)})`, x + rng.range(0, w), y + rng.range(0, h), rng.int(1, 4), rng.int(1, 3));
    if (rng.chance(0.1)) for (let k = 0; k < 6; k++) disc(c, 'rgba(146,150,92,0.3)', x + rng.range(0, w), y + rng.range(0, h), rng.range(3, 9));
    box(c, 'rgba(255,250,236,0.2)', x, y + 2, w, 4);
    box(c, 'rgba(20,18,20,0.28)', x, y + h - 7, w, 6);
    c.restore();
  };
  let y = 0;
  for (const h of [62, 78, 50, 84, 56, 54]) {
    for (let x = 0; x < W;) {
      const w = W - x < 200 ? W - x : rng.int(48, 150);
      if (h > 70 && rng.chance(0.45)) for (const dy of [0, h / 2]) stone(x, y + dy, w, h / 2);
      else stone(x, y, w, h);
      x += w;
    }
    y += h;
  }

  const planks = (top: number, n: number, h: number, light: number, groove: number) => {
    for (let b = 0; b < n; b++) {
      const v = top + b * h;
      box(c, `hsl(${rng.int(22, 31)},${rng.int(42, 54)}%,${light + rng.int(-6, 6)}%)`, 0, v, W, h);
      // Rings run the board's whole length; shorter flecks, wrapped at the sheet's edge, break them up.
      for (let k = 0; k < h * 0.4; k++) box(c, `rgba(${rng.chance(0.65) ? '86,38,14' : '255,216,162'},${rng.range(0.05, 0.2)})`, 0, v + rng.int(1, h - 2), W, 1);
      for (let k = 0; k < h * 2; k++) {
        const [x, fy, w, tone] = [rng.int(0, W), v + rng.int(1, h - 2), rng.int(40, 240), rng.range(0.06, 0.2)];
        for (const wrap of [0, -W]) box(c, `rgba(70,28,10,${tone})`, x + wrap, fy, w, 1);
      }
      if (h > 20) for (let k = rng.int(1, 3); k > 0; k--) {
        const [x, ky] = [rng.int(20, W - 20), v + rng.int(9, h - 9)];
        for (const [r, tone] of [[7, 0.2], [4.5, 0.35], [2.5, 0.6]] as const) disc(c, `rgba(58,24,10,${tone})`, x, ky, r);
      }
      box(c, 'rgba(26,11,5,0.8)', 0, v, W, groove);
    }
  };
  planks(BOARDS.top, 8, 32, 52, 2);
  planks(GLULAM.top, 4, 16, 49, 1);

  // Roofing: sixteen pans of copper gone to bronze and verdigris, streaked down the slope.
  for (let i = 0; i < 16; i++) {
    const x = i * 96;
    box(c, `hsl(${rng.int(158, 176)},${rng.int(13, 22)}%,${rng.int(33, 40)}%)`, x, ROOFING.top, 96, ROOFING.h);
    for (let k = 0; k < 46; k++) box(c, `rgba(${rng.pick(['150,196,176', '92,58,36', '40,46,44'])},${rng.range(0.05, 0.22)})`, x + rng.int(0, 94), ROOFING.top, rng.int(1, 5), ROOFING.h);
    for (let k = 0; k < 9; k++) box(c, `rgba(176,212,192,${rng.range(0.08, 0.22)})`, x + rng.int(0, 90), ROOFING.top + rng.int(0, 100), rng.int(2, 6), rng.int(8, 28));
    box(c, 'rgba(18,24,22,0.55)', x, ROOFING.top, 3, ROOFING.h);
  }

  box(c, '#23262a', 0, FLAGS.top, W, FLAGS.h);
  for (const row of [0, 88]) for (let x = 0; x < W;) {
    const w = W - x < 260 ? W - x : rng.int(90, 190);
    const v = FLAGS.top + row;
    box(c, `hsl(${rng.int(198, 228)},${rng.int(5, 11)}%,${rng.int(33, 45)}%)`, x + 2, v + 2, w - 4, 84);
    for (let k = 0; k < 26; k++) box(c, `rgba(${rng.pick(['16,20,26', '206,214,220', '150,112,84'])},${rng.range(0.05, 0.16)})`, x + rng.int(3, w - 30), v + rng.int(3, 82), rng.int(6, 26), 1);
    x += w;
  }
  // Two scales of mottling for mineral inclusions. In the cedar band the same
  // dark and light marks follow the grain, picking out individual growth rings.
  const pixels = c.getImageData(0, 0, W, PLAIN.top);
  const rgba = pixels.data;
  const prev = new Float32Array(W);
  for (let y = 0, i = 0; y < PLAIN.top; y++) {
    const timber = y >= BOARDS.top && y < ROOFING.top;
    let trace = 0;
    for (let x=0; x<W; x++, i+=4) {
      const grain = rng.next() - 0.5;
      trace = timber ? trace * 0.965 + 4.5 * grain : trace * 0.77 + 13 * grain;
      const fleck = timber ? trace : prev[x]! * 0.75 + trace * 0.72;
      prev[x] = fleck;
      const delta = fleck + grain * (timber ? 12 : 41);
      rgba[i] += delta;
      rgba[i+1] += delta;
      rgba[i+2] += delta;
    }
  }
  c.putImageData(pixels, 0, 0);
  box(c, '#fff', 0, PLAIN.top, W, PLAIN.h);
  return toTexture(sheetCanvas);
}

/** The lodge's own capitals, hewn from straight strokes and drawn with a broad square nib on a 100 px body. */
const LETTERS: Readonly<Record<string, string>> = {
  K: 'M12 0V100M90 0L15 60M40 41L92 100', E: 'M92 8H12V92H92M12 50H78', S: 'M88 24L72 8H28L12 24V36L88 64V76L72 92H28L12 76', T: 'M2 8H98M50 8V100', R: 'M12 100V8H68L88 26V40L68 57H12M52 57L92 100',
  L: 'M12 0V92H92', O: 'M32 8H68L90 30V70L68 92H32L10 70V30Z', D: 'M12 8H62L90 34V66L62 92H12Z', G: 'M88 26L70 8H32L10 30V70L32 92H70L88 74V54H54',
};

function lettering(c: Ctx, text: string, middle: number, top: number, h: number): void {
  if (typeof Path2D === 'undefined') return;
  const wide = (l: string) => (l === ' ' ? 0.4 : 'ESTL'.includes(l) ? 0.68 : 0.82) * h;
  const gap = 0.19 * h;
  let x = middle - ([...text].reduce((sum, l) => sum + wide(l) + gap, 0) - gap) / 2;
  for (const l of text) {
    const d = LETTERS[l];
    if (d) for (const [color, line, drop] of [['#050302', 24, 5], ['#c07a2c', 22, 0], ['#fff1d0', 16, 0]] as const) {
      c.save();
      c.translate(x, top + drop);
      c.scale(wide(l) / 100, h / 100);
      c.strokeStyle = color;
      c.lineWidth = line;
      c.lineJoin = 'miter';
      c.stroke(new Path2D(d));
      c.restore();
    }
    x += wide(l) + gap;
  }
}

/** Ridges across a cell, each row of peaks nearer and in its own colour. */
function ranges(c: Ctx, rng: Rng, [x, y, w, h]: Cell, colors: readonly string[]): void {
  colors.forEach((color, i) => {
    const base = y + h * (0.3 + (0.62 * i) / colors.length);
    const pts: P2[] = [[x, y + h]];
    for (let u = 0, up = true; u <= 1.0001; u += 1 / (8 + 3 * i), up = !up) pts.push([x + Math.min(1, u) * w, base + (up ? 0.2 : -0.05) * h * rng.range(0.6, 1.2)]);
    shape(c, color, [...pts, [x + w, y + h]]);
  });
}

function falconArt(c: Ctx): void {
  const at = (u: number, v: number): P2 => [BIRD_AT.x + u * BIRD_AT.k, BIRD_AT.y - v * BIRD_AT.k];
  const line = (color: string, w: number, pts: readonly P2[], close = false) => {
    c.beginPath();
    pts.forEach(([u, v], i) => (i ? c.lineTo(...at(u, v)) : c.moveTo(...at(u, v))));
    if (close) c.closePath();
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  };
  const patch = (color: string, pts: readonly P2[]) => shape(c, color, pts.map(([u, v]) => at(u, v)));
  box(c, '#33495c', 0, 212, 768, 416);
  for (const s of SIDES) {
    // Dark flight feathers, each edged in cream, under slate-blue coverts with their spots; then the copper back and tail.
    patch('#1c232b', [[0.36 * s, 0.24], [0.6 * s, 0.32], [1.02 * s, 0.31], [0.9 * s, 0.1], [0.5 * s, -0.06], [0.2 * s, -0.12]]);
    for (const [u, v] of [[0.88, 0.265], [0.775, 0.2], [0.66, 0.135], [0.53, 0.08], [0.39, 0.035], [0.24, -0.005]] as const) line('#e6c48c', 4, [[(0.3 + u * 0.32) * s, 0.27], [u * s, v]]);
    for (let k = 0; k < 11; k++) disc(c, '#16202a', ...at((0.2 + k * 0.052) * s, 0.17 + 0.018 * k - (k % 2) * 0.045), 5);
    patch('#c4622a', [[0, 0.24], [0.13 * s, 0.17], [0.17 * s, 0.05], [0.1 * s, -0.2], [0.09 * s, -0.3], [0.21 * s, -0.62], [0, -0.68]]);
    for (const [u, v] of [[0.06, 0.12], [0.1, 0.03], [0.04, -0.03], [0.07, -0.12]] as const) line('#3a1a10', 6, [[(u - 0.025) * s, v], [(u + 0.025) * s, v - 0.012]]);
    patch('#17120f', [[0, -0.55], [0.18 * s, -0.51], [0.21 * s, -0.6], [0, -0.635]]);
    for (const u of [0.05, 0.1]) line('#f0b272', 3, [[u * 0.7 * s, -0.26], [u * 1.5 * s, -0.64]]);
    patch('#f4e2bd', [[0.02 * s, 0.32], [0.075 * s, 0.3], [0.08 * s, 0.22], [0.03 * s, 0.21]]);
    line('#1a1a1e', 7, [[0.045 * s, 0.31], [0.055 * s, 0.22]]);
  }
  shape(c, '#e9a530', [at(-0.022, 0.335), at(0.022, 0.335), at(0, 0.375)]);
  line('#f7dfae', 9, BIRD, true);
}

/** What stands against the back wall of each room, on 256 px square: a library, a supper table, a bedroom and a stove. */
function rooms(c: Ctx, rng: Rng): void {
  ROOMS.forEach(([x, y], i) => {
    const b = (color: string, bx: number, by: number, w: number, h: number) => box(c, color, x + bx, y + by, w, h);
    b('#b8763a', 0, 0, 256, 256);
    for (let k = 0; k < 16; k++) b(`rgba(70,30,8,${rng.range(0.05, 0.25)})`, k * 16, 0, 15, 212);
    b('#4a2512', 0, 212, 256, 44);
    b('#5f3317', 0, 204, 256, 8);
    if (i === 0) {
      b('#4a2814', 12, 30, 150, 174);
      for (let s = 0; s < 5; s++) for (let u = 18; u < 150;) {
        const w = rng.int(5, 11);
        const h = rng.int(18, 26);
        b(rng.pick(['#9c3a24', '#d9a441', '#2f5d62', '#e5d2a8', '#6b7a3a', '#3b3f5c']), u, 60 + s * 33 - h, w - 1, h);
        u += w;
      }
      b('#8c2f1f', 178, 128, 62, 72);
      b('#a8402b', 170, 158, 78, 34);
    } else if (i === 1) {
      ranges(c, rng, [x + 66, y + 36, 124, 76], ['#e9b35c', '#7d95a0', '#33505a']);
      b('#efdfba', 24, 158, 208, 9);
      for (const u of [46, 206]) b('#5a2e14', u, 167, 10, 42);
      for (const u of [70, 122, 176]) {
        b('#fff3c4', u, 134, 6, 24);
        b('#ffd070', u + 1, 122, 4, 12);
      }
      for (const u of [30, 202]) b('#6d3819', u, 118, 26, 90);
    } else if (i === 2) {
      b('#5a2e16', 40, 92, 176, 60);
      b('#f4e8cf', 50, 128, 72, 26);
      b('#f4e8cf', 134, 128, 72, 26);
      for (let k = 0; k < 11; k++) for (let j = 0; j < 4; j++) b(['#b5482c', '#e9cf98', '#2f6468'][(k + j) % 3]!, 40 + k * 16, 152 + j * 14, 16, 14);
      b('#ffe2a0', 224, 116, 26, 24);
    } else {
      b('#33302e', 96, 118, 66, 86);
      b('#ff9c3c', 106, 138, 46, 36);
      b('#ffdf8a', 118, 150, 22, 24);
      b('#242220', 122, 0, 14, 118);
      for (let k = 0; k < 9; k++) disc(c, k % 2 ? '#c98a4e' : '#e2b478', x + 188 + (k % 3) * 19, y + 194 - Math.floor(k / 3) * 18, 9);
      ranges(c, rng, [x + 14, y + 46, 66, 84], ['#f2cf8c', '#a86a4a', '#3f5a56']);
    }
    // Each room's light falls from above its middle.
    const glow = c.createRadialGradient(x + 128, y + 40, 8, x + 128, y + 90, 180);
    glow.addColorStop(0, 'rgba(255,226,150,0.5)');
    glow.addColorStop(0.55, 'rgba(255,180,90,0.08)');
    glow.addColorStop(1, 'rgba(30,8,0,0.6)');
    c.fillStyle = glow;
    c.fillRect(x, y, 256, 256);
  });
}

export function artSheet(): THREE.CanvasTexture {
  const rng = new Rng(8848);
  const [sheetCanvas, c] = canvas(W, H);

  box(c, '#19130f', ...SIGN);
  for (let k = 0; k < 90; k++) box(c, `rgba(150,96,54,${rng.range(0.04, 0.14)})`, 0, rng.int(0, 209), W, 1);
  lettering(c, 'KESTREL LODGE', W / 2, 53, 104);
  for (const s of SIDES) for (const [i, color] of ['#c07a2c', '#6f9a8c', '#fff1d0'].entries()) {
    // Three gables at either end, as the lodge has.
    const [mid, r] = [W / 2 + s * (706 + (i - 1) * 24), i === 1 ? 46 : 28];
    shape(c, color, [[mid - r * 0.62, 146], [mid, 146 - r * 1.8], [mid + r * 0.62, 146], [mid, 146 - r * 0.9]]);
  }
  falconArt(c);

  // The compass in the floor: north to the hearth, and the mountain in its middle.
  const [mx, my] = [MEDALLION[0] + 208, MEDALLION[1] + 208];
  box(c, '#c08a45', ...MEDALLION);
  box(c, '#30373d', MEDALLION[0] + 7, MEDALLION[1] + 7, 402, 402);
  for (const [r, color, w] of [[190, '#c08a45', 7], [174, '#7f9791', 3], [84, '#c08a45', 5]] as const) disc(c, color, mx, my, r, w);
  for (let k = 0; k < 16; k++) {
    const [a, long] = [(k * Math.PI) / 8, k % 4 === 0 ? 184 : k % 2 === 0 ? 146 : 112];
    const ray = (r: number, turn: number): P2 => [mx + Math.sin(a + turn) * r, my - Math.cos(a + turn) * r];
    shape(c, k % 2 ? '#6d5138' : '#e4cb98', [ray(84, 0), ray(92, -0.17), ray(long, 0)]);
    shape(c, k % 2 ? '#523a28' : '#a8612c', [ray(84, 0), ray(92, 0.17), ray(long, 0)]);
  }
  disc(c, '#e0a45a', mx, my, 78);
  shape(c, '#53707a', [[mx - 66, my + 40], [mx - 30, my - 16], [mx - 14, my + 4], [mx + 10, my - 50], [mx + 66, my + 40]]);
  shape(c, '#f4ead0', [[mx - 5, my - 18], [mx + 10, my - 50], [mx + 27, my - 20], [mx + 14, my - 26], [mx + 6, my - 14]]);
  shape(c, '#2c4540', [[mx - 66, my + 40], [mx - 24, my + 22], [mx + 20, my + 34], [mx + 66, my + 40], [mx + 30, my + 71], [mx - 30, my + 71]]);

  // A travel poster: the three gables under the summit at sundown.
  const [px, py, pw, ph] = POSTER;
  box(c, '#f3dfb4', px, py, pw, ph);
  box(c, '#e6a04e', px + 14, py + 14, pw - 28, 300);
  disc(c, '#fbe6a8', px + 238, py + 104, 44);
  shape(c, '#6c8590', [[px + 14, py + 260], [px + 90, py + 120], [px + 122, py + 160], [px + 188, py + 54], [px + 334, py + 260]]);
  shape(c, '#fbf3df', [[px + 158, py + 103], [px + 188, py + 54], [px + 226, py + 108], [px + 204, py + 96], [px + 188, py + 122], [px + 174, py + 98]]);
  shape(c, '#2d4a48', [[px + 14, py + 230], [px + 120, py + 206], [px + 334, py + 246], [px + 334, py + 314], [px + 14, py + 314]]);
  for (const [gx, gw, gh] of [[126, 34, 44], [222, 34, 44], [174, 40, 84]] as const) {
    shape(c, '#3a1d12', [[px + gx - gw, py + 278], [px + gx, py + 278 - gh], [px + gx + gw, py + 278]]);
    box(c, '#ffd277', px + gx - 11, py + 258, 22, 22);
  }
  for (let k = 0; k < 13; k++) {
    const [tx, th] = [px + 26 + k * 24.5, rng.range(24, 52)];
    shape(c, '#173330', [[tx - 11, py + 314], [tx, py + 314 - th], [tx + 11, py + 314]]);
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const [text, size, ty] of [['MOUNT KESTREL', 37, 348], ['168 m  /  CEDAR HARBOUR', 19, 385]] as const) {
    c.font = `700 ${size}px "Trebuchet MS", "Gill Sans", Arial, sans-serif`;
    c.fillStyle = '#5a2616';
    c.fillText(text, px + pw / 2, py + ty, pw - 36);
  }

  rooms(c, rng);
  for (let k = 0; k < CURTAIN[2]; k++) box(c, `hsl(14,56%,${34 + 12 * Math.sin(k * 0.52)}%)`, CURTAIN[0] + k, CURTAIN[1], 1, CURTAIN[3]);

  // A blanket in bands of peaks.
  const [tx, ty, tw, th] = TEXTILE;
  box(c, '#e8d6ae', tx, ty, tw, th);
  for (const [i, [ground, mark]] of ([['#7c2b1c', '#e9b35c'], ['#e8d6ae', '#2b5658'], ['#24454a', '#e8d6ae'], ['#e8d6ae', '#a8492a'], ['#7c2b1c', '#e9b35c']] as const).entries()) {
    const top = ty + 8 + i * 49;
    box(c, ground, tx, top, tw, 44);
    for (let k = 0; k < 9; k++) shape(c, mark, [[tx + k * 46, top + 39], [tx + k * 46 + 23, top + 5], [tx + k * 46 + 46, top + 39], [tx + k * 46 + 23, top + 22]]);
  }
  for (let v = 0; v < th; v += 3) box(c, 'rgba(30,12,4,0.13)', tx, ty + v, tw, 1);

  box(c, '#2a1a11', ...FRIEZE);
  ranges(c, rng, FRIEZE, ['#7d5a36', '#b9803f', '#4b6a64', '#1c2f2c']);
  box(c, '#fff', 0, 1006, W, 18);
  return toTexture(sheetCanvas, true, false);
}
