// The four merchants on Cedar Public Market's pavement: Marigold Row's cut flowers under a barrel vault, Kingfisher &
// Daughters' fish on ice under a lean-to, the Verger des Collines' fruit under a gable, and La Petite Gaufre's hot waffles
// under a hipped roof with a lantern on it. They share one sheet of art and one material in two batches, what casts a shadow
// and what is too small to; two more lie on the pavement, the shade round their feet and their lamps' light.
// The lamps are baked: every vertex carries in aGlow how much of their light it takes, and the material gives that back in
// the vertex's own colour after dark (CityMaterials.facadeWalls), so that a lemon stays yellow under them.
//
// Each stall is laid out about its own middle: x along the street, y up from the pavement, z out to the street from the
// collider's back (105 in the world). Nothing under CLEAR stands outside the collider's plan, x ±1.9 and z 0 to 1.3.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { PRODUCE_STANDS } from '../../world/country/harbour';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import { withGrime } from '../city/shopKit';
import { streetKitReady } from '../city/streetFacade';
import type { CountryView } from './index';

/** The stalls' z in the world, and the headroom under all that hangs over the pavement (m). */
const BACK = 105;
const CLEAR = 2.4;
/** The canopies' half width, their back and front edges, and how many stripes they have: odd, so both ends match. */
const HALF = 1.98;
const REAR = -0.3;
const FRONT = 1.75;
const STRIPES = 13;

const lin = (css: string): RGB => {
  const c = new THREE.Color(css);
  return [c.r, c.g, c.b];
};
const WHITE: RGB = [1, 1, 1];
const RED: RGB = [0.62, 0.05, 0.04];
const TEAL: RGB = [0.025, 0.21, 0.18];
const LINEN: RGB = [0.93, 0.84, 0.56];
const OAK = lin('#b98a55');
const WALNUT = lin('#6e4426');
const PINE = lin('#1f4a43');
const CREAM = lin('#efe3c6');
const IRON = lin('#2b2e30');
const ZINC = lin('#a3adaf');
const BRASS = lin('#c08a3c');
const LEAF = lin('#4a7a35');
const KRAFT = lin('#b98d5c');
const LAMP: RGB = [1, 0.86, 0.62];

// ---------------------------------------------------------------------------
// The sheet

type Cell = readonly [x: number, y: number, w: number, h: number];
const SHEET = { w: 2048, h: 1024 };
const CELL = {
  flowerSign: [0, 0, 1024, 232],
  fruitSign: [0, 232, 1024, 168],
  flowerFront: [0, 400, 1024, 128],
  fruitFront: [0, 528, 1024, 160],
  fishSign: [1024, 0, 1024, 184],
  white: [1024, 184, 48, 48],
  ledge: [1072, 184, 976, 48],
  waffleSign: [1024, 232, 1024, 168],
  fishFront: [1024, 400, 1024, 176],
  waffleFront: [1024, 576, 1024, 208],
  salmon: [720, 784, 320, 96],
  fillet: [720, 880, 160, 72],
  oysters: [720, 952, 160, 72],
  crab: [880, 880, 160, 144],
  waffle: [1760, 784, 96, 96],
  ice: [1856, 784, 96, 96],
  wood: [1952, 784, 96, 96],
  wicker: [1760, 880, 96, 96],
  crust: [1856, 880, 96, 96],
  dial: [1952, 880, 96, 96],
} as const satisfies Record<string, Cell>;
/** Cut-out bunches: eight of flowers and leaves, then kale, carrot tops, parsley and dried chillies. */
const bunch = (k: number): Cell => [(k % 6) * 120, 784 + Math.floor(k / 6) * 120, 120, 120];
const card = (k: number): Cell => [1040 + (k % 6) * 120, 784 + Math.floor(k / 6) * 80, 120, 80];
const chalk = (k: number): Cell => [k * 256, 688, 256, 96];

/** A cell's left, right, bottom and top in the texture, drawn in a little so that no neighbour bleeds over its edge. */
function edges([x, y, w, h]: Cell, sheet = SHEET): [number, number, number, number] {
  return [(x + 1.5) / sheet.w, (x + w - 1.5) / sheet.w, 1 - (y + h - 1.5) / sheet.h, 1 - (y + 1.5) / sheet.h];
}
function uvOf(cell: Cell): number[] {
  const [l, r, b, t] = edges(cell);
  return [l, b, r, b, r, t, l, t];
}
const PLAIN = texel((CELL.white[0] + 24) / SHEET.w, 1 - (CELL.white[1] + 24) / SHEET.h);
/** The wood's grain along a board, and up a post. */
const GRAIN = uvOf(CELL.wood);
const UPRIGHT = [GRAIN[0], GRAIN[1], GRAIN[6], GRAIN[7], GRAIN[4], GRAIN[5], GRAIN[2], GRAIN[3]];

/** What the cards say, and the price: the flowers', the fish's, the fruit's, the waffles'. */
const CARDS: ReadonlyArray<readonly [string, string]> = [
  ['TULIPS', '$8'], ['DAHLIAS', '$12'], ['SUNFLOWERS', '$4 EA'], ['LAVENDER', '$6'], ['SALMON', '$29/KG'], ['CRAB', '$18/KG'],
  ['OYSTERS', '$2 EA'], ['FILLETS', '$34/KG'], ['POMMES', '$2.90'], ['ORANGES', '$3.50'], ['CITRONS', '80¢'], ['PRUNES', '$4'],
  ['POIRES', '$3.20'], ['CAROTTES', '$2.50'], ['TOMATES', '$4'], ['GAUFRE', '$5'], ['MAPLE BUN', '$4'], ['BAGUETTE', '$3'],
];
const CHALK: ReadonlyArray<readonly [string, string]> = [
  ['Bouquets from $12', 'wrapped while you wait'], ["Today's boat", 'spring salmon · crab'], ['Ripe today', 'pears · plums · kale'], ['Hot now!', 'maple · berries · cream'],
];

const DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

