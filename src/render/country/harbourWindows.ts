// Cedar Harbour's shops (burrardTowers.ts builds their fronts): who trades there, what is in their windows and what hangs
// over their doors, all painted on one sheet. A shop's room is a picture of the far wall, stood 1.3 m behind the glass, and a
// cut-out row of goods just inside it, so the one slides behind the other as you walk by. The sheet lights itself after dark,
// so each room is painted as its own lamps light it: pools under the lamps, dark in the corners and under the counters.

import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { bakedSheet, canvas, toTexture } from '../textures/misc';

const SANS = '"Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';

/** The sheet (px). A big shop's room is two bays wide, a small one's a single bay; the goods' row stands under its room. */
const SHEET = { w: 2048, h: 4096 } as const;
const BAY = 512;
const ROOM_H = 304;
const GOODS_H = 144;
const ROW = ROOM_H + GOODS_H;
const SIGN = 224;

export type ShopId =
  | 'salt' | 'bikes' | 'paper' | 'nori' | 'records' | 'hotel' | 'coffee' | 'plants' | 'print' | 'bank' | 'outfitter' | 'market'
  | 'bakery' | 'books' | 'barber' | 'noodles' | 'vintage' | 'optical' | 'gelato' | 'lobby';

/** The rooms two bays wide, then those of one, in their order on the sheet. */
const BIG: readonly ShopId[] = ['salt', 'bikes', 'paper', 'nori', 'records', 'hotel', 'coffee', 'plants', 'print', 'bank', 'outfitter', 'market'];
const SMALL: readonly ShopId[] = ['bakery', 'books', 'barber', 'noodles', 'vintage', 'optical', 'gelato', 'lobby'];

/** What a shop's front is made with: its joinery, the board over it, its lettering, and what shelters the pavement. */
export interface ShopLook {
  name: string;
  /** The small line under the name on the board. */
  line: string;
  paint: string;
  board: string;
  ink: string;
  accent: string;
  font: string;
  cover: 'awning' | 'canopy' | 'none';
  cloth: readonly [string, string];
  /** The light its window throws on the pavement. */
  light: string;
}

const look = (name: string, line: string, paint: string, board: string, ink: string, accent: string, font: string, cover: ShopLook['cover'], cloth: readonly [string, string], light = '#ffc478'): ShopLook =>
  ({ name, line, paint, board, ink, accent, font, cover, cloth, light });

export const SHOPS: Record<ShopId, ShopLook> = {
  salt: look('SALT & PINE', 'SEAFOOD  ·  CEDAR GRILL', '#17332f', '#12302d', '#f4e2b8', '#e07a3f', SERIF, 'awning', ['#17453f', '#e9dfc4'], '#ffb566'),
  bikes: look('WEST COAST BIKES', 'SALES  ·  REPAIRS  ·  RENTALS', '#20252b', '#f0b62e', '#1b1e22', '#1b1e22', DISPLAY, 'canopy', ['#f0b62e', '#20252b'], '#f4efe0'),
  paper: look('Paper Moon', 'STATIONERS & BOOKBINDERS', '#262a54', '#262a54', '#f6e7bd', '#e9b95c', `italic ${SERIF}`, 'awning', ['#30356a', '#30356a'], '#ffd08c'),
  nori: look('NORI', 'SUSHI  ·  SAKE  ·  LATE', '#2a211c', '#1a1614', '#f4ede0', '#c8372d', DISPLAY, 'none', ['#24365a', '#f4ede0'], '#ffb060'),
  records: look('COVE RECORDS', 'NEW & USED VINYL', '#2b1836', '#e4513b', '#fff0d4', '#ffd34d', DISPLAY, 'awning', ['#e4513b', '#2b1836'], '#ff8fa0'),
  hotel: look('West End Hotel', 'ROOMS  ·  LOBBY BAR', '#3a1d1a', '#45201c', '#f3d28c', '#d9a94e', SERIF, 'canopy', ['#6e1f22', '#d9a94e'], '#ffc06a'),
  coffee: look('drift coffee', 'ROASTED ON GRANITE ST', '#e8e2d3', '#f2ecdd', '#22506a', '#d9805a', `italic ${SERIF}`, 'awning', ['#f2ecdd', '#3a7d96'], '#ffcf90'),
  plants: look('GLASSHOUSE', 'PLANTS  ·  POTS  ·  CUT FLOWERS', '#e4e8de', '#29513a', '#f0f3df', '#e59aa6', SERIF, 'none', ['#29513a', '#f0f3df'], '#e6f0b8'),
  print: look('PACIFIC PRINT', 'SCREENPRINTS & POSTERS', '#164a6b', '#f3efe4', '#164a6b', '#ef5a3c', DISPLAY, 'canopy', ['#ef5a3c', '#f3efe4'], '#fff0d8'),
  bank: look('GRANITE BANK', 'EST. 1911', '#4a4f52', '#c4c5bf', '#2b3235', '#a8863e', SERIF, 'none', ['#2b3235', '#a8863e'], '#ffdca0'),
  outfitter: look('NORTH SHORE', 'MOUNTAIN & PADDLE OUTFITTERS', '#6b4a2e', '#23402f', '#f2e3bf', '#e0702f', DISPLAY, 'canopy', ['#23402f', '#f2e3bf'], '#ffc884'),
  market: look('CEDAR PUBLIC MARKET', '', '#efe6d0', '#17373a', '#fff0cf', '#e2483a', DISPLAY, 'none', ['#8e2f27', '#efe6d0'], '#ffd08a'),
  bakery: look('Knead & Tide', 'SOURDOUGH  ·  BUNS', '#8a4f2d', '#f1dfbd', '#6a3419', '#c96f33', `italic ${SERIF}`, 'awning', ['#c96f33', '#f6ead0'], '#ffc070'),
  books: look('FOX & FERN BOOKS', 'NEW  ·  OLD  ·  ODD', '#1f4a3c', '#1f4a3c', '#f3dfae', '#dd7a34', SERIF, 'awning', ['#1f4a3c', '#1f4a3c'], '#ffc680'),
  barber: look('BARNACLE BARBERS', 'CUTS  ·  SHAVES', '#7d1f24', '#f0ece2', '#1f3350', '#c0322e', DISPLAY, 'none', ['#1f3350', '#f0ece2'], '#fff0dc'),
  noodles: look('LANTERN NOODLE', 'HAND-PULLED DAILY', '#7a1d18', '#b3271e', '#ffe3a1', '#ffc247', DISPLAY, 'none', ['#b3271e', '#ffe3a1'], '#ff9c58'),
  vintage: look('Second Spring', 'VINTAGE CLOTHING', '#d28f8c', '#e8b7a8', '#6a2742', '#6a2742', `italic ${SERIF}`, 'awning', ['#d9827c', '#fbe9d6'], '#ffc2a0'),
  optical: look('RAINSHINE OPTICAL', 'EYES TESTED', '#e9ecec', '#1d7f8c', '#ffffff', '#f6c944', SANS, 'canopy', ['#1d7f8c', '#ffffff'], '#eaf6ff'),
  gelato: look('Gelato Gull', 'TWENTY FLAVOURS, ONE GULL', '#7cc4b8', '#fbe3e0', '#c7486a', '#2f8f8a', `italic ${SERIF}`, 'awning', ['#f39aa8', '#fff6ea'], '#ffd9d0'),
  lobby: look('', 'RESIDENCES', '#33383a', '#1f2628', '#e8d6a8', '#b9924a', SANS, 'canopy', ['#1f2628', '#b9924a'], '#ffd598'),
};

type P2 = readonly [number, number];

const round = (n: number, r = 0.5): P2[] => Array.from({ length: n }, (_, i) => {
  const a = ((i + 0.5) / n) * Math.PI * 2;
  return [0.5 + r * Math.sin(a), 0.5 - r * Math.cos(a)] as const;
});
/** The shapes of the hanging signs in a unit square, y down, clockwise from the top. Each is its own mirror image, for both faces. */
const SHAPES = {
  disc: round(20),
  hex: round(6, 0.5),
  board: [[0.06, 0.06], [0.94, 0.06], [0.98, 0.1], [0.98, 0.9], [0.94, 0.94], [0.06, 0.94], [0.02, 0.9], [0.02, 0.1]],
  shield: [[0.08, 0.02], [0.92, 0.02], [0.92, 0.56], [0.8, 0.78], [0.5, 0.98], [0.2, 0.78], [0.08, 0.56]],
  arch: [[0.08, 0.36], [0.16, 0.18], [0.3, 0.06], [0.5, 0.02], [0.7, 0.06], [0.84, 0.18], [0.92, 0.36], [0.92, 0.98], [0.08, 0.98]],
  tag: [[0.5, 0.02], [0.94, 0.28], [0.94, 0.98], [0.06, 0.98], [0.06, 0.28]],
} as const satisfies Record<string, readonly P2[]>;

const SIGN_SHAPE: Partial<Record<ShopId, keyof typeof SHAPES>> = {
  salt: 'disc', bikes: 'hex', paper: 'disc', nori: 'board', records: 'disc', coffee: 'disc', plants: 'arch', print: 'board', bank: 'shield',
  outfitter: 'tag', market: 'disc', bakery: 'arch', books: 'board', barber: 'shield', noodles: 'disc', vintage: 'tag', optical: 'hex', gelato: 'arch',
};
const SIGNED = Object.keys(SIGN_SHAPE) as ShopId[];

/** The outline of a shop's hanging sign, or none where it hangs no sign. */
export const signShape = (id: ShopId): readonly P2[] | null => {
  const s = SIGN_SHAPE[id];
  return s ? SHAPES[s] : null;
};

/** A brush on a stretch of the sheet, its origin at the top left. */
export class Pen {
  constructor(readonly c: CanvasRenderingContext2D, readonly w: number, readonly h: number) {}

