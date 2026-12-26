// East Elm: weathered shop shutters, hand-painted signs and the things set out along the wall.
// One atlas across the block, including the interiors, blade signs and the CRT on the bench.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { ELM_POT, ELM_RADIO, type ElmFront } from '../../world/eastElm';
import { toWorld } from '../../world/frame';
import { ORBIT_DOOR } from '../../world/orbit';
import { buildOrbit } from './orbit';
import { drawCafeBleu } from './elmBleu';
import { drawElmKitchen } from './elmKitchen';
import { drawNorthStar } from './elmRadio';
import { coverBench, drawElmSupper, SUPPER_STRIP } from './elmSupper';
import { drawElmHardware, elmScreen, elmShutter, ElmWindows, type ElmShutter } from './elmWindows';
import type { CityHalo, CityPool } from '../lightSprites';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, noise, toTexture } from '../textures/misc';
import type { CityView } from './index';
import { tube } from './parks';

const W = 768;
const H = 448;
// A 64-pixel strip under the facade tiles holds the small signs, independent of the walls behind them.
const CARDS = { books: 0, kitchen: 252, vinyl: 504 };
const MARQUEE = 756;
const MARQUEE_END = 1432;
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const rgb = (hex: number): RGB => new THREE.Color(hex).toArray() as [number, number, number];
const steel = 0x555857;
const iron = 0x252728;
const colours = [0x327680, 0xb14f27, 0x244575, 0x546643, 0xa27536, 0x734940, 0x285466];

