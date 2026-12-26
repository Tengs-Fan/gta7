// One hand-painted sheet for the counter, including its etched falcon, lettering and chalkboard.
import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';

export type Cell = readonly [x: number, y: number, w: number, h: number];
type Ctx = CanvasRenderingContext2D;

export const SIZE = 1024;
const TAU = Math.PI * 2;
export const CELL = {
  wood: [0, 0, 1024, 256],
  slab: [0, 256, 1024, 128],
  sign: [0, 384, 1024, 144],
  menu: [0, 528, 704, 344],
  copper: [704, 528, 192, 160],
  bun: [896, 528, 80, 80],
  beans: [976, 528, 48, 80],
  marsh: [896, 608, 64, 80],
  tin: [960, 608, 64, 80],
  badge: [704, 688, 184, 184],
  gauge: [888, 688, 88, 88],
  white: [976, 688, 48, 88],
  note: [888, 776, 136, 96],
  chocolat: [0, 944, 288, 80],
  espresso: [288, 944, 288, 80],
  sack: [576, 872, 152, 152],
  slate: [728, 872, 296, 152],
} as const satisfies Record<string, Cell>;
export const jam = (i: number): Cell => [i * 96, 872, 96, 72];

const SERIF = 'Georgia, "Times New Roman", serif';