function paintSheet(): THREE.CanvasTexture {
  const [sheet, c] = canvas(SHEET.w, SHEET.h);
  const rng = new Rng(4417);
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0) => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    c.fill();
  };
  const trace = (p: readonly number[]) => {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  };
  const poly = (fill: string, ...p: number[]) => {
    trace(p);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const line = (color: string, width: number, ...p: number[]) => {
    trace(p);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = c.lineJoin = 'round';
    c.stroke();
  };
  const text = (t: string, x: number, y: number, size: number, width: number, color: string, font = DISPLAY, style = '') => {
    c.font = `${style} 700 ${size}px ${font}`.trim();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(t, x, y, width);
  };
  const fade = (w: number, y: number, h: number, top: string, bottom: string) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, y, w, h);
  };
  const on = (cell: Cell, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = cell;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw(w, h);
    c.restore();
  };
  /** The street's dirt at a counter's foot, the ledge's shadow at its head, and the wear in between. */
  const wear = (w: number, h: number, mark: string) => {
    for (let i = 0; i < 90; i++) rect(rng.range(0, w), rng.range(h * 0.1, h), rng.range(2, 26), rng.range(0.6, 1.6), mark);
    fade(w, 0, h * 0.2, 'rgba(16,10,8,0.5)', 'rgba(16,10,8,0)');
    fade(w, h * 0.55, h * 0.45, 'rgba(22,14,10,0)', 'rgba(22,14,10,0.55)');
  };
  const blossom = (x: number, y: number, r: number, petal: string, heart: string, n: number) => {
    oval(x + 1, y + 2, r * 0.96, r * 0.96, 'rgba(20,16,20,0.35)');
    for (const [k, light] of [[1, 'rgba(0,0,0,0.16)'], [0.72, 'rgba(255,255,255,0.18)']] as const) {
      for (let i = 0; i < n; i++) {
        const a = ((i + (k < 1 ? 0.5 : 0)) / n) * Math.PI * 2;
        for (const fill of [petal, light]) oval(x + Math.cos(a) * r * 0.56 * k, y + Math.sin(a) * r * 0.56 * k, r * 0.46 * k, (r * 1.9 * k) / n + 1, fill, a);
      }
    }
    oval(x, y, r * 0.32, r * 0.32, heart);
    oval(x - r * 0.08, y - r * 0.1, r * 0.14, r * 0.12, 'rgba(255,240,190,0.4)');
  };
  const leaf = (x: number, y: number, l: number, turn: number, fill: string) => {
    oval(x, y, l, l * 0.36, fill, turn);
    line('rgba(235,245,190,0.35)', 1.2, x - Math.cos(turn) * l * 0.8, y - Math.sin(turn) * l * 0.8, x + Math.cos(turn) * l * 0.8, y + Math.sin(turn) * l * 0.8);
  };
  const apple = (x: number, y: number, r: number, fill: string) => {
    for (const s of [-0.34, 0.34]) oval(x + r * s, y, r * 0.7, r * 0.86, fill);
    oval(x - r * 0.42, y - r * 0.3, r * 0.17, r * 0.28, 'rgba(255,255,255,0.5)', 0.4);
    line('#4a2c16', r * 0.12, x, y - r * 0.6, x + r * 0.14, y - r * 1.14);
    leaf(x + r * 0.5, y - r * 1.02, r * 0.4, -0.4, '#6f9a36');
  };

  on(CELL.white, (w, h) => rect(0, 0, w, h, '#fff'));

  // Marigold Row: a sunburst under the vault's curve.
  on(CELL.flowerSign, (w, h) => {
    rect(0, 0, w, h, '#17373a');
    for (let i = 0; i < 17; i++) {
      const [a, b] = [(i / 17) * Math.PI, ((i + 0.5) / 17) * Math.PI];
      poly('#20504d', w / 2, h, w / 2 - Math.cos(a) * 700, h - Math.sin(a) * 700, w / 2 - Math.cos(b) * 700, h - Math.sin(b) * 700);
    }
    for (const [k, color, width] of [[0.965, '#e2b45a', 7], [0.92, '#c9503c', 3]] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.ellipse(w / 2, h, (w / 2) * k, h * k, 0, Math.PI, Math.PI * 2);
      c.stroke();
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) leaf(512 + s * (330 + i * 17), 206 - ((i * 37) % 62), 25, s * (0.5 + i * 0.35), i % 2 ? '#5f9a4e' : '#86b05a');
      blossom(512 + s * 374, 176, 34, '#f2a71e', '#7a3512', 12);
      blossom(512 + s * 432, 200, 25, '#e2543f', '#ffd98a', 9);
      blossom(512 + s * 318, 208, 21, '#f6ead0', '#e2a02c', 10);
    }
    text('MARIGOLD ROW', 515, 122, 94, 560, 'rgba(0,0,0,0.45)');
    text('MARIGOLD ROW', 512, 118, 94, 560, '#fff0cf');
    text('CUT FLOWERS  ·  POSIES', 512, 194, 33, 500, '#f0bd55');
  });
  on(CELL.flowerFront, (w, h) => {
    for (let x = 0; x < w; x += 32) {
      rect(x, 0, 32, h, `hsl(172,${rng.int(36, 44)}%,${rng.int(19, 24)}%)`);
      rect(x, 0, 2.5, h, '#0d2524');
      rect(x + 3, 0, 1.5, h, 'rgba(190,230,210,0.22)');
    }
    // A painted garland, looped from end to end.
    const vine: number[] = [];
    for (let x = 0; x <= w; x += 16) vine.push(x, 58 + Math.sin((x / w) * Math.PI * 12) * 19);
    line('#86b05a', 4, ...vine);
    for (let i = 0; i < 48; i++) {
      const x = 12 + i * 21.5;
      leaf(x, 58 + Math.sin((x / w) * Math.PI * 12) * 19 + (i % 2 ? 11 : -11), 11, i % 2 ? 0.8 : -0.8, i % 3 ? '#6da35f' : '#a9c46c');
    }
    for (let i = 0; i < 13; i++) blossom(40 + i * 78.7, 58 + Math.sin(((40 + i * 78.7) / w) * Math.PI * 12) * 19, i % 2 ? 17 : 22, ['#f2a71e', '#e2543f', '#f6ead0', '#e88ba0'][i % 4], i % 4 === 1 ? '#ffd98a' : '#8a3f16', 9);
    wear(w, h, 'rgba(220,235,215,0.12)');
  });

  // Kingfisher & Daughters: the bird in its roundel, sea-blue on cream.
  on(CELL.fishSign, (w, h) => {
    rect(0, 0, w, h, '#f2e8d0');
    for (let y = 6; y < h; y += 23) rect(0, y, w, 1.5, 'rgba(120,96,60,0.2)');
    c.strokeStyle = '#17565c';
    c.lineWidth = 8;
    c.strokeRect(9, 9, w - 18, h - 18);
    oval(106, 92, 72, 72, '#17565c');
    oval(106, 92, 64, 64, '#f0bd55');
    oval(100, 104, 24, 37, '#d9692c', 0.35);
    poly('#16798c', 88, 66, 132, 78, 126, 122, 92, 160, 104, 116);
    poly('#0f5468', 104, 84, 132, 78, 126, 122, 106, 142);
    oval(104, 64, 23, 21, '#16798c');
    oval(97, 72, 12, 8, '#f6ead0');
    poly('#22282a', 88, 56, 40, 66, 88, 71);
    oval(97, 60, 4, 4, '#101416');
    for (let i = 0; i < 6; i++) oval(112 + (i % 3) * 7, 88 + Math.floor(i / 3) * 14, 2, 2, '#7fd0d8');
    text('KINGFISHER & DAUGHTERS', 594, 76, 84, 764, '#14474f');
    text('DAY-BOAT SALMON  ·  CRAB  ·  OYSTERS', 594, 142, 33, 700, '#c04a2c');
  });
  on(CELL.ledge, (w, h) => {
    rect(0, 0, w, h, '#123e45');
    for (const y of [3, h - 6]) rect(0, y, w, 3, '#e2b45a');
    text('SUR GLACE   ·   LANDED THIS MORNING   ·   ON ICE   ·   PÊCHE DU JOUR', w / 2, h / 2 + 1, 26, w - 60, '#fbeecb');
  });
  on(CELL.fishFront, (w, h) => {
    rect(0, 0, w, h, '#0f4850');
    // Glazed scales, each row over the one below it.
    for (let row = 7; row >= 0; row--) for (let i = -1; i < 33; i++) {
      const [x, y] = [i * 32 + (row % 2) * 16 + 16, row * 24];
      oval(x, y, 17.5, 27, '#0b343a');
      oval(x, y - 1.5, 16, 25, `hsl(${rng.int(178, 190)},${rng.int(44, 60)}%,${rng.int(25, 40)}%)`);
      oval(x - 5, y + 9, 3.5, 7, 'rgba(215,250,245,0.28)', 0.5);
    }
    rect(292, 38, 440, 100, '#0b343a');
    rect(297, 43, 430, 90, '#f2e8d0');
    text('FROM BOAT TO BLOCK', 512, 75, 40, 396, '#14474f');
    text('EVERY MORNING SINCE 1964', 512, 112, 22, 380, '#c04a2c');
    wear(w, h, 'rgba(210,240,240,0.12)');
  });

  // The orchard's: lettered like a crate label.
  on(CELL.fruitSign, (w, h) => {
    rect(0, 0, w, h, '#7d211c');
    fade(w, 0, h, 'rgba(255,120,70,0.22)', 'rgba(30,0,0,0.3)');
    c.strokeStyle = '#f0c560';
    c.lineWidth = 6;
    c.strokeRect(10, 10, w - 20, h - 20);
    for (const s of [-1, 1]) {
      const x = 512 + s * 424;
      for (const k of [-1, 1]) leaf(x + k * 38, 106, 27, k * 0.7, '#6f9a36');
      apple(x - 15, 96, 29, '#e2543f');
      apple(x + 23, 110, 23, '#f0b62e');
    }
    text('Verger des Collines', 515, 70, 80, 700, 'rgba(0,0,0,0.4)', SERIF, 'italic');
    text('Verger des Collines', 512, 67, 80, 700, '#fff0cf', SERIF, 'italic');
    text('FRUITS & LÉGUMES DE LA VALLÉE', 512, 130, 31, 620, '#f0c560');
  });
  on(CELL.fruitFront, (w, h) => {
    for (let row = 0; row < 4; row++) {
      rect(0, row * 40, w, 40, `hsl(${rng.int(32, 38)},${rng.int(46, 56)}%,${rng.int(50, 60)}%)`);
      for (let i = 0; i < 46; i++) rect(rng.range(0, w), row * 40 + rng.range(4, 38), rng.range(30, 210), 1, `rgba(92,48,16,${rng.range(0.1, 0.3)})`);
      rect(0, row * 40, w, 4, '#4a2a14');
      rect(0, row * 40 + 4, w, 1.5, 'rgba(255,235,190,0.45)');
      for (let x = 14; x < w; x += 249) for (const y of [14, 30]) oval(x, row * 40 + y, 2.4, 2.4, '#4a3524');
    }
    for (let i = 0; i < 5; i++) {
      const x = 102.4 + i * 204.8;
      poly('#8e2f27', x - 92, 82, x, 20, x + 92, 82, x, 144);
      poly('#f2e3bf', x - 80, 82, x, 28, x + 80, 82, x, 136);
      if (i % 2) text(i === 1 ? 'VERGER' : 'VALLÉE', x, 84, 33, 104, '#8e2f27');
      else apple(x, 88, 28, ['#d9422e', '#e8902e', '#7f9f36'][i / 2]);
    }
    wear(w, h, 'rgba(70,36,14,0.2)');
  });

  // La Petite Gaufre: harlequin lozenges, and a waffle heart either side of the name.
  const heart = (x: number, y: number, r: number) => {
    const shape = (k: number, fill: string) => {
      for (const s of [-1, 1]) oval(x + s * r * 0.44 * k, y - r * 0.25 * k, r * 0.52 * k, r * 0.52 * k, fill);
      poly(fill, x - r * 0.9 * k, y + r * 0.02 * k, x + r * 0.9 * k, y + r * 0.02 * k, x, y + r * k);
    };
    shape(1, '#7a3f16');
    shape(0.88, '#e0a04a');
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 1; j++) if (Math.abs(i) * 0.28 + j * 0.25 < 0.62) rect(x + i * r * 0.27 - r * 0.09, y + j * r * 0.27 - r * 0.02, r * 0.18, r * 0.18, '#a8621f');
  };
  on(CELL.waffleSign, (w, h) => {
    rect(0, 0, w, h, '#f6e3b8');
    fade(w, 0, h, 'rgba(255,255,255,0.3)', 'rgba(200,120,40,0.25)');
    for (let x = 0; x < w; x += 32) for (const y of [0, h - 14]) rect(x, y, 16, 14, '#17565c');
    for (const s of [-1, 1]) heart(512 + s * 432, 82, 50);
    text('LA PETITE GAUFRE', 512, 70, 78, 700, '#6a2f16');
    text('HOT WAFFLES  ·  MAPLE BUNS  ·  CHOCOLAT', 512, 128, 29, 660, '#c04a2c');
  });
  on(CELL.waffleFront, (w, h) => {
    rect(0, 0, w, h, '#1c5a59');
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 2; j++) {
      const [x, y] = [i * 64, j * 104];
      poly(['#f2dfb4', '#e8cf9a'][(i + j) % 2], x - 30, y, x, y - 49, x + 30, y, x, y + 49);
      if (i < 16 && j < 2) oval(x + 32, y + 52, 5, 5, '#e2b45a');
    }
    oval(512, 104, 196, 78, '#e2b45a');
    oval(512, 104, 188, 71, '#8e2f27');
    text('Bien chaud !', 512, 88, 54, 300, '#fff0cf', SERIF, 'italic');
    text('MADE TO ORDER', 512, 136, 24, 220, '#f0c560');
    wear(w, h, 'rgba(60,30,14,0.18)');
  });

  CHALK.forEach(([title, small], k) => on(chalk(k), (w, h) => {
    rect(0, 0, w, h, '#8a6038');
    rect(7, 7, w - 14, h - 14, '#1d2624');
    for (let i = 0; i < 14; i++) rect(rng.range(10, w - 90), rng.range(12, h - 14), rng.range(20, 80), rng.range(3, 9), 'rgba(235,240,230,0.03)');
    text(title, w / 2, 36, 31, w - 32, '#f6f1e0', SERIF, 'italic');
    text(small, w / 2, 68, 19, w - 32, ['#f0a0a8', '#8fd0d0', '#b8d47a', '#f0bd55'][k], SERIF, 'italic');
  }));
  CARDS.forEach(([name, price], k) => on(card(k), (w, h) => {
    rect(0, 0, w, h, '#fbf3df');
    rect(0, 0, w, 27, ['#8e2f27', '#17565c', '#7d211c', '#6a2f16'][k < 4 ? 0 : k < 8 ? 1 : k < 15 ? 2 : 3]);
    text(name, w / 2, 15, 20, w - 10, '#fff0cf');
    text(price, w / 2, 55, 40, w - 12, '#22201e');
  }));

  // The bunches: stems and leaves, then the heads that make each what it is.
  const HEADS = [['#f2b21c', '#4a2712', 13], ['#e2543f', '', 0], ['#8a6cc0', '', 0], ['#f8f4ea', '#f0b62e', 11], ['#b8232f', '#7a121e', 6], ['#f0a0b4', '#fbe0dc', 8], ['#c9d8b8', '', 0], ['#e8702a', '#8a2a12', 14]] as const;
  HEADS.forEach(([petal, middle, n], k) => on(bunch(k), () => {
    const green = k === 6 ? '#7f9c86' : k === 2 ? '#6f8a5c' : '#3f6b35';
    const count = k === 2 ? 17 : 10;
    const heads = Array.from({ length: count }, (_, i) => {
      const a = (((i * 7) % count) / (count - 1) - 0.5) * 2.2;
      const d = i % 3 === 0 ? 56 : 82 + rng.range(-6, 4);
      return [60 + Math.sin(a) * d * 0.52, 113 - Math.cos(a) * d] as const;
    });
    for (const [x, y] of heads) line(green, 3, 60 + (x - 60) * 0.12, 120, 60 + (x - 60) * 0.6, 88, x, y);
    for (let i = 0; i < 15; i++) leaf(60 + rng.range(-32, 32), rng.range(56, 106), rng.range(9, 15), rng.range(-1.4, 1.4), rng.pick([green, '#2f5530', '#5f8a42']));
    for (const [x, y] of heads) {
      if (n) blossom(x, y, k === 0 ? 18 : k === 3 ? 13 : 16, petal, middle, n);
      else if (k === 1) {
        poly('#b83a2c', x - 10, y - 9, x - 4, y - 3, x, y - 13, x + 4, y - 3, x + 10, y - 9, x + 8, y + 9, x - 8, y + 9);
        oval(x, y + 3, 8, 11, petal);
        oval(x - 3, y + 1, 2.4, 7, 'rgba(255,220,190,0.45)');
      } else if (k === 2) for (let j = 0; j < 8; j++) oval(x + (j % 2 ? 2.6 : -2.6), y - 9 + j * 3.8, 3.2, 2.7, j % 3 ? petal : '#b49ae0');
      else for (let j = 0; j < 6; j++) oval(x + (j % 2 ? 6 : -6), y - 6 + j * 7, 7, 5, j % 3 ? petal : '#9fb8a4', j % 2 ? -0.5 : 0.5);
    }
  }));
  on(bunch(8), () => {
    for (let i = 0; i < 7; i++) {
      const a = (((i * 3) % 7) / 6 - 0.5) * 2;
      for (let j = 0; j < 15; j++) {
        const [d, s] = [24 + j * 5.2, j % 2 ? 1 : -1];
        const r = 11 - Math.abs(j - 7) * 0.7;
        oval(60 + Math.sin(a) * d * 0.5 + s * r * 0.8, 116 - Math.cos(a) * d, r, r * 0.75, ['#2f5f38', '#4f8a42', '#3b7040'][(i + j) % 3]);
      }
      line('#b9cf8a', 3, 60, 120, 60 + Math.sin(a) * 46, 116 - Math.cos(a) * 92);
    }
  });
  on(bunch(9), () => {
    for (let i = 0; i < 90; i++) {
      const [a, d] = [rng.range(-1, 1), rng.range(50, 106)];
      line(rng.pick(['#4f8a35', '#6da345', '#35682a']), 2.6, 60 + a * 12, 120, 60 + a * d * 0.3, 118 - d * 0.6, 60 + a * d * 0.52, 118 - d);
    }
  });
  on(bunch(10), () => {
    for (let i = 0; i < 30; i++) line('#5f8a42', 2.4, 60, 120, 60 + rng.range(-36, 36), rng.range(30, 80));
    for (let i = 0; i < 130; i++) oval(60 + rng.range(-46, 46), rng.range(16, 84), rng.range(4, 8), rng.range(3, 6), rng.pick(['#3b7a35', '#5f9a42', '#2c5f2c', '#7fb058']), rng.range(0, 3));
  });
  on(bunch(11), () => {
    line('#c9a86a', 4, 60, 0, 60, 96);
    for (let i = 0; i < 30; i++) {
      const [s, y] = [i % 2 ? 1 : -1, 8 + i * 2.7];
      line(['#c02a1c', '#e2442a', '#8f1a14'][i % 3], 8, 60 + s * 3, y, 60 + s * rng.range(16, 25), y + 13, 60 + s * rng.range(13, 26), y + 27);
      oval(60 + s * 5, y, 4, 3, '#5f7a35');
    }
  });

  // The catch, seen from above.
  on(CELL.salmon, () => {
    poly('#50707e', 250, 48, 314, 8, 298, 48, 314, 88);
    oval(136, 48, 130, 35, '#50707e');
    oval(136, 55, 125, 25, '#aebcbd');
    oval(136, 61, 116, 17, '#e4e6de');
    oval(146, 50, 102, 4, 'rgba(232,140,120,0.6)');
    poly('#41606d', 122, 15, 152, 2, 170, 17);
    poly('#8fa3a8', 88, 66, 118, 80, 100, 58);
    for (let i = 0; i < 46; i++) oval(rng.range(56, 236), rng.range(20, 42), rng.range(1, 2.4), rng.range(1, 2), '#22343c');
    for (let i = 0; i < 30; i++) oval(rng.range(60, 230), rng.range(34, 62), 7, 1.1, 'rgba(255,255,255,0.35)');
    line('#33505c', 3, 56, 26, 64, 42, 60, 60, 50, 72);
    oval(28, 43, 5, 5, '#f4f1e2');
    oval(28, 43, 3, 3, '#101416');
    line('#33505c', 2, 8, 52, 30, 57);
  });
  on(CELL.fillet, () => {
    poly('#c9d0cc', 6, 40, 24, 10, 132, 6, 154, 30, 148, 62, 26, 66);
    poly('#ee7440', 10, 40, 27, 14, 130, 10, 149, 31, 143, 57, 28, 61);
    for (let i = 0; i < 8; i++) line('rgba(255,220,196,0.8)', 2.4, 26 + i * 15, 13, 39 + i * 15, 36, 26 + i * 15, 59);
    line('rgba(255,255,255,0.4)', 4, 32, 20, 126, 16);
  });
  on(CELL.oysters, () => {
    for (let i = 0; i < 3; i++) {
      const [x, turn] = [28 + i * 52, 0.5 - i * 0.45];
      oval(x, 37, 25, 32, '#5f6660', turn);
      oval(x, 37, 20, 27, '#e9e6da', turn);
      oval(x, 40, 13, 18, '#a7aaa0', turn);
      oval(x + 2, 43, 7, 10, '#d8d3bf', turn);
      oval(x - 5, 28, 3, 6, '#fff', turn);
    }
  });
  on(CELL.crab, () => {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) line(k % 2 ? '#b8461f' : '#cf5a28', 8, 80 + s * 34, 66 + k * 9, 80 + s * (62 - k * 3), 62 + k * 16, 80 + s * (71 - k * 8), 88 + k * 16);
      line('#cf5a28', 13, 80 + s * 34, 50, 80 + s * 59, 38, 80 + s * 48, 21);
      oval(80 + s * 41, 17, 12, 17, '#dd6a33', s * 0.6);
      poly('#2a1a14', 80 + s * 34, 2, 80 + s * 41, 16, 80 + s * 45, 1);
    }
    oval(80, 68, 47, 31, '#a83c1a');
    oval(80, 65, 45, 28, '#d9602c');
    oval(80, 58, 34, 15, '#ec8a4c');
    for (let i = 0; i < 16; i++) oval(80 + rng.range(-34, 34), 66 + rng.range(-15, 18), 2, 1.6, '#f6c08a');
    for (const s of [-1, 1]) oval(80 + s * 11, 38, 3.4, 5, '#16110f');
  });

  on(CELL.waffle, (w, h) => {
    rect(0, 0, w, h, '#e2a552');
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      rect(4 + i * 18.4, 4 + j * 18.4, 14, 14, '#9a5a20');
      rect(6 + i * 18.4, 8 + j * 18.4, 12, 10, '#c98438');
    }
    for (let i = 0; i < 5; i++) oval(rng.range(20, 76), rng.range(20, 76), rng.range(8, 17), rng.range(5, 10), 'rgba(110,44,8,0.5)', rng.range(0, 3));
  });
  on(CELL.ice, (w, h) => {
    rect(0, 0, w, h, '#cfe4ea');
    for (let i = 0; i < 150; i++) {
      const [x, y, r] = [rng.range(0, w), rng.range(0, h), rng.range(4, 10)];
      poly(rng.pick(['#f6fcfd', '#dceef2', '#b3d2dc', '#e8f5f8', '#a3c6d3']), x - r, y - r * 0.3, x + r * 0.2, y - r, x + r, y + r * 0.2, x - r * 0.1, y + r * 0.8);
    }
  });
  // Near white, for the vertex colours to stain.
  on(CELL.wood, (w, h) => {
    rect(0, 0, w, h, '#ece8e2');
    for (let i = 0; i < 80; i++) rect(rng.range(-30, w), rng.range(0, h), rng.range(20, 96), rng.range(0.7, 2), `rgba(${rng.chance(0.75) ? '60,40,28' : '255,255,255'},${rng.range(0.08, 0.3)})`);
  });
  on(CELL.wicker, (w, h) => {
    rect(0, 0, w, h, '#5a3a1c');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 12; j++) {
      const lit = (i + j) % 2;
      rect(i * 12 + 0.5, j * 8 + 0.8, 11, 6.4, lit ? '#d0a260' : '#a3743c');
      rect(i * 12 + 1, j * 8 + 1.5, 10, 1.6, lit ? '#ecc88a' : '#b98a50');
    }
  });
  on(CELL.crust, (w, h) => {
    rect(0, 0, w, h, '#c47c34');
    for (let i = 0; i < 40; i++) oval(rng.range(0, w), rng.range(0, h), rng.range(5, 16), rng.range(4, 9), rng.pick(['rgba(232,170,90,0.35)', 'rgba(120,58,18,0.25)']), rng.range(0, 3));
    for (let i = 0; i < 5; i++) line('#f0cd92', 5, 14 + i * 17, 20, 26 + i * 17, 76);
  });
  on(CELL.dial, () => {
    oval(48, 48, 46, 46, '#22282a');
    oval(48, 48, 40, 40, '#fbf6e6');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      line('#22282a', i % 3 ? 2 : 4, 48 + Math.cos(a) * 31, 48 + Math.sin(a) * 31, 48 + Math.cos(a) * 37, 48 + Math.sin(a) * 37);
    }
    line('#c0322e', 4, 40, 58, 66, 26);
    oval(48, 48, 5, 5, '#22282a');
  });
  return toTexture(sheet, true, false);
}