function artwork(fronts: ElmFront[]) {
  const rows = Math.ceil(fronts.length / 2);
  const [sheet, c] = canvas(W * 2 + 128, rows * H + 64 + SUPPER_STRIP);
  const rand = new Rng(7169);
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const text = (t: string, x: number, y: number, size: number, width: number, color: string) => {
    c.fillStyle = color;
    c.font = 'bold ' + size + 'px sans-serif';
    c.textAlign = 'center';
    c.fillText(t, x, y, width);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const album = (x: number, y: number, i: number) => {
    const paper = ['#edb24b', '#2e4857', '#bf5d4d', '#f2d4a6'][i % 4]!;
    const ink = ['#122837', '#f8d484', '#f7e0b3', '#bb5443'][i % 4]!;
    c.save();
    c.translate(x, y);
    rect(0, 0, 78, 78, paper);
    if (i % 3 === 0) {
      disc(39, 34, 27, ink);
      for (let k = 0; k < 6; k++) rect(7, 37 + k * 4, 62, 2, paper);
    } else if (i % 3 === 1) {
      for (let k = 0; k < 6; k++) {
        rect(8 + k * 10, 21 + Math.sin(k) * 10, 7, 23, ink);
        rect(8 + k * 10, 46 + Math.sin(k) * 10, 7, 2, ink);
      }
    } else {
      disc(38, 34, 25, ink);
      disc(25, 31, 20, paper);
      disc(21, 30, 10, ink);
    }
    text(['LOW TIDE', 'SWITCH', 'B-SIDE', 'EAST ELM', 'INLET', 'MIDNIGHT'][i % 6]!, 39, 72, 11, 68, ink);
    c.restore();
  };
  for (const [i, f] of fronts.entries()) {
    const ink = '#' + f.ink.toString(16).padStart(6, '0');
    const kitchen = f.stands[0]![0] === 'kitchen';
    c.save();
    c.translate((i % 2) * W, Math.floor(i / 2) * H);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    rect(0, 0, W, H, '#504c43');
    for (let y = 100; y < H; y += 9) {
      const shade = rand.int(84, 116);
      rect(0, y, W, 8, 'rgb(' + [shade, shade + 5, shade + 3] + ')');
      rect(0, y, W, 1.6, '#333534');
      rect(0, y + 2, W, 1, '#b2a999');
    }
    if (f.blade === 'HOTEL' || f.blade === 'CLUB') {
      // A heron over the inlet on the hotel. A ringed planet on the club.
      const club = f.blade === 'CLUB';
      rect(0, 104, W, H, club ? '#231f42' : '#32606a');
      for (let star = 0; star < 190; star++) rect(rand.int(0, W), rand.int(105, 315), rand.range(1, 5), 3, '#ffe7b6');
      c.fillStyle = club ? '#ce6460' : '#f4ad5f';
      c.beginPath();
      c.arc(club ? 342 : 431, club ? 284 : 245, club ? 100 : 118, 0, Math.PI * 2);
      c.fill();
      if (club) {
        c.strokeStyle = '#f6cf92';
        c.lineWidth = 18;
        c.beginPath();
        c.ellipse(342, 284, 188, 34, -0.33, 0, Math.PI);
        c.stroke();
      } else {
        c.fillStyle = '#19303e';
        c.fill(new Path2D('M0 259 L151 155 242 260 294 222 394 301 550 240 592 266 740 151 768 185 V380 H0 Z'));
        for (let j = 0; j < 112; j++)
          rect(rand.int(0, W), rand.int(318, H), rand.range(10, 130), rand.range(2, 8), rand.pick(['#e7a261', '#539190', '#19303e']));
        c.fillStyle = '#f5e5c3';
        c.fill(
          new Path2D(
            'M160 304 L351 255 Q280 226 222 129 Q319 141 417 217 L542 142 462 242 Q506 239 510 212 Q525 188 555 202 L635 218 543 215 Q520 277 432 274 L366 270 Z',
          ),
        );
        c.fillStyle = '#19303e';
        c.fill(new Path2D('M245 144 L365 208 290 182 Z M278 179 L387 229 321 211 Z M531 205 h7 v4 h-7 Z'));
      }
    } else if (f.stands[0]![0] === 'books') {
      rect(0, 104, W, H, '#2b201b');
      for (let row = 0; row < 4; row++) {
        const y = 184 + 82 * row;
        for (let x = 22; x < 725; x += 17) {
          const h = rand.int(34, 70);
          rect(x, y - h, 15, h, rand.pick(['#533e34', '#37484e', '#985444', '#ad9c70', '#836351']));
          rect(x + 1, y - h + 6, 13, 3, '#efcb94');
          rect(x + 1, y - 9, 13, 2, '#947759');
        }
        rect(0, y, W, 9, '#846147');
      }
      for (const x of [20, 245, 502, 732]) rect(x, 104, 16, H, '#4e3627');
      // Reused as the illuminated hanging sign, with a border that reads from the opposite kerb.
      rect(202, 179, 364, 98, '#3f2320');
      rect(207, 184, 354, 88, '#f0db96');
      rect(212, 189, 344, 78, '#722d20');
      text(f.tag, 384, 230, 39, 308, '#fff0c0');
      text('FREE   •   OPEN A BOOK', 384, 257, 22, 293, '#ffce74');
    } else if (f.stands[0]![0] === 'vinyl') {
      rect(0, 104, W, H, '#2d2822');
      for (let row = 0; row < 3; row++) {
        const y = 147 + row * 100;
        rect(18, y + 78, 732, 9, '#895233');
        for (let j = 0; j < 8; j++) album(26 + j * 91, y, row * 8 + j);
      }
      rect(17, 174, W - 34, 134, '#193944');
      for (const offset of [0, 1]) {
        const x = 265 + 238 * offset;
        disc(x, 242, 59, '#121419');
        for (let i = 0; i < 4; i++) {
          disc(x, 242, 53 - i * 6, '#31323a');
          disc(x, 242, 51 - i * 6, '#10131b');
        }
        disc(x, 242, 23, offset ? '#d66a4f' : '#f1a454');
        disc(x, 242, 4, '#120f10');
      }
      text(f.tag, 384, 243, 39, 120, '#fed789');
      text('BUY • SELL • TRADE', 384, 266, 17, 120, '#ffc379');
    } else if (f.blade === 'ROOMS') {
      for (let x = 0; x < W; x += 128) {
        rect(x, 104, 124, H, rand.pick(['#997545', '#826146', '#a98a60']));
        for (let j = 0; j < 70; j++) rect(x + rand.range(2, 120), rand.range(104, H), 2, rand.range(10, 115), '#48280e37');
        for (const y of [121, 391]) for (const dx of [8, 116]) rect(x + dx, y, 5, 5, '#3d3122');
      }
      rect(271, 145, 225, 115, '#f0deae');
      text('NO ENTRY', 384, 195, 41, 204, '#982516');
      text('CITY OF SAINT-AZUR', 384, 234, 19, 209, '#2f281f');
    } else {
      // A painted throw-up follows the folds of the shutter.
      c.save();
      c.translate(W * 0.49, 360);
      c.transform(1, -0.09, -0.18, 1, 0, 0);
      c.lineJoin = 'round';
      c.textAlign = 'center';
      c.font = '900 176px sans-serif';
      for (const [n, colour] of [
        [33, '#bd9562'],
        [25, '#17171e'],
        [9, ink],
      ] as const) {
        c.lineWidth = n;
        c.strokeStyle = colour;
        c.strokeText(f.tag, 0, 0, 483);
      }
      c.fillStyle = ['#c8cbb8', '#e4a970', '#80bbbd'][i % 3]!;
      c.fillText(f.tag, 0, 0, 483);
      c.restore();
    }
    if (f.stands[0]![0] !== 'books' && f.stands[0]![0] !== 'vinyl' && f.blade !== 'ROOMS') {
      for (let y = 104; y < H; y += 9) rect(0, y, W, 2, '#1e211f68');
    }
    for (let j = rand.int(0, 6); j < 10; j++) {
      c.save();
      c.translate(j % 2 ? rand.int(25, 112) : rand.int(642, 722), rand.int(162, 365));
      c.rotate(rand.range(-0.22, 0.22));
      rect(-30, -37, 60, 79, ['#e2d6b8', '#b9b4a0', '#cf704c'][j % 3]!);
      text(['LIVE', 'MISSING', 'RENT', 'EAST'][j % 4]!, 0, -18, 16, 54, '#302b27');
      rect(-22, -12, 44, 26, ink);
      // A portrait, a city silhouette, or a small gig poster.
      if (j % 4 === 1) {
        disc(0, -3, 6, '#f3d8ae');
        rect(-10, 5, 20, 8, '#e3d1ad');
      } else if (j % 4 === 0) {
        disc(0, 1, 11, '#201d26');
        disc(0, 1, 4, '#ffad47');
      } else {
        for (let k = 0; k < 6; k++) rect(k * 6 - 17, 12, 4, -9 - (k % 3) * 5, '#dec69a');
      }
      text('555  ' + rand.int(1000, 9999), 0, 29, 11, 53, '#272526');
      c.restore();
    }
    if (f.blade === 'CLUB') {
      // The club's lit transom above the opening.
      rect(547, 187, 162, 261, '#0f1017');
      rect(554, 191, 147, 33, '#622232');
      text('NO COVER', 628, 217, 24, 136, '#ffd99d');
    }
    const paint = kitchen ? drawElmKitchen : f.stands[0]![0] === 'repair' ? drawNorthStar : f.name === 'CAFÉ BLEU' ? drawCafeBleu : null;
    if (paint) {
      c.save();
      c.translate(0, 104);
      paint(c);
      c.restore();
    }
    rect(0, 0, W, 103, ink);
    for (const y of [7, 95]) rect(10, y, W - 20, 3, '#dbbf81');
    text(f.name, W / 2, 77, 73, W - 54, '#f6dca6');
    // Brass end caps double as an unbroken warm swatch for the enamel pendant lamps.
    for (const x of [17, W - 17]) disc(x, 51, 9, '#ffda8c');
    for (let j = 0; j < 450; j++) rect(rand.int(0, W), rand.int(0, H), rand.range(0.4, 4), rand.range(3, 106), '#36201220');
    for (let j = 0; j < 65; j++) rect(0, H - j, W, 1, 'rgba(18,15,10,' + (65 - j) * 0.009 + ')');
    c.restore();
    const stand = f.stands[0]![0];
    if (stand === 'books' || stand === 'vinyl' || stand === 'kitchen') {
      const title = stand === 'books' ? 'TAKE A BOOK   /   LEAVE A BOOK' : stand === 'kitchen' ? 'EVERYONE WELCOME' : 'SECOND-HAND RECORDS';
      const x = CARDS[stand], y = rows * H;
      rect(x, y, 246, 63, '#e1bd7a');
      rect(x + 4, y + 4, 238, 55, ink);
      text(title, x + 123, y + 40, 24, 222, '#f7e3b8');
    }
    if (f.blade) {
      c.save();
      c.translate(W * 2, Math.floor(i / 2) * H);
      rect(0, 0, 128, H, ink);
      c.lineWidth = 4;
      c.strokeStyle = '#ffbf69';
      c.strokeRect(7, 6, 114, H - 12);
      const chars = [...f.blade, f.blade === 'CLUB' ? '↓' : '★'];
      chars.forEach((ch, j) => text(ch, 64, 59 + (j * 382) / chars.length, 62, 102, '#fff2c3'));
      c.restore();
    }
  }
  c.save();
  c.translate(MARQUEE, rows * H);
  rect(0, 0, 668, 60, '#8a232c');
  for (let i = 0; i < 40; i++) for (const y of [5, 55]) disc(11 + i * 16.5, y, 3.4, '#ffd176');
  rect(8, 12, 652, 36, '#c2ab84');
  text('OPEN MIC   •   TONIGHT   8 PM', 334, 41, 32, 627, '#240f16');
  c.restore();
  c.save();
  c.translate(MARQUEE_END, rows * H);
  rect(0, 0, 152, 62, '#8a232c');
  text('ORBIT', 76, 45, 41, 132, '#ffd176');
  c.restore();
  drawElmHardware(c);
  drawElmSupper(c, rows * H + 64);
  noise(c, sheet.width, sheet.height, rand, 40, 1);
  return toTexture(sheet, true, false);
}

function pendantOffset(width: number): number {
  return (width / 2 - 0.28) * 0.66;
}

/** A single strand carries across both shops, hooked up to the seams of the striped awning. */
function strand(edge: number, place: (x: number, y: number, z: number, lamp: boolean) => void) {
  for (let k = 0; k <= 24; k++) {
    const u = k / 12 - 1;
    place(u * edge, 2.637 - 0.212 * (1 - u * u), 1.675, k % 2 === 1);
  }
}

/** Join the same high-quality light batches as the other shops. */
export function addEastElmLighting(city: CityView, halos: CityHalo[], pools: CityPool[]): void {
  for (const { frame, stands, width, blade, name } of city.world.eastElm.values()) {
    const stand = stands[0]![0];
    const club = blade === 'CLUB';
    const cafe = name === 'CAFÉ BLEU';
    const repair = stand === 'repair';
    if (!club && !cafe && !repair && stand !== 'books' && stand !== 'kitchen' && stand !== 'vinyl') continue;
    const normal = { nx: frame.sin, nz: frame.cos };
    const front = toWorld(frame, 0, 0.16);
    pools.push({
      cls: 'lamp', ...front, ...normal, y: CURB_H + 0.032, w: width - 0.55, reach: club ? 4 : 3.5, seed: 0,
      color: club ? [0.32, 0.064, 0.097] : cafe ? [0.049, 0.182, 0.31] : [0.26, 0.152, 0.063],
    });
    if (cafe) {
      const neon = toWorld(frame, -width * 0.342, 0.21);
      halos.push({ cls: 'lamp', ...neon, y: CURB_H + 2.46, size: 1.32, seed: 0, color: [0.04, 0.39, 0.62] });
      continue;
    }
    if (repair || stand === 'kitchen') strand(width / 2 - 0.28, (x, y, z, lamp) => {
      if (!lamp) return;
      halos.push({ cls: 'lamp', ...toWorld(frame, x, z + 0.015), y: CURB_H + y - 0.092, size: 0.31, seed: 0, color: [0.56, 0.27, 0.075] });
    });
    for (const side of [-1, 1]) {
      const lamp = toWorld(frame, side * (club ? 2.7 : pendantOffset(width)), club ? 1.52 : 1.05);
      halos.push({
        cls: 'lamp', ...lamp, y: CURB_H + (club ? 2.67 : 2.35), size: club ? 1.02 : 0.58, seed: 0,
        color: club ? [0.85, 0.24, 0.13] : [0.93, 0.66, 0.29],
      });
    }
  }
}

export function buildEastElm(city: CityView): void {
  const fronts = [...city.world.eastElm.values()];
  if (!fronts.length) return;
  const atlas = artwork(fronts);
  const mural = atlas.image.height - SUPPER_STRIP;
  const strip = mural - 64;
  const g = new GeoBuilder(true);
  const walls = new GeoBuilder();
  const light = new GeoBuilder();
  const windows = new GeoBuilder();
  const shutters: ElmShutter[] = [];
  let tv = -1;
  let cover: ReturnType<typeof coverBench> | undefined;
  const rng = new Rng(1824);
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number) =>
    g.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, {
      uv: { kind: 'unit' },
      bottom: true,
      color: rgb(hex),
    });
  const uv = (x: number, y: number, w: number, h: number) => {
    const l = (x + 2) / atlas.image.width,
      r = (x + w - 2) / atlas.image.width;
    const b = 1 - (y + h - 2) / atlas.image.height,
      t = 1 - (y + 2) / atlas.image.height;
    return [l, b, r, b, r, t, l, t];
  };

  // A bowed fly, a turned-back flap and two hoops over a dark groundsheet.
  let fabric = 0;
  function tent(x: number) {
    const col = rgb(colours[fabric++ % colours.length]!);
    const line = rgb(0xb9b196);
    const crown = rng.range(0.88, 1.12);
    const lean = rng.range(-0.2, 0.2);
    box(x, 0, 0.81, 2.22, 0.12, 1.39, iron);
    const point = (j: number, k: number): [number, number, number] => {
      const a = (j / 12) * Math.PI;
      const e = Math.sin(a);
      const end = Math.abs(k - 3) / 3;
      return [
        x - 1.08 * Math.cos(a) * (1 - end * 0.16 * e) + lean * e,
        0.105 + e * (crown - 0.19 * end * end - 0.06 * Math.sin((k * Math.PI) / 2) ** 2),
        0.81 + (k - 3) * 0.225 * (1 - 0.42 * e),
      ];
    };
    for (let j = 0; j < 12; j++) {
      for (let k = 0; k < 6; k++) {
        const a = point(j, k),
          b = point(j + 1, k),
          c = point(j + 1, k + 1),
          d = point(j, k + 1);
        const r = rng.range(0.86, 1.06);
        const cloth: RGB = [col[0] * r, col[1] * r, col[2] * r];
        g.tri(...a, ...d, ...b, UV, cloth);
        g.tri(...b, ...d, ...c, UV, cloth);
        if (k === 1 || k === 5) tube(g, a, b, 0.017, 0.017, 4, line);
      }
      const a = point(j, 6),
        b = point(j + 1, 6);
      g.tri(x, 0.115, 1.43, ...b, ...a, UV, j >= 5 && j < 8 ? rgb(0x14171c) : col);
      tube(g, a, b, 0.014, 0.014, 4, line);
    }
    for (const j of [5, 8]) tube(g, [x, 0.13, 1.48], point(j, 6), 0.014, 0.014, 4, line);
    box(x - 0.7, 0.12, 1.36, 0.32, 0.21, 0.3, 0xb99460);
  }
  function cart(x: number) {
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const a = x + s * 0.36;
        tube(g, [a, 0.09, 0.44 + t * 0.26 - 0.04], [a, 0.09, 0.44 + t * 0.26 + 0.04], 0.087, 0.087, 8, rgb(iron));
        box(a, 0.14, 0.44 + t * 0.26, 0.035, 0.75, 0.035, steel);
      }
      for (let i = 0; i < 10; i++) box(x - 0.425 + i * 0.095, 0.45, 0.44 + s * 0.3, 0.018, 0.42, 0.018, steel);
    }
    for (const y of [0.19, 0.46, 0.65, 0.86]) {
      for (const s of [-1, 1]) {
        box(x, y, 0.44 + s * 0.3, 0.96, 0.022, 0.022, steel);
        box(x + s * 0.47, y, 0.44, 0.025, 0.022, 0.62, steel);
      }
    }
    box(x - 0.48, 0.9, 0.44, 0.07, 0.065, 0.67, 0x992b20);
    for (let i = 0; i < 3; i++) box(x + (i - 1) * 0.28, 0.47, 0.43, 0.265, rng.range(0.4, 0.68), 0.48, rng.pick([0x9d815b, 0x3b4844, 0x655b53]));
  }
  function counter(x: number, kind: 'kitchen' | 'books' | 'vinyl', u: number, v: number) {
    const w = kind === 'kitchen' ? 3.6 : 2.65;
    const wood = 0x744630;
    box(x, 0.05, 0.53, w - 0.1, 0.76, 0.68, 0x4d3424);
    box(x, 0.8, 0.53, w, 0.075, 0.81, 0xc1a877);
    for (const side of [-1, 1]) box(x + side * (w / 2 - 0.12), 0, 0.53, 0.11, 0.8, 0.76, wood);
    for (const y of [0.12, 0.68]) box(x, y, 0.87, w - 0.22, 0.09, 0.063, wood);
    const span = kind === 'kitchen' ? 1.08 : 0.95;
    walls.quad(x - span, 0.22, 0.9, x + span, 0.22, 0.9, x + span, 0.68, 0.9, x - span, 0.68, 0.9, uv(CARDS[kind], strip, 246, 63));
    if (kind === 'kitchen') {
      for (const side of [-1, 1]) {
        const pot = x + (side < 0 ? ELM_POT.x : 1.02);
        const z = side < 0 ? ELM_POT.z : 0.51;
        tube(g, [pot, 0.88, z], [pot, 1.22, z], 0.19, 0.223, 14, rgb(0x879896));
        for (const h of [0.935, 1.198]) tube(g, [pot, h, z], [pot, h + 0.014, z], 0.223, 0.224, 14, rgb(0xd1ccbb));
        if (side < 0) {
          tube(g, [pot, 1.218, z], [pot, ELM_POT.y, z], 0.213, 0, 14, rgb(0xbe5124));
          for (let i = 1; i <= 7; i++) box(pot + Math.cos(i * 12) * 0.113, 1.228, z + Math.sin(i * 4.1) * 0.127, 0.031, 0.012, 0.028, i % 2 ? 0xf69735 : 0x305923);
        } else {
          tube(g, [pot, 1.225, z], [pot, 1.29, z], 0.237, 0, 14, rgb(0xb5b6a5));
          box(pot, 1.29, z, 0.1, 0.045, 0.046, iron);
        }
        for (const offset of [-0.24, 0.24]) box(pot + offset, 1.16, z, 0.14, 0.034, 0.078, iron);
        // Tapered stacks of soup bowls, with a lip on the top one.
        const a = x + side * 0.54;
        for (let j = 0; j < 5; j++) {
          const y = 0.88 + j * 0.033;
          tube(g, [a, y, 0.63], [a, y + 0.072, 0.63], 0.066, 0.107, 12, rgb(j % 2 ? 0xc5d4c6 : 0xf4e7c8));
        }
        tube(g, [a, 1.084, 0.63], [a, 1.02, 0.63], 0.107, 0, 12, rgb(0x91866e));
      }
      // A slatted bread basket, takeaway cups and the hot coffee urn.
      box(x, 0.88, 0.49, 0.66, 0.09, 0.42, wood);
      for (let j = 0; j < 5; j++) {
        const a = x - 0.23 + 0.115 * j;
        const b = a + (j - 2) * 0.045, y = j % 2 ? 1.26 : 1.37;
        tube(g, [a, 0.95, 0.53], [b, y, 0.35], 0.05, 0.072, 7, rgb(j % 2 ? 0xecab5b : 0xc68144));
        tube(g, [b, y, 0.35], [b, y + 0.06, 0.34], 0.072, 0.018, 7, rgb(0xe0a35e));
      }
      box(x, 1, 0.69, 0.66, 0.075, 0.044, 0xb07945);
      for (let i = 0; i < 4; i++) box(x - 0.3 + i * 0.2, 0.88, 0.69, 0.038, 0.21, 0.04, 0x8d6035);
      const urn = x - 0.98;
      tube(g, [urn, 0.88, 0.47], [urn, 1.36, 0.47], 0.13, 0.13, 12, rgb(0xa1adac));
      tube(g, [urn, 1.36, 0.47], [urn, 1.405, 0.47], 0.145, 0.024, 12, rgb(iron));
      box(urn, 0.995, 0.64, 0.05, 0.069, 0.144, iron);
      for (let j = 0; j < 3; j++) {
        const a = x + 1.42 + j * 0.124;
        tube(g, [a, 0.88, 0.48], [a, 1.06 + j * 0.05, 0.48], 0.046, 0.063, 9, rgb(0xeee4d1));
        tube(g, [a, 0.93, 0.48], [a, 1.01, 0.48], 0.056, 0.061, 9, rgb(0xa57753));
      }
    } else if (kind === 'books') {
      for (let j = 0; j < 21; j++) {
        const a = x + 0.08 * (j - 10), h = rng.range(0.2, 0.34);
        box(a, 0.88, 0.54, 0.074, h, 0.33, rng.pick(colours));
        box(a, 0.88 + h - 0.045, 0.707, 0.066, 0.012, 0.006, 0xe7c477);
        box(a, 0.913, 0.707, 0.056, j % 3 ? 0.009 : 0.053, 0.006, 0xd9bf94);
      }
      for (const side of [-1, 1]) {
        for (let j = 0; j < (side > 0 ? 6 : 3); j++) {
          const a = x + side * 1.07 + (j % 2) * 0.021;
          const y = 0.88 + 0.044 * j;
          box(a, y, 0.61, 0.36, 0.043, 0.267, rng.pick(colours));
          box(a, y + 0.007, 0.744, 0.34, 0.027, 0.009, 0xf4e3c7);
        }
      }
    } else {
      // Bins of 12-inch sleeves. Reuse the covers from the back wall.
      for (let j = 0; j < 3; j++) {
        const a = x - 1.035 + j * 0.45;
        box(a, 0.88, 0.534, 0.423, 0.15, 0.659, wood);
        for (let k = 0; k < 9; k++) box(a, 0.944, 0.26 + k * 0.053, 0.323, 0.39 - k * 0.009, 0.048, rng.pick(colours));
        walls.quad(a - 0.16, 0.95, 0.709, a + 0.16, 0.95, 0.709, a + 0.16, 1.269, 0.709, a - 0.16, 1.269, 0.709, uv(u + 26 + (j + 2) * 91, v + 347, 78, 78));
      }
      // Turntable and a bookshelf speaker, tilted labels on its two cones.
      const deck = x + 0.418;
      box(deck, 0.88, 0.55, 0.64, 0.12, 0.52, 0x3c3027);
      box(deck, 0.98, 0.55, 0.64, 0.028, 0.52, 0xb4a68b);
      tube(g, [deck - 0.05, 1.015, 0.55], [deck - 0.05, 1.022, 0.55], 0.195, 0, 18, rgb(iron));
      tube(g, [deck - 0.05, 1.024, 0.55], [deck - 0.05, 1.025, 0.55], 0.053, 0, 12, rgb(0xdb6142));
      tube(g, [deck + 0.244, 1.043, 0.39], [deck + 0.098, 1.043, 0.667], 0.011, 0.011, 5, rgb(steel));
      box(deck + 0.226, 1.01, 0.41, 0.081, 0.057, 0.085, iron);
      const speaker = x + 1.028;
      box(speaker, 0.88, 0.45, 0.437, 0.605, 0.39, 0x874b2e);
      box(speaker, 0.9, 0.656, 0.414, 0.569, 0.026, 0x28252a);
      for (const [y, r] of [[1.073, 0.146], [1.349, 0.076]]) {
        tube(g, [speaker, y, 0.67], [speaker, y, 0.706], r, r * 0.91, 16, rgb(0x797374));
        tube(g, [speaker, y, 0.706], [speaker, y, 0.68], r * 0.91, 0, 16, rgb(0x18191e));
        tube(g, [speaker, y, 0.695], [speaker, y, 0.731], r * 0.31, 0, 12, rgb(0x544549));
      }
    }
  }

  for (const [i, f] of fronts.entries()) {
    const w = f.width / 2;
    const u = (i % 2) * W,
      v = Math.floor(i / 2) * H;
    const y = 3.47;
    const fascia = 104;
    const kitchen = f.stands[0]![0] === 'kitchen';
    const shop = f.stands[0]![0];
    const repair = shop === 'repair';
    const cafe = f.name === 'CAFÉ BLEU';
    const sheet = kitchen || repair || cafe ? windows : walls;
    if (kitchen || repair) shutters.push(elmShutter(walls, uv, w, kitchen, mural));
    if (f.blade === 'CLUB') {
      const { x, half, h } = ORBIT_DOOR;
      const panel = (left: number, right: number, bottom: number) => {
        const pixels = W / f.width, high = (H - fascia) * (y - bottom) / y;
        sheet.quad(left, bottom, 0.045, right, bottom, 0.045, right, y, 0.045, left, y, 0.045,
          uv(u + (w + left) * pixels, v + fascia, (right - left) * pixels, high));
      };
      panel(-w, x - half, 0);
      panel(x - half, x + half, h);
      panel(x + half, w, 0);
      buildOrbit(city, f.frame);
    } else sheet.quad(-w, 0, 0.045, w, 0, 0.045, w, y, 0.045, -w, y, 0.045, uv(u, v + fascia, W, H - fascia));
    light.quad(-w, y, 0.18, w, y, 0.18, w, 4.5, 0.18, -w, 4.5, 0.18, uv(u, v, W, fascia));
    box(0, 3.44, 0.09, f.width, 1.06, 0.16, iron);
    for (const s of [-1, 1]) {
      box(s * (w - 0.08), 0, 0.06, 0.16, y, 0.16, steel);
      box(0, 3.44 + (s + 1) * 0.51, 0.16, f.width, 0.06, 0.14, 0x998369);
    }
    if (f.blade) {
      const x = w - 0.48;
      for (const a of [4.85, 8.9]) box(x, a, 1.17, 0.14, 0.12, 2.34, iron);
      box(x, 4.7, 1.53, 0.38, 4.53, 1.53, iron);
      for (const s of [-1, 1]) {
        const a = x + s * 0.2,
          b = 1.53 + s * 0.72,
          d = 1.53 - s * 0.72;
        light.quad(a, 4.8, b, a, 4.8, d, a, 9.14, d, a, 9.14, b, uv(2 * W, v, 128, H));
      }
    }
    if (f.blade === 'CLUB') {
      const edge = w - 0.52;
      box(0, 2.64, 0.74, edge * 2, 0.65, 1.39, 0x632335);
      for (const y of [2.61, 3.25]) box(0, y, 0.8, edge * 2 + 0.09, 0.062, 1.44, 0xb64d33);
      light.quad(-edge, 2.66, 1.445, edge, 2.66, 1.445, edge, 3.25, 1.445, -edge, 3.25, 1.445, uv(MARQUEE, strip, 668, 60));
      for (const side of [-1, 1]) {
        const x = side * (edge + 0.01);
        light.quad(x, 2.67, 0.8 + side * 0.58, x, 2.67, 0.8 - side * 0.58, x, 3.23, 0.8 - side * 0.58, x, 3.23, 0.8 + side * 0.58, uv(MARQUEE_END, strip, 152, 62));
        box(ORBIT_DOOR.x + side * (ORBIT_DOOR.half + 0.041), 0, 0.075, 0.09, 2.6, 0.116, 0x503038);
      }
      light.quad(1.65, 2.23, 0.085, 3.07, 2.23, 0.085, 3.07, 2.57, 0.085, 1.65, 2.57, 0.085, uv(u + 554, v + 191, 147, 33));
      city.overhangs.addOnWall(-edge, 0, 1, 0, 0, 2 * edge, 1.52, 2.61 + CURB_H, f.frame);
    }
    if (cafe) {
      // Tiled kickplate, brass dividers, three little stems over the espresso bar.
      box(0, 0, 0.09, f.width, 0.52, 0.14, 0x123047);
      for (const x of [-w + 0.22, -1.12, 0.16, w - 0.22]) {
        box(x, 0.51, 0.092, 0.046, 2.96, 0.094, iron);
        box(x, 0.51, 0.146, 0.012, 2.96, 0.026, 0xbb8851);
      }
      for (const a of [0.56, 0.84, 3.19]) box(0, a, 0.103, f.width - 0.26, 0.047, 0.106, 0x7d633e);
      for (const x of [0.4, 1.56, 2.63]) {
        box(x, 2.66, 0.36, 0.016, 0.8, 0.016, iron);
        tube(g, [x, 2.63, 0.36], [x, 2.85, 0.36], 0.185, 0.044, 9, rgb(0xb17a48));
        tube(g, [x, 2.6, 0.36], [x, 2.63, 0.36], 0.12, 0.17, 9, rgb(0xffcc75));
      }
    }
    if (kitchen || repair || shop === 'books' || shop === 'vinyl') {
      const d = 1.72,
        edge = w - 0.28;
      for (let k = 0; k < 15; k++) {
        const a = edge * ((2 * k) / 15 - 1),
          b = edge * ((2 * (k + 1)) / 15 - 1);
        const col = rgb(k % 2 ? 0xd7c6a2 : f.ink);
        g.quad(a, 2.85, d, b, 2.85, d, b, 3.44, 0.11, a, 3.44, 0.11, UV, col);
        g.quad(a, 2.63, d, b, 2.63, d, b, 2.85, d, a, 2.85, d, UV, col);
      }
      city.overhangs.addOnWall(-edge, 0, 1, 0, 0, 2 * edge, d, 2.63 + CURB_H, f.frame);
      for (const s of [-1, 1]) {
        tube(g, [s * edge, 2.55, 0.1], [s * edge, 2.82, d], 0.032, 0.032, 5, rgb(steel));
        const a = s * pendantOffset(f.width);
        box(a, 2.52, 0.91, 0.019, 0.64, 0.019, iron);
        tube(g, [a, 2.39, 0.91], [a, 2.56, 0.91], 0.18, 0.039, 10, rgb(f.ink));
        tube(g, [a, 2.38, 0.91], [a, 2.4, 0.91], 0.19, 0.19, 10, rgb(0xdea764));
        const lens = uv(u + 11, v + 45, 12, 12);
        for (let j = 0; j < 8; j++) {
          const t = j * Math.PI / 4;
          const x0 = a + Math.sin(t) * 0.127, z0 = 0.91 + Math.cos(t) * 0.127;
          const x1 = a + Math.sin(t + Math.PI / 4) * 0.127, z1 = 0.91 + Math.cos(t + Math.PI / 4) * 0.127;
          light.quad(x0, 2.33, z0, x1, 2.33, z1, x1, 2.39, z1, x0, 2.39, z0, lens);
          light.quad(x0, 2.33, z0, a, 2.293, 0.91, x1, 2.33, z1, x0, 2.33, z0, lens);
        }
      }
      if (kitchen || repair) {
        let last: [number, number, number] | undefined;
        const lens = uv(u + 11, v + 45, 12, 12).slice(0, 6);
        const cable = rgb(iron);
        strand(edge, (x, y, z, lamp) => {
          const point: [number, number, number] = [x, y, z];
          if (last) tube(g, last, point, 0.008, 0.008, 4, cable);
          last = point;
          if (!lamp) return;
          tube(g, point, [x, y - 0.065, z], 0.016, 0.034, 6, cable);
          for (let j = 0; j < 6; j++) {
            const t = j * Math.PI / 3;
            const x0 = x + Math.sin(t) * 0.049, z0 = z + Math.cos(t) * 0.049;
            const x1 = x + Math.sin(t + Math.PI / 3) * 0.049, z1 = z + Math.cos(t + Math.PI / 3) * 0.049;
            light.tri(x0, y - 0.099, z0, x1, y - 0.099, z1, x, y - 0.036, z, lens);
            light.tri(x1, y - 0.099, z1, x0, y - 0.099, z0, x, y - 0.146, z, lens);
          }
        });
      }
      if (shop === 'books') {
        const half = 1.7;
        box(0, 1.68, 0.13, 2 * half, 1.08, 0.15, 0x412c21);
        light.quad(-half, 1.68, 0.21, half, 1.68, 0.21, half, 2.76, 0.21, -half, 2.76, 0.21, uv(u + 202, v + 179, 364, 98));
      }
    }
    for (const [kind, x] of f.stands) {
      if (kind === 'tent') tent(x);
      else if (kind === 'cart') cart(x);
      else if (kind === 'repair') {
        // The shop's outside bench. The set and lamp occupy one end, leaving the other free at suppertime.
        const wood = 0x865533;
        box(x, 0.795, 0.54, 1.91, 0.08, 0.76, wood);
        box(x, 0.715, 0.87, 1.85, 0.098, 0.053, 0x463325);
        for (const side of [-1, 1]) {
          for (const z of [0.27, 0.81]) box(x + 0.8 * side, 0, z, 0.065, 0.8, 0.063, steel);
          box(x + 0.8 * side, 0.24, 0.53, 0.06, 0.06, 0.59, iron);
          box(x + 0.43 * side, 0.07, 0.49, 0.54, 0.41, 0.41, 0xb38b5b);
          box(x + 0.43 * side, 0.235, 0.701, 0.38, 0.116, 0.014, 0xede1ca);
        }
        const cx = x + 0.47;
        box(cx + 0.04, 0.88, 0.45, 0.587, 0.47, 0.428, 0x673c23);
        box(cx + 0.04, 0.912, 0.667, 0.56, 0.42, 0.036, 0x211f1a);
        box(cx, 0.961, 0.689, 0.428, 0.368, 0.031, 0xa89c82);
        box(cx, 0.989, 0.701, 0.392, 0.309, 0.009, 0x242424);
        tv = elmScreen(windows, uv, cx);
        cover = coverBench(walls, uv, x, mural, f.frame);
        for (const y of [1.15, 1.25]) tube(g, [cx + 0.266, y, 0.68], [cx + 0.266, y, 0.717], 0.041, 0.033, 8, rgb(0xbaa887));
        for (let i = 0; i < 6; i++) box(cx + 0.266, 0.971 + i * 0.019, 0.69, 0.067, 0.007, 0.008, steel);
        for (const s of [-1, 1]) tube(g, [cx, 1.35, 0.36], [cx + s * 0.285, 1.715, 0.4], 0.007, 0.004, 4, rgb(steel));
        // A low circuit board below the tip of the driver's bit, with a row of soldered capacitors.
        box(x - 0.28, 0.876, 0.605, 0.76, 0.008, 0.491, 0x285a4d);
        box(x - 0.79, 0.875, 0.43, 0.18, 0.033, 0.15, iron);
        tube(g, [x - 0.79, 0.9, 0.43], [x - 0.89, 1.36, 0.43], 0.018, 0.018, 5, rgb(steel));
        tube(g, [x - 0.89, 1.36, 0.43], [x - 0.46, 1.51, 0.52], 0.017, 0.017, 5, rgb(iron));
        tube(g, [x - 0.4, 1.343, 0.565], [x - 0.46, 1.51, 0.52], 0.13, 0.045, 10, rgb(0xbc5421));
        box(x - 0.086, 0.892, 0.691, 0.246, 0.052, 0.184, 0x332420);
        box(ELM_RADIO.x, ELM_RADIO.y - 0.008, ELM_RADIO.z, 0.242, 0.008, 0.18, 0x235839);
        for (const u of [-0.15, -0.116, -0.082]) {
          tube(g, [x + u, 0.95, 0.658], [x + u, 0.991, 0.658], 0.012, 0.012, 5, rgb(0x7b9277));
        }
      } else if (kind === 'bed') {
        box(x, 0, 0.54, 1.9, 0.14, 0.72, 0x565654);
        box(x - 0.2, 0.14, 0.54, 1.41, 0.16, 0.7, 0x875744);
        box(x + 0.7, 0.14, 0.54, 0.4, 0.14, 0.59, 0xa59c83);
      } else counter(x, kind, u, v);
    }
    for (let k = 0; k < 14; k++) {
      const x = rng.range(-w + 0.2, w - 0.2),
        z = rng.range(0.75, 2.95);
      // Keep the counters swept. Away from them, cups roll onto their sides and flyers catch at the wall.
      if ((kitchen || repair || cafe || shop === 'books' || shop === 'vinyl') && k < 9) continue;
      if (k % 4 === 0) {
        const end = x + (k % 8 ? 0.125 : -0.115);
        tube(g, [x, 0.032, z], [end, 0.045, z + 0.049], 0.033, 0.044, 7, rgb(k % 8 ? 0x7a4634 : 0xe8decc));
        tube(g, [end, 0.045, z + 0.049], [end + 0.008 * Math.sign(end - x), 0.045, z + 0.052], 0.045, 0.045, 7, rgb(0xf2dbb2));
      } else {
        const a = rng.range(-1.5, 1.5);
        const dx = 0.09 * Math.cos(a), dz = 0.09 * Math.sin(a);
        const h = 0.011 + k * 0.0005;
        g.quad(x - dx + dz, h, z - dz - dx, x + dx + dz, h, z + dz - dx, x + dx - dz, h, z + dz + dx, x - dx - dz, h, z - dz + dx, UV, rgb(rng.pick([0x92897e, 0xd3c6ab, 0xa0978a])));
      }
    }
    for (const layer of [g, walls, light, windows]) layer.stand(f.frame);
  }
  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  // The downward-facing lamps wash the printed walls and roller doors even deep under a canopy.
  const wall = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffe2b5, emissiveIntensity: 0.135, roughness: 0.92 });
  const signs = new THREE.MeshStandardMaterial({
    map: atlas,
    emissiveMap: atlas,
    emissive: 0xffffff,
    emissiveIntensity: 0.62,
    roughness: 0.65,
  });
  city.kitTextures.push(atlas);
  // The white faces over these small shops are painted enamel. Keep their dark grounds legible at night.
  city.add(g.build().translate(0, CURB_H, 0), solid, {
    name: 'elm-pavement',
    shadow: true,
    split: false,
  });
  const shutterGeo = walls.build().translate(0, CURB_H, 0);
  city.add(shutterGeo, wall, { name: 'elm-shutters' });
  const windowGeo = windows.build().translate(0, CURB_H, 0);
  const interior = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0.44, roughness: 0.34 });
  city.add(windowGeo, interior, { name: 'elm-windows' });
  city.elmWindows = new ElmWindows({
    walls: shutterGeo, windows: windowGeo, lights: interior, signs, shutters, set: tv,
    uv, mural, cover, kitchen: city.world.eastElm.get('358:N:1')?.frame,
  });
  city.add(light.build().translate(0, CURB_H, 0), signs, { name: 'elm-signs' });
}
