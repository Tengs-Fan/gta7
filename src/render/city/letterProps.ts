// Paper ephemera for Not One Postcard. All stops share this tiny sheet,
// including the truck that turns up again under the bird if Kai leaves it.
import type { StaticWorld } from '../../world/staticWorld';
import { CURB_H } from '../../world/constants';
import { toWorld } from '../../world/frame';
import { GeoBuilder } from '../geo';
import { block, texel, type V } from '../setPieceModels';
import { bakedSheet, canvas } from '../textures/misc';

type Pen = CanvasRenderingContext2D;
const W = 512, H = 448;
function print(x: number, y: number, w: number, h: number) {
  const l = (x + 2) / W, r = (x + w - 2) / W, t = 1 - (y + 2) / H, b = 1 - (y + h - 2) / H;
  return [l, b, r, b, r, t, l, t];
}
const palette = ['#263439', '#8b452b', '#da4d30', '#f9cc74', '#f5e4bc', '#a6b2ad', '#17518c', '#2184ba'];
const [ink, leather, red, gold, paper, steel, cobalt, lake] = palette.map((_, i) => texel((314 + i * 25) / W, 1 - 427 / H));
export const LETTER_INK = {
  ink, leather, red, gold, paper, steel, cobalt, lake,
  truck: print(2, 2, 294, 184), summit: print(306, 276, 202, 126), back: print(2, 194, 294, 184),
  order: print(306, 2, 202, 268), badge: print(8, 383, 108, 60),
};
const BLUE = '#104277', PEN = '#123948', RUST = '#da4d30', CREAM = '#ffedc8';

function disc(c: Pen, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/** A child's cut-paper pickup. Broad ink contours carry at a distance. */
function pickup(c: Pen, east: boolean) {
  const cut = (fill: string, pts: number[], line = 0) => {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = PEN;
    c.lineWidth = line;
    if (line) c.stroke();
  };
  c.save();
  c.translate(2, 2);
  c.lineJoin = 'round';
  c.fillStyle = '#ffae49';
  c.fillRect(10, 10, 274, 164);
  disc(c, 237, 49, 26, '#ed5727');
  cut('#d9774c', [10, 84, 44, 42, 71, 70, 121, 23, 185, 76, 219, 49, 284, 91, 284, 141, 10, 141]);
  cut(CREAM, [89, 53, 121, 23, 149, 47, 127, 41, 115, 51, 107, 46]);
  cut('#087c88', [10, 85, 30, 71, 145, 112, 250, 70, 284, 79, 284, 116, 10, 136]);
  cut('#c48547', [12, 146, 201, 138, 283, 152, 283, 162, 94, 158]);
  if (east) {
    cut('#ad462c', [10, 15, 80, 34, 79, 89, 10, 98]);
    cut(PEN, [10, 12, 80, 30, 80, 36, 10, 20]);
    c.fillStyle = CREAM;
    for (const x of [17, 37, 57]) c.fillRect(x, 25 + x / 4, 10, 27);
    c.fillRect(73, 38, 29, 39);
    c.fillStyle = RUST;
    c.fillRect(76, 41, 23, 33);
    c.fillStyle = CREAM;
    c.font = '27px Anton, Impact, sans-serif';
    c.fillText('7', 81, 69);
  }
  // The bed sits a little crooked. Lou's truck has a white roof.
  cut('#2184ba', [28, 86, 129, 88, 135, 49, 187, 46, 211, 84, 251, 90, 262, 135, 30, 138], 6);
  cut(CREAM, [129, 56, 134, 43, 189, 42, 196, 54], 4);
  cut('#aff5ff', [146, 62, 182, 60, 198, 86, 144, 85], 5);
  cut('#164eac', [35, 121, 255, 116, 257, 132, 35, 136]);
  c.fillStyle = CREAM;
  c.fillStyle = '#78c9e0';
  c.fillRect(34, 102, 217, 4);
  c.fillStyle = RUST;
  c.fillRect(31, 93, 7, 14);
  c.fillStyle = PEN;
  c.fillRect(187, 79, 12, 12);
  c.fillStyle = CREAM;
  c.fillRect(190, 77, 10, 10);
  c.fillRect(241, 94, 12, 15);
  c.fillStyle = BLUE;
  c.fillRect(131, 89, 4, 44);
  c.fillRect(145, 95, 17, 5);
  for (const x of [79, 214]) {
    disc(c, x, 135, 26, PEN);
    disc(c, x + 1, 135, 13, CREAM);
    disc(c, x + 2, 135, 9, '#087c88');
    disc(c, x + 1, 133, 5, '#a0d3c8');
  }
  c.restore();
}

function reverse(c: Pen) {
  c.save();
  c.translate(2, 194);
  for (const y of [6, 168]) for (let i = 0; i < 12; i++) {
    c.fillStyle = i % 2 ? RUST : BLUE;
    c.beginPath();
    c.moveTo(6 + i * 24, y + 10);
    c.lineTo(14 + i * 24, y);
    c.lineTo(24 + i * 24, y);
    c.lineTo(16 + i * 24, y + 10);
    c.fill();
  }
  c.fillStyle = '#bb926b';
  c.fillRect(146, 30, 2, 125);
  for (let i = 0; i < 3; i++) c.fillRect(160, 94 + i * 24, 115, 2);
  c.fillStyle = BLUE;
  c.font = 'italic bold 35px Georgia, serif';
  c.fillText('Lou', 163, 90);
  c.fillStyle = RUST;
  c.fillRect(229, 25, 47, 46);
  disc(c, 253, 46, 13, CREAM);
  c.lineWidth = 3;
  c.strokeStyle = BLUE;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(20, 48 + 27 * i);
    for (let k = 0; k < 7; k++) {
      const u = 20 + 15 * k, v = 48 + 27 * i;
      c.bezierCurveTo(u + 13, v - 16 + k % 3 * 4, u + 3, v + 8, u + 15, v);
    }
    c.stroke();
  }
  c.restore();
}