// ---------------------------------------------------------------------------
// Round and moulded things, with smooth normals

/** A ring of a turned shape, from its foot up: its radius, its height, and how much of its colour the light there leaves. */
type Ring = readonly [r: number, y: number, shade?: number];

/** What GeoBuilder has no smooth shapes for, in its attributes (colour and seed), so that the two merge. */
export class Rounds {
  constructor(private readonly sheet = SHEET, private readonly plain = PLAIN) {}

  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly seeds: number[] = [];
  private readonly idx: number[] = [];
  /** The light of its own that what is added gives after dark. */
  glow = 0;

  private add(p: V, n: V, u: number, v: number, c: RGB, shade: number): void {
    this.pos.push(...p);
    this.nrm.push(...n);
    this.uv.push(u, v);
    this.col.push(c[0] * shade, c[1] * shade, c[2] * shade);
    this.seeds.push(this.glow);
  }

  /**
   * Rings about an upright axis at `at`, `n` sided; `long` stretches it along x before `yaw` turns it, and it climbs `slope` m
   * to a metre of z. A `cell` is laid on it from above, or `wrap`ped round it, out and back so that it meets itself.
   */
  turned([x, y, z]: V, rings: readonly Ring[], n: number, color: RGB, o: { long?: number; yaw?: number; slope?: number; cell?: Cell; wrap?: boolean } = {}): void {
    const { long = 1, yaw = 0, slope = 0, cell, wrap = false } = o;
    const base = this.pos.length / 3;
    const [l, r, b, t] = cell ? edges(cell, this.sheet) : [this.plain[0], this.plain[0], this.plain[1], this.plain[1]];
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const widest = Math.max(...rings.map((q) => q[0]));
    rings.forEach(([rad, up, shade = 1], k) => {
      const [p, q] = [rings[Math.max(0, k - 1)], rings[Math.min(rings.length - 1, k + 1)]];
      const tip = rad < 1e-4;
      const [out, rise] = tip ? [0, p[0] >= q[0] ? 1 : -1] : [q[1] - p[1], p[0] - q[0]];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const [nx, nz] = [(c * out) / long, s * out];
        const len = Math.hypot(nx, rise, nz) || 1;
        const [u, v] = wrap ? [Math.abs((2 * i) / n - 1), k / (rings.length - 1)] : [0.5 + (0.5 * c * rad) / widest, 0.5 - (0.5 * s * rad) / widest];
        const dz = s * rad * cos - c * rad * long * sin;
        this.add([x + c * rad * long * cos + s * rad * sin, y + up + slope * dz, z + dz], [(nx * cos + nz * sin) / len, rise / len, (nz * cos - nx * sin) / len], l + (r - l) * u, b + (t - b) * v, color, shade);
      }
      if (k === 0) return;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [lo, hi] = [base + (k - 1) * n, base + k * n];
        if (rings[k - 1][0] > 1e-4) this.idx.push(lo + j, lo + i, hi + i);
        if (!tip) this.idx.push(lo + j, hi + i, hi + j);
      }
    });
  }

  /**
   * A cell laid over a height of its own: `len` along x and `wid` along z, turned by `yaw` about (cx, cz), in nu by nv quads.
   * `y` takes the place in the stall and in the cell (-1 to 1 each way).
   */
  patch(cx: number, cz: number, yaw: number, len: number, wid: number, nu: number, nv: number, y: (x: number, z: number, u: number, v: number) => number, cell: Cell, color: RGB = WHITE): void {
    const base = this.pos.length / 3;
    const [l, r, b, t] = edges(cell, this.sheet);
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (u: number, v: number): V => {
      const [a, d] = [(u * len) / 2, (v * wid) / 2];
      const [x, z] = [cx + a * cos + d * sin, cz - a * sin + d * cos];
      return [x, y(x, z, u, v), z];
    };
    const e = 0.03;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [u, v] = [(2 * i) / nu - 1, (2 * j) / nv - 1];
      const [p0, p1, q0, q1] = [at(u - e, v), at(u + e, v), at(u, v - e), at(u, v + e)];
      const [ux, uy, uz, vx, vy, vz] = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2], q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
      const n = [vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux];
      const k = Math.hypot(n[0], n[1], n[2]) || 1;
      this.add(at(u, v), [n[0] / k, n[1] / k, n[2] / k], l + ((r - l) * (u + 1)) / 2, t + ((b - t) * (v + 1)) / 2, color, 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const d = base + j * (nu + 1) + i;
      const a = d + nu + 1;
      this.idx.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }

  /** An upright cut-out seen from both sides, dark at its foot; lit from above as the bunch it stands for would be. */
  cutout([x, y, z]: V, yaw: number, w: number, h: number, cell: Cell, flip = false): void {
    const [l, r, b, t] = edges(cell, this.sheet);
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    for (const side of [1, -1]) {
      const base = this.pos.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        const s = u * side;
        this.add([x + (s * w * cos) / 2, y + v * h, z - (s * w * sin) / 2], [side * sin * 0.6, 0.8, side * cos * 0.6], s < 0 ? l : r, (v > 0) === flip ? b : t, WHITE, v > 0 || flip ? 1 : 0.55);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nrm, 3], ['uv', this.uv, 2], ['color', this.col, 3], ['aSeed', this.seeds, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    g.setIndex(this.idx);
    return g;
  }
}