function box(c: Ctx, fill: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
}
function oval(c: Ctx, fill: string, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
  c.fill();
}
function trace(c: Ctx, p: readonly number[]): void {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) if (i) c.lineTo(p[i], p[i + 1]); else c.moveTo(p[i], p[i + 1]);
}
function poly(c: Ctx, fill: string, p: readonly number[]): void {
  trace(c, p);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
function line(c: Ctx, color: string, width: number, p: readonly number[]): void {
  trace(c, p);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = c.lineJoin = 'round';
  c.stroke();
}
function text(c: Ctx, t: string, x: number, y: number, px: number, width: number, color: string, align: CanvasTextAlign = 'center'): void {
  c.font = `italic 700 ${px}px ${SERIF}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(t, x, y, width);
}
/** A curl of steam rising h px from (x, y). */
function steam(c: Ctx, color: string, width: number, x: number, y: number, h: number): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x, y);
  c.bezierCurveTo(x - h * 0.3, y - h * 0.35, x + h * 0.32, y - h * 0.6, x, y - h);
  c.stroke();
}

/** The house's capitals, whittled from straight cuts: strokes on a square of ten, y down. */
const LETTERS: Readonly<Record<string, string>> = {
  A: '0,10 5,0 10,10|2,6.5 8,6.5', C: '10,1.5 7.5,0 2.5,0 0,2.5 0,7.5 2.5,10 7.5,10 10,8.5', D: '0,0 6,0 10,3.5 10,6.5 6,10 0,10 0,0',
  E: '9,0 0,0 0,10 9,10|0,5 7.5,5', É: '9,0 0,0 0,10 9,10|0,5 7.5,5|4,-2 7,-4', F: '9,0 0,0 0,10|0,5 7.5,5', H: '0,0 0,10|10,0 10,10|0,5 10,5',
  I: '5,0 5,10', K: '0,0 0,10|9,0 0,6|3.5,4 10,10', L: '0,0 0,10 9,10', M: '0,10 0,0 5,6 10,0 10,10', N: '0,10 0,0 10,10 10,0',
  O: '2.5,0 7.5,0 10,2.5 10,7.5 7.5,10 2.5,10 0,7.5 0,2.5 2.5,0', P: '0,10 0,0 7.5,0 10,2 10,4 7.5,6 0,6', R: '0,10 0,0 7.5,0 10,2 10,4 7.5,6 0,6|5,6 10,10',
  S: '10,1.5 7.5,0 2.5,0 0,2 0,3.5 2.5,5 7.5,5 10,6.5 10,8 7.5,10 2.5,10 0,8.5', T: '0,0 10,0|5,0 5,10', U: '0,0 0,7.5 2.5,10 7.5,10 10,7.5 10,0',
  V: '0,0 5,10 10,0', W: '0,0 2.5,10 5,3.5 7.5,10 10,0',
};

/** A line in those capitals, `h` px tall, about x or from it, in coats of a colour, a width and a drop (px). */
function carve(c: Ctx, words: string, x: number, top: number, h: number, coats: ReadonlyArray<readonly [string, number, number]>, centred = true): void {
  const wide = (l: string): number => h * (l === ' ' ? 0.38 : l === 'I' ? 0.18 : l === 'M' || l === 'W' ? 0.8 : 0.6);
  const gap = h * 0.2;
  const all = [...words].reduce((sum, l) => sum + wide(l) + gap, -gap);
  for (const [color, width, drop] of coats) {
    let at = centred ? x - all / 2 : x;
    for (const l of words) {
      for (const run of LETTERS[l]?.split('|') ?? []) {
        line(c, color, width, run.split(' ').flatMap((p) => {
          const [u, v] = p.split(',').map(Number);
          return [at + (u / 10) * wide(l), top + drop + (v / 10) * h];
        }));
      }
      at += wide(l) + gap;
    }
  }
}

interface Ink { readonly mug: string; readonly stripe: string; readonly pale: string; readonly wing: string; readonly dark: string; readonly gold: string }
const PAINTED: Ink = { mug: '#f6ecd4', stripe: '#2f6658', pale: '#f2d09a', wing: '#b4532a', dark: '#2a1c18', gold: '#e8a83a' };
const CHALKED: Ink = { mug: '#e9ebe2', stripe: '#5f9484', pale: '#e4d3ae', wing: '#d08458', dark: '#1c2825', gold: '#f0c568' };
const STAMPED: Ink = { mug: '#5a3a22', stripe: '#c4a274', pale: '#8a6440', wing: '#5a3a22', dark: '#3a2414', gold: '#5a3a22' };

/** The mark: a kestrel perched on the rim of a striped mug, warming its feet. About (x, y), `k` px to its half height. */
function mark(c: Ctx, x: number, y: number, k: number, ink: Ink): void {
  const at = (...p: number[]): number[] => p.map((v, i) => (i % 2 ? y : x) + v * k);
  const spot = (fill: string, u: number, v: number, ru: number, rv = ru, turn = 0) => oval(c, fill, x + u * k, y + v * k, ru * k, rv * k, turn);
  line(c, ink.mug, 0.11 * k, at(0.4, 0.42, 0.64, 0.42, 0.7, 0.58, 0.6, 0.74, 0.38, 0.76));
  poly(c, ink.mug, at(-0.44, 0.3, 0.44, 0.3, 0.39, 0.95, -0.39, 0.95));
  for (const v of [0.48, 0.7]) poly(c, ink.stripe, at(-0.43, v, 0.43, v, 0.42, v + 0.1, -0.42, v + 0.1));
  spot(ink.dark, 0, 0.3, 0.45, 0.075);
  steam(c, ink.pale, 0.05 * k, x + 0.34 * k, y + 0.2 * k, 0.55 * k);
  // Tail, breast, back, head.
  poly(c, ink.dark, at(-0.22, 0.08, -0.62, 0.62, -0.5, 0.7, -0.06, 0.26));
  line(c, ink.wing, 0.05 * k, at(-0.26, 0.2, -0.53, 0.58));
  spot(ink.pale, -0.02, -0.08, 0.23, 0.38, 0.28);
  for (const [u, v] of [[0.08, -0.16], [0.12, -0.04], [0.02, -0.04], [0.07, 0.08], [-0.03, 0.1]]) spot(ink.dark, u, v, 0.022, 0.034);
  poly(c, ink.wing, at(0, -0.36, -0.18, -0.38, -0.31, -0.12, -0.4, 0.3, -0.2, 0.14, -0.03, -0.12));
  for (const [u, v] of [[-0.14, -0.24], [-0.21, -0.1], [-0.12, -0.08], [-0.25, 0.06]]) spot(ink.dark, u, v, 0.03, 0.02, 0.6);
  line(c, ink.dark, 0.05 * k, at(-0.31, -0.06, -0.41, 0.32));
  spot(ink.wing, 0.08, -0.54, 0.2, 0.19);
  spot(ink.pale, 0.15, -0.47, 0.12, 0.11);
  line(c, ink.dark, 0.045 * k, at(0.14, -0.52, 0.11, -0.38));
  spot(ink.dark, 0.15, -0.57, 0.04);
  poly(c, ink.gold, at(0.25, -0.6, 0.4, -0.52, 0.36, -0.42, 0.3, -0.47, 0.24, -0.48));
  for (const u of [-0.04, 0.08]) line(c, ink.gold, 0.045 * k, at(u, 0.2, u, 0.3, u + 0.07, 0.32));
}

export function paintCounter(shadows: ReadonlyArray<readonly [x: number, z: number, rx: number, rz: number]>): THREE.CanvasTexture {
  const rng = new Rng(1789);
  const [sheet, c] = canvas(SIZE, SIZE);
  box(c, '#fff', 0, 0, SIZE, SIZE);
  const on = ([x, y, w, h]: Cell, draw: (w: number, h: number) => void) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    draw(w, h);
    c.restore();
  };
  const grain = (y: number, w: number, h: number, dark: string) => {
    for (let k = 0; k < h * 1.4; k++) box(c, `rgba(${rng.chance(0.7) ? dark : '255,236,204'},${rng.range(0.05, 0.22)})`, rng.range(-200, w), y + rng.range(1, h), rng.range(120, 900), rng.range(0.6, 1.8));
    for (let k = rng.int(2, 4); k > 0; k--) {
      const [kx, ky] = [rng.range(20, w - 20), y + rng.range(h * 0.25, h * 0.75)];
      for (const [r, tone] of [[9, 0.14], [6, 0.25], [3, 0.5]]) oval(c, `rgba(${dark},${tone})`, kx, ky, r * 1.6, r);
    }
  };

  // Pale, for the vertex colours to stain; its seams are the relief's too.
  on(CELL.wood, (w) => {
    for (let i = 0; i < 4; i++) {
      box(c, `hsl(${30 + i * 2},34%,${72 + (i % 2) * 5}%)`, 0, i * 64, w, 64);
      grain(i * 64, w, 64, '88,50,26');
      for (const [y, tone] of [[0, 0.6], [2, 0.25], [61, 0.25], [63, 0.5]]) box(c, `rgba(44,22,10,${tone})`, 0, i * 64 + y, w, 2);
    }
  });

  // The slab, laid once from end to end, so that what stands on it can have its shadow painted there.
  on(CELL.slab, (w, h) => {
    box(c, 'hsl(25,48%,36%)', 0, 0, w, h);
    grain(0, w, h, '52,22,8');
    // A river of copper along an old split, and three butterfly keys across it.
    const split: number[] = [];
    for (let x = 380; x <= 690; x += 22) split.push(x, 96 + Math.sin(x * 0.021) * 9 + rng.range(-2, 2));
    line(c, '#4a1f0e', 6, split);
    line(c, '#d98a52', 3.2, split);
    for (const x of [420, 530, 640]) poly(c, '#c9763f', [x - 9, 82, x, 90, x + 9, 82, x + 9, 110, x, 102, x - 9, 110]);
    const spot = (x: number, z: number, rx: number, rz: number) => {
      c.save();
      c.translate(((3 - z) * w) / 6, h - ((-2.5 - x) * h) / 0.7);
      c.scale((rz * w) / 6 + 9, (rx * h) / 0.7 + 9);
      const g = c.createRadialGradient(0, 0, 0.35, 0, 0, 1);
      g.addColorStop(0, 'rgba(14,5,2,0.8)');
      g.addColorStop(0.65, 'rgba(14,5,2,0.6)');
      g.addColorStop(1, 'rgba(14,5,2,0)');
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    };
    for (const shadow of shadows) spot(...shadow);
    // Rings where wet mugs stood.
    for (const [x, y] of [[566, 28], [601, 40], [330, 24]]) {
      c.strokeStyle = 'rgba(40,14,4,0.35)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(x, y, 7, 0.4, 5.6);
      c.stroke();
    }
  });

  on(CELL.sign, (w, h) => {
    box(c, '#17332d', 0, 0, w, h);
    grain(0, w, h, '6,18,15');
    for (const [y, color] of [[118, '#24504a'], [130, '#0f2622']] as const) {
      const p = [0, h];
      for (let i = 0; i <= 32; i++) p.push(i * 32, y - (i % 2 ? 0 : rng.range(8, 34)));
      poly(c, color, [...p, w, h]);
    }
    c.strokeStyle = '#d99a4a';
    c.lineWidth = 4;
    c.strokeRect(7, 7, w - 14, h - 14);
    for (const x of [72, w - 72]) {
      oval(c, '#d99a4a', x, 72, 55);
      oval(c, '#f3dcae', x, 72, 50);
      mark(c, x, 70, 45, PAINTED);
    }
    carve(c, 'THE WARM WINDHOVER', w / 2, 26, 52, [['#050d0b', 14, 4], ['#c2662e', 11, 1.5], ['#ffefcf', 8, 0]]);
    text(c, 'chocolat chaud  ·  espresso  ·  dry socks', w / 2, 112, 27, 620, '#f4c878');
  });

  on(CELL.menu, (w, h) => {
    box(c, '#1c2825', 0, 0, w, h);
    for (let i = 0; i < 60; i++) oval(c, `rgba(226,236,224,${rng.range(0.008, 0.03)})`, rng.range(0, w), rng.range(0, h), rng.range(20, 90), rng.range(6, 24), rng.range(-0.5, 0.5));
    c.strokeStyle = 'rgba(233,235,226,0.55)';
    c.lineWidth = 2;
    c.strokeRect(9, 9, w - 18, h - 18);
    mark(c, 106, 132, 98, CHALKED);
    text(c, 'as high as', 106, 262, 25, 170, '#e9ebe2');
    text(c, 'cocoa goes', 106, 292, 29, 170, '#f0c568');
    carve(c, 'CHOCOLAT CHAUD', 454, 28, 42, [['#a35c34', 9, 3], ['#fff4dc', 5, 0]]);
    text(c, 'dark, slow-melted, marshmallows encouraged', 454, 91, 20, 460, '#e4d3ae');
    const ridge: number[] = [];
    for (let i = 0; i <= 22; i++) ridge.push(222 + i * 21, i % 2 ? 122 : 108 + ((i * 5) % 9));
    line(c, '#7fb3a4', 2.4, ridge);
    const items = [['ESPRESSO', 'short and steep, like the last switchback'], ['CAFÉ AU LAIT', 'a soft landing'], ['MOCHA DES CIMES', 'for when both summits call']] as const;
    items.forEach(([name, note], i) => {
      const y = 138 + i * 49;
      // Each in the cup it comes in.
      const [u, v] = [12 + i * 2.5, 13 + i * 4];
      line(c, '#e9ebe2', 3, [240 + u, y + 14, 249 + u, y + 17, 247 + u, y + 25, 238 + u, y + 27]);
      poly(c, '#e9ebe2', [240 - u, y + 33 - v, 240 + u, y + 33 - v, 240 + u * 0.7, y + 34, 240 - u * 0.7, y + 34]);
      poly(c, ['#a35c34', '#e4b87c', '#7a4326'][i], [240 - u, y + 33 - v, 240 + u, y + 33 - v, 240 + u * 0.92, y + 38 - v, 240 - u * 0.92, y + 38 - v]);
      steam(c, 'rgba(233,235,226,0.7)', 2, 240, y + 28 - v, 14);
      carve(c, name, 276, y, 18, [['#fff4dc', 3, 0]], false);
      text(c, note, 276, y + 31, 17, 400, '#a9c6bb', 'left');
    });
    poly(c, '#b8742c', [204, 296, 226, 296, 226, 330, 204, 330, 212, 313]);
    poly(c, '#b8742c', [w - 12, 296, w - 34, 296, w - 34, 330, w - 12, 330, w - 20, 313]);
    poly(c, '#f0c568', [218, 289, w - 26, 289, w - 26, 323, 218, 323]);
    carve(c, 'FREE FOR ALL WHO HIKE', 448, 298, 16, [['#2a1c18', 3.2, 0]]);
  });

  // Hammered copper, green in its hollows.
  on(CELL.copper, (w, h) => {
    box(c, '#bd6f42', 0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const [x, y, r] = [rng.range(0, w), rng.range(0, h), rng.range(4, 8)];
      oval(c, 'rgba(92,38,18,0.3)', x + 1, y + 1.4, r, r * 0.9);
      oval(c, `hsla(${rng.int(17, 27)},${rng.int(50, 64)}%,${rng.int(48, 62)}%,0.75)`, x, y, r * 0.9, r * 0.8);
      oval(c, 'rgba(255,214,170,0.35)', x - r * 0.3, y - r * 0.35, r * 0.3, r * 0.2);
    }
    for (let i = 0; i < 26; i++) {
      const [x, y] = [rng.range(0, w), rng.chance(0.6) ? rng.range(h * 0.78, h) : rng.range(0, h)];
      oval(c, `rgba(98,158,138,${rng.range(0.08, 0.26)})`, x, y, rng.range(5, 20), rng.range(3, 8), rng.range(-0.4, 0.4));
    }
  });

  on(CELL.bun, (w, h) => {
    box(c, '#b8692a', 0, 0, w, h);
    for (let i = 0; i < 60; i++) oval(c, rng.pick(['rgba(232,160,80,0.3)', 'rgba(100,44,12,0.25)']), rng.range(0, w), rng.range(0, h), rng.range(3, 9), rng.range(2, 5), rng.range(0, 3));
    for (const [color, width, turn] of [['#5a2610', 7, 0], ['#fbeed2', 4.5, 0.5]] as const) {
      const p: number[] = [];
      for (let a = 0; a < 16; a += 0.35) p.push(w / 2 + Math.cos(a + turn) * a * 1.95, h / 2 + Math.sin(a + turn) * a * 1.95);
      line(c, color, width, p);
    }
  });
  on(CELL.beans, (w, h) => {
    box(c, '#1a0c06', 0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      const [x, y, turn] = [rng.range(0, w), rng.range(0, h), rng.range(0, 3)];
      oval(c, `hsl(${rng.int(16, 24)},${rng.int(45, 60)}%,${rng.int(14, 25)}%)`, x, y, 4.6, 3, turn);
      line(c, '#120703', 0.8, [x - Math.cos(turn) * 3.6, y - Math.sin(turn) * 3.6, x + Math.cos(turn) * 3.6, y + Math.sin(turn) * 3.6]);
    }
  });
  on(CELL.marsh, (w, h) => {
    box(c, '#c9b498', 0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const [x, y] = [rng.range(0, w), rng.range(0, h)];
      oval(c, 'rgba(120,92,70,0.35)', x + 0.8, y + 1.2, 6.4, 5);
      oval(c, rng.pick(['#fffaf0', '#f8ecdc', '#f7dcd2']), x, y, 6, 4.6, rng.range(0, 3));
    }
  });
  on(CELL.tin, (w, h) => {
    box(c, '#2f6658', 0, 0, w, h);
    box(c, '#f3e3bd', 0, 22, w, 36);
    for (const y of [18, 59]) box(c, '#d99a4a', 0, y, w, 3);
    for (let i = 0; i < 4; i++) poly(c, i % 2 ? '#b4532a' : '#2f6658', [i * 16, 54, i * 16 + 8, 30, i * 16 + 16, 54]);
  });

  on(CELL.badge, (w, h) => {
    box(c, '#8e3f20', 0, 0, w, h);
    oval(c, '#f3dcae', w / 2, h / 2, 84);
    for (let i = 0; i < 24; i++) {
      const [a, b] = [(i / 24) * TAU, ((i + 0.5) / 24) * TAU];
      poly(c, '#ecc685', [w / 2, h / 2, w / 2 + Math.cos(a) * 82, h / 2 + Math.sin(a) * 82, w / 2 + Math.cos(b) * 82, h / 2 + Math.sin(b) * 82]);
    }
    mark(c, w / 2 - 2, h / 2 - 7, 76, PAINTED);
  });
  on(CELL.gauge, () => {
    oval(c, '#f8efd8', 44, 44, 46);
    for (let i = 0; i <= 10; i++) {
      const a = 2.4 + i * 0.44;
      line(c, i > 7 ? '#b83420' : '#2a1c18', i % 5 ? 1.6 : 3, [44 + Math.cos(a) * 30, 44 + Math.sin(a) * 30, 44 + Math.cos(a) * 37, 44 + Math.sin(a) * 37]);
    }
    text(c, 'bar', 44, 64, 13, 40, '#2a1c18');
    line(c, '#b83420', 3, [38, 51, 62, 23]);
    oval(c, '#2a1c18', 44, 44, 5);
  });

  const card = (w: number, h: number) => {
    box(c, '#f6e8c8', 0, 0, w, h);
    c.strokeStyle = '#b4532a';
    c.lineWidth = 3;
    c.strokeRect(5, 5, w - 10, h - 10);
  };
  on(CELL.note, (w, h) => {
    card(w, h);
    carve(c, 'ON THE', w / 2, 16, 18, [['#2a1c18', 3.4, 0]]);
    carve(c, 'HOUSE', w / 2, 42, 22, [['#b4532a', 4.4, 0]]);
    text(c, 'you walked, we pour', w / 2, 80, 13, w - 18, '#2f6658');
  });
  on(CELL.slate, (w, h) => {
    box(c, '#6a4226', 0, 0, w, h);
    box(c, '#1c2825', 8, 8, w - 16, h - 16);
    carve(c, 'PETITS PAINS', w / 2, 26, 25, [['#a35c34', 6, 2], ['#fff4dc', 3.4, 0]]);
    text(c, 'cinnamon, still warm', w / 2, 80, 23, w - 40, '#f0c568');
    text(c, 'summit cakes: take two', w / 2, 113, 21, w - 40, '#a9c6bb');
  });
  for (const [cell, words, tall] of [[CELL.chocolat, 'CHOCOLAT CHAUD', 23], [CELL.espresso, 'ESPRESSO', 36]] as const) on(cell, (w, h) => {
    box(c, '#8a5a22', 0, 0, w, h);
    box(c, '#d9a552', 4, 4, w - 8, h - 8);
    for (let i = 0; i < 40; i++) box(c, `rgba(${rng.chance(0.5) ? '255,232,176' : '110,64,20'},0.12)`, 4, rng.range(4, h - 5), w - 8, 1);
    carve(c, words, w / 2, (h - tall) / 2, tall, [['#fbe0a4', tall * 0.17, 1.6], ['#3a1c0c', tall * 0.16, 0]]);
  });
  const labels = [['Huckleberry', '#4a2a6a'], ['Salal', '#2c2748'], ['Spruce tip', '#6f8a2c'], ['Rosehip', '#c0361c'], ['Cloudberry', '#e08a24'], ['Wild plum', '#7a1c38']] as const;
  labels.forEach(([name, color], i) => on(jam(i), (w, h) => {
    card(w, h);
    for (const s of [-1, 1]) oval(c, '#5f7f3c', w / 2 + s * 13, 20, 11, 5, s * -0.5);
    for (const [x, y] of [[-8, 27], [8, 27], [0, 34], [0, 21]]) {
      oval(c, color, w / 2 + x, y, 7.5);
      oval(c, 'rgba(255,255,255,0.5)', w / 2 + x - 2, y - 2.5, 2);
    }
    text(c, name, w / 2, 54, 17, w - 14, '#2a1c18');
  }));
  on(CELL.sack, (w, h) => {
    box(c, '#c4a274', 0, 0, w, h);
    for (let i = 0; i < w; i += 3) {
      box(c, `rgba(84,54,26,${rng.range(0.1, 0.3)})`, i, 0, 1.2, h);
      box(c, `rgba(255,234,196,${rng.range(0.06, 0.2)})`, 0, i, w, 1.2);
    }
    // Twine, where the neck is narrowest.
    box(c, '#6a3f20', 0, 17, w, 5);
    mark(c, w / 2, 82, 33, STAMPED);
    carve(c, 'WINDHOVER', w / 2, 124, 11, [['#5a3a22', 2.4, 0]]);
  });
  return toTexture(sheet, true, false);
}