function workOrder(c: Pen) {
  c.save();
  c.translate(306, 2);
  c.textAlign = 'center';
  c.fillStyle = '#ecd386';
  c.fillRect(0, 0, 202, 268);
  c.fillStyle = RUST;
  c.fillRect(5, 18, 192, 45);
  c.fillStyle = CREAM;
  c.font = '27px Anton, Impact, sans-serif';
  c.fillText('GAS & GRITS', 101, 52, 174);
  c.fillStyle = PEN;
  c.font = 'bold 23px Rajdhani, sans-serif';
  c.fillText('WORK ORDER', 101, 87, 178);
  c.font = 'italic bold 22px Georgia, serif';
  for (const [i, line] of ['County van', 'Alternator', 'Hollister', 'Bottoms'].entries()) {
    const y = 121 + i * 38;
    c.fillStyle = '#a88651';
    c.fillRect(13, y + 4, 176, 2);
    c.fillStyle = i < 2 ? BLUE : RUST;
    c.fillText(line, 94, y, 150);
  }
  c.restore();
}

export function letterSheet() {
  const [sheet, c] = canvas(W, H);
  c.fillStyle = CREAM;
  c.fillRect(0, 0, W, H);
  pickup(c, true);
  c.save();
  c.translate(305, 275);
  c.scale(0.686, 0.686);
  pickup(c, false);
  c.restore();
  reverse(c);
  workOrder(c);
  // Kestrel Lodge's enamel travel cups.
  c.beginPath();
  c.moveTo(14, 434);
  c.lineTo(56, 392);
  c.lineTo(75, 413);
  c.lineTo(88, 403);
  c.lineTo(110, 434);
  c.fillStyle = BLUE;
  c.fill();
  disc(c, 26, 399, 10, RUST);
  palette.forEach((tint, i) => {
    c.fillStyle = tint;
    c.fillRect(302 + i * 25, 414, 25, 26);
  });
  return bakedSheet(sheet);
}

/** The same diagonal on both sides of a slightly curled postcard. */
export function postcard(g: GeoBuilder, corners: readonly [V, V, V, V], face: 'truck' | 'back' | 'summit' = 'truck') {
  const [a, b, c, d] = corners;
  const { truck, back: address } = LETTER_INK;
  g.quad(...a, ...b, ...c, ...d, LETTER_INK[face]);
  const [l, lo, r, , , hi] = face === 'back' ? truck : address;
  g.quad(...a, ...d, ...c, ...b, [r, lo, r, hi, l, hi, l, lo]);
}

/** Short stack at the end of the table. The fold slides between the
 * cream pages of the third volume, with the picture leaning back. */
export function elmBookmark(world: StaticWorld) {
  for (const { frame, stands } of world.eastElm.values()) {
    for (const [kind, x] of stands) if (kind === 'books') {
      const g = new GeoBuilder();
      const y = CURB_H + 0.88 + 2 * 0.044 + 0.022;
      block(g, -0.161, y - 0.003, -0.02, 0.161, y, 0.026, [1, 1, 1], gold);
      postcard(g, [[-0.161, y, 0.026], [0.161, y, 0.026], [0.171, y + 0.231, -0.046], [-0.168, y + 0.22, -0.098]]);
      const at = toWorld(frame, x - 1.07, 0.744);
      return g.build().rotateY(frame.rot).translate(at.x, 0, at.z);
    }
  }
  return undefined;
}