/** A fruit of radius r, up from where its neighbours hide it. */
const ball = (r: number): Ring[] => [[r * 0.95, -r * 0.3, 0.42], [r * 0.86, r * 0.42, 0.92], [0, r * 0.95, 1]];

// ---------------------------------------------------------------------------
// The kit

/** Turned so far out of the stripes' plane that a cloth's two faces never share one. */
const CLOTH = 0.018;

class Booth {
  /** What casts a shadow, what is too small to, and the round things (which cast none). */
  readonly frame = new GeoBuilder(true, true);
  readonly trim = new GeoBuilder(true, true);
  readonly goods = new Rounds();
  /** Each lamp's x, y, z and power, for the bake. */
  readonly lamps: Array<readonly [number, number, number, number]> = [];

  constructor(readonly rng: Rng) {}

  board(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: RGB, skip = 'y', g = this.frame): void {
    block(g, x0, y0, z0, x1, y1, z1, color, GRAIN, skip);
  }

  /** The four posts, their feet a length apart for the dirt to fade out over; `top` by the post's z. */
  posts(color: RGB, top: (z: number) => number): void {
    for (const x of [-1.8, 1.8]) for (const z of [0.07, 1.22]) {
      const h = 0.043;
      block(this.frame, x - h, 0, z - h, x + h, 0.5, z + h, color, UPRIGHT, 'yY');
      block(this.frame, x - h, 0.5, z - h, x + h, top(z), z + h, color, UPRIGHT, 'yY');
    }
  }

  /** A cell on a board facing the street, giving `glow` of itself after dark; `lean` tips its head back. */
  picture(cell: Cell, x0: number, x1: number, y0: number, y1: number, z: number, glow = 0, lean = 0): void {
    this.trim.seed = glow;
    this.trim.quad(x0, y0, z, x1, y0, z, x1, y1, z - lean, x0, y1, z - lean, uvOf(cell), WHITE);
    this.trim.seed = 0;
  }

  /** The back of a card or a slate, a hair behind its face. */
  private backing(x0: number, x1: number, y0: number, y1: number, z: number, lean: number, color: RGB): void {
    this.trim.quad(x1, y0, z - 0.004, x0, y0, z - 0.004, x0, y1, z - 0.004 - lean, x1, y1, z - 0.004 - lean, PLAIN, color);
  }

  price(k: number, x: number, y: number, z: number): void {
    this.picture(card(k), x - 0.105, x + 0.105, y, y + 0.14, z, 0.3, 0.035);
    this.backing(x - 0.105, x + 0.105, y, y + 0.14, z, 0.035, KRAFT);
  }

  slate(k: number, x: number, y: number, z: number): void {
    this.picture(chalk(k), x - 0.32, x + 0.32, y, y + 0.24, z, 0.3, 0.05);
    this.backing(x - 0.32, x + 0.32, y, y + 0.24, z, 0.05, WALNUT);
  }

  /** A piece of canopy, and its underside in its own shade. */
  cloth(a: V, b: V, c: V, d: V, toward: V, color: RGB): void {
    const under = (p: V): V => [p[0], p[1] - CLOTH, p[2]];
    face(this.frame, a, b, c, d, toward, color, PLAIN);
    face(this.frame, under(a), under(b), under(c), under(d), [-toward[0], -toward[1], -toward[2]], scaleRgb(color, 0.62), PLAIN);
  }

  /** Cloth that hangs, its face to `out`. */
  hang(a: V, b: V, c: V, d: V, out: V, color: RGB): void {
    const behind = (p: V): V => [p[0] - out[0] * CLOTH, p[1], p[2] - out[2] * CLOTH];
    face(this.frame, a, b, c, d, out, color, PLAIN);
    face(this.frame, behind(a), behind(b), behind(c), behind(d), [-out[0], 0, -out[2]], scaleRgb(color, 0.62), PLAIN);
  }

  /** The front's valance from height y down to CLEAR, a stripe to a tongue: cut to points, or rounded off. */
  valance(y: number, dye: RGB, pointed: boolean): void {
    const w = (2 * HALF) / STRIPES;
    const [mid, low, z] = [CLEAR + 0.1, CLEAR + 0.01, FRONT];
    for (let i = 0; i < STRIPES; i++) {
      const [a, b, color] = [-HALF + i * w, -HALF + (i + 1) * w, i % 2 ? LINEN : dye];
      this.hang([a, mid, z], [b, mid, z], [b, y, z], [a, y, z], [0, 0, 1], color);
      const cut = w * (pointed ? 0.46 : 0.2);
      this.hang([a + cut, low, z], [b - cut, low, z], [b, mid, z], [a, mid, z], [0, 0, 1], color);
    }
  }