  rect(x: number, y: number, w: number, h: number, fill: string): void {
    this.c.fillStyle = fill;
    this.c.fillRect(x, y, w, h);
  }
  fade(x: number, y: number, w: number, h: number, top: string, bottom: string): void {
    const g = this.c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    this.c.fillStyle = g;
    this.c.fillRect(x, y, w, h);
  }
  oval(x: number, y: number, rx: number, ry: number, fill: string, turn = 0): void {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    this.c.fill();
  }
  disc(x: number, y: number, r: number, fill: string): void {
    this.oval(x, y, r, r, fill);
  }
  ring(x: number, y: number, r: number, width: number, color: string, from = 0, to = Math.PI * 2): void {
    this.c.strokeStyle = color;
    this.c.lineWidth = width;
    this.c.beginPath();
    this.c.arc(x, y, r, from, to);
    this.c.stroke();
  }
  poly(fill: string, ...p: number[]): void {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) this.c.lineTo(p[i]!, p[i + 1]!);
    this.c.closePath();
    this.c.fill();
  }
  line(color: string, width: number, ...p: number[]): void {
    this.c.strokeStyle = color;
    this.c.lineWidth = width;
    this.c.lineCap = this.c.lineJoin = 'round';
    this.c.beginPath();
    this.c.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) this.c.lineTo(p[i]!, p[i + 1]!);
    this.c.stroke();
  }
  /** `t` centred at (x, y), squeezed to `width` if it is wider. `font` may begin with a style. */
  text(t: string, x: number, y: number, size: number, width: number, color: string, font = SANS): void {
    const slant = font.startsWith('italic ');
    this.c.font = `${slant ? 'italic ' : ''}700 ${size}px ${slant ? font.slice(7) : font}`;
    this.c.textAlign = 'center';
    this.c.textBaseline = 'middle';
    this.c.fillStyle = color;
    this.c.fillText(t, x, y, width);
  }
  /** Light thrown on what is painted already. */
  glow(x: number, y: number, r: number, rgb = '255,206,140', a = 0.4): void {
    const g = this.c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.35, `rgba(${rgb},${a * 0.42})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    this.c.save();
    this.c.globalCompositeOperation = 'lighter';
    this.c.fillStyle = g;
    this.c.fillRect(x - r, y - r, r * 2, r * 2);
    this.c.restore();
  }
  /** A lamp on a cord from the ceiling, its shade, and its light on the wall behind. */
  pendant(x: number, y: number, r: number, shade: string, rgb?: string): void {
    this.glow(x, y + r, r * 6, rgb, 0.36);
    this.rect(x - 1, 0, 2, y - r * 0.6, '#0c0a09');
    this.poly(shade, x - r * 0.3, y - r * 0.7, x + r * 0.3, y - r * 0.7, x + r, y + r * 0.4, x - r, y + r * 0.4);
    this.oval(x, y + r * 0.42, r * 0.86, r * 0.2, '#fff3cf');
  }
  /** A person from the waist or the counter up, `y` their feet or the counter's edge, `s` px to a head. */
  person(x: number, y: number, s: number, coat: string, skin: string, hair: string): void {
    this.poly(coat, x - s * 1.05, y, x - s * 1.0, y - s * 1.9, x - s * 0.55, y - s * 2.35, x + s * 0.55, y - s * 2.35, x + s * 1.0, y - s * 1.9, x + s * 1.05, y);
    this.rect(x - s * 0.2, y - s * 2.6, s * 0.4, s * 0.5, skin);
    this.oval(x, y - s * 3.0, s * 0.42, s * 0.54, skin);
    this.c.fillStyle = hair;
    this.c.beginPath();
    this.c.ellipse(x, y - s * 3.16, s * 0.47, s * 0.46, 0, Math.PI, Math.PI * 2);
    this.c.fill();
    this.poly('rgba(0,0,0,0.25)', x + s * 0.2, y, x + s * 0.3, y - s * 2.3, x + s * 0.55, y - s * 2.35, x + s * 1.0, y - s * 1.9, x + s * 1.05, y);
  }
  /** A shelf board with its lit edge above and its shadow under it. */
  shelf(x: number, y: number, w: number, color: string): void {
    this.fade(x, y + 5, w, 16, 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0)');
    this.rect(x, y, w, 6, color);
    this.rect(x, y, w, 1.5, 'rgba(255,235,200,0.5)');
  }
  /** The room falls dark towards its ends, its ceiling and its floor. */
  dusk(a = 0.6): void {
    const [w, h] = [this.w, this.h];
    this.fade(0, 0, w, h * 0.24, `rgba(6,5,8,${a})`, 'rgba(6,5,8,0)');
    this.fade(0, h * 0.72, w, h * 0.28, 'rgba(6,5,8,0)', `rgba(6,5,8,${a})`);
    for (const s of [0, 1]) {
      const g = this.c.createLinearGradient(s * w, 0, s ? w * 0.86 : w * 0.14, 0);
      g.addColorStop(0, `rgba(6,5,8,${a * 0.8})`);
      g.addColorStop(1, 'rgba(6,5,8,0)');
      this.c.fillStyle = g;
      this.c.fillRect(s ? w * 0.86 : 0, 0, w * 0.14, h);
    }
  }
  /** Hills one behind the other from (x, y) up, `w` wide. */
  hills(x: number, y: number, w: number, h: number, colors: readonly string[], rng: Rng): void {
    colors.forEach((color, k) => {
      const top = h * (1 - k / (colors.length + 0.6));
      const p = [x, y];
      for (let i = 0; i <= 8; i++) p.push(x + (w * i) / 8, y - top * (i % 2 ? rng.range(0.72, 1) : rng.range(0.42, 0.7)));
      p.push(x + w, y);
      this.poly(color, ...p);
    });
  }
}

type Art = (p: Pen, rng: Rng) => void;

/** A bicycle side on: `x` its rear hub, `y` the ground, `s` 1 for a wheel 72 px across, `way` 1 facing right. */
function bicycle(p: Pen, x: number, y: number, s: number, frame: string, way = 1): void {
  const at = (u: number, v: number): [number, number] => [x + u * s * way, y - v * s];
  for (const u of [0, 112]) {
    const [cx, cy] = at(u, 37);
    p.ring(cx, cy, 34 * s, 4.5 * s, '#15171a');
    p.ring(cx, cy, 30.5 * s, 1.6 * s, '#c9cdd0');
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI;
      p.line('rgba(205,212,216,0.75)', 0.9 * s, cx - Math.cos(a) * 30 * s, cy - Math.sin(a) * 30 * s, cx + Math.cos(a) * 30 * s, cy + Math.sin(a) * 30 * s);
    }
    p.disc(cx, cy, 3.6 * s, '#d5d8da');
  }
  const [rear, hub, crank, seat, head, fork] = [at(0, 37), at(112, 37), at(47, 33), at(33, 88), at(94, 88), at(97, 78)];
  p.line(frame, 5.5 * s, ...crank, ...seat, ...head, ...crank, ...rear, ...seat);
  p.line(frame, 5 * s, ...head, ...fork, ...hub);
  p.line('#23262a', 4 * s, ...seat, ...at(30, 99));
  p.line('#15171a', 7 * s, ...at(20, 101), ...at(43, 101));
  p.line('#23262a', 4 * s, ...head, ...at(91, 101), ...at(104, 104), ...at(110, 95));
  p.ring(...crank, 9 * s, 3 * s, '#b9bdc0');
  p.line('#b9bdc0', 1.5 * s, ...at(0, 41), ...at(47, 42));
}

/** A potted plant: leaves of `kind` out of a pot standing at (x, y). */
export function plant(p: Pen, x: number, y: number, h: number, pot: string, leaf: string, kind: 'broad' | 'spike' | 'fern' | 'bloom', rng: Rng, bloom = '#e8788a'): void {
  const r = h * 0.2;
  const top = y - h * 0.3;
  const n = kind === 'fern' ? 15 : 9;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * (kind === 'spike' ? 1.4 : 2.7) + rng.range(-0.1, 0.1);
    const l = h * rng.range(0.42, 0.7);
    const [ex, ey] = [x + Math.cos(a) * l * 0.8, top + Math.sin(a) * l];
    const tone = i % 3 === 0 ? 'rgba(255,255,190,0.16)' : i % 3 === 1 ? 'rgba(0,20,10,0.3)' : 'rgba(0,0,0,0)';
    if (kind === 'spike') {
      for (const c of [leaf, tone]) p.poly(c, x - 4, top + 3, ex, ey, x + 4, top + 3);
    } else if (kind === 'fern') {
      p.line(leaf, 2, x, top, (x + ex) / 2, (top + ey) / 2 - 5, ex, ey + 8);
      for (let k = 2; k < 7; k++) p.oval(x + ((ex - x) * k) / 7, top + ((ey - top) * k) / 7 - 1, h * 0.055, h * 0.025, leaf, a + 0.7);
    } else {
      p.line('#4b6b3a', 2, x, top, ex, ey);
      const fill = kind === 'bloom' && i % 2 === 0 ? bloom : leaf;
      for (const c of [fill, tone]) p.oval(ex, ey, h * 0.13, h * (kind === 'bloom' ? 0.1 : 0.075), c, a);
      if (kind === 'bloom' && i % 2 === 0) p.disc(ex, ey, h * 0.03, '#ffe08a');
    }
  }
  p.poly(pot, x - r, y - h * 0.32, x + r, y - h * 0.32, x + r * 0.75, y, x - r * 0.75, y);
  p.rect(x - r * 1.1, y - h * 0.34, r * 2.2, h * 0.06, pot);
  p.poly('rgba(0,0,0,0.25)', x + r * 0.2, y - h * 0.32, x + r, y - h * 0.32, x + r * 0.75, y, x + r * 0.2, y);
}

function bottle(p: Pen, x: number, y: number, h: number, glass: string, label: string): void {
  p.rect(x - h * 0.13, y - h * 0.62, h * 0.26, h * 0.62, glass);
  p.poly(glass, x - h * 0.13, y - h * 0.61, x - h * 0.045, y - h * 0.76, x - h * 0.045, y - h, x + h * 0.045, y - h, x + h * 0.045, y - h * 0.76, x + h * 0.13, y - h * 0.61);
  p.rect(x - h * 0.13, y - h * 0.46, h * 0.26, h * 0.26, label);
  p.rect(x - h * 0.09, y - h * 0.6, h * 0.035, h * 0.58, 'rgba(255,255,255,0.4)');
}

/** Books standing on a shelf at y, from x to x1. */
export function spines(p: Pen, x: number, x1: number, y: number, h: number, hues: readonly string[], rng: Rng): void {
  for (let u = x; u < x1 - 5;) {
    const [w, t] = [Math.min(rng.int(5, 12), x1 - u), h * rng.range(0.66, 1)];
    p.rect(u, y - t, w - 1, t, rng.pick(hues));
    p.rect(u, y - t * 0.82, w - 1, 2, 'rgba(255,232,180,0.55)');
    p.rect(u + w - 2.5, y - t, 1.5, t, 'rgba(0,0,0,0.35)');
    u += w;
  }
}

/** A salmon lying with its head to the left, `l` px long. */
function salmon(p: Pen, x: number, y: number, l: number, back = '#5f7f8c'): void {
  p.poly(back, x + l * 0.8, y, x + l, y - l * 0.12, x + l * 0.95, y, x + l, y + l * 0.12);
  p.oval(x + l * 0.44, y, l * 0.44, l * 0.115, back);
  p.oval(x + l * 0.44, y + l * 0.035, l * 0.42, l * 0.075, '#dfe3dc');
  p.oval(x + l * 0.46, y + l * 0.005, l * 0.36, l * 0.025, '#e7a08c');
  p.poly(back, x + l * 0.42, y - l * 0.1, x + l * 0.54, y - l * 0.18, x + l * 0.58, y - l * 0.09);
  p.ring(x + l * 0.17, y, l * 0.07, 2, '#51646c', -1.1, 1.1);
  p.disc(x + l * 0.075, y - l * 0.015, l * 0.018, '#14181a');
}

function vinyl(p: Pen, x: number, y: number, r: number, label: string): void {
  p.disc(x, y, r, '#131216');
  for (const k of [0.9, 0.76, 0.62, 0.48]) p.ring(x, y, r * k, 1, 'rgba(255,255,255,0.16)');
  p.poly('rgba(255,255,255,0.13)', x, y, x - r * 0.42, y - r * 0.86, x - r * 0.12, y - r * 0.95);
  p.poly('rgba(255,255,255,0.13)', x, y, x + r * 0.42, y + r * 0.86, x + r * 0.12, y + r * 0.95);
  p.disc(x, y, r * 0.34, label);
  p.disc(x, y, r * 0.05, '#f2ecdd');
}

/** Sleeve art in a square: one of six little designs. */
export function sleeve(p: Pen, x: number, y: number, s: number, k: number): void {
  const [a, b, c] = [['#e4513b', '#ffd34d', '#2b1836'], ['#1d6f86', '#f2ecdd', '#0d2a3a'], ['#f0b62e', '#20252b', '#e4513b'], ['#5b3a7a', '#f39aa8', '#ffe3a1'], ['#e9dfc4', '#17453f', '#e07a3f'], ['#141418', '#7cc4b8', '#e8d6a8']][k % 6]!;
  p.rect(x, y, s, s, a!);
  if (k % 6 === 0) for (let i = 4; i > 0; i--) p.disc(x + s * 0.5, y + s * 0.62, (s * 0.38 * i) / 4, i % 2 ? c! : b!);
  else if (k % 6 === 1) for (let i = 0; i < 4; i++) p.poly(i % 2 ? c! : b!, x, y + s * (0.4 + i * 0.15), x + s * 0.5, y + s * (0.2 + i * 0.15), x + s, y + s * (0.45 + i * 0.15), x + s, y + s, x, y + s);
  else if (k % 6 === 2) for (let i = 0; i < 5; i++) p.rect(x + s * (0.1 + i * 0.17), y + s * (0.7 - ((i * 7) % 5) * 0.12), s * 0.11, s * (0.2 + ((i * 7) % 5) * 0.12), i % 2 ? b! : c!);
  else if (k % 6 === 3) {
    p.disc(x + s * 0.5, y + s * 0.45, s * 0.3, b!);
    p.poly(c!, x + s * 0.1, y + s * 0.92, x + s * 0.5, y + s * 0.35, x + s * 0.9, y + s * 0.92);
  } else if (k % 6 === 4) {
    p.ring(x + s * 0.5, y + s * 0.5, s * 0.28, s * 0.12, b!);
    p.rect(x + s * 0.44, y + s * 0.1, s * 0.12, s * 0.8, c!);
  } else for (let i = 0; i < 6; i++) p.line(i % 2 ? b! : c!, s * 0.035, x + s * 0.1, y + s * (0.25 + i * 0.1), x + s * 0.4, y + s * (0.15 + i * 0.12), x + s * 0.9, y + s * (0.3 + i * 0.08));
  p.rect(x, y, s, 1.5, 'rgba(255,255,255,0.35)');
  p.rect(x + s - 1.5, y, 1.5, s, 'rgba(0,0,0,0.4)');
}

/** A print of the coast in one of six moods, w by h. */
function poster(p: Pen, x: number, y: number, w: number, h: number, k: number, rng: Rng): void {
  const [sky, low, sun, a, b, c] = [
    ['#f3b06a', '#f7d9a4', '#e4513b', '#8a5a6a', '#4b4562', '#1f2a44'], ['#12263f', '#274a63', '#f6e7bd', '#1c3a50', '#132c3e', '#0a1a28'], ['#bcd9d4', '#eef0df', '#f0b62e', '#6fa39a', '#3a7a74', '#1d4a4a'],
    ['#ef5a3c', '#f6a25a', '#fff0cf', '#a83a3a', '#6b2740', '#2b1836'], ['#e9dfc4', '#f6efdc', '#ef5a3c', '#7ea0a8', '#46707e', '#234654'], ['#2f6f8e', '#8fc2c8', '#fff6e0', '#24586e', '#17404f', '#0d2a36'],
  ][k % 6]! as [string, string, string, string, string, string];
  p.rect(x - 4, y - 4, w + 8, h + 8, '#f4efe2');
  p.fade(x, y, w, h, sky, low);
  p.disc(x + w * (k % 2 ? 0.68 : 0.36), y + h * 0.3, w * 0.15, sun);
  p.hills(x, y + h * 0.74, w, h * 0.42, [a, b], rng);
  p.rect(x, y + h * 0.72, w, h * 0.28, c);
  for (let i = 0; i < 5; i++) p.rect(x + w * rng.range(0.05, 0.6), y + h * (0.76 + i * 0.045), w * rng.range(0.12, 0.35), 1.6, low);
  if (k % 3 === 0) {
    // A ferry.
    p.poly('#f4efe2', x + w * 0.3, y + h * 0.74, x + w * 0.76, y + h * 0.74, x + w * 0.7, y + h * 0.8, x + w * 0.35, y + h * 0.8);
    p.rect(x + w * 0.4, y + h * 0.68, w * 0.26, h * 0.06, '#f4efe2');
  } else if (k % 3 === 1) {
    // Firs before the water.
    for (const u of [0.12, 0.26, 0.86]) for (let j = 0; j < 3; j++) p.poly(c, x + w * (u - 0.08 + j * 0.018), y + h * (0.76 - j * 0.09), x + w * u, y + h * (0.6 - j * 0.09), x + w * (u + 0.08 - j * 0.018), y + h * (0.76 - j * 0.09));
  } else {
    // A heron, standing.
    p.line('#f4efe2', w * 0.018, x + w * 0.58, y + h * 0.92, x + w * 0.58, y + h * 0.72);
    p.oval(x + w * 0.54, y + h * 0.68, w * 0.12, h * 0.045, '#f4efe2', -0.35);
    p.line('#f4efe2', w * 0.03, x + w * 0.63, y + h * 0.65, x + w * 0.61, y + h * 0.56, x + w * 0.67, y + h * 0.5, x + w * 0.8, y + h * 0.52);
  }
}

/** A row of coats or frocks hanging from a rail. */
function rail(p: Pen, x: number, x1: number, y: number, h: number, cloths: readonly string[], rng: Rng): void {
  p.line('#b9bdc0', 3, x, y, x1, y);
  for (let u = x + 8; u < x1 - 8; u += rng.int(13, 19)) {
    const [c, l] = [rng.pick(cloths), h * rng.range(0.75, 1)];
    p.poly(c, u - 4, y + 7, u + 4, y + 7, u + 10, y + 16, u + 11, y + l, u - 11, y + l, u - 10, y + 16);
    p.poly('rgba(0,0,0,0.3)', u + 3, y + 8, u + 10, y + 16, u + 11, y + l, u + 4, y + l);
    p.ring(u, y + 3, 3, 1.2, '#d5d8da');
  }
}

function chalk(p: Pen, x: number, y: number, w: number, h: number, title: string, lines: readonly string[], ink = '#f3efe0'): void {
  p.rect(x - 5, y - 5, w + 10, h + 10, '#8a6038');
  p.rect(x, y, w, h, '#1d2624');
  p.text(title, x + w / 2, y + h * 0.15, h * 0.15, w * 0.88, ink, `italic ${SERIF}`);
  p.rect(x + w * 0.2, y + h * 0.26, w * 0.6, 1.5, ink);
  lines.forEach((t, i) => p.text(t, x + w / 2, y + h * (0.38 + (i * 0.6) / lines.length), Math.min(h * 0.11, (h * 0.5) / lines.length), w * 0.88, i % 2 ? '#e9c98c' : ink));
}

/** Loaves, buns or balls in a heap standing on y. */
function heap(p: Pen, x: number, y: number, w: number, r: number, colors: readonly string[], rng: Rng, flat = 1): void {
  const n = Math.max(1, Math.floor(w / (r * 1.7)));
  for (let row = 0; row < 3 && row < n; row++) for (let i = 0; i < n - row; i++) {
    const [cx, cy, c] = [x + r + (i + row / 2) * r * 1.75, y - r * flat - row * r * 1.35 * flat, rng.pick(colors)];
    p.oval(cx, cy, r, r * flat, c);
    p.oval(cx + r * 0.15, cy + r * 0.3 * flat, r * 0.8, r * 0.62 * flat, 'rgba(0,0,0,0.16)');
    p.oval(cx - r * 0.3, cy - r * 0.38 * flat, r * 0.3, r * 0.2 * flat, 'rgba(255,255,255,0.4)');
  }
}

const FOLK: ReadonlyArray<readonly [string, string, string]> = [['#3d5a68', '#d9a582', '#2a1c16'], ['#8a4a34', '#8a5a40', '#14100e'], ['#cdbf9d', '#e8bd9a', '#8a5a2e'], ['#4c5a3c', '#b07a55', '#1c1512']] as const;
const BOOKS = ['#8c3b2c', '#2e5a5c', '#c19a4a', '#3b3f66', '#6d7f4a', '#d6c7a0', '#71324a', '#1f3b4c'] as const;

const ROOMS: Record<ShopId, Art> = {
  salt(p, rng) {
    p.rect(0, 0, 1024, 304, '#1b4a43');
    for (let y = 0; y < 190; y += 17) for (let x = -24; x < 1024; x += 34) p.rect(x + (y % 34 ? 17 : 0), y, 32, 15, `hsl(${rng.int(162, 172)},${rng.int(38, 52)}%,${rng.int(17, 27)}%)`);
    // The pass: the kitchen beyond it, its fire, its cooks.
    p.rect(330, 74, 400, 150, '#0f0d0c');
    p.fade(338, 82, 384, 134, '#6d4b33', '#2a1a14');
    p.glow(560, 200, 150, '255,120,40', 0.85);
    for (let i = 0; i < 13; i++) p.poly(i % 2 ? '#ffd36a' : '#ff7a2a', 492 + i * 11, 216, 498 + i * 11, 216 - rng.int(18, 52), 506 + i * 11, 216);
    p.person(428, 224, 25, '#ece5d6', '#c98f6c', '#e9e4d8');
    p.person(678, 224, 25, '#ece5d6', '#8a5a40', '#e9e4d8');
    for (let i = 0; i < 7; i++) {
      p.line('#241a14', 2, 360 + i * 54, 82, 360 + i * 54, 98);
      p.oval(360 + i * 54, 106, 15, 11, '#b8643a');
      p.oval(356 + i * 54, 103, 6, 4, '#f0b184');
    }
    p.rect(322, 220, 416, 12, '#c99a62');
    chalk(p, 60, 62, 196, 142, "Today's catch", ['SPOT PRAWNS  24', 'SABLEFISH  31', 'CEDAR SALMON  29', 'OYSTERS  3.5 EA']);
    for (let s = 0; s < 3; s++) {
      for (let x = 786; x < 988; x += 17) bottle(p, x, 106 + s * 52, 42, rng.pick(['#1e3a26', '#4a1d22', '#6b5a2a']), '#e9dfc4');
      p.shelf(776, 106 + s * 52, 222, '#8a5c36');
    }
    // Guests at their tables, dark against the light.
    p.rect(0, 250, 1024, 54, '#2a1a12');
    p.rect(0, 246, 1024, 7, '#a26b3c');
    for (const [i, x] of [92, 214, 820, 942].entries()) p.person(x, 262, 23, ...FOLK[i % 4]!);
    for (const x of [130, 300, 512, 720, 890]) p.pendant(x, 44, 17, '#1c2a26');
    p.dusk();
  },
  bikes(p, rng) {
    p.fade(0, 0, 1024, 304, '#d9d2c0', '#a69c86');
    // Tools on their board.
    p.rect(40, 50, 300, 150, '#c9954f');
    for (let y = 58; y < 200; y += 10) for (let x = 48; x < 340; x += 10) p.rect(x, y, 2, 2, '#8a5f2a');
    for (let i = 0; i < 9; i++) {
      p.line(i % 3 ? '#3a4046' : '#c0322e', 5, 64 + i * 31, 74, 64 + i * 31, 104 + (i % 4) * 9);
      if (i % 2) p.ring(64 + i * 31, 72, 6, 4, '#3a4046');
    }
    for (let i = 0; i < 4; i++) p.ring(82 + i * 66, 166, 24, 4, '#24282c');
    for (const [i, x] of [400, 610].entries()) {
      p.rect(x + 14, 60, 130, 5, '#5d4630');
      bicycle(p, x + 22, 168, 0.98, ['#1d7f8c', '#e4513b'][i]!);
    }
    p.text('RIDE THE SEAWALL', 590, 196, 26, 330, '#20252b', DISPLAY);
    // Helmets and jerseys.
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 4; i++) {
        const x = 826 + i * 46;
        p.oval(x, 92 + s * 54, 19, 13, ['#f0b62e', '#e4513b', '#2b6f8e', '#f3efe4', '#20252b'][(i + s * 2) % 5]!);
        for (const k of [-7, 0, 7]) p.oval(x + k, 89 + s * 54, 2, 6, '#1b1e22');
        p.rect(x - 19, 96 + s * 54, 38, 9, '#d9d2c0');
      }
      p.shelf(800, 98 + s * 54, 196, '#7a5a3a');
    }
    p.fade(0, 206, 1024, 98, '#5d5444', '#29251f');
    // The stand, a mechanic at work.
    p.person(520, 300, 26, '#27496b', '#d9a582', '#3a2418');
    p.line('#d5d8da', 5, 408, 304, 408, 218, 440, 212);
    bicycle(p, 330, 284, 0.9, '#f0b62e');
    p.rect(700, 236, 300, 10, '#c9954f');
    p.rect(706, 246, 288, 58, '#3c352b');
    p.rect(880, 210, 44, 26, '#22272b');
    p.person(850, 238, 23, '#e4513b', '#8a5a40', '#14100e');
    for (const x of [120, 370, 640, 900]) {
      p.rect(x - 64, 14, 128, 7, '#fffbe8');
      p.glow(x, 22, 170, '255,248,225', 0.3);
    }
    for (let i = 0; i < 20; i++) p.rect(rng.range(0, 1000), rng.range(286, 300), rng.range(10, 60), 1, 'rgba(255,235,190,0.12)');
    p.dusk(0.5);
  },
  paper(p, rng) {
    p.fade(0, 0, 1024, 304, '#2f3a78', '#1a1f45');
    p.glow(512, 122, 260, '255,226,150', 0.5);
    p.disc(512, 122, 80, '#f8e8bb');
    p.disc(546, 104, 66, '#2c3672');
    for (const [x, y, r] of [[470, 130, 9], [488, 168, 13], [458, 96, 6]] as const) p.disc(x, y, r, '#e2c98d');
    for (let i = 0; i < 26; i++) {
      const [x, y, s] = [rng.int(330, 700), rng.int(24, 170), rng.range(3, 8)];
      if (Math.hypot(x - 512, y - 122) < 88) continue;
      p.rect(x, 0, 0.8, y, 'rgba(255,240,200,0.35)');
      p.poly('#f8e8bb', x, y - s, x + s * 0.3, y - s * 0.3, x + s, y, x + s * 0.3, y + s * 0.3, x, y + s, x - s * 0.3, y + s * 0.3, x - s, y, x - s * 0.3, y - s * 0.3);
    }
    for (const x0 of [36, 740]) {
      p.rect(x0 - 8, 40, 264, 210, '#5e3f28');
      p.rect(x0, 46, 248, 200, '#22180f');
      for (let s = 0; s < 4; s++) {
        const y = 92 + s * 50;
        if ((s + (x0 > 500 ? 1 : 0)) % 2) for (let i = 0; i < 11; i++) {
          p.rect(x0 + 6 + i * 22, y - 30, 18, 30, rng.pick(['#e8a0a4', '#8fc2c8', '#f0cf7a', '#b8a0cf', '#e9e2cc']));
          p.oval(x0 + 15 + i * 22, y - 30, 9, 4, '#fff6e0');
          for (let k = 0; k < 3; k++) p.rect(x0 + 6 + i * 22, y - 24 + k * 8, 18, 2, 'rgba(60,40,80,0.35)');
        } else spines(p, x0 + 4, x0 + 244, y, 36, ['#e9b95c', '#c4544a', '#4f8a8a', '#e9e2cc', '#6a5a9a', '#2c3672'], rng);
        p.shelf(x0, y, 248, '#8a623c');
      }
    }
    // The long table, a binder at it under a green lamp.
    p.person(610, 252, 24, '#c9a27a', '#e8bd9a', '#5a2f1a');
    p.rect(310, 246, 410, 12, '#b07d4a');
    p.rect(320, 258, 390, 46, '#3a2618');
    for (let i = 0; i < 6; i++) p.rect(336 + (i % 3) * 5, 240 - i * 6, 70, 5, ['#e9e2cc', '#c4544a', '#e9b95c'][i % 3]!);
    p.glow(486, 236, 90, '255,226,150', 0.6);
    p.line('#d9a94e', 3, 486, 246, 486, 214);
    p.poly('#2f7a58', 462, 216, 510, 216, 502, 202, 470, 202);
    for (const x of [160, 864]) p.pendant(x, 30, 13, '#e9b95c');
    p.dusk(0.55);
  },
  nori(p, rng) {
    p.fade(0, 0, 1024, 304, '#8a603c', '#3e2716');
    for (let x = 0; x < 1024; x += 26) p.rect(x, 0, 3, 304, 'rgba(30,14,6,0.45)');
    // The dishes, each on its own slat of wood.
    for (let i = 0; i < 12; i++) {
      p.rect(42 + i * 24, 48, 18, 96, '#ead2a0');
      for (let k = 0; k < 5; k++) p.rect(47 + i * 24, 58 + k * 16, rng.int(5, 9), rng.int(5, 10), '#2a1c14');
    }
    // The noren over the kitchen's door.
    p.rect(420, 40, 190, 230, '#130d0a');
    p.glow(515, 200, 110, '255,170,80', 0.4);
    for (let i = 0; i < 4; i++) {
      p.poly('#24427a', 422 + i * 47, 44, 466 + i * 47, 44, 465 + i * 47, 124 + (i % 2) * 6, 424 + i * 47, 128 - (i % 2) * 6);
      p.disc(444 + i * 47, 86, 13, '#f4ede0');
      p.disc(444 + i * 47, 86, 8, i === 1 ? '#c8372d' : '#24427a');
    }
    p.line('#1a0f08', 5, 410, 42, 622, 42);
    for (let s = 0; s < 2; s++) {
      for (let x = 672; x < 990; x += 21) {
        if ((x + s) % 5) bottle(p, x, 98 + s * 56, 44, rng.pick(['#2f5a48', '#e7e2d0', '#5a3a22', '#7fa6a8']), rng.pick(['#f4ede0', '#c8372d', '#e9c98c']));
        else p.oval(x, 86 + s * 56, 9, 12, '#d8cdb8');
      }
      p.shelf(656, 98 + s * 56, 340, '#6d4526');
    }
    // The bar: two at work behind it, the case of fish on it, and the evening's guests from behind.
    p.person(330, 240, 26, '#f4ede0', '#d9a582', '#18110e');
    p.rect(302, 158, 56, 7, '#24427a');
    p.person(776, 240, 26, '#f4ede0', '#e8bd9a', '#18110e');
    p.rect(748, 158, 56, 7, '#c8372d');
    p.fade(130, 206, 520, 30, '#cfe6e4', '#7fa6a8');
    for (let i = 0; i < 24; i++) p.rect(140 + i * 21, 218, 17, 12, ['#ef7a54', '#f3b9a4', '#c8372d', '#f4ede0', '#e9a94a'][i % 5]!);
    p.rect(0, 234, 1024, 12, '#dcb176');
    p.rect(0, 246, 1024, 58, '#3a2415');
    for (const [i, x] of [120, 210, 560, 650, 910].entries()) p.person(x, 312, 25, ...FOLK[(i + 1) % 4]!);
    for (const x of [90, 262, 690, 900]) {
      p.glow(x, 40, 120, '255,150,70', 0.55);
      p.oval(x, 34, 25, 30, '#f7a24a');
      for (let k = -2; k < 3; k++) p.oval(x, 34 + k * 10, 25 * Math.sqrt(1 - (k * k) / 9), 1.3, '#b8501e');
      p.rect(x - 11, 2, 22, 5, '#1a0f08');
    }
    p.dusk(0.6);
  },
  records(p, rng) {
    p.fade(0, 0, 1024, 304, '#4b2a5e', '#23122e');
    p.glow(512, 60, 330, '255,70,120', 0.4);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) {
      p.rect(34 + i * 60, 50 + r * 62, 56, 56, 'rgba(0,0,0,0.5)');
      sleeve(p, 30 + i * 60, 46 + r * 62, 54, rng.int(0, 5));
    }
    // The wave in neon, over the counter.
    for (const [w, c] of [[13, 'rgba(255,60,110,0.3)'], [6, '#ff5c86'], [2, '#ffe2ea']] as const) {
      const pts: number[] = [];
      for (let i = 0; i <= 40; i++) pts.push(504 + i * 8, 92 - Math.sin(i * 0.52) * 22 * (1 - i / 60));
      p.line(c, w, ...pts);
    }
    p.text('COVE', 664, 148, 40, 200, '#ffd34d', DISPLAY);
    for (let s = 0; s < 3; s++) {
      for (let x = 872; x < 1000; x += 4) p.rect(x, 62 + s * 52, 3, 40, rng.pick(['#e9dfc4', '#e4513b', '#1d6f86', '#f0b62e', '#141418', '#7cc4b8']));
      p.shelf(864, 102 + s * 52, 142, '#7a4a30');
    }
    // Browsers over the bins, a clerk and a deck.
    p.person(640, 246, 24, '#1d6f86', '#e8bd9a', '#c0522e');
    p.rect(540, 232, 230, 10, '#c98a4c');
    p.rect(548, 242, 214, 62, '#4a2a1c');
    p.rect(704, 220, 50, 12, '#16141a');
    p.oval(724, 219, 17, 4, '#3a3640');
    p.person(180, 292, 27, ...FOLK[0]!);
    p.person(396, 292, 26, ...FOLK[2]!);
    for (let b = 0; b < 4; b++) {
      const x = 24 + b * 126;
      for (let i = 0; i < 22; i++) p.rect(x + 5 + i * 5, 244 + (i % 3) * 3, 4, 26, rng.pick(['#e9dfc4', '#e4513b', '#1d6f86', '#f0b62e', '#5b3a7a', '#7cc4b8']));
      p.rect(x, 264, 118, 40, '#a8713f');
      p.rect(x, 264, 118, 3, '#d9a468');
      p.text(['JAZZ', 'DUB', 'SOUL', 'LOCAL'][b]!, x + 59, 284, 17, 90, '#2b1836', DISPLAY);
    }
    for (const x of [116, 330, 900]) p.pendant(x, 26, 14, '#ffd34d', '255,190,130');
    p.dusk(0.6);
  },
  hotel(p, rng) {
    p.fade(0, 0, 1024, 304, '#7a2c2a', '#4a1a1c');
    for (let x = 0; x < 1024; x += 32) for (let y = 8; y < 180; y += 32) p.poly('rgba(224,164,92,0.22)', x + 16, y, x + 24, y + 12, x + 16, y + 24, x + 8, y + 12);
    p.fade(0, 188, 1024, 116, '#5b3420', '#2a170f');
    for (let x = 6; x < 1024; x += 64) p.rect(x, 198, 52, 90, 'rgba(0,0,0,0.22)');
    p.rect(0, 184, 1024, 6, '#c08a4a');
    // The stair and its red runner.
    for (let i = 0; i < 10; i++) {
      p.rect(40 + i * 21, 270 - i * 22, 250 - i * 21, 24, i % 2 ? '#8a5a34' : '#a06c40');
      p.rect(100 + i * 17, 270 - i * 22, 96 - i * 4, 22, i % 2 ? '#a32a2c' : '#8c2226');
    }
    p.line('#e8bf72', 5, 36, 232, 250, 20);
    for (let i = 0; i < 9; i++) p.line('#e8bf72', 2, 46 + i * 23, 268 - i * 24, 46 + i * 23, 224 - i * 23);
    // Reception: the keys in their holes, the clock, the night clerk.
    p.rect(404, 58, 268, 120, '#3a2012');
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
      p.rect(412 + i * 29, 66 + r * 28, 24, 22, '#1c0f08');
      if (rng.chance(0.7)) p.rect(421 + i * 29, 70 + r * 28, 4, 13, '#f0c766');
      if (rng.chance(0.3)) p.rect(415 + i * 29, 80 + r * 28, 18, 7, '#efe6d0');
    }
    p.person(540, 236, 25, '#1f2a3c', '#b07a55', '#1c1512');
    p.rect(536, 178, 8, 14, '#c0322e');
    p.rect(388, 226, 300, 12, '#e0b77a');
    p.rect(396, 238, 284, 66, '#4a2817');
    for (let i = 0; i < 4; i++) p.rect(406 + i * 68, 248, 56, 46, '#6b3d22');
    p.poly('#d9a94e', 618, 226, 638, 226, 634, 214, 622, 214);
    p.disc(538, 34, 19, '#d9a94e');
    p.disc(538, 34, 16, '#f6efdc');
    p.line('#2a170f', 2.4, 538, 34, 538, 22);
    p.line('#2a170f', 2.4, 538, 34, 547, 38);
    // The lobby bar.
    p.rect(752, 52, 232, 140, '#20100c');
    p.fade(760, 60, 216, 124, '#a8763c', '#4c2c18');
    for (let s = 0; s < 2; s++) {
      for (let x = 772; x < 970; x += 15) bottle(p, x, 112 + s * 58, 40, rng.pick(['#7a3a1c', '#2f5a48', '#c98a3c', '#dfe3dc']), '#efe6d0');
      p.shelf(760, 112 + s * 58, 216, '#8a5a34');
    }
    p.person(860, 240, 24, '#ece5d6', '#8a5a40', '#14100e');
    p.rect(736, 232, 264, 9, '#c98f58');
    p.rect(744, 241, 250, 63, '#3a1d14');
    // The chandelier.
    p.glow(350, 40, 230, '255,205,130', 0.6);
    p.line('#d9a94e', 3, 350, 0, 350, 34);
    for (const [r, y, n] of [[52, 40, 9], [30, 60, 6]] as const) for (let i = 0; i < n; i++) {
      p.disc(350 - r + (2 * r * i) / (n - 1), y, 4.5, '#fff3cf');
      p.poly('#f6dca6', 347 - r + (2 * r * i) / (n - 1), y + 6, 353 - r + (2 * r * i) / (n - 1), y + 6, 350 - r + (2 * r * i) / (n - 1), y + 19);
    }
    for (const x of [712, 1002]) {
      p.glow(x, 110, 80, '255,205,130', 0.6);
      p.poly('#f8dda0', x - 11, 116, x + 11, 116, x + 7, 98, x - 7, 98);
    }
    p.dusk(0.55);
  },
  coffee(p, rng) {
    p.fade(0, 0, 1024, 304, '#dfe6e0', '#a9b9b4');
    for (let y = 40; y < 200; y += 16) for (let x = 0; x < 640; x += 32) p.rect(x + ((y - 40) % 32 ? 16 : 0), y, 30, 14, `hsl(${rng.int(186, 198)},${rng.int(18, 34)}%,${rng.int(62, 80)}%)`);
    for (const [i, x] of [40, 232, 424].entries()) {
      p.rect(x, 48, 176, 92, '#1f3038');
      p.text(['ESPRESSO', 'SLOW BAR', 'TO EAT'][i]!, x + 88, 64, 19, 150, '#f2ecdd', DISPLAY);
      [['flat white  4.5', 'cortado  4', 'mocha  5.5'], ['pour over  5', 'cold drift  5', 'london fog  5'], ['nanaimo bar  4', 'date scone  4', 'sea-salt cookie  3']][i]!.forEach((t, k) => p.text(t, x + 88, 86 + k * 18, 15, 160, k % 2 ? '#e8b48e' : '#dfe6e0', `italic ${SERIF}`));
    }
    p.shelf(30, 186, 580, '#a87848');
    for (let i = 0; i < 26; i++) {
      p.rect(44 + i * 21, 172, 14, 13, ['#f2ecdd', '#3a7d96', '#d9805a'][i % 3]!);
      p.ring(59 + i * 21, 178, 3.5, 2, ['#f2ecdd', '#3a7d96', '#d9805a'][i % 3]!);
    }
    // The painted wave behind the tables.
    p.fade(640, 0, 384, 250, '#f1d9b8', '#e6b08c');
    p.disc(880, 82, 34, '#fbeecb');
    for (const [k, c] of ['#8fc2c8', '#3a7d96', '#22506a'].entries()) {
      const pts = [640, 250];
      for (let i = 0; i <= 24; i++) pts.push(640 + i * 16, 128 + k * 34 - Math.sin(i * 0.5 + k * 1.7) * (16 - k * 3));
      p.poly(c, ...pts, 1024, 250);
    }
    // The bar, the machine, the queue.
    p.person(150, 238, 25, '#d9805a', '#e8bd9a', '#6a3a1e');
    p.person(454, 238, 25, '#22506a', '#8a5a40', '#14100e');
    p.rect(230, 184, 156, 44, '#cfd4d5');
    p.rect(230, 184, 156, 9, '#f3f5f5');
    p.rect(242, 200, 132, 8, '#d9805a');
    for (let i = 0; i < 3; i++) {
      p.rect(254 + i * 44, 208, 20, 9, '#2a2d2f');
      p.rect(259 + i * 44, 218, 11, 10, '#f2ecdd');
    }
    p.glow(300, 170, 60, '255,255,255', 0.2);
    p.rect(20, 228, 600, 11, '#c08a54');
    p.rect(28, 239, 584, 65, '#2f6379');
    for (let x = 36; x < 606; x += 18) p.rect(x, 246, 13, 58, '#3a7890');
    p.fade(490, 200, 116, 28, '#f7f1dd', '#d9c79e');
    heap(p, 496, 227, 104, 8, ['#c98a4c', '#a8622e', '#e2b06a'], rng, 0.7);
    for (const [i, x] of [700, 772, 930].entries()) p.person(x, 282, 25, ...FOLK[(i * 2 + 1) % 4]!);
    p.rect(660, 268, 330, 8, '#8a5c36');
    p.fade(640, 276, 384, 28, '#6d4b33', '#3a2618');
    for (const x of [84, 262, 440, 720, 900]) p.pendant(x, 24, 16, '#d9805a');
    p.dusk(0.42);
  },
  plants(p, rng) {
    p.fade(0, 0, 1024, 304, '#cfe0d2', '#5f7f5c');
    // The glasshouse beyond: white bars, leaves against its panes.
    for (let i = 0; i < 70; i++) p.oval(rng.int(0, 1024), rng.int(40, 230), rng.int(20, 62), rng.int(10, 30), rng.pick(['#4f8a52', '#6da35f', '#35683f', '#8dbb74', '#2c5836']), rng.range(-1.2, 1.2));
    for (let x = 0; x <= 1024; x += 128) p.rect(x - 3, 0, 6, 250, '#eef2ea');
    for (const y of [66, 150]) p.rect(0, y, 1024, 4, '#eef2ea');
    for (let i = 0; i < 8; i++) {
      const [x, y] = [64 + i * 128, 30 + (i % 3) * 18];
      p.line('#5a4a34', 1.5, x, 0, x - 14, y);
      p.line('#5a4a34', 1.5, x, 0, x + 14, y);
      for (let k = 0; k < 18; k++) {
        const a = rng.range(-28, 28);
        p.line(k % 3 ? '#3b7a45' : '#7fb767', 3, x + a * 0.4, y + 6, x + a, y + rng.int(24, 78));
      }
      p.poly(['#c9683f', '#e9e2cc', '#3a7d96'][i % 3]!, x - 17, y, x + 17, y, x + 11, y + 20, x - 11, y + 20);
    }
    for (let s = 0; s < 2; s++) for (const x0 of [30, 690]) {
      const y = 196 + s * 54;
      for (let i = 0; i < 6; i++) plant(p, x0 + 28 + i * 50, y, rng.int(48, 72), rng.pick(['#c9683f', '#e9e2cc', '#4f6f78', '#d9a24e']), rng.pick(['#3b7a45', '#5f9a4e', '#2c5f43']), rng.pick(['broad', 'spike', 'fern', 'bloom'] as const), rng, rng.pick(['#e8788a', '#f0b62e', '#f6f0ea', '#b084cf']));
      p.shelf(x0, y, 304, '#9a7348');
    }
    // The bench where bunches are tied.
    p.person(520, 250, 26, '#5b7a62', '#d9a582', '#8a3f22');
    p.poly('#3f6b52', 496, 250, 500, 206, 540, 206, 544, 250);
    p.rect(380, 246, 268, 10, '#c9a06a');
    p.rect(390, 256, 248, 48, '#3f3626');
    for (let i = 0; i < 30; i++) p.disc(400 + rng.int(0, 80), 212 + rng.int(0, 30), rng.int(4, 8), rng.pick(['#e8788a', '#f6f0ea', '#f0b62e', '#c7486a']));
    p.rect(600, 214, 26, 32, '#c9b48a');
    for (const x of [190, 512, 834]) p.glow(x, 20, 190, '255,240,190', 0.4);
    p.dusk(0.5);
  },
  print(p, rng) {
    p.fade(0, 0, 1024, 304, '#f1ebdd', '#c8bfa9');
    for (let i = 0; i < 7; i++) {
      const x = 34 + i * 98;
      p.rect(x - 2, 46, 84, 114, 'rgba(60,40,20,0.35)');
      poster(p, x, 42, 74, 104, i, rng);
      p.glow(x + 37, 34, 60, '255,240,210', 0.35);
    }
    // Wet prints in the drying rack.
    p.rect(752, 40, 240, 190, '#3c4a50');
    for (let i = 0; i < 12; i++) {
      p.rect(760, 52 + i * 15, 224, 2, '#aeb8ba');
      p.rect(772 + (i % 3) * 8, 47 + i * 15, 190, 4, ['#ef5a3c', '#f0b62e', '#164a6b', '#7cc4b8'][i % 4]!);
    }
    p.fade(0, 196, 1024, 108, '#7c6a50', '#33291e');
    // The press: its great wheel, its bed, a sheet going through.
    p.rect(300, 232, 330, 16, '#22313a');
    p.rect(320, 248, 22, 56, '#1a252c');
    p.rect(588, 248, 22, 56, '#1a252c');
    p.rect(430, 180, 96, 56, '#2d5468');
    p.oval(478, 206, 40, 20, '#456f84');
    p.ring(560, 210, 44, 8, '#ef5a3c');
    for (let k = 0; k < 4; k++) p.line('#ef5a3c', 5, 560 - Math.cos(k * 0.785) * 40, 210 - Math.sin(k * 0.785) * 40, 560 + Math.cos(k * 0.785) * 40, 210 + Math.sin(k * 0.785) * 40);
    p.poly('#fbf6e8', 304, 230, 430, 218, 430, 226, 312, 236);
    p.person(378, 300, 27, '#164a6b', '#e8bd9a', '#2a1c16');
    p.poly('#d9cba8', 356, 300, 360, 250, 396, 250, 400, 300);
    // Ink by the tin, the desk.
    p.rect(40, 244, 210, 9, '#b58a58');
    p.rect(48, 253, 194, 51, '#5b4430');
    for (let i = 0; i < 9; i++) {
      p.rect(50 + i * 22, 226, 17, 18, '#c5cbcc');
      p.rect(50 + i * 22, 230, 17, 9, ['#ef5a3c', '#164a6b', '#f0b62e', '#7cc4b8', '#1b1e22', '#e8788a'][i % 6]!);
    }
    p.person(700, 290, 25, ...FOLK[3]!);
    for (const x of [170, 480, 800]) {
      p.rect(x - 80, 10, 160, 6, '#fffdf2');
      p.glow(x, 18, 190, '255,250,235', 0.26);
    }
    p.dusk(0.42);
  },
  bank(p, rng) {
    p.fade(0, 0, 1024, 304, '#d8d2c2', '#8f8876');
    for (let y = 30; y < 230; y += 50) for (let x = 0; x < 1024; x += 100) {
      p.rect(x + ((y - 30) % 100 ? 50 : 0), y, 98, 48, `hsl(42,${rng.int(12, 20)}%,${rng.int(64, 74)}%)`);
      p.line('rgba(120,110,96,0.4)', 1, x + rng.int(0, 90), y + 4, x + rng.int(0, 90), y + 26, x + rng.int(0, 90), y + 44);
    }
    // The vault, its door swung to.
    p.disc(174, 134, 96, '#3d4447');
    p.disc(174, 134, 88, '#a9b0b1');
    p.disc(174, 134, 72, '#7f888a');
    p.ring(174, 134, 80, 3, '#5b6365');
    for (let i = 0; i < 16; i++) p.disc(174 + Math.cos((i * Math.PI) / 8) * 80, 134 + Math.sin((i * Math.PI) / 8) * 80, 4.5, '#e9ecec');
    for (let i = 0; i < 5; i++) p.line('#d9b15e', 6, 174, 134, 174 + Math.cos(i * 1.2566 - 1.57) * 40, 134 + Math.sin(i * 1.2566 - 1.57) * 40);
    p.ring(174, 134, 40, 5, '#d9b15e');
    p.disc(174, 134, 11, '#f0d390');
    // The tellers behind their brass.
    p.rect(340, 60, 560, 160, '#3e2a1c');
    for (let i = 0; i < 4; i++) {
      const x = 352 + i * 137;
      p.fade(x, 82, 124, 126, '#f0d9a4', '#a98550');
      if (i !== 2) p.person(x + 62, 212, 23, ['#27343c', '#f0ece2', '', '#5a3242'][i]!, FOLK[i]![1], FOLK[i]![2]);
      else p.text('NEXT WINDOW', x + 62, 150, 17, 100, '#3e2a1c');
      for (let k = 0; k <= 8; k++) p.rect(x + k * 15.3, 82, 2.4, 126, '#d9b15e');
      p.rect(x, 74, 124, 9, '#d9b15e');
      p.text(String(i + 1), x + 62, 67, 13, 20, '#f0d390', SERIF);
    }
    p.rect(328, 212, 584, 12, '#efece2');
    p.rect(336, 224, 568, 80, '#5b6365');
    for (let i = 0; i < 6; i++) p.rect(346 + i * 94, 232, 80, 60, '#6d7678');
    for (const x of [296, 938]) {
      p.fade(x - 21, 28, 42, 276, '#efece2', '#a7a294');
      for (const k of [-13, -4, 5, 14]) p.rect(x + k, 40, 2, 264, 'rgba(70,64,52,0.4)');
      p.rect(x - 28, 26, 56, 13, '#f4f1e6');
    }
    p.disc(620, 34, 22, '#a8863e');
    p.disc(620, 34, 18, '#fbf8ec');
    p.line('#22282a', 2.6, 620, 34, 620, 21);
    p.line('#22282a', 2.6, 620, 34, 611, 40);
    p.person(480, 296, 27, ...FOLK[0]!);
    p.person(744, 296, 26, ...FOLK[2]!);
    for (const x of [174, 414, 826]) {
      p.glow(x, 30, 190, '255,226,170', 0.36);
      p.oval(x, 22, 30, 11, '#fff6dc');
      p.rect(x - 1.5, 0, 3, 12, '#a8863e');
    }
    p.dusk(0.46);
  },
  outfitter(p, rng) {
    p.fade(0, 0, 1024, 304, '#a8794a', '#5a3a22');
    for (let y = 0; y < 230; y += 23) p.rect(0, y, 1024, 2, 'rgba(50,26,10,0.5)');
    // Boats on the wall.
    for (const [i, c] of ['#e0702f', '#2b7f8e', '#e8c23c'].entries()) {
      p.oval(232, 66 + i * 45, 196, 15, c);
      p.oval(232, 61 + i * 45, 188, 8, 'rgba(255,255,255,0.2)');
      p.oval(232, 64 + i * 45, 32, 8, '#1a1512');
      for (const x of [110, 354]) p.rect(x, 48 + i * 45, 5, 36, '#2a1a10');
    }
    // The map of the inlet in contours.
    p.rect(464, 40, 190, 128, '#f1e6c8');
    for (let i = 0; i < 6; i++) p.ring(536, 100, 12 + i * 10, 1.4, '#7a9a6a', 0.2 * i, 5.2 + i * 0.15);
    p.poly('#8fc2c8', 596, 40, 654, 40, 654, 168, 560, 168, 604, 120);
    p.line('#e0702f', 2.4, 486, 152, 512, 124, 520, 98, 548, 88, 570, 62);
    p.text('THE GRIND', 520, 54, 13, 90, '#23402f', DISPLAY);
    rail(p, 700, 1000, 52, 98, ['#e0702f', '#23402f', '#2b7f8e', '#e8c23c', '#8a2f3a', '#3b4a66'], rng);
    p.shelf(692, 172, 316, '#7a4f2c');
    for (let i = 0; i < 8; i++) {
      p.poly(['#4a3423', '#a8622e', '#33413a'][i % 3]!, 706 + i * 38, 171, 706 + i * 38, 150, 720 + i * 38, 150, 722 + i * 38, 160, 737 + i * 38, 164, 737 + i * 38, 171);
    }
    p.fade(0, 228, 1024, 76, '#4a301e', '#201409');
    // A pitched tent, its lamp lit; a clerk with ropes.
    p.glow(430, 250, 130, '255,190,90', 0.55);
    p.poly('#e0702f', 320, 300, 430, 176, 540, 300);
    p.poly('#b8501e', 430, 176, 540, 300, 470, 300);
    p.poly('#ffdf94', 398, 300, 430, 210, 462, 300);
    p.person(640, 262, 25, '#8a2f3a', '#b07a55', '#1c1512');
    p.rect(574, 252, 190, 10, '#c9955a');
    p.rect(582, 262, 174, 42, '#3a2415');
    for (let i = 0; i < 4; i++) p.ring(800 + i * 54, 240, 17, 7, ['#e0702f', '#e8c23c', '#2b7f8e', '#f1e6c8'][i]!);
    for (let i = 0; i < 4; i++) {
      p.poly(['#23402f', '#3b4a66', '#8a2f3a', '#e8c23c'][i]!, 30 + i * 66, 290, 26 + i * 66, 232, 40 + i * 66, 214, 66 + i * 66, 214, 80 + i * 66, 232, 76 + i * 66, 290);
      p.rect(36 + i * 66, 250, 34, 24, 'rgba(0,0,0,0.3)');
      p.rect(50 + i * 66, 216, 5, 70, '#d9c79e');
    }
    for (const x of [232, 560, 850]) p.pendant(x, 26, 17, '#23402f');
    p.dusk(0.56);
  },
  market(p, rng) {
    p.fade(0, 0, 1024, 304, '#7a5a3a', '#33221a');
    for (let x = 0; x <= 1024; x += 146) p.rect(x - 4, 0, 8, 304, '#3f5f5c');
    // The stalls down the hall, each under its board.
    for (const [i, [name, c]] of ([['FISH', '#1d6f86'], ['BREAD', '#b8692e'], ['CHEESE', '#d9a53a'], ['GREENS', '#4f7a3a'], ['HONEY', '#a8502a']] as const).entries()) {
      const x = 12 + i * 204;
      p.fade(x, 82, 188, 120, '#d9b27a', '#6d4b30');
      p.rect(x, 48, 188, 32, c);
      p.text(name, x + 94, 65, 24, 160, '#fff0cf', DISPLAY);
      for (let k = 0; k < 9; k++) p.poly(k % 2 ? '#fff0cf' : c, x + k * 20.9, 80, x + (k + 1) * 20.9, 80, x + (k + 1) * 20.9, 96, x + (k + 0.5) * 20.9, 102, x + k * 20.9, 96);
      if (i === 0) for (let k = 0; k < 3; k++) {
        p.line('#2a2d2f', 2, x + 34 + k * 56, 100, x + 34 + k * 56, 116);
        salmon(p, x + 10 + k * 56, 124, 50);
      } else if (i === 1) heap(p, x + 14, 176, 160, 14, ['#c98a4c', '#a8622e', '#e2b06a'], rng, 0.62);
      else if (i === 2) for (let k = 0; k < 6; k++) {
        p.rect(x + 14 + (k % 3) * 54, 128 + Math.floor(k / 3) * 30, 46, 20, ['#f0c94e', '#f7e6b0', '#c9542e'][k % 3]!);
        p.oval(x + 37 + (k % 3) * 54, 128 + Math.floor(k / 3) * 30, 23, 5, '#fff3cf');
      } else if (i === 3) for (let k = 0; k < 24; k++) p.oval(x + 20 + (k % 8) * 21, 134 + Math.floor(k / 8) * 20, 13, 10, rng.pick(['#5f9a4e', '#86b85a', '#3b7a45', '#a33a58']));
      else for (let k = 0; k < 14; k++) {
        p.rect(x + 14 + (k % 7) * 24, 122 + Math.floor(k / 7) * 34, 18, 24, rng.pick(['#e8a52e', '#c9731c', '#f0c14e']));
        p.rect(x + 14 + (k % 7) * 24, 118 + Math.floor(k / 7) * 34, 18, 5, '#e9dfc4');
      }
      p.person(x + 94, 214, 22, ['#f0ece2', '#c96f33', '#27343c', '#4f7a3a', '#8a2f3a'][i]!, FOLK[i % 4]![1], FOLK[(i + 1) % 4]![2]);
      p.rect(x, 204, 188, 9, '#e0b77a');
      p.fade(x, 213, 188, 60, c, '#1c1512');
      p.pendant(x + 94, 24, 17, '#e2483a');
    }
    p.fade(0, 262, 1024, 42, '#3a2a20', '#1a1210');
    for (const [i, x] of [70, 236, 330, 560, 700, 916].entries()) p.person(x, 306, 26, ...FOLK[(i * 3) % 4]!);
    p.dusk(0.5);
  },
  bakery(p, rng) {
    p.fade(0, 0, 512, 304, '#e9c490', '#a8693a');
    p.rect(26, 54, 170, 150, '#7c4a30');
    for (let y = 54; y < 204; y += 12) for (let x = 26; x < 190; x += 24) p.rect(x + ((y - 54) % 24 ? 0 : 6), y, 22, 10, rng.pick(['#9a5a38', '#8a4c30', '#a8683f']));
    p.oval(112, 150, 56, 44, '#1a0d08');
    p.rect(56, 150, 112, 40, '#1a0d08');
    p.glow(112, 164, 90, '255,130,40', 0.95);
    for (const x of [84, 112, 140]) p.oval(x, 176, 15, 8, '#d98a44');
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < 6; i++) {
        p.oval(246 + i * 42, 84 + s * 48, 19, 13, rng.pick(['#c07a3a', '#a8622e', '#d9964e']));
        for (const k of [-7, 0, 7]) p.line('#f3d9a4', 2, 243 + i * 42 + k, 78 + s * 48, 249 + i * 42 + k, 88 + s * 48);
      }
      p.shelf(220, 96 + s * 48, 272, '#7a4a28');
    }
    p.person(214, 252, 25, '#f6efdc', '#e8bd9a', '#f6efdc');
    p.person(410, 252, 24, '#c96f33', '#8a5a40', '#1c1512');
    p.rect(0, 238, 512, 10, '#d9a468');
    p.fade(0, 248, 512, 56, '#7a4422', '#331a0e');
    p.text('warm till noon', 330, 226, 22, 200, '#6a3419', `italic ${SERIF}`);
    for (const x of [120, 300, 440]) p.pendant(x, 24, 15, '#6a3419');
    p.dusk(0.5);
  },
  books(p, rng) {
    p.rect(0, 0, 512, 304, '#22180f');
    for (let b = 0; b < 4; b++) {
      for (let s = 0; s < 5; s++) {
        spines(p, 10 + b * 128, 126 + b * 128, 62 + s * 48, 38, BOOKS, rng);
        p.shelf(6 + b * 128, 62 + s * 48, 122, '#7a4f2c');
      }
      p.rect(b * 128, 0, 9, 304, '#5b3a20');
    }
    // The ladder, a reader in the corner, the shop's fox asleep.
    for (const x of [292, 330]) p.line('#c9955a', 5, x, 290, x + 26, 10);
    for (let i = 0; i < 8; i++) p.line('#c9955a', 4, 295 + i * 3, 266 - i * 32, 331 + i * 3, 266 - i * 32);
    p.person(170, 292, 27, '#a8502a', '#d9a582', '#2a1c16');
    p.poly('#f3e6c4', 144, 252, 170, 258, 170, 238, 148, 232);
    p.poly('#e9d8ae', 170, 258, 196, 252, 192, 232, 170, 238);
    p.rect(380, 252, 132, 8, '#a8713f');
    p.oval(442, 240, 32, 13, '#dd7a34');
    p.oval(414, 244, 13, 9, '#e8924e');
    p.poly('#dd7a34', 406, 238, 409, 226, 416, 236);
    p.oval(468, 246, 15, 6, '#f6ead0');
    p.glow(170, 200, 170, '255,200,120', 0.45);
    for (const x of [80, 200, 430]) p.pendant(x, 26, 15, '#2f7a58');
    p.dusk(0.55);
  },
  barber(p, rng) {
    p.fade(0, 0, 512, 304, '#e6e2d4', '#a8a692');
    for (let y = 150; y < 304; y += 17) for (let x = 0; x < 512; x += 17) p.rect(x, y, 16, 16, ((x + y - 150) / 17) % 2 ? '#1f3350' : '#dfe3e0');
    for (const x of [40, 210, 380]) {
      p.rect(x - 7, 46, 114, 114, '#8a5a34');
      p.fade(x, 53, 100, 100, '#bcd0d2', '#7f9a9c');
      p.poly('rgba(255,255,255,0.45)', x + 12, 53, x + 40, 53, x + 4, 120, x, 120, x, 82);
      for (let i = 0; i < 9; i++) p.disc(x + i * 12.5, 48, 3.5, '#fff6d8');
      p.glow(x + 50, 60, 100, '255,240,205', 0.34);
      for (let i = 0; i < 5; i++) bottle(p, x + 14 + i * 18, 176, 24, rng.pick(['#3a8a8a', '#c9731c', '#7a2430', '#dfe3dc']), '#f0ece2');
      p.shelf(x - 8, 176, 116, '#6b4226');
    }
    for (const [i, x] of [90, 430].entries()) {
      p.rect(x - 34, 214, 68, 60, '#9c2a2c');
      p.rect(x - 40, 236, 80, 13, '#d5d8da');
      p.rect(x - 7, 274, 14, 30, '#c0c5c7');
      p.person(x, 262, 23, '#f4f1e6', FOLK[i]![1], FOLK[i]![2]);
    }
    p.person(162, 272, 26, '#1f3350', '#b07a55', '#1c1512');
    p.person(348, 272, 26, '#7a2430', '#e8bd9a', '#a8502a');
    p.dusk(0.44);
  },
  noodles(p, rng) {
    p.fade(0, 0, 512, 304, '#a3301f', '#4a130f');
    for (let x = 0; x < 512; x += 20) p.rect(x, 0, 2, 204, 'rgba(40,6,4,0.5)');
    p.rect(120, 78, 272, 130, '#160b08');
    p.fade(128, 84, 256, 118, '#c98a52', '#5a3019');
    // Steam, the pots, a cook pulling noodles.
    for (const x of [164, 340]) {
      for (let i = 0; i < 6; i++) p.oval(x + rng.int(-14, 14), 158 - i * 13, 14 + i * 4, 11, 'rgba(255,244,225,0.16)');
      p.rect(x - 26, 168, 52, 34, '#aeb4b5');
      p.rect(x - 26, 168, 52, 6, '#e3e7e7');
    }
    p.person(250, 206, 25, '#f4ede0', '#d9a582', '#f4ede0');
    for (let i = 0; i < 6; i++) {
      p.ring(250, 128 + i * 3, 38, 1.8, '#ffe9b4', 0.25, Math.PI - 0.25);
    }
    p.rect(112, 202, 288, 10, '#e0b06a');
    for (const [i, t] of ['BEEF', 'DAN DAN', 'CLAM'].entries()) {
      p.rect(18, 80 + i * 42, 84, 34, '#ffe3a1');
      p.text(t, 60, 98 + i * 42, 20, 74, '#7a1d18', DISPLAY);
      p.rect(410, 80 + i * 42, 84, 34, '#ffe3a1');
      p.text(['SESAME', 'SPICY', 'COLD'][i]!, 452, 98 + i * 42, 20, 74, '#7a1d18', DISPLAY);
    }
    p.rect(0, 252, 512, 9, '#d99a52');
    p.fade(0, 261, 512, 43, '#4a1f14', '#1c0a07');
    for (const [i, x] of [70, 160, 372, 452].entries()) p.person(x, 290, 25, ...FOLK[(i + 2) % 4]!);
    for (let i = 0; i < 6; i++) {
      const [x, y] = [46 + i * 84, 34 + (i % 2) * 12];
      p.glow(x, y, 80, '255,90,40', 0.6);
      p.oval(x, y, 24, 20, '#ef4a2c');
      for (const k of [-14, -5, 5, 14]) p.oval(x + k, y, 1.2, 18, '#b3271e');
      p.rect(x - 9, y - 22, 18, 5, '#ffc247');
      p.rect(x - 9, y + 18, 18, 5, '#ffc247');
      p.line('#ffc247', 2, x, y + 23, x, y + 38);
    }
    p.dusk(0.55);
  },
  vintage(p, rng) {
    p.fade(0, 0, 512, 304, '#f0c4b0', '#c48a80');
    for (let x = 0; x < 512; x += 44) for (let y = 14; y < 220; y += 44) {
      p.disc(x + (y % 88 > 30 ? 22 : 0), y, 6, 'rgba(200,72,106,0.35)');
      p.oval(x + 10 + (y % 88 > 30 ? 22 : 0), y + 8, 7, 3, 'rgba(70,120,80,0.35)', 0.7);
    }
    rail(p, 24, 236, 62, 118, ['#c7486a', '#e9b95c', '#3a7d96', '#f6efdc', '#5f7f4a', '#6a2742', '#e07a3f'], rng);
    rail(p, 286, 494, 62, 118, ['#2f4a7a', '#d9a24e', '#8a2f3a', '#7cc4b8', '#efe0c0', '#4a3a5a'], rng);
    p.oval(262, 146, 36, 62, '#d9a94e');
    p.oval(262, 146, 30, 56, '#cfd9d6');
    p.poly('rgba(255,255,255,0.5)', 244, 112, 262, 96, 244, 178, 236, 160);
    for (let i = 0; i < 9; i++) {
      p.oval(44 + i * 54, 34, 19, 5, ['#6a2742', '#c9955a', '#1f3350'][i % 3]!);
      p.oval(44 + i * 54, 28, 10, 9, ['#6a2742', '#c9955a', '#1f3350'][i % 3]!);
    }
    p.shelf(14, 39, 484, '#a8713f');
    p.rect(0, 220, 512, 84, '#8a5546');
    p.oval(256, 292, 210, 24, '#a83a4a');
    p.oval(256, 292, 176, 17, '#e9b95c');
    p.oval(256, 292, 152, 13, '#7a2a3a');
    p.person(388, 286, 26, '#5f7f4a', '#8a5a40', '#14100e');
    p.poly('#c7486a', 80, 296, 78, 236, 96, 216, 160, 216, 178, 236, 176, 296);
    p.rect(92, 252, 74, 28, '#dc6a86');
    for (const x of [120, 262, 400]) p.pendant(x, 58, 13, '#f6efdc');
    p.dusk(0.46);
  },
  optical(p, rng) {
    p.fade(0, 0, 512, 304, '#e4f0f1', '#a5bfc2');
    for (const x0 of [22, 330]) for (let s = 0; s < 5; s++) {
      p.rect(x0, 50 + s * 34, 160, 25, '#fbfdfd');
      p.glow(x0 + 80, 62 + s * 34, 70, '255,255,255', 0.25);
      for (let i = 0; i < 4; i++) {
        const [x, y, c] = [x0 + 16 + i * 40, 63 + s * 34, rng.pick(['#1b1e22', '#8a4a24', '#c0322e', '#1d7f8c', '#c9a24a'])];
        p.ring(x, y, 7, 2.6, c);
        p.ring(x + 17, y, 7, 2.6, c);
        p.line(c, 2, x + 7, y - 1, x + 10, y - 1);
      }
      p.rect(x0, 75 + s * 34, 160, 3, '#7f9a9c');
    }
    p.rect(206, 48, 100, 148, '#ffffff');
    p.rect(206, 48, 100, 148, 'rgba(255,250,220,0.5)');
    ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D'].forEach((t, i) => p.text(t, 256, 70 + i * 28 - i * i, 34 - i * 6, 90, '#14181a', SERIF));
    p.person(256, 262, 26, '#f6f8f8', '#8a5a40', '#14100e');
    p.person(410, 286, 25, ...FOLK[2]!);
    p.rect(150, 240, 212, 9, '#ffffff');
    p.rect(158, 249, 196, 55, '#1d7f8c');
    p.rect(158, 262, 196, 5, '#f6c944');
    for (const x of [100, 256, 412]) {
      p.oval(x, 16, 46, 7, '#ffffff');
      p.glow(x, 20, 130, '235,250,255', 0.4);
    }
    p.dusk(0.36);
  },
  gelato(p, rng) {
    p.fade(0, 0, 512, 304, '#fbe3dc', '#e3a8ac');
    for (let x = 0; x < 512; x += 32) p.rect(x, 0, 16, 206, 'rgba(255,255,255,0.35)');
    p.disc(110, 110, 58, '#7cc4b8');
    // The gull with a cone.
    p.oval(106, 124, 34, 20, '#ffffff', -0.25);
    p.disc(136, 96, 14, '#ffffff');
    p.poly('#f0b62e', 148, 94, 168, 100, 148, 103);
    p.disc(140, 93, 2.4, '#14181a');
    p.poly('#9fb0b5', 76, 128, 116, 108, 122, 128, 84, 142);
    p.poly('#d9964e', 160, 104, 176, 104, 168, 130);
    p.disc(168, 99, 10, '#f39aa8');
    for (let i = 0; i < 12; i++) {
      p.rect(214 + (i % 4) * 72, 52 + Math.floor(i / 4) * 40, 64, 32, ['#c7486a', '#2f8f8a', '#e8924e'][(i + Math.floor(i / 4)) % 3]!);
      p.text(['LEMON', 'SPRUCE', 'FIG', 'MAPLE', 'PLUM', 'SALT', 'MINT', 'HAZEL', 'CHERRY', 'YUZU', 'BASIL', 'COCOA'][i]!, 246 + (i % 4) * 72, 69 + Math.floor(i / 4) * 40, 17, 58, '#fff6ea', DISPLAY);
    }
    p.person(300, 236, 25, '#f6f8f8', '#d9a582', '#c0522e');
    p.poly('#c7486a', 284, 158, 316, 158, 310, 148, 290, 148);
    // The case: the tubs in their lit rows.
    p.fade(20, 196, 472, 48, '#ffffff', '#dbe9e8');
    for (let i = 0; i < 11; i++) heap(p, 28 + i * 42, 238, 38, 12, [['#f6e27a', '#a9c9a0', '#a8627a', '#d9a05a', '#8a4a7a', '#f2f4f2', '#9fe0c8', '#a8784a', '#e2445e', '#f3d35a', '#6d4030'][i]!], rng, 0.7);
    p.rect(14, 240, 484, 9, '#fff6ea');
    p.fade(14, 249, 484, 55, '#2f8f8a', '#17504e');
    for (let i = 0; i < 12; i++) p.disc(40 + i * 40, 276, 9, '#7cc4b8');
    for (const [i, x] of [90, 420].entries()) p.person(x, 306, 24, ...FOLK[i * 2 + 1]!);
    for (const x of [90, 256, 422]) p.pendant(x, 22, 15, '#c7486a', '255,225,205');
    p.dusk(0.38);
  },
  lobby(p, rng) {
    p.fade(0, 0, 512, 304, '#a98458', '#5a3f28');
    for (let x = 0; x < 512; x += 16) p.rect(x, 0, 4, 230, rng.pick(['#3a2616', '#4a3220', '#2e1d11']));
    // The painting over the desk: the inlet at dusk.
    p.rect(120, 48, 272, 108, '#17191a');
    p.fade(128, 56, 256, 92, '#e8a070', '#f6dca6');
    p.hills(128, 126, 256, 66, ['#7a7a96', '#4a5a7a', '#24384e'], rng);
    p.rect(128, 124, 256, 24, '#2f5a70');
    for (let i = 0; i < 9; i++) p.rect(rng.int(136, 340), 128 + i * 2, rng.int(10, 38), 1.4, '#f6dca6');
    p.glow(256, 46, 190, '255,215,150', 0.4);
    for (const x of [30, 420]) {
      p.rect(x, 60, 62, 176, '#8d9698');
      p.rect(x + 30, 60, 2.5, 176, '#3a4042');
      p.rect(x + 5, 60, 4, 176, '#c9d0d1');
      p.rect(x + 20, 46, 22, 10, '#14181a');
      p.text('▲', x + 31, 51, 9, 20, '#ffb04a');
    }
    p.person(256, 240, 25, '#1f2a3c', '#b07a55', '#1c1512');
    p.rect(156, 228, 200, 11, '#f0ece2');
    p.fade(156, 239, 200, 65, '#c9c4b4', '#6f6a5c');
    p.fade(0, 244, 156, 60, '#4c4438', '#1f1a15');
    p.fade(356, 244, 156, 60, '#4c4438', '#1f1a15');
    plant(p, 120, 300, 110, '#33383a', '#4f8a52', 'fern', rng);
    plant(p, 396, 300, 116, '#33383a', '#3b7a45', 'spike', rng);
    for (const x of [196, 256, 316]) {
      p.rect(x - 1, 0, 2, 22, '#14181a');
      p.disc(x, 30, 9, '#fff3cf');
      p.glow(x, 30, 90, '255,220,160', 0.45);
    }
    p.dusk(0.55);
  },
};

/** What stands in each window, cut out, on the sill's boards (y 144). */
const GOODS: Record<ShopId, Art> = {
  salt(p, rng) {
    for (const x0 of [30, 560]) {
      p.rect(x0, 104, 420, 40, '#7a4f2c');
      p.rect(x0, 104, 420, 4, '#c08a54');
      for (let i = 0; i < 90; i++) p.oval(x0 + rng.int(8, 412), rng.int(88, 106), rng.int(7, 14), rng.int(5, 9), rng.pick(['#dcebee', '#f4fbfb', '#b9d3d9', '#cfe3e8']), rng.range(-1, 1));
      salmon(p, x0 + 20, 82, 210);
      for (let i = 0; i < 7; i++) {
        const x = x0 + 252 + (i % 4) * 40 + (i > 3 ? 18 : 0);
        p.oval(x, i > 3 ? 76 : 90, 20, 12, '#6f7468', -0.2);
        p.oval(x, i > 3 ? 74 : 88, 15, 8, '#e9e4d6', -0.2);
        p.oval(x + 1, i > 3 ? 75 : 89, 9, 5, '#a9a79a', -0.2);
      }
      for (const u of [226, 244]) p.disc(x0 + u, 96, 11, '#f3cf3e');
    }
    // A crab between the two, pine in jars.
    p.oval(505, 122, 34, 20, '#d2572c');
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) p.line('#b8461f', 5, 505 + s * 26, 122 + k * 5, 505 + s * (44 - k * 4), 118 + k * 9, 505 + s * (48 - k * 4), 140);
      p.line('#d2572c', 7, 505 + s * 24, 112, 505 + s * 38, 96);
      p.oval(505 + s * 36, 90, 9, 12, '#e06a38', s * 0.4);
    }
    plant(p, 1000, 144, 118, '#dfe3dc', '#35683f', 'fern', rng);
  },
  bikes(p) {
    bicycle(p, 70, 144, 1.18, '#c0322e');
    bicycle(p, 470, 144, 1.18, '#7cc4b8', -1);
    bicycle(p, 590, 144, 1.18, '#f3efe4');
    p.rect(238, 120, 84, 24, '#c9954f');
    p.oval(280, 104, 32, 19, '#f0b62e');
    for (const k of [-12, 0, 12]) p.oval(280 + k, 100, 3.5, 10, '#1b1e22');
    p.poly('#f0b62e', 800, 144, 812, 40, 912, 40, 924, 144);
    p.text('RENT', 862, 70, 30, 90, '#1b1e22', DISPLAY);
    p.text('9 / HOUR', 862, 104, 22, 90, '#1b1e22', DISPLAY);
    for (const x of [962, 994]) p.ring(x, 114, 24, 9, '#1b1e22');
  },
  paper(p, rng) {
    for (const [i, x] of [30, 330, 700].entries()) for (let k = 0; k < 5; k++) {
      p.rect(x + (k % 2) * 7, 124 - k * 20, 104, 19, ['#c4544a', '#e9b95c', '#4f8a8a', '#e9e2cc', '#6a5a9a'][(k + i) % 5]!);
      p.rect(x + 88 + (k % 2) * 7, 124 - k * 20, 5, 19, 'rgba(0,0,0,0.35)');
    }
    for (const x of [176, 860]) {
      p.rect(x, 86, 44, 58, '#8fc2c8');
      for (let k = 0; k < 7; k++) p.line(['#c4544a', '#262a54', '#e9b95c', '#35683f'][k % 4]!, 5, x + 6 + k * 5, 90, x - 6 + k * 9, 32 + ((k * 13) % 24));
    }
    for (let i = 0; i < 4; i++) {
      p.rect(246 + i * 20 - (i % 2) * 4, 116, 17, 28, ['#1a1f45', '#6a2742', '#1f4a3c', '#22506a'][i]!);
      p.rect(250 + i * 20 - (i % 2) * 4, 107, 9, 10, '#d9a94e');
    }
    // The globe, and cranes folded out of paper.
    p.ring(540, 70, 46, 5, '#d9a94e', -1.2, 1.9);
    p.disc(540, 70, 40, '#4f8a9a');
    for (let i = 0; i < 9; i++) p.oval(540 + rng.int(-24, 24), 70 + rng.int(-24, 24), rng.int(6, 13), rng.int(4, 9), '#d6c78a');
    p.rect(535, 112, 10, 22, '#8a5a34');
    p.oval(540, 138, 30, 7, '#8a5a34');
    for (const [i, x] of [628, 936].entries()) for (let k = 0; k < 2; k++) {
      const [cx, cy, c] = [x + k * 40, 122 - k * 30, ['#f6e7bd', '#e8a0a4', '#f3efe4'][(i + k) % 3]!];
      p.poly(c, cx - 26, cy - 14, cx, cy + 14, cx + 6, cy - 30);
      p.poly('rgba(0,0,0,0.18)', cx - 26, cy - 14, cx, cy + 14, cx - 6, cy - 4);
      p.poly(c, cx, cy + 14, cx + 30, cy - 18, cx + 16, cy + 12);
      p.rect(cx - 3, cy + 10, 6, 146 - cy, '#5e3f28');
    }
  },
  nori(p, rng) {
    for (const x0 of [24, 380, 716]) {
      p.rect(x0, 122, 250, 10, '#c98f58');
      for (const x of [x0 + 20, x0 + 214]) p.rect(x, 132, 16, 12, '#8a5c36');
      for (let i = 0; i < 8; i++) {
        const x = x0 + 12 + i * 29;
        p.rect(x, 108, 24, 14, '#fbf8ec');
        if (i % 3 === 2) {
          p.rect(x, 96, 24, 26, '#16241c');
          p.oval(x + 12, 97, 11, 5, '#ef7a3a');
        } else {
          p.oval(x + 12, 106, 15, 7, ['#ef7a54', '#c8372d', '#f3d9c4'][i % 4 % 3]!);
          p.line('rgba(255,255,255,0.6)', 1.5, x + 4, 107, x + 10, 102);
        }
      }
    }
    for (const [i, x] of [300, 330, 652, 684, 990].entries()) bottle(p, x, 144, 104 - (i % 2) * 18, ['#2f5a48', '#dfe3dc', '#5a3a22'][i % 3]!, ['#f4ede0', '#c8372d'][i % 2]!);
    for (const x of [350, 970]) for (let k = 0; k < 3; k++) {
      p.rect(x + k * 7, 8 + k * 15, 5, 136, '#7a9a4a');
      p.oval(x + 14 + k * 5, 30 + k * 17, 15, 4, '#8db85a', -0.5);
      p.oval(x - 8 + k * 5, 48 + k * 17, 14, 4, '#5f8a3e', 0.5);
    }
    heap(p, 640, 144, 34, 7, ['#c8372d'], rng, 0.8);
  },
  records(p) {
    for (const [i, x] of [20, 128, 236, 690, 798].entries()) {
      p.poly('#7a4a30', x - 4, 144, x + 104, 144, x + 104, 134, x - 4, 134);
      vinyl(p, x + 66, 86, 46, ['#e4513b', '#ffd34d', '#7cc4b8'][i % 3]!);
      sleeve(p, x, 40, 94, (i * 5 + 2) % 6);
    }
    // The deck, its arm down, a speaker either side.
    p.rect(420, 114, 180, 30, '#8a5230');
    p.rect(420, 114, 180, 4, '#d9a468');
    p.oval(492, 112, 62, 11, '#131216');
    p.oval(492, 111, 20, 4, '#ffd34d');
    p.line('#d5d8da', 4, 584, 104, 562, 98, 522, 108);
    for (const x of [352, 616]) {
      p.rect(x, 48, 56, 96, '#241c22');
      p.disc(x + 28, 112, 21, '#4a424a');
      p.disc(x + 28, 112, 8, '#17131a');
      p.disc(x + 28, 70, 11, '#4a424a');
    }
    p.ring(946, 86, 34, 8, '#e4513b', Math.PI, Math.PI * 2);
    for (const x of [912, 980]) p.oval(x, 98, 11, 19, '#1b181e');
    p.rect(941, 52, 10, 92, '#8a5230');
    p.oval(946, 140, 30, 5, '#8a5230');
  },
  hotel(p, rng) {
    for (const x of [130, 700]) {
      p.poly('#8c2f32', x - 58, 144, x - 62, 76, x - 44, 30, x + 44, 30, x + 62, 76, x + 58, 144);
      p.rect(x - 40, 92, 80, 26, '#b0484a');
      for (const s of [-1, 1]) p.oval(x + s * 52, 90, 13, 16, '#a53c3f');
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4 - r; k++) p.disc(x - 27 + r * 9 + k * 18, 50 + r * 18, 2.6, '#5e1c20');
      p.rect(x - 52, 132, 10, 12, '#2a170f');
      p.rect(x + 42, 132, 10, 12, '#2a170f');
    }
    for (const x of [268, 846]) {
      p.rect(x - 40, 102, 80, 6, '#a06c40');
      p.rect(x - 3, 108, 6, 36, '#6b3d22');
      p.rect(x - 3, 62, 6, 40, '#d9a94e');
      p.poly('#f8dda0', x - 30, 64, x + 30, 64, x + 19, 22, x - 19, 22);
      p.poly('#fff3cf', x - 14, 64, x + 14, 64, x + 9, 30, x - 9, 30);
    }
    for (const [i, x] of [404, 470].entries()) {
      const h = 86 - i * 26;
      p.rect(x, 144 - h, 96, h, ['#7a4a2a', '#a8713f'][i]!);
      for (const k of [16, 72]) p.rect(x + k, 144 - h, 8, h, '#3a2012');
      p.ring(x + 48, 144 - h, 12, 5, '#3a2012', Math.PI, Math.PI * 2);
      p.rect(x + 34, 160 - h, 28, 16, ['#e9b95c', '#7cc4b8'][i]!);
    }
    for (const x of [606, 980]) plant(p, x, 144, 144, '#d9a94e', '#3b7a45', 'fern', rng);
  },
  coffee(p, rng) {
    p.rect(0, 84, 1024, 9, '#b98250');
    for (const x of [60, 330, 610, 900]) p.rect(x, 93, 12, 51, '#6b4a30');
    for (const [i, x] of [120, 260, 560, 760, 950].entries()) {
      p.rect(x, 62, 26, 22, ['#f2ecdd', '#d9805a', '#3a7d96'][i % 3]!);
      p.ring(x + 29, 71, 7, 4, ['#f2ecdd', '#d9805a', '#3a7d96'][i % 3]!);
      p.oval(x + 13, 84, 23, 4, '#fbf8ec');
      p.oval(x + 13, 62, 12, 3, '#5a3019');
    }
    for (const x of [410, 830]) {
      p.oval(x, 82, 40, 5, '#d5d8da');
      heap(p, x - 31, 80, 62, 9, ['#c98a4c', '#a8622e', '#e2b06a'], rng, 0.7);
      p.ring(x, 78, 37, 2.5, '#e9f2f2', Math.PI, Math.PI * 2);
      p.disc(x, 39, 4, '#e9f2f2');
    }
    p.poly('#2a2d2f', 640, 84, 652, 44, 718, 44, 726, 84);
    p.poly('#8fc2c8', 658, 79, 666, 50, 710, 50, 716, 79);
    for (let i = 0; i < 3; i++) p.poly(['#d9c79e', '#22506a', '#d9805a'][i]!, 176 + i * 24, 84, 178 + i * 24, 40, 196 + i * 24, 40, 198 + i * 24, 84);
    plant(p, 40, 84, 80, '#d9805a', '#5f9a4e', 'fern', rng);
    plant(p, 508, 84, 74, '#f2ecdd', '#4f8a52', 'broad', rng);
    for (const x of [150, 230, 470, 700, 860]) {
      p.rect(x, 116, 46, 8, '#d9805a');
      for (const k of [5, 37]) p.rect(x + k, 124, 4, 20, '#2a2d2f');
    }
  },
  plants(p, rng) {
    const kinds = ['broad', 'spike', 'bloom', 'fern'] as const;
    for (let i = 0; i < 13; i++) plant(p, 42 + i * 79, 144, 92 + ((i * 37) % 52), ['#c9683f', '#e9e2cc', '#3a6f86', '#d9a24e', '#6d5a4a'][i % 5]!, ['#3b7a45', '#6da35f', '#2c5f43', '#86a84e'][i % 4]!, kinds[(i * 3) % 4]!, rng, ['#e8788a', '#f6f0ea', '#f0b62e'][i % 3]!);
    for (const x of [280, 742]) {
      p.poly('#9aa5a6', x - 26, 92, x + 26, 92, x + 20, 144, x - 20, 144);
      for (let k = 0; k < 22; k++) {
        const [fx, fy] = [x + rng.int(-34, 34), rng.int(40, 88)];
        p.line('#4b7a42', 2, x, 96, fx, fy);
        p.disc(fx, fy, rng.int(6, 10), rng.pick(['#f0b62e', '#e8788a', '#f6f0ea', '#e07a3f', '#c7486a']));
      }
    }
  },
  print(p, rng) {
    for (const [i, x] of [40, 250, 640, 850].entries()) {
      p.line('#8a5c36', 5, x + 12, 144, x + 48, 0);
      p.line('#8a5c36', 5, x + 88, 144, x + 52, 0);
      poster(p, x, 6, 100, 122, [3, 4, 0, 5][i]!, rng);
      p.rect(x - 8, 132, 116, 6, '#8a5c36');
    }
    for (let i = 0; i < 5; i++) {
      const [x, y] = i < 3 ? [410 + i * 50, 104] : [435 + (i - 3) * 50, 64];
      p.rect(x, y, 44, 40, '#c5cbcc');
      p.rect(x, y + 9, 44, 22, ['#ef5a3c', '#164a6b', '#f0b62e', '#7cc4b8', '#1b1e22'][i]!);
      p.oval(x + 22, y, 22, 5, '#e3e7e7');
    }
    p.rect(172, 118, 60, 14, '#1b1e22');
    p.line('#ef5a3c', 7, 202, 118, 202, 92);
    p.poly('#fbf6e8', 780, 144, 786, 60, 804, 60, 810, 144);
    p.poly('#f3efe4', 768, 144, 772, 80, 786, 80, 790, 144);
  },
  bank(p, rng) {
    for (const x of [40, 250, 760, 984]) {
      p.rect(x - 4, 36, 8, 102, '#d9b15e');
      p.disc(x, 32, 9, '#f0d390');
      p.oval(x, 140, 21, 5, '#a8863e');
    }
    for (const [a, b] of [[40, 250], [760, 984]] as const) {
      const pts: number[] = [];
      for (let i = 0; i <= 10; i++) pts.push(a + ((b - a) * i) / 10, 46 + Math.sin((i / 10) * Math.PI) * 38);
      p.line('#7a2430', 9, ...pts);
    }
    p.rect(96, 78, 98, 66, '#2b3235');
    p.text('3.9%', 145, 102, 32, 90, '#f0d390', SERIF);
    p.text('FIRST HOMES', 145, 128, 13, 88, '#efece2');
    for (const x of [340, 670]) plant(p, x, 144, 142, '#5b6365', '#3b7a45', 'spike', rng);
    // The granite otter, the bank's mascot, on its plinth; and a pile of coin.
    p.rect(450, 118, 110, 26, '#8d9698');
    p.oval(505, 82, 28, 38, '#6d7678');
    p.disc(505, 40, 20, '#7f888a');
    for (const s of [-1, 1]) {
      p.disc(505 + s * 16, 26, 6, '#6d7678');
      p.disc(505 + s * 7, 37, 2.5, '#22282a');
    }
    p.oval(505, 47, 9, 6, '#b9c0c1');
    p.disc(505, 82, 15, '#f0d390');
    p.text('G', 505, 83, 20, 20, '#5b4a1e', SERIF);
    for (let k = 0; k < 4; k++) for (let j = 0; j <= k; j++) p.oval(828 + k * 26, 140 - j * 9, 14, 6, j % 2 ? '#d9b15e' : '#f0d390');
  },
  outfitter(p, rng) {
    p.poly('#2b7f8e', 30, 144, 130, 26, 230, 144);
    p.poly('#1d5a66', 130, 26, 230, 144, 168, 144);
    p.poly('#ffdf94', 104, 144, 130, 64, 156, 144);
    for (const [i, x] of [300, 780].entries()) {
      p.poly(['#e0702f', '#23402f'][i]!, x - 40, 144, x - 44, 62, x - 26, 26, x + 26, 26, x + 44, 62, x + 40, 144);
      p.rect(x - 28, 84, 56, 44, 'rgba(0,0,0,0.25)');
      for (const k of [-22, 16]) p.rect(x + k, 30, 7, 112, '#f2e3bf');
      p.oval(x, 20, 36, 12, ['#3b4a66', '#e8c23c'][i]!);
    }
    for (const x of [420, 490, 880]) {
      p.poly('#8a5230', x, 140, x, 74, x + 28, 74, x + 32, 106, x + 62, 116, x + 62, 140);
      p.rect(x - 2, 136, 66, 8, '#1a1512');
      for (let k = 0; k < 4; k++) p.line('#f2e3bf', 2.4, x + 24, 82 + k * 9, x + 35 + k * 4, 80 + k * 10);
    }
    for (const x of [610, 990]) {
      p.rect(x - 15, 66, 30, 52, '#ffe08a');
      p.rect(x - 9, 74, 18, 36, '#fff8dc');
      p.rect(x - 21, 116, 42, 28, '#c0322e');
      p.rect(x - 18, 56, 36, 11, '#c0322e');
      p.ring(x, 54, 17, 3, '#d5d8da', Math.PI, Math.PI * 2);
    }
    p.line('#c9955a', 8, 672, 144, 700, 34);
    p.oval(703, 22, 13, 28, '#e0702f', 0.25);
    for (let i = 0; i < 9; i++) p.oval(565 + rng.int(-20, 20), 138 - rng.int(0, 12), 10, 7, rng.pick(['#8d9698', '#6d7678', '#a7a294']));
  },
  market(p, rng) {
    const boxes: ReadonlyArray<readonly [readonly string[], number, string]> = [
      [['#d9422e', '#b8292f', '#e8703a'], 13, 'BC APPLES 2.9'], [['#e8902e', '#f0a83e'], 13, 'MANDARINS 3'], [['#6f9a36', '#86b85a', '#4f7a3a'], 15, 'KALE 2.5'],
      [['#e3b93a', '#f0d060'], 12, 'LEMONS 3 / 2'], [['#7a3d6b', '#5b2a56'], 11, 'PLUMS 4'], [['#c9683f', '#e07a3f'], 16, 'SQUASH 5'],
    ];
    boxes.forEach(([colors, r, label], i) => {
      const x = 14 + i * 170;
      heap(p, x + 6, 106, 142, r, colors, rng);
      p.rect(x, 102, 154, 42, '#a8783f');
      p.rect(x, 120, 154, 3, '#6d4a26');
      p.rect(x, 102, 154, 3, '#d9a968');
      p.rect(x + 30, 108, 94, 24, '#f6efdc');
      p.text(label, x + 77, 120, 14, 88, '#8e2f27');
    });
  },
  bakery(p, rng) {
    p.rect(14, 118, 484, 8, '#c9a06a');
    for (const x of [30, 250, 470]) p.rect(x, 126, 12, 18, '#8a5c36');
    for (const [i, x] of [72, 168].entries()) {
      p.oval(x, 92, 44, 28, ['#b8703a', '#a05c2a'][i]!);
      for (const k of [-20, 0, 20]) p.line('#f3d9a4', 5, x + k - 7, 78, x + k + 7, 100);
    }
    p.poly('#c9a878', 226, 118, 220, 66, 280, 66, 274, 118);
    for (let k = 0; k < 5; k++) p.line(k % 2 ? '#c98a4c' : '#a8622e', 11, 232 + k * 9, 76, 222 + k * 14, 14 + (k % 3) * 7);
    p.rect(394, 74, 8, 44, '#e9e2cc');
    p.oval(398, 74, 60, 7, '#f6f0e4');
    heap(p, 348, 70, 100, 13, ['#d9964e', '#c07a3a', '#e8b06a'], rng, 0.75);
    heap(p, 326, 118, 56, 11, ['#e2b06a', '#c98a4c'], rng, 0.7);
    heap(p, 414, 118, 70, 11, ['#6d3a1e', '#8a4c2a'], rng, 0.7);
  },
  books(p) {
    for (const [i, x] of [22, 118, 330, 426].entries()) {
      const c = ['#dd7a34', '#2e5a5c', '#71324a', '#c19a4a'][i]!;
      p.rect(x, 34, 68, 100, c);
      p.rect(x, 34, 8, 100, 'rgba(0,0,0,0.3)');
      p.rect(x + 16, 48, 44, 3, '#f6ead0');
      if (i % 2) p.disc(x + 38, 90, 17, '#f6ead0');
      else p.poly('#f6ead0', x + 18, 112, x + 38, 68, x + 58, 112);
      p.rect(x - 4, 134, 78, 10, '#5b3a20');
    }
    for (let k = 0; k < 6; k++) p.rect(206 + ((k * 7) % 12), 128 - k * 17, 98, 16, BOOKS[k]!);
    p.oval(256, 30, 26, 11, '#dd7a34');
    p.oval(280, 24, 11, 9, '#e8924e');
    for (const x of [273, 283]) p.poly('#dd7a34', x, 18, x + 3, 6, x + 8, 17);
    p.line('#dd7a34', 8, 234, 34, 218, 44, 214, 60);
  },
  barber(p) {
    // The pole, and the tonics.
    for (const x of [58, 454]) {
      p.rect(x - 17, 14, 34, 116, '#f4f1e6');
      p.c.save();
      p.c.beginPath();
      p.c.rect(x - 17, 14, 34, 116);
      p.c.clip();
      for (let k = -1; k < 6; k++) p.poly(k % 2 ? '#c0322e' : '#1f3350', x - 17, 34 + k * 24, x + 17, 14 + k * 24, x + 17, 25 + k * 24, x - 17, 45 + k * 24);
      p.c.restore();
      p.rect(x - 14, 14, 6, 116, 'rgba(255,255,255,0.4)');
      p.oval(x, 12, 21, 8, '#d9b15e');
      p.rect(x - 23, 128, 46, 16, '#d9b15e');
    }
    for (let i = 0; i < 6; i++) bottle(p, 124 + i * 28, 144, 66 + (i % 3) * 14, ['#3a8a8a', '#c9731c', '#7a2430'][i % 3]!, '#f0ece2');
    p.rect(300, 36, 110, 100, '#1f3350');
    p.text('CUT 32', 355, 62, 24, 96, '#f0ece2', DISPLAY);
    p.text('SHAVE 28', 355, 90, 24, 96, '#f0ece2', DISPLAY);
    p.text('BEARD 18', 355, 118, 24, 96, '#f0ece2', DISPLAY);
    p.rect(320, 136, 70, 8, '#8a5a34');
  },
  noodles(p, rng) {
    for (const [i, x] of [74, 232, 420].entries()) {
      p.rect(x - 56, 126, 112, 18, '#2a120c');
      p.poly(['#f4ede0', '#24427a', '#f4ede0'][i]!, x - 46, 82, x + 46, 82, x + 26, 126, x - 26, 126);
      p.rect(x - 46, 88, 92, 5, ['#b3271e', '#f4ede0', '#24427a'][i]!);
      p.oval(x, 82, 46, 10, '#b8622a');
      for (let k = 0; k < 9; k++) p.ring(x - 24 + k * 6, 82, 7, 2.4, '#ffe3a1', Math.PI, Math.PI * 2);
      p.disc(x + 20, 77, 9, '#fbf8ec');
      p.disc(x + 20, 77, 4.5, '#f0a02e');
      for (let k = 0; k < 6; k++) p.oval(x - 30 + rng.int(0, 40), 78, 5, 2.4, '#5f9a4e');
      p.line('#8a3a1e', 4, x + 6, 84, x + 58, 38);
      p.line('#8a3a1e', 4, x + 14, 86, x + 66, 44);
    }
    // A cat with its paw up.
    p.oval(332, 112, 24, 32, '#fbf3df');
    p.disc(332, 70, 20, '#fbf3df');
    for (const s of [-1, 1]) {
      p.poly('#fbf3df', 332 + s * 18, 66, 332 + s * 17, 42, 332 + s * 4, 54);
      p.disc(332 + s * 7, 69, 2.4, '#14181a');
    }
    p.oval(354, 74, 7, 21, '#fbf3df', 0.2);
    p.rect(316, 87, 32, 6, '#c0322e');
    p.oval(332, 114, 9, 12, '#f0c14e');
  },
  vintage(p) {
    for (const [i, x] of [92, 420].entries()) {
      p.rect(x - 3, 90, 6, 48, '#8a5c36');
      p.oval(x, 140, 26, 5, '#8a5c36');
      const c = ['#3a7d96', '#e0a03e'][i]!;
      p.poly(c, x - 23, 8, x + 23, 8, x + 16, 48, x + 46, 126, x - 46, 126, x - 16, 48);
      p.poly('rgba(0,0,0,0.2)', x + 6, 8, x + 23, 8, x + 16, 48, x + 46, 126, x + 14, 126);
      for (let k = 0; k < 12; k++) p.disc(x - 28 + ((k * 23) % 58), 62 + ((k * 17) % 56), 3.4, '#fbf3df');
      p.rect(x - 17, 44, 34, 6, '#6a2742');
    }
    p.rect(180, 104, 130, 40, '#a8622e');
    p.rect(180, 120, 130, 4, '#5a3019');
    for (const x of [196, 282]) p.rect(x, 104, 9, 40, '#5a3019');
    p.poly('#6a2742', 196, 104, 200, 88, 222, 92, 246, 98, 246, 104);
    p.rect(200, 94, 6, 10, '#6a2742');
    p.oval(288, 98, 34, 7, '#c9955a');
    p.oval(288, 88, 18, 13, '#c9955a');
    p.rect(270, 91, 36, 5, '#6a2742');
    p.poly('#c7486a', 332, 144, 336, 100, 368, 100, 372, 144);
    p.ring(352, 100, 11, 4, '#8a2f4a', Math.PI, Math.PI * 2);
  },
  optical(p) {
    for (const [i, x] of [30, 190, 350].entries()) {
      p.rect(x, 110 - (i % 2) * 24, 132, 34 + (i % 2) * 24, '#f6f8f8');
      p.rect(x, 110 - (i % 2) * 24, 132, 4, '#f6c944');
      const [y, c] = [82 - (i % 2) * 24, ['#8a4a24', '#1b1e22', '#c0322e'][i]!];
      for (const k of [38, 92]) {
        p.disc(x + k, y, 20, 'rgba(150,205,215,1)');
        p.poly('#dff2f4', x + k - 10, y + 6, x + k + 2, y - 14, x + k + 8, y - 12, x + k - 4, y + 11);
        p.ring(x + k, y, 21, 7, c);
      }
      p.line(c, 6, x + 58, y - 4, x + 72, y - 4);
    }
    p.poly('#f6c944', 492, 84, 482, 58, 456, 42, 502, 34, 508, 84);
  },
  gelato(p) {
    for (const [i, x] of [60, 156, 356, 452].entries()) {
      p.poly('#d9964e', x - 26, 70, x + 26, 70, x, 140);
      for (let k = -1; k < 2; k++) p.line('#a8622e', 2, x + k * 14 - 8, 72, x + k * 5 + 5, 112);
      const c = [['#f39aa8', '#f6e27a'], ['#9fe0c8', '#f2f4f2'], ['#a8627a', '#f3d35a'], ['#6d4030', '#f39aa8']][i]!;
      p.disc(x, 58, 27, c[0]!);
      p.disc(x, 26, 22, c[1]!);
      for (const [y, r] of [[52, 8], [20, 7]] as const) p.oval(x - 9, y, r, r * 0.6, 'rgba(255,255,255,0.6)');
      p.rect(x - 22, 136, 44, 8, '#fff6ea');
    }
    p.oval(256, 104, 42, 26, '#ffffff', -0.2);
    p.disc(292, 66, 18, '#ffffff');
    p.poly('#f0b62e', 306, 62, 332, 70, 306, 75);
    p.disc(297, 62, 3, '#14181a');
    p.poly('#9fb0b5', 212, 112, 262, 84, 272, 108, 224, 126);
    for (const x of [248, 264]) p.line('#f0a02e', 4, x, 126, x, 143);
  },
  lobby(p, rng) {
    p.fade(120, 74, 272, 70, '#5b7f86', '#33505a');
    p.rect(120, 74, 272, 14, '#7a9ea4');
    for (const x of [150, 236, 322]) p.rect(x, 82, 66, 28, '#6d9198');
    p.rect(108, 86, 24, 50, '#466872');
    p.rect(380, 86, 24, 50, '#466872');
    p.rect(168, 72, 34, 32, '#d9a24e');
    plant(p, 52, 144, 142, '#b9924a', '#4f8a52', 'broad', rng);
    plant(p, 460, 144, 142, '#b9924a', '#3b7a45', 'fern', rng);
  },
};

/** The hanging signs' faces, in a SIGN px square; the ground and the rim are painted first. */
const FACES: Partial<Record<ShopId, Art>> = {
  salt(p) {
    salmon(p, 34, 84, 160, '#e07a3f');
    p.text('SALT', 112, 130, 42, 150, '#f4e2b8', SERIF);
    p.text('& PINE', 112, 166, 30, 110, '#f4e2b8', SERIF);
    for (const s of [-1, 1]) p.poly('#7fa06a', 112 + s * 8, 52, 112, 24, 112 + s * 18, 58);
  },
  bikes(p) {
    bicycle(p, 58, 134, 0.96, '#c0322e');
    p.text('WEST COAST', 112, 154, 24, 148, '#1b1e22', DISPLAY);
    p.text('BIKES', 112, 182, 30, 90, '#1b1e22', DISPLAY);
  },
  paper(p) {
    p.disc(112, 76, 44, '#f8e8bb');
    p.disc(130, 66, 37, '#262a54');
    p.text('Paper', 112, 138, 42, 160, '#f6e7bd', `italic ${SERIF}`);
    p.text('Moon', 112, 176, 38, 120, '#e9b95c', `italic ${SERIF}`);
  },
  nori(p) {
    p.disc(112, 78, 46, '#c8372d');
    p.rect(74, 70, 76, 20, '#fbf8ec');
    p.oval(112, 68, 44, 13, '#ef9a74');
    p.rect(102, 54, 20, 38, '#16241c');
    p.text('NORI', 112, 164, 66, 170, '#f4ede0', DISPLAY);
  },
  records(p) {
    vinyl(p, 112, 112, 100, '#ffd34d');
    p.text('COVE', 112, 60, 40, 120, '#fff0d4', DISPLAY);
    p.text('RECORDS', 112, 166, 32, 130, '#fff0d4', DISPLAY);
  },
  coffee(p) {
    p.poly('#22506a', 66, 60, 144, 60, 134, 112, 76, 112);
    p.ring(147, 80, 14, 8, '#22506a', -1.6, 1.6);
    for (const x of [88, 106, 124]) p.line('#d9805a', 4, x, 52, x + 6, 42, x - 2, 34, x + 4, 24);
    p.text('drift', 112, 142, 54, 150, '#22506a', `italic ${SERIF}`);
    p.text('COFFEE', 112, 180, 21, 110, '#d9805a');
  },
  plants(p, rng) {
    plant(p, 112, 140, 124, '#e59aa6', '#8dbb74', 'broad', rng);
    p.text('GLASS', 112, 164, 36, 160, '#f0f3df', SERIF);
    p.text('HOUSE', 112, 196, 32, 160, '#f0f3df', SERIF);
  },
  print(p) {
    for (const [x, y, c] of [[84, 66, '#ef5a3c'], [140, 66, '#f0b62e'], [112, 98, '#2f9ab8']] as const) p.disc(x, y, 34, c);
    p.poly('#164a6b', 112, 62, 124, 84, 100, 84);
    p.text('PACIFIC', 112, 154, 36, 180, '#164a6b', DISPLAY);
    p.text('PRINT', 112, 190, 34, 180, '#ef5a3c', DISPLAY);
  },
  bank(p) {
    p.poly('#2b3235', 48, 70, 112, 32, 176, 70);
    for (const x of [58, 88, 120, 150]) p.rect(x, 76, 16, 44, '#2b3235');
    p.rect(48, 122, 128, 9, '#a8863e');
    p.text('GRANITE', 112, 150, 28, 130, '#2b3235', SERIF);
    p.text('BANK', 112, 178, 25, 84, '#2b3235', SERIF);
  },
  outfitter(p) {
    p.poly('#e0702f', 30, 120, 92, 50, 154, 120);
    p.poly('#f2e3bf', 92, 50, 112, 73, 96, 80, 84, 72, 73, 72);
    p.poly('#8fb0a0', 106, 120, 146, 74, 194, 120);
    p.text('NORTH', 112, 146, 38, 180, '#f2e3bf', DISPLAY);
    p.text('SHORE', 112, 186, 38, 180, '#f2e3bf', DISPLAY);
  },
  market(p) {
    p.oval(104, 74, 34, 32, '#e2483a');
    p.oval(130, 80, 26, 26, '#e3b93a');
    p.oval(124, 42, 18, 8, '#6f9a36', -0.5);
    p.text('PUBLIC', 112, 130, 40, 150, '#fff0cf', DISPLAY);
    p.text('MARKET', 112, 170, 36, 130, '#ffe3a0', DISPLAY);
  },
  bakery(p) {
    p.oval(112, 74, 58, 36, '#c07a3a');
    for (const k of [-28, 0, 28]) p.line('#f6ead0', 7, 104 + k, 56, 120 + k, 88);
    p.text('Knead', 112, 142, 46, 170, '#6a3419', `italic ${SERIF}`);
    p.text('& Tide', 112, 184, 40, 170, '#c96f33', `italic ${SERIF}`);
  },
  books(p) {
    p.poly('#dd7a34', 112, 104, 58, 58, 66, 22, 94, 44, 130, 44, 158, 22, 166, 58);
    p.poly('#f6ead0', 112, 104, 74, 74, 104, 74, 112, 92, 120, 74, 150, 74);
    for (const x of [92, 132]) p.disc(x, 64, 5, '#1b1e22');
    p.text('FOX & FERN', 112, 142, 32, 190, '#f3dfae', SERIF);
    p.text('BOOKS', 112, 182, 40, 180, '#f3dfae', SERIF);
  },
  barber(p) {
    for (let k = 0; k < 5; k++) p.poly(k % 2 ? '#c0322e' : '#1f3350', 88, 34 + k * 17, 136, 22 + k * 17, 136, 34 + k * 17, 88, 46 + k * 17);
    p.text('BARNACLE', 112, 138, 32, 160, '#1f3350', DISPLAY);
    p.text('BARBERS', 112, 170, 26, 116, '#c0322e', DISPLAY);
  },
  noodles(p) {
    p.poly('#ffe3a1', 58, 72, 166, 72, 144, 116, 80, 116);
    for (let k = 0; k < 7; k++) p.ring(82 + k * 10, 72, 9, 4, '#ffc247', Math.PI, Math.PI * 2);
    p.line('#2a120c', 6, 118, 70, 168, 32);
    p.line('#2a120c', 6, 128, 72, 178, 42);
    p.text('LANTERN', 112, 140, 36, 170, '#ffe3a1', DISPLAY);
    p.text('NOODLE', 112, 176, 32, 124, '#ffe3a1', DISPLAY);
  },
  vintage(p) {
    p.ring(112, 50, 10, 4, '#6a2742', -2.6, 1.4);
    p.line('#6a2742', 7, 112, 62, 52, 100, 172, 100, 112, 62);
    p.text('Second', 112, 138, 44, 180, '#6a2742', `italic ${SERIF}`);
    p.text('Spring', 112, 182, 44, 180, '#6a2742', `italic ${SERIF}`);
  },
  optical(p) {
    for (const x of [78, 146]) {
      p.disc(x, 78, 25, '#bfe6ea');
      p.ring(x, 78, 26, 9, '#f6c944');
    }
    p.line('#f6c944', 8, 102, 72, 122, 72);
    p.text('RAINSHINE', 112, 136, 28, 172, '#ffffff');
    p.text('OPTICAL', 112, 166, 25, 130, '#f6c944');
  },
  gelato(p) {
    p.poly('#d9964e', 86, 84, 138, 84, 112, 138);
    p.disc(112, 72, 27, '#f39aa8');
    p.disc(112, 42, 20, '#9fe0c8');
    p.text('Gelato', 112, 162, 42, 180, '#c7486a', `italic ${SERIF}`);
    p.text('GULL', 112, 194, 26, 160, '#2f8f8a', DISPLAY);
  },
};

/** A stretch of the sheet: u0, v0 its bottom left, u1, v1 its top right. */
export type Region = readonly [u0: number, v0: number, u1: number, v1: number];
/** The stretches of plain finish along the sheet's foot: the light on the pavement, the glass's sheen, and a room's own surfaces. */
export type Finish = 'spill' | 'sheen' | 'ceiling' | 'boards' | 'cheek';
const FINISH: Record<Finish, readonly [x: number, w: number]> = { spill: [0, 512], sheen: [512, 512], ceiling: [1024, 384], boards: [1408, 384], cheek: [1792, 256] };
const FOOT = 4032;

const region = (x: number, y: number, w: number, h: number, by = 1.5): Region => [(x + by) / SHEET.w, 1 - (y + h - by) / SHEET.h, (x + w - by) / SHEET.w, 1 - (y + by) / SHEET.h];

/** Where a shop's room begins on the sheet, and how many bays wide it is. */
function place(id: ShopId): readonly [x: number, y: number, bays: number] {
  const i = BIG.indexOf(id);
  if (i >= 0) return [(i % 2) * BAY * 2, (i >> 1) * ROW, 2];
  const j = SMALL.indexOf(id);
  return [(j % 4) * BAY, (BIG.length / 2 + (j >> 2)) * ROW, 1];
}
const SIGNS_Y = (BIG.length / 2 + SMALL.length / 4) * ROW;

/** The far wall of a shop's room behind its `bay`th bay. */
export function roomRegion(id: ShopId, bay: number): Region {
  const [x, y, bays] = place(id);
  return region(x + (bay % bays) * BAY, y, BAY, ROOM_H);
}
export function goodsRegion(id: ShopId, bay: number): Region {
  const [x, y, bays] = place(id);
  // (Clear of the room's last rows, which would show as a line over the goods from afar.)
  return region(x + (bay % bays) * BAY, y + ROOM_H + GOODS_CLEAR, BAY, GOODS_H - GOODS_CLEAR);
}
const GOODS_CLEAR = 6;
/** The goods' height over their bay's width. */
export const GOODS_TALL = (GOODS_H - GOODS_CLEAR) / BAY;
export function signRegion(id: ShopId): Region {
  const i = SIGNED.indexOf(id);
  return region((i % 9) * SIGN, SIGNS_Y + Math.floor(i / 9) * SIGN, SIGN, SIGN, 0.5);
}
export function finishRegion(f: Finish): Region {
  return region(FINISH[f][0], FOOT, FINISH[f][1], SHEET.h - FOOT, 3);
}

/** Paints the whole sheet, at half size for a software renderer. It is its own glow: the shops' material shows it lit after dark. */
export function shopSheet(software: boolean): THREE.Texture {
  const k = software ? 0.5 : 1;
  const [sheet, c] = canvas(SHEET.w * k, SHEET.h * k);
  c.scale(k, k);
  const paint = (x: number, y: number, w: number, h: number, art: Art, seed: number): void => {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    art(new Pen(c, w, h), new Rng(seed));
    c.restore();
  };
  [...BIG, ...SMALL].forEach((id, i) => {
    const [x, y, bays] = place(id);
    paint(x, y, bays * BAY, ROOM_H, ROOMS[id], 4100 + i);
    paint(x, y + ROOM_H, bays * BAY, GOODS_H, GOODS[id], 4200 + i);
  });
  SIGNED.forEach((id, i) => {
    const L = SHOPS[id];
    paint((i % 9) * SIGN, SIGNS_Y + Math.floor(i / 9) * SIGN, SIGN, SIGN, (p, rng) => {
      const outline = (r: number): void => {
        c.beginPath();
        signShape(id)!.forEach(([u, v], j) => {
          const [px, py] = [SIGN / 2 + (u - 0.5) * SIGN * r, SIGN / 2 + (v - 0.5) * SIGN * r];
          if (j) c.lineTo(px, py);
          else c.moveTo(px, py);
        });
        c.closePath();
      };
      outline(1);
      c.fillStyle = L.board;
      c.fill();
      FACES[id]!(p, rng);
      outline(0.94);
      c.strokeStyle = L.accent;
      c.lineWidth = 5;
      c.stroke();
    }, 4300 + i);
  });
  const foot = (f: Finish, art: Art): void => paint(FINISH[f][0], FOOT, FINISH[f][1], SHEET.h - FOOT, art, 4400);
  // Light on the pavement: brightest at the window (the top), gone at the far edge and at either end.
  foot('spill', (p) => {
    p.fade(0, 0, 512, 64, '#ffffff', '#000000');
    p.fade(0, 14, 512, 50, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.75)');
    for (const s of [0, 1]) {
      const g = c.createLinearGradient(s * 512, 0, s ? 440 : 72, 0);
      g.addColorStop(0, '#000');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(s ? 440 : 0, 0, 72, 64);
    }
    p.rect(0, 59, 512, 5, '#000');
  });
  // The sky and the houses over the road, thin on the glass: only ever drawn see-through.
  foot('sheen', (p) => {
    p.fade(0, 0, 512, 64, 'rgba(214,232,240,0.3)', 'rgba(196,212,216,0.07)');
    p.poly('rgba(40,58,66,0.14)', 0, 64, 0, 26, 70, 26, 70, 12, 126, 12, 126, 34, 214, 34, 214, 20, 292, 20, 292, 30, 380, 30, 380, 8, 430, 8, 430, 28, 512, 28, 512, 64);
    p.poly('rgba(255,255,255,0.16)', 60, 0, 150, 0, 96, 64, 6, 64);
    p.poly('rgba(255,255,255,0.1)', 176, 0, 200, 0, 146, 64, 122, 64);
    p.poly('rgba(255,255,255,0.13)', 392, 0, 452, 0, 398, 64, 338, 64);
  });
  foot('ceiling', (p) => {
    p.fade(0, 0, 384, 64, '#2e2822', '#5c4c3a');
    for (const x of [64, 192, 320]) {
      p.glow(x, 34, 60, '255,214,150', 0.5);
      p.oval(x, 34, 13, 6, '#fff0cc');
    }
  });
  foot('boards', (p, rng) => {
    for (let y = 0; y < 64; y += 8) for (let x = -40; x < 384; x += 96) p.rect(x + ((y * 5) % 64), y, 95, 7.4, `hsl(${rng.int(24, 32)},${rng.int(34, 46)}%,${rng.int(26, 36)}%)`);
    p.fade(0, 0, 384, 64, 'rgba(0,0,0,0.6)', 'rgba(0,0,0,0)');
  });
  foot('cheek', (p) => {
    p.fade(0, 0, 256, 64, '#4d3f31', '#241c16');
    p.glow(128, 16, 90, '255,206,140', 0.2);
  });
  return software ? toTexture(sheet, true, false) : bakedSheet(sheet);
}
