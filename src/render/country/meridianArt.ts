// Enamel signs at the two landings and a set of four illustrated skylines in the gallery.
import { TAU } from '../../core/math';
import { canvas, toTexture } from '../textures/misc';

const NAVY = '#112835', IVORY = '#fff1cf', GOLD = '#f7b659', MINT = '#9bdad9';
const DISPLAY = 'Anton, Impact, sans-serif', SANS = 'Rajdhani, Arial, sans-serif';
type Brush = CanvasRenderingContext2D;
type Band = [top: number, height: number];

export const TITLE: Band = [0, 284];
export const UP: Band = [288, 128];
export const DOWN: Band = [420, 128];
export const DIAL: Band = [552, 512];
export const card = (i: number): Band => [1068 + 244 * i, 240];

export function band([y, h]: Band, width = 1024, x = 0): [number, number, number, number, number, number, number, number] {
  const a = (x + 1) / 1024, b = (x + width - 1) / 1024;
  const u = 1 - (y + h - 1) / 2048, v = 1 - (y + 1) / 2048;
  return [a, u, b, u, b, v, a, v];
}

function silhouette(c: Brush, color: string, ...points: number[]): void {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.fillStyle = color;
  c.fill();
}

function type(c: Brush, text: string, x: number, y: number, size: number, fill = IVORY, font = SANS): void {
  c.font = (font === SANS ? 'bold ' : '') + size + 'px ' + font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

function dial(c: Brush, x: number, y: number, scale: number): void {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineWidth = 5;
  c.strokeStyle = GOLD;
  for (const r of [225, 184]) {
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.stroke();
  }
  for (let i = 0; i < 60; i++) {
    c.fillStyle = i % 5 ? GOLD : IVORY;
    c.fillRect(-2, -216, 4, i % 5 ? 9 : 22);
    c.rotate(TAU / 60);
  }
  for (const side of [-1, 1]) {
    c.fillStyle = side < 0 ? IVORY : GOLD;
    c.beginPath();
    c.moveTo(0, -166);
    c.lineTo(122 * side, 53);
    c.lineTo(0, -4);
    c.fill();
  }
  c.fillStyle = MINT;
  c.fillRect(-9, 20, 18, 113);
  c.restore();
}

function title(c: Brush): void {
  dial(c, 142, 142, 0.54);
  type(c, 'M E R I D I A N', 640, 103, 131, IVORY, DISPLAY);
  type(c, 'L O O K O U T', 631, 229, 61, GOLD);
  c.fillStyle = GOLD;
  c.fillRect(300, 227, 145, 4);
  c.fillRect(817, 227, 145, 4);
}

function floor(c: Brush, [y, h]: Band, up: boolean): void {
  c.fillStyle = GOLD;
  c.fillRect(0, y, 1024, h);
  type(c, up ? 'FREE ELEVATOR     /     148 m' : 'RETURN     /     PACIFIC WAY', 512, y + 67, 69, NAVY);
}

// Read clockwise from the harbour, each scene cut out of three colours of paper.
const views = [
  ['S', 'GLASS INLET', 'RIVET YARD', '#fe9869'],
  ['E', 'CROWN RANGE', 'OPAL LAKE', '#c8e4f2'],
  ['N', 'MT KESTREL', 'RAVEN HEAD', '#8ee4cd'],
  ['W', 'WINDWARD HALL', 'CEDAR PIER', '#ffd880'],
] as const;

function horizon(c: Brush, index: number): void {
  const [key, place, near, sun] = views[index]!;
  const [y, h] = card(index);
  c.save();
  c.translate(0, y);
  c.beginPath();
  c.rect(0, 0, 1024, h);
  c.clip();
  c.fillStyle = '#153842';
  c.fillRect(0, 0, 1024, h);
  c.fillStyle = sun;
  c.beginPath();
  c.arc(833, 114, 89, 0, TAU);
  c.fill();
  const shape = silhouette.bind(null, c);
  shape('#58898b', 526, 209, 715, 103, 769, 142, 893, 69, 1024, 142, 1024, 240, 596, 240);
  if (index === 3) {
    for (let i = 0; i < 5; i++) {
      const x = 624 + 68 * i;
      shape(IVORY, x, 183, x + 24, 59 + i * 11, x + 68, 183);
      shape('#a5d4cf', x + 31, 183, x + 24, 59 + i * 11, x + 68, 183);
    }
  } else if (index === 0) {
    c.fillStyle = NAVY;
    for (let i = 0; i < 8; i++) c.fillRect(721 + i * 40, 100 + 27 * Math.sin(i * 2.7), 38, 132);
    for (const x of [659, 876]) {
      shape('#a84c37', x - 17, 186, x, 32, x + 17, 186);
      c.fillStyle = '#a84c37';
      c.fillRect(x - 40, 52, 150, 9);
    }
  } else {
    const peak = index === 1 ? 811 : 742;
    shape('#39747a', 526, 200, peak, 24, peak + 92, 120, 922, 67, 1030, 174, 1030, 240, 526, 240);
    shape(IVORY, peak - 80, 24 + 80 * 176 / (peak - 526), peak, 24, peak + 64, 91, peak + 8, 66, peak - 18, 91, peak - 16, 63);
    for (let i = 0; i < 30; i++) {
      const x = 711 + 11 * i;
      shape(NAVY, x, 188, x + 17, 145 + 23 * Math.sin(i * 2.3), x + 33, 188);
    }
  }
  shape('#226473', 549, 240, 610, 183, 1024, 183, 1024, 240);
  c.fillStyle = MINT;
  for (let i = 0; i < 7; i++) c.fillRect(722 + Math.cos(i * 3.7) * 94 + 24 * i, 190 + i * 7, 35 + (i % 3) * 11, 2);
  type(c, key, 88, 128, 134, sun, DISPLAY);
  type(c, place, 368, 94, 55, IVORY, DISPLAY);
  type(c, near, 368, 172, 43, MINT);
  c.restore();
}

// The print opposite the lift. A floatplane over the harbour, on three curved panels of the lift core.
function print(c: Brush): void {
  c.save();
  c.translate(512, DIAL[0]);
  c.beginPath();
  c.rect(0, 0, 512, 512);
  c.clip();
  c.fillStyle = IVORY;
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#0b5568';
  c.fillRect(10, 10, 492, 492);
  c.fillStyle = '#ed7d52';
  c.beginPath();
  c.arc(256, 250, 154, 0, TAU);
  c.fill();
  const cut = silhouette.bind(null, c);
  cut('#399b9e', 10, 250, 71, 132, 204, 300, 327, 263, 421, 162, 502, 278, 502, 420, 10, 420);
  cut(IVORY, 34, 203, 71, 132, 122, 196, 72, 171, 61, 191, 60, 179);
  cut('#103947', 10, 304, 89, 231, 196, 318, 256, 329, 393, 250, 427, 272, 502, 217, 502, 420, 10, 420);
  c.fillStyle = NAVY;
  c.fillRect(10, 344, 492, 158);
  for (let i = 0; i < 8; i++) {
    c.fillStyle = i % 3 ? MINT : GOLD;
    c.fillRect(52 + i * 48, 352 + (i * 19) % 38, 76, 3);
  }
  cut(IVORY, 250, 176, 256, 79, 262, 176, 301, 186, 211, 186);
  cut(IVORY, 179, 191, 333, 191, 333, 200, 179, 200);
  cut(NAVY, 187, 200, 325, 200, 316, 224, 196, 224);
  cut(IVORY, 184, 221, 328, 221, 275, 255, 275, 346, 237, 346, 237, 255);
  cut(GOLD, 256, 230, 303, 230, 265, 255, 265, 346, 256, 346);
  cut(IVORY, 332, 165, 348, 151, 371, 147, 349, 129, 356, 125, 390, 142, 417, 136, 423, 120, 429, 119, 429, 142, 388, 158, 360, 179, 352, 180, 371, 159);
  cut(IVORY, 347, 179, 414, 163, 410, 169, 355, 184);
  type(c, 'C E D A R    H A R B O U R', 256, 52, 29);
  type(c, '148 METRES', 256, 450, 75, IVORY, DISPLAY);
  c.restore();
}

export function meridianArt() {
  const [sheet, c] = canvas(1024, 2048);
  c.fillStyle = NAVY;
  c.fillRect(0, 0, 1024, 2048);
  title(c);
  floor(c, UP, true);
  floor(c, DOWN, false);
  dial(c, 256, DIAL[0] + 256, 1);
  print(c);
  for (let i = 0; i < views.length; i++) horizon(c, i);
  return toTexture(sheet, true, false);
}