  /** A triangle over a cell, or in one plain colour. */
  tri(g: GeoBuilder, a: V, b: V, c: V, toward: V, color: RGB, uv: readonly number[] = PLAIN): void {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const front = (uy * vz - uz * vy) * toward[0] + (uz * vx - ux * vz) * toward[1] + (ux * vy - uy * vx) * toward[2] >= 0;
    if (front) g.tri(...a, ...b, ...c, uv.slice(0, 6), color);
    else g.tri(...a, ...c, ...b, [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]], color);
  }

  /** An enamel shade on a cord from `top`, its light on the counter below. */
  lamp(x: number, z: number, top: number, enamel: RGB): void {
    const y = 2.13;
    block(this.trim, x - 0.006, y + 0.15, z - 0.006, x + 0.006, top, z + 0.006, IRON, PLAIN, 'yY');
    this.goods.turned([x, y, z], [[0.16, 0], [0.14, 0.035], [0.05, 0.125], [0.02, 0.17]], 9, enamel);
    this.goods.glow = 0.9;
    this.goods.turned([x, y + 0.004, z], [[0, 0], [0.155, 0]], 9, LAMP);
    this.goods.glow = 1.7;
    this.goods.turned([x, y - 0.03, z], [[0, -0.045], [0.042, -0.012], [0.034, 0.03]], 6, LAMP);
    this.goods.glow = 0;
    this.lamps.push([x, y - 0.05, z, 1.35]);
  }

  /** Small bare bulbs. */
  bulbs(at: readonly V[]): void {
    this.goods.glow = 1.7;
    for (const p of at) this.goods.turned(p, [[0, -0.034], [0.027, -0.006], [0.01, 0.03]], 5, LAMP);
    this.goods.glow = 0;
  }

  /** A flat figure cut from board, its outline clockwise from the front, about (x, y) at z. */
  figure(outline: ReadonlyArray<readonly [number, number]>, x: number, y: number, z: number, size: number, color: RGB, rim: RGB): void {
    const at = (i: number, d: number): V => [x + outline[i][0] * size, y + outline[i][1] * size, z + d];
    this.frame.seed = 0.35;
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline.map(([u, v]) => new THREE.Vector2(u, v)), [])) {
      for (const d of [-1, 1]) this.tri(this.frame, at(a, d * 0.025), at(b, d * 0.025), at(c, d * 0.025), [0, 0, d], color);
    }
    this.frame.seed = 0;
    outline.forEach((p, i) => {
      const j = (i + 1) % outline.length;
      face(this.frame, at(i, -0.025), at(j, -0.025), at(j, 0.025), at(i, 0.025), [p[1] - outline[j][1], outline[j][0] - p[0], 0], rim, PLAIN);
    });
  }

  /** A stall's two batches, lit and set down at `x`. */
  finish(x: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
    const small = [this.trim.build(), this.goods.build()];
    const fine = mergeGeometries(small, false)!;
    for (const g of small) g.dispose();
    return [this.frame.build(), fine].map((g) => bakeStall(g, this.lamps).translate(x, CURB_H, BACK)) as [THREE.BufferGeometry, THREE.BufferGeometry];
  }
}

/** Darkens what is near the ground and faces down, and turns the seeds into aGlow: a vertex's own light, or the lamps' on it. */
export function bakeStall(geo: THREE.BufferGeometry, lamps: ReadonlyArray<readonly [x: number, y: number, z: number, power: number]>): THREE.BufferGeometry {
  const [p, n, c, own] = ['position', 'normal', 'color', 'aSeed'].map((name) => geo.getAttribute(name));
  const glow = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let light = 0.05;
    for (const [x, y, z, power] of lamps) {
      const [dx, dy, dz] = [x - p.getX(i), y - p.getY(i), z - p.getZ(i)];
      const d2 = dx * dx + dy * dy + dz * dz;
      // Light comes round the edges too, off the cloth and the counters.
      const facing = (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / Math.sqrt(d2 + 1e-6);
      light += (power * Math.max(0, facing + 0.35)) / 1.35 / (d2 + 0.35);
    }
    glow[i] = Math.max(own.getX(i), Math.min(1.35, light));
    const k = (0.56 + 0.44 * THREE.MathUtils.smoothstep(p.getY(i), 0, 0.5)) * (n.getY(i) < -0.5 ? 0.8 : 1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  geo.deleteAttribute('aSeed');
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  return geo;
}

// ---------------------------------------------------------------------------
// The merchants

/** Marigold Row: two steps of buckets under a barrel vault, its painted end to the street. */
function flowers(b: Booth): void {
  const { frame, trim, goods, rng } = b;
  const arch = (i: number, k = 1): readonly [number, number] => {
    const a = Math.PI * (1 - i / STRIPES);
    return [HALF * k * Math.cos(a), 2.46 + 0.96 * k * Math.sin(a)];
  };
  const [l, r, v0, v1] = edges(CELL.flowerSign);
  const end = (i: number) => {
    const [x, y] = arch(i, 0.9);
    return { x, y, u: l + ((r - l) * (x / (HALF * 0.9) + 1)) / 2, v: v0 + ((v1 - v0) * (y - 2.46)) / (0.96 * 0.9) };
  };
  for (let i = 0; i < STRIPES; i++) {
    const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [arch(i), arch(i + 1), arch(i + 1, 0.9), arch(i, 0.9)];
    const color = i % 2 ? LINEN : RED;
    b.cloth([ax, ay, FRONT], [bx, by, FRONT], [bx, by, REAR], [ax, ay, REAR], [ax + bx, ay + by - 4.92, 0], color);
    b.hang([ax, ay, FRONT], [bx, by, FRONT], [cx, cy, FRONT], [dx, dy, FRONT], [0, 0, 1], color);
    const [p, q] = [end(i), end(i + 1)];
    trim.seed = 0.85;
    b.tri(trim, [0, 2.46, 1.5], [q.x, q.y, 1.5], [p.x, p.y, 1.5], [0, 0, 1], WHITE, [(l + r) / 2, v0, q.u, q.v, p.u, p.v]);
    trim.seed = 0;
    b.tri(frame, [0, 2.46, 1.47], [q.x, q.y, 1.47], [p.x, p.y, 1.47], [0, 0, -1], PINE);
  }
  b.board(-1.84, 2.4, 1.44, 1.84, 2.47, 1.52, BRASS, '');
  for (const s of [-1, 1]) b.board(s * 1.84 - 0.04, 2.4, -0.25, s * 1.84 + 0.04, 2.47, 1.44, PINE, '');
  b.board(-1.8, 2.33, 1.19, 1.8, 2.38, 1.25, PINE, '');
  b.posts(PINE, () => 2.41);

  b.board(-1.86, 0, 0.72, 1.86, 0.5, 1.26, PINE, 'yY');
  b.board(-1.86, 0, 0.06, 1.86, 0.8, 0.72, PINE, 'yYZ');
  b.board(-1.86, 0.53, 0.7, 1.86, 0.8, 0.725, lin('#2f665a'), 'yYxXz');
  b.board(-1.9, 0.5, 0.7, 1.9, 0.53, 1.3, OAK);
  b.board(-1.9, 0.8, 0.04, 1.9, 0.83, 0.74, OAK);
  b.picture(CELL.flowerFront, -1.85, 1.85, 0.03, 0.49, 1.268, 0.3);

  /** The heads that stand out of each bunch, by its cell; none on the lavender and the eucalyptus. */
  const heads: Array<RGB | null> = [lin('#f2b21c'), lin('#e2543f'), null, lin('#f4efe2'), lin('#b8232f'), lin('#f0a0b4'), null, lin('#e8702a')];
  const pails = [ZINC, CREAM, lin('#2f7a78'), ZINC, lin('#c9563f')];
  const bucket = (x: number, y: number, z: number, s: number, kind: number, pail: RGB) => {
    goods.turned([x, y, z], [[0.11 * s, 0, 0.55], [0.155 * s, 0.22 * s], [0.172 * s, 0.25 * s, 1.1]], 9, pail);
    goods.turned([x, y + 0.19 * s, z], [[0.15 * s, 0, 0.3], [0.17 * s, 0.1 * s, 0.6], [0, 0.22 * s, 0.8]], 7, LEAF);
    const turn = rng.range(-0.3, 0.3);
    for (let k = 0; k < 3; k++) goods.cutout([x, y + 0.17 * s, z], turn + (k * Math.PI) / 3, 0.5 * s, 0.47 * s, bunch(kind));
    const head = heads[kind];
    if (head) for (let k = 0; k < 6; k++) {
      const [a, d] = [k * 2.4 + turn, 0.155 * s * Math.sqrt(k / 5)];
      const f = rng.range(0.88, 1.08);
      goods.turned([x + Math.cos(a) * d, y + (0.56 - 5 * d * d) * s, z + Math.sin(a) * d], [[0.032 * s, -0.02 * s, 0.5], [0.062 * s, 0.012 * s, 1], [0, 0.028 * s, 0.55]], 6, scaleRgb(head, f));
    }
  };
  [0, 1, 5, 7, 2, 3].forEach((kind, i) => bucket(-1.55 + i * 0.62, 0.53, 0.98, 1.05, kind, pails[i % 5]));
  // Room in the middle to wrap a bunch, and to be seen behind it.
  [[-1.66, 6], [-1.22, 4], [-0.78, 3], [0.78, 1], [1.22, 0], [1.66, 5]].forEach(([x, kind], i) => bucket(x, 0.83, 0.38, 0.86, kind, pails[(i * 2 + 1) % 5]));
  for (const [x, z, paper] of [[-0.4, 0.2, KRAFT], [-0.29, 0.25, lin('#e9a0a0')]] as const) goods.turned([x, 0.83, z], [[0.045, 0], [0.045, 0.32], [0, 0.32, 0.7]], 7, paper);
  goods.turned([0.36, 0.83, 0.3], [[0.05, 0, 0.6], [0.06, 0.08], [0.04, 0.13]], 7, lin('#8fc2c8'));
  for (const yaw of [0.3, 1.87]) goods.cutout([0.36, 0.92, 0.3], yaw, 0.26, 0.25, bunch(4));
  b.slate(0, 0, 0.83, 0.68);
  // Bunches hung up to dry.
  for (const [x, kind] of [[-1.55, 2], [-1.24, 6], [1.24, 2], [1.55, 4]]) for (const yaw of [0.4, 1.97]) goods.cutout([x, 1.97, 1.22], yaw, 0.32, 0.37, bunch(kind), true);
  for (const [k, x] of [[2, -1.55], [0, -0.93], [1, 0.31], [3, 0.93]]) b.price(k, x, 0.53, 1.27);
  for (const s of [-1, 1]) b.lamp(s * 0.86, 0.8, 3.24, RED);
  b.bulbs(Array.from({ length: STRIPES - 1 }, (_, i): V => {
    const [x, y] = arch(i + 1, 0.95);
    return [x, y, FRONT + 0.03];
  }));
}

/** A salmon, its head to the west. */
const SALMON: ReadonlyArray<readonly [number, number]> = [
  [-1, 0], [-0.74, 0.17], [-0.36, 0.27], [-0.1, 0.29], [0.02, 0.42], [0.16, 0.26], [0.46, 0.12], [0.66, 0.07], [1, 0.32], [0.86, 0], [1, -0.32],
  [0.66, -0.07], [0.42, -0.14], [0.12, -0.24], [0.02, -0.36], [-0.12, -0.27], [-0.5, -0.24], [-0.82, -0.13],
];

/** Kingfisher & Daughters: a bed of ice under a lean-to, the name along its front and a copper salmon over that. */
function fish(b: Booth): void {
  const { frame, trim, goods, rng } = b;
  const roof = (z: number) => 3.08 - (0.34 * (z - REAR)) / (FRONT - REAR);
  const w = (2 * HALF) / STRIPES;
  for (let i = 0; i < STRIPES; i++) {
    const [a, c] = [-HALF + i * w, -HALF + (i + 1) * w];
    b.cloth([a, roof(FRONT), FRONT], [c, roof(FRONT), FRONT], [c, roof(REAR), REAR], [a, roof(REAR), REAR], [0, 1, 0], i % 2 ? LINEN : TEAL);
  }
  b.valance(roof(FRONT), TEAL, true);
  const [navy, slate, white] = [lin('#17454c'), lin('#2a6068'), lin('#e6e4d8')];
  for (const s of [-1, 1]) {
    b.hang([s * HALF, 2.52, FRONT], [s * HALF, 2.72, REAR], [s * HALF, roof(REAR), REAR], [s * HALF, roof(FRONT), FRONT], [s, 0, 0], TEAL);
    strut(frame, [s * 1.8, roof(-0.22) - 0.06, -0.22], [s * 1.8, roof(1.66) - 0.06, 1.66], 0.06, white, GRAIN);
    b.board(s * 1.1 - 0.03, roof(1.3) - 0.03, 1.3, s * 1.1 + 0.03, 3.02, 1.35, IRON, 'yY');
  }
  b.posts(white, (z) => roof(z) - 0.05);
  b.board(-1.48, 3, 1.29, 1.48, 3.56, 1.35, navy, '');
  b.picture(CELL.fishSign, -1.44, 1.44, 3.02, 3.54, 1.357, 0.85);
  b.figure(SALMON, 0, 3.8, 1.32, 0.62, lin('#d9764a'), BRASS);
  for (const x of [-0.22, 0.22]) b.board(x - 0.015, 3.54, 1.305, x + 0.015, 3.7, 1.335, IRON, 'yY');

  b.board(-1.86, 0, 0.08, 1.86, 0.74, 1.24, slate, 'yY');
  b.picture(CELL.fishFront, -1.85, 1.85, 0.07, 0.71, 1.249, 0.3);
  b.board(-1.9, 0.74, 1.22, 1.9, 0.92, 1.28, ZINC, '');
  b.picture(CELL.ledge, -1.73, 1.73, 0.745, 0.915, 1.288, 0.65);
  b.board(-1.9, 0.74, 0.04, 1.9, 1.2, 0.1, ZINC);
  for (const s of [-1, 1]) {
    b.board(s * 1.87 - 0.03, 0.74, 0.66, s * 1.87 + 0.03, 1, 1.22, ZINC);
    b.board(s * 1.87 - 0.03, 0.74, 0.1, s * 1.87 + 0.03, 1.13, 0.66, ZINC);
  }
  const bed = (x: number, z: number) => 0.9 + (0.23 * (1.22 - z)) / 1.12 + 0.012 * Math.sin(17 * x + 4 * z) + 0.01 * Math.sin(21 * z - 7 * x);
  for (let i = 0; i < 8; i++) goods.patch(-1.61 + i * 0.46, 0.66, 0, 0.46, 1.12, 3, 7, bed, CELL.ice);
  const lump = lin('#e4f2f6');
  for (let i = 0; i < 26; i++) {
    const [x, z] = [rng.range(-1.75, 1.75), i % 3 ? rng.range(1, 1.18) : rng.range(0.16, 1.1)];
    goods.turned([x, bed(x, z), z], [[0.034, -0.01, 0.8], [0.024, 0.025], [0, 0.03]], 5, lump, { yaw: rng.range(0, 6), long: rng.range(0.8, 1.5) });
  }
  const round = (u: number, v: number) => Math.sqrt(Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v));
  for (let i = 0; i < 5; i++) {
    const f = rng.range(0.92, 1.06);
    goods.patch(-1.5 + i * 0.29, 0.68, 1.12 + rng.range(-0.06, 0.06), 0.94 * f, 0.29 * f, 9, 4, (x, z, u, v) => bed(x, z) + 0.016 + 0.075 * round(Math.min(1, (u + 0.12) / 0.92), v), CELL.salmon);
  }
  for (const [x, z, yaw] of [[0.13, 0.93, 0.15], [0.52, 0.97, -0.2], [0.28, 0.55, -0.1], [0.65, 0.58, 0.25]]) {
    goods.patch(x, z, yaw, 0.35, 0.31, 6, 5, (px, pz, u, v) => bed(px, pz) + 0.02 + 0.075 * round(u, v), CELL.crab);
  }
  for (let i = 0; i < 5; i++) goods.patch(1.06 + i * 0.15, 0.93, 1.32, 0.31, 0.14, 4, 2, (x, z, u, v) => bed(x, z) + 0.022 + 0.03 * round(u, v), CELL.fillet);
  for (const [x, z] of [[1.06, 0.36], [1.06, 0.53], [1.5, 0.55]]) goods.patch(x, z, rng.range(-0.15, 0.15), 0.36, 0.162, 6, 2, (px, pz, u, v) => bed(px, pz) + 0.02 + 0.02 * round(u, v), CELL.oysters);
  // Parsley and lemons between one catch and the next.
  const lemon = lin('#f2c524');
  for (const x of [-0.13, 0.88]) for (let k = 0; k < 4; k++) {
    const z = 0.28 + k * 0.25;
    goods.cutout([x, bed(x, z) - 0.01, z], rng.range(-0.5, 0.5), 0.17, 0.12, bunch(10));
    goods.turned([x + 0.01, bed(x, z) + 0.025, z + 0.1], ball(0.036), 6, lemon, { long: 1.3, yaw: rng.range(0, 3) });
  }
  // The scale: a dial, and a pan on three chains.
  const [sx, sz] = [1.42, 0.24];
  b.board(sx - 0.012, 1.98, sz - 0.012, sx + 0.012, roof(sz) - 0.02, sz + 0.012, IRON, 'yY', trim);
  goods.turned([sx, 1.72, sz], [[0.06, 0], [0.08, 0.05], [0.08, 0.22], [0.03, 0.28]], 7, lin('#c9563f'));
  b.picture(CELL.dial, sx - 0.115, sx + 0.115, 1.74, 1.97, sz + 0.09, 0.4);
  goods.turned([sx, 1.42, sz], [[0, 0, 0.6], [0.13, 0.01, 0.7], [0.18, 0.06, 1]], 9, ZINC);
  goods.turned([sx, 1.42, sz], [[0.175, 0.058, 1], [0, 0.05, 0.7]], 9, ZINC);
  for (const a of [0.5, 2.6, 4.7]) strut(trim, [sx + Math.cos(a) * 0.17, 1.48, sz + Math.sin(a) * 0.17], [sx, 1.73, sz], 0.007, IRON, PLAIN, false);
  b.slate(1, -1.4, 1.2, 0.09);
  for (const [k, x, z] of [[4, -0.95, 1.2], [5, 0.38, 1.2], [7, 1.36, 1.2]]) b.price(k, x, 0.92, z);
  b.price(6, 1.42, bed(1.42, 0.72) + 0.01, 0.72);
  for (const x of [-0.95, 0.6]) b.lamp(x, 0.88, roof(0.88) - 0.02, white);
  b.bulbs(Array.from({ length: 9 }, (_, i): V => [-1.44 + i * 0.36, 2.965, 1.38]));
}

/** Half an apple's outline from its stalk down its east side; the rest is its mirror image. */
const APPLE_SIDE: ReadonlyArray<readonly [number, number]> = [[0.22, 0.84], [0.52, 0.82], [0.8, 0.58], [0.88, 0.18], [0.76, -0.32], [0.46, -0.72], [0.18, -0.82]];
const APPLE: ReadonlyArray<readonly [number, number]> = [[0, 0.68], ...APPLE_SIDE, [0, -0.74], ...APPLE_SIDE.map(([u, v]) => [-u, v] as const).reverse()];
const SPRIG: ReadonlyArray<readonly [number, number]> = [[-0.05, 0.62], [0.02, 1.02], [0.26, 1.3], [0.7, 1.36], [0.52, 1.06], [0.2, 0.94], [0.08, 0.62]];

interface Crop {
  r: number;
  rings: Ring[];
  colors: readonly RGB[];
  /** How much longer than it is wide, and its sides. */
  long?: number;
  n?: number;
  layers?: 1 | 2;
}
const crop = (r: number, colors: readonly string[], more: Partial<Crop> = {}): Crop => ({ r, rings: ball(r), colors: colors.map(lin), ...more });

/** The Verger des Collines: two banks of tilted crates under a gable, a different crop in each, and an apple for a sign. */
function fruit(b: Booth): void {
  const { frame, trim, goods, rng } = b;
  const ridge = (REAR + FRONT) / 2;
  const [eaves, peak] = [2.64, 3.24];
  const roof = (z: number) => peak - ((peak - eaves) * Math.abs(z - ridge)) / (FRONT - ridge);
  const w = (2 * HALF) / STRIPES;
  for (let i = 0; i < STRIPES; i++) {
    const [a, c] = [-HALF + i * w, -HALF + (i + 1) * w];
    for (const [z, s] of [[FRONT, 1], [REAR, -1]]) b.cloth([a, eaves, z], [c, eaves, z], [c, peak, ridge], [a, peak, ridge], [0, 1, s], i % 2 ? LINEN : RED);
  }
  b.valance(eaves, RED, false);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) b.tri(frame, [s * 1.93, eaves, REAR + 0.03], [s * 1.93, eaves, FRONT - 0.03], [s * 1.93, peak - 0.03, ridge], [s * d, 0, 0], scaleRgb(LINEN, d > 0 ? 1 : 0.6));
    b.board(s * 1.8 - 0.035, eaves - 0.07, REAR + 0.05, s * 1.8 + 0.035, eaves, FRONT - 0.03, WALNUT, '');
  }
  b.posts(WALNUT, (z) => roof(z) - 0.04);
  b.board(-1.41, 2.6, 1.78, 1.41, 3.1, 1.83, WALNUT, '');
  b.picture(CELL.fruitSign, -1.37, 1.37, 2.625, 3.075, 1.838, 0.85);
  b.board(1.46, roof(ridge) - 0.05, ridge - 0.02, 1.5, 3.34, ridge + 0.02, IRON, 'yY');
  b.figure(APPLE, 1.48, 3.56, ridge, 0.32, lin('#d8402c'), lin('#7d1d18'));
  b.figure(SPRIG, 1.48, 3.56, ridge + 0.004, 0.32, lin('#6f9a36'), WALNUT);

  b.board(-1.86, 0, 0.72, 1.86, 0.57, 1.255, WALNUT, 'yY');
  b.board(-1.86, 0, 0.1, 1.86, 0.88, 0.72, WALNUT, 'yYZ');
  b.board(-1.86, 0.6, 0.7, 1.86, 0.9, 0.725, OAK, 'yYxXz');
  b.picture(CELL.fruitFront, -1.85, 1.85, 0.02, 0.567, 1.264, 0.3);

  const banks = [
    { z0: 0.74, z1: 1.235, y0: 0.81, y1: 0.6 },
    { z0: 0.14, z1: 0.7, y0: 1.1, y1: 0.88 },
  ] as const;
  const pear = (r: number): Ring[] => [[r * 0.85, -r * 0.3, 0.42], [r, r * 0.35, 0.9], [r * 0.45, r * 1.4, 1], [0, r * 1.65, 0.7]];
  const crops: ReadonlyArray<readonly Crop[]> = [
    [
      crop(0.075, ['#c9281e', '#a81c1c', '#d9552c', '#c43a20']),
      crop(0.071, ['#ee8a1c', '#f29a2c', '#e87a14']),
      crop(0.05, ['#f2cc2c', '#eec01c', '#f4d84a'], { long: 1.35, n: 6 }),
      crop(0.054, ['#4a2350', '#5e2a56', '#38204a', '#743a5e'], { long: 1.15, n: 6 }),
      crop(0.064, ['#d63a22', '#c42a1c', '#e2562a']),
    ],
    [
      crop(0.1, ['#3f7038', '#4f8442', '#356034'], { layers: 1 }),
      crop(0.023, ['#ea7a1e', '#e26a14', '#f08a2c'], { long: 8.6, n: 5 }),
      crop(0.064, ['#b8b83a', '#c9b842', '#a3a832'], { rings: pear(0.064), layers: 1 }),
      crop(0.058, ['#2f1638', '#3b1a44', '#27122e'], { long: 2.1 }),
      crop(0.073, ['#7fa832', '#8fb43c', '#a3bc4a', '#93a83a']),
    ],
  ];
  banks.forEach(({ z0, z1, y0, y1 }, row) => {
    const floor = (z: number) => y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    face(trim, [-1.86, y1 + 0.004, z1], [1.86, y1 + 0.004, z1], [1.86, y0 + 0.004, z0], [-1.86, y0 + 0.004, z0], [0, 1, 0], scaleRgb(WALNUT, 0.35), GRAIN);
    b.board(-1.86, y0 - 0.06, z0 - 0.025, 1.86, y0 + 0.11, z0, OAK, '');
    crops[row].forEach((f, i) => {
      const cx = (i - 2) * 0.744;
      const paint = [OAK, lin('#d8c49a'), lin('#a8783f')][(i + row) % 3];
      b.board(cx - 0.362, y1 - 0.03, z1, cx + 0.362, y1 + 0.085, z1 + 0.028, paint, 'z');
      for (const s of [-1, 1]) strut(trim, [cx + s * 0.35, y1 + 0.04, z1 - 0.005], [cx + s * 0.35, y0 + 0.04, z0 + 0.01], 0.026, scaleRgb(paint, 0.8), GRAIN, false);
      const long = f.long ?? 1;
      const [across, deep] = [f.r * 1.97, f.r * 1.97 * long];
      const [cols, rows] = [Math.floor(0.67 / across), Math.max(1, Math.floor((z1 - z0 - 0.02) / deep))];
      for (let layer = 0; layer < (f.layers ?? 2); layer++) {
        const [nx, nz] = [cols - layer, rows > 1 ? rows - layer : 1];
        for (let j = 0; j < nz; j++) for (let k = 0; k < nx; k++) {
          const x = cx + (k - (nx - 1) / 2) * across + rng.range(-0.05, 0.05) * f.r;
          const z = (z0 + z1) / 2 + (j - (nz - 1) / 2) * deep + rng.range(-0.05, 0.05) * f.r;
          const color = scaleRgb(rng.pick(f.colors), rng.range(0.86, 1.12));
          const yaw = long > 1 ? Math.PI / 2 + rng.range(-0.05, 0.05) : rng.range(0, 6);
          goods.turned([x, floor(z) + (0.4 + layer * 1.2) * f.r, z], f.rings, f.n ?? 7, color, { long, yaw, slope: (y1 - y0) / (z1 - z0) });
        }
      }
      if (row === 1 && i === 0) for (let k = 0; k < 6; k++) goods.cutout([cx - 0.22 + (k % 3) * 0.22, floor(k < 3 ? 0.3 : 0.54), k < 3 ? 0.3 : 0.54], rng.range(-0.4, 0.4), 0.3, 0.25, bunch(8));
      if (row === 1 && i === 1) for (let k = 0; k < 4; k++) goods.cutout([cx - 0.24 + k * 0.16, floor(0.2), 0.2], rng.range(-0.3, 0.3), 0.24, 0.24, bunch(9));
    });
  });
  // (In the crates' order; the kale and the aubergines go by their looks. The cards lean on the slats' upper edges.)
  [8, 9, 10, 11, 14].forEach((k, i) => b.price(k, (i - 2) * 0.744, 0.572, 1.298));
  for (const [k, i] of [[13, 1], [12, 2]]) b.price(k, (i - 2) * 0.744, 0.86, 0.764);
  for (const s of [-1, 1]) for (const yaw of [0.3, 1.87]) goods.cutout([s * 1.66, 1.66, 1.2], yaw, 0.27, 0.62, bunch(11));
  for (const s of [-1, 1]) b.board(s * 1.7 - 0.12, 2.27, 1.19, s * 1.7 + 0.12, 2.3, 1.21, IRON, '', trim);
  b.slate(2, -1.3, 1.21, 0.13);
  for (const s of [-1, 1]) b.lamp(s * 0.82, 0.94, roof(0.94) - 0.02, PINE);
  b.bulbs(Array.from({ length: 8 }, (_, i): V => [-1.33 + i * 0.38, 3.14, 1.805]));
}

/** La Petite Gaufre: an iron, a case of buns and a basket of bread, under a hipped roof with a lit lantern. */
function waffles(b: Booth): void {
  const { frame, trim, goods, rng } = b;
  const [eaves, crown] = [2.64, 3.2];
  const top = { x: 0.42, z0: 0.5, z1: 0.95 } as const;
  const mix = (a: number, c: number, t: number) => a + (c - a) * t;
  for (let i = 0; i < STRIPES; i++) {
    const [s, t, color] = [i / STRIPES, (i + 1) / STRIPES, i % 2 ? LINEN : TEAL];
    for (const [z, inner, d] of [[FRONT, top.z1, 1], [REAR, top.z0, -1]]) {
      b.cloth([mix(-HALF, HALF, s), eaves, z], [mix(-HALF, HALF, t), eaves, z], [mix(-top.x, top.x, t), crown, inner], [mix(-top.x, top.x, s), crown, inner], [0, 1, d], color);
    }
  }
  for (let i = 0; i < 7; i++) for (const d of [-1, 1]) {
    const [s, t] = [i / 7, (i + 1) / 7];
    b.cloth([d * HALF, eaves, mix(REAR, FRONT, s)], [d * HALF, eaves, mix(REAR, FRONT, t)], [d * top.x, crown, mix(top.z0, top.z1, t)], [d * top.x, crown, mix(top.z0, top.z1, s)], [d, 1, 0], i % 2 ? LINEN : TEAL);
  }
  b.valance(eaves, TEAL, false);
  const white = lin('#f0e4c8');
  b.posts(white, () => 2.66);
  for (const z of [0.07, 1.22]) b.board(-1.8, 2.54, z - 0.03, 1.8, 2.61, z + 0.03, white, '');

  // The lantern.
  frame.seed = 1.05;
  block(frame, -0.32, crown, 0.52, 0.32, 3.44, 0.93, lin('#ffd28a'), PLAIN, 'yY');
  frame.seed = 0;
  b.board(-0.44, crown - 0.02, 0.44, 0.44, crown + 0.03, 1.01, white, '');
  for (const x of [-0.34, -0.1, 0.1, 0.34]) for (const z of [0.51, 0.94]) b.board(x - 0.02, crown, z - 0.02, x + 0.02, 3.44, z + 0.02, white, 'yY');
  const [tip, lid]: [V, RGB] = [[0, 3.76, 0.725], lin('#2f7a78')];
  const rim: V[] = [[-0.5, 3.44, 0.34], [0.5, 3.44, 0.34], [0.5, 3.44, 1.11], [-0.5, 3.44, 1.11]];
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % 4];
    b.tri(frame, p, q, tip, [p[0] + q[0], 0.5, p[2] + q[2] - 1.45], lid);
  });
  face(frame, rim[0], rim[1], rim[2], rim[3], [0, -1, 0], scaleRgb(lid, 0.6), PLAIN);
  goods.turned(tip, [[0.02, -0.03], [0.05, 0.03], [0.04, 0.08], [0, 0.11]], 7, BRASS);
  b.board(-1.29, 2.42, 1.78, 1.29, 2.88, 1.83, WALNUT, '');
  b.picture(CELL.waffleSign, -1.25, 1.25, 2.445, 2.855, 1.838, 0.85);

  b.board(-1.84, 0, 0.1, 1.84, 0.84, 1.22, lin('#e2cd9c'), 'yY');
  b.picture(CELL.waffleFront, -1.83, 1.83, 0.07, 0.81, 1.229, 0.3);
  b.board(-1.86, 0, 0.08, 1.86, 0.07, 1.25, IRON);
  b.board(-1.9, 0.84, 0.04, 1.9, 0.9, 1.3, OAK, '');

  // The case, open to the street: buns below, chocolate ones above.
  const [c0, c1, y] = [-1.72, -0.78, 0.9];
  for (const x of [c0, c1]) for (const z of [0.36, 1.02]) b.board(x - 0.012, y, z - 0.012, x + 0.012, 1.32, z + 0.012, BRASS, 'yY', trim);
  for (const h of [1.12, 1.32]) b.board(c0 - 0.03, h, 0.33, c1 + 0.03, h + 0.02, h > 1.2 ? 0.8 : 1.05, white, '');
  const bun: Ring[] = [[0.07, 0, 0.5], [0.082, 0.03, 0.85], [0.055, 0.07, 1], [0, 0.082, 1]];
  for (let i = 0; i < 10; i++) goods.turned([c0 + 0.12 + (i % 5) * 0.175, 0.905, i < 5 ? 0.94 : 0.75], bun, 8, scaleRgb([1.1, 1.02, 0.95], rng.range(0.85, 1.1)), { cell: CELL.crust, yaw: rng.range(-0.6, 0.6) });
  for (let i = 0; i < 10; i++) {
    const p: V = [c0 + 0.12 + (i % 5) * 0.175, 1.14, i < 5 ? 0.94 : 0.75];
    goods.turned(p, [[0.045, 0, 0.6], [0.065, 0.05]], 7, lin(i % 2 ? '#c9563f' : '#e9d3a4'));
    goods.turned([p[0], 1.185, p[2]], [[0.07, 0, 0.7], [0.055, 0.04], [0, 0.065]], 7, lin(['#4a2412', '#f3dcc0', '#8a4a24'][i % 3]));
  }
  b.slate(3, -1.25, 1.34, 0.66);

  // Waffles on their board, and a stack with berries and cream.
  const cake = (r: number): Ring[] => [[r * 0.95, 0, 0.6], [r, 0.018], [r * 0.95, 0.034], [0, 0.034]];
  b.board(-0.62, y, 0.74, 0.24, 0.925, 1.14, WALNUT, 'y', trim);
  for (let i = 0; i < 6; i++) goods.turned([-0.5 + (i % 3) * 0.2, 0.926 + (i % 2) * 0.012, i < 3 ? 1.03 : 0.85], cake(0.098), 10, WHITE, { cell: CELL.waffle, yaw: rng.range(-0.5, 0.5) });
  goods.turned([0.1, 0.925, 0.93], [[0.08, 0, 0.7], [0.14, 0.02]], 10, lin('#f4efe2'));
  for (let i = 0; i < 4; i++) goods.turned([0.1 + rng.range(-0.01, 0.01), 0.94 + i * 0.036, 0.93], cake(0.105), 10, WHITE, { cell: CELL.waffle, yaw: i * 0.7 });
  goods.turned([0.1, 1.084, 0.93], [[0.06, 0, 0.8], [0.055, 0.025], [0.02, 0.055], [0, 0.075]], 7, lin('#fdf6e6'));
  for (let i = 0; i < 6; i++) goods.turned([0.1 + Math.cos(i * 1.05) * 0.066, 1.095, 0.93 + Math.sin(i * 1.05) * 0.066], ball(0.02), 5, lin(i % 2 ? '#c02238' : '#36306e'));

  // The iron, open, one just done on it.
  b.board(0.74, y, 0.24, 1.12, 0.98, 0.7, IRON, 'y', trim);
  b.board(0.74, 0.99, 0.2, 1.12, 1.33, 0.26, IRON, '', trim);
  b.picture(CELL.waffle, 0.78, 1.08, 1.01, 1.3, 0.266);
  goods.patch(0.93, 0.48, 0, 0.32, 0.36, 1, 1, () => 0.99, CELL.waffle);
  strut(trim, [0.93, 1.3, 0.25], [0.93, 1.42, 0.33], 0.03, WALNUT, PLAIN);
  // Cones of berries and cream in their rack; syrup behind.
  b.board(0.42, y, 0.88, 0.98, 1.0, 1.06, OAK, 'y', trim);
  for (let i = 0; i < 3; i++) {
    const x = 0.51 + i * 0.19;
    goods.turned([x, 0.98, 0.97], [[0.022, 0, 0.7], [0.062, 0.15]], 8, WHITE, { cell: CELL.waffle, wrap: true });
    goods.turned([x, 1.125, 0.97], [[0.06, 0, 0.8], [0.05, 0.04], [0, 0.085]], 7, lin(['#fdf6e6', '#f0a0b4', '#6d3a1e'][i]));
    goods.turned([x + 0.018, 1.2, 0.975], ball(0.022), 5, lin(['#c02238', '#36306e', '#f2c524'][i]));
  }
  ['#a8481a', '#7a1f2c', '#d98a24', '#5a2a14'].forEach((syrup, i) => goods.turned([0.34 + i * 0.105, y, 0.2], [[0.038, 0, 0.6], [0.042, 0.1], [0.016, 0.155], [0.017, 0.2], [0, 0.205]], 7, lin(syrup)));

  // The bread, on end in its basket.
  const [bx, bz] = [1.5, 0.72];
  goods.turned([bx, y, bz], [[0.14, 0, 0.6], [0.18, 0.13, 0.95], [0.195, 0.26, 1.1]], 12, WHITE, { cell: CELL.wicker, wrap: true });
  goods.turned([bx, y, bz], [[0.192, 0.255, 0.7], [0, 0.2, 0.25]], 10, WALNUT);
  for (let i = 0; i < 8; i++) {
    const [a, r] = [i * 2.4, 0.13 * Math.sqrt(i / 7)];
    const h = rng.range(0.42, 0.56);
    goods.turned([bx + Math.cos(a) * r, y + 0.1, bz + Math.sin(a) * r], [[0.03, 0, 0.5], [0.036, h * 0.6], [0.03, h * 0.92], [0, h]], 6, [1.1, 1.05, 1], { cell: CELL.crust, wrap: true });
  }
  for (const [k, x] of [[16, -1.25], [15, -0.24], [17, 1.5]]) b.price(k, x, y, 1.27);
  for (const s of [-1, 1]) b.lamp(s * 0.78, 0.85, 3.04, lin('#c9563f'));
  b.bulbs([-1.84, -1.6, -1.36, 1.36, 1.6, 1.84].map((x): V => [x, 2.62, 1.79]).concat([-0.5, -0.17, 0.17, 0.5].map((x): V => [x, 3.41, 1.12])));
}

// ---------------------------------------------------------------------------
// The pavement

/** A level sheet at every stall over the grid of `xs` and `zs`, coloured by `rgba` at each point. */
function onPavement(xs: readonly number[], zs: readonly number[], y: number, rgba: (x: number, z: number) => readonly [number, number, number, number]): THREE.BufferGeometry {
  const [pos, col, idx]: [number[], number[], number[]] = [[], [], []];
  for (const at of PRODUCE_STANDS) {
    const base = pos.length / 3;
    for (const z of zs) for (const x of xs) {
      pos.push(at + x, CURB_H + y, BACK + z);
      col.push(...rgba(x, z));
    }
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      const d = base + j * xs.length + i;
      const a = d + xs.length;
      idx.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Four to a colour: the fourth is the sheet's alpha.
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

const steps = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** The market stalls and the shops in Lantern Lane share this program. */
export function stallMaterial(view: CountryView, name: string, map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ name, map, vertexColors: true, alphaTest: 0.5, roughness: 0.74, emissive: new THREE.Color(1, 0.84, 0.6), emissiveIntensity: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb * vGlow;');
  };
  mat.customProgramCacheKey = () => 'gta7-cedar-stalls';
  // Timber, enamel and canvas out in the weather, with the splashed foot of everything that stands on a pavement.
  if (!view.software && streetKitReady()) withGrime(mat, 'grime', 0.35);
  view.city.materials.facadeWalls.push(mat);
  view.city.kitTextures.push(map);
  return mat;
}

/** Builds the four stalls at PRODUCE_STANDS, behind which z 104 to 105 is left clear for whoever keeps them. */
export function buildCedarStalls(view: CountryView): void {
  const { nightU, overhangs } = view.city;
  const [casting, small]: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  const trades = [flowers, fish, fruit, waffles];
  PRODUCE_STANDS.forEach((x, i) => {
    const b = new Booth(new Rng(9130 + i));
    // The strings of bulbs light the counters' fronts, which the lamps over them cannot reach.
    for (const s of [-1, 0, 1]) b.lamps.push([s * 1.2, 2.45, FRONT + 0.05, 0.6]);
    trades[i % trades.length](b);
    const [frame, fine] = b.finish(x);
    casting.push(frame);
    small.push(fine);
    overhangs.add(x - HALF, BACK + REAR, x + HALF, BACK + FRONT + 0.1, CURB_H + CLEAR);
  });

  const mat = stallMaterial(view, 'cedar-stalls', paintSheet());
  for (const [parts, name, shadow] of [[casting, 'cedar-stalls', true], [small, 'cedar-stalls-goods', false]] as const) {
    view.add(mergeGeometries(parts, false)!, mat, { name, shadow, split: false });
    for (const g of parts) g.dispose();
  }

  const decal = { vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } as const;
  const shade = onPavement([-2.26, -2.06, -1.9, 1.9, 2.06, 2.26], [-0.3, -0.12, 0.04, 1.27, 1.45, 1.7], 0.007, (x, z) => {
    const d = Math.hypot(Math.max(0, Math.abs(x) - 1.9), Math.max(0, 0.04 - z, z - 1.27));
    return [0.012, 0.01, 0.012, 0.6 * Math.max(0, 1 - d / 0.34) ** 1.6];
  });
  view.add(shade, new THREE.MeshBasicMaterial({ name: 'cedar-stalls-shade', ...decal }), { name: 'cedar-stalls-shade', receive: false, split: false });

  const light = new THREE.MeshBasicMaterial({ name: 'cedar-stalls-light', ...decal, opacity: 0, blending: THREE.AdditiveBlending });
  light.onBeforeRender = () => {
    light.opacity = nightU.night.value;
  };
  const pool = onPavement(steps(-2.6, 2.6, 10), steps(-0.6, 3.4, 8), 0.011, (x, z) => {
    const k = (1 - (x / 2.6) ** 2) ** 2 * (1 - ((z - 1.4) / 2) ** 2) ** 2;
    return [0.34 * k, 0.2 * k, 0.085 * k, 1];
  });
  view.add(pool, light, { name: 'cedar-stalls-light', receive: false, split: false });
}
