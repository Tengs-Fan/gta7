// The hanging sign on Maple, the painted number plates over the four bays and the opposite wall.
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';
import { drawMapleMural } from './mapleMural';

type Ctx = CanvasRenderingContext2D;
const ivory = '#fff1cc', mint = '#84ecdc', navy = '#103342', red = '#e0402e';
const TAU = Math.PI * 2;
type Patch = readonly [x: number, y: number, w: number, h: number];
export const MURAL: Patch = [0, 0, 1536, 384];
export const SIGN: Patch = [0, 384, 1024, 480];
export const BADGE: Patch = [1024, 384, 480, 480];
export const numberPlate = (i: number): Patch => [i * 180, 864, 180, 160];
export const ARROW: Patch = [720, 864, 768, 160];

export function enamelUV([x, y, w, h]: Patch) {
  const l = (x + 4) / 1536, r = (x + w - 4) / 1536;
  const top = 1 - (y + 4) / 1024, bot = 1 - (y + h - 4) / 1024;
  return [l, bot, r, bot, r, top, l, top];
}

function illuminated(c: Ctx, draw: () => void, ink: string, width: number) {
  c.lineJoin = c.lineCap = 'round';
  for (const [w, colour, blur] of [[width + 10, '#091920', 0], [width, ink, 18], [width * 0.45, ivory, 0]] as const) {
    c.lineWidth = w;
    c.strokeStyle = colour;
    c.shadowColor = ink;
    c.shadowBlur = blur;
    draw();
  }
}

// One continuous, sloped brush stroke for the name and two paint swashes underneath.
function maple(c: Ctx) {
  c.fillStyle = navy;
  c.fillRect(0, 0, 1024, 480);
  c.strokeStyle = '#d9a362';
  c.lineWidth = 6;
  c.strokeRect(16, 16, 992, 448);
  c.fillStyle = '#071e27';
  c.fillRect(29, 314, 966, 135);
  c.save();
  c.translate(229, 91);
  c.scale(0.93, 1);
  c.rotate(-0.08);
  const name = new Path2D(
    'M 12 116 C 4 72 61 -2 105 -11 Q 119 -12 114 7 L 42 192 Q 29 221 55 192 ' +
    'C 117 110 208 -9 224 -7 C 242 -4 171 127 159 181 Q 156 211 185 174 ' +
    'C 256 67 313 0 327 7 C 339 12 230 193 269 202 Q 282 207 312 180 ' +
    'M 406 132 C 423 103 372 91 337 122 C 284 168 300 226 357 185 L 415 114 ' +
    'Q 325 285 489 119 L 385 282 C 425 210 505 96 542 119 Q 565 142 512 187 ' +
    'C 469 223 445 192 475 188 C 530 189 679 48 653 24 C 626 4 544 192 592 205 ' +
    'C 625 211 760 124 705 124 C 665 119 597 211 671 212 Q 704 213 755 168',
  );
  illuminated(c, () => c.stroke(name), '#38e6d9', 18);
  c.restore();
  c.fillStyle = red;
  c.fill(new Path2D('M94 300 Q284 261 474 265 L455 285 Q246 281 94 300 M615 273 Q783 294 973 216 Q882 294 599 292 Z'));
  c.textAlign = 'center';
  c.font = '105px Anton, Impact, sans-serif';
  c.fillStyle = '#ffc268';
  for (let i = 0; i < 6; i++) c.fillText('GARAGE'[i]!, 292 + i * 118, 425);
  c.fillStyle = '#ffe7ae';
  for (let i = -1; i <= 1; i++) c.fillRect(909, 375 + i * 20, 80 - Math.abs(i) * 14, 7);
}

function badge(c: Ctx) {
  const disc = (radius: number, colour: string) => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(240, 240, radius, 0, TAU);
    c.fill();
  };
  c.fillStyle = navy;
  c.fillRect(0, 0, 480, 480);
  disc(232, ivory);
  disc(216, '#84211b');
  disc(210, red);
  disc(192, '#bf2a22');
  const mark = new Path2D('M129 104 H373 L369 157 L224 382 H126 L280 171 H112 Z');
  c.fillStyle = '#fff1c2';
  c.shadowColor = '#660800';
  c.shadowOffsetY = 11;
  c.fill(mark);
  c.shadowOffsetY = 0;
  illuminated(c, () => {
    c.beginPath();
    c.arc(240, 240, 200, 0, TAU);
    c.stroke();
  }, '#ff5f22', 10);
}

export function mapleEnamel() {
  const [sheet, c] = canvas(1536, 1024);
  if (typeof Path2D === 'undefined') return toTexture(sheet, true, false);
  const tile = ([x, y, w, h]: Patch, paint: (ctx: Ctx) => void) => {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    paint(c);
    c.restore();
  };
  tile(MURAL, drawMapleMural);
  tile(SIGN, maple);
  tile(BADGE, badge);
  for (let i = 0; i < 4; i++) tile(numberPlate(i), () => {
    c.fillStyle = ivory;
    c.fillRect(0, 0, 180, 160);
    c.fillStyle = i % 2 === 0 ? navy : '#b52b20';
    c.fillRect(10, 10, 160, 140);
    c.fillStyle = ivory;
    c.font = '109px Anton, Impact, sans-serif';
    c.textAlign = 'center';
    c.fillText('0' + (i + 1), 90, 128);
  });
  tile(ARROW, () => {
    c.fillStyle = navy;
    c.fillRect(0, 0, 768, 160);
    c.fillStyle = mint;
    c.fillRect(12, 12, 744, 136);
    c.fillStyle = navy;
    c.fillRect(18, 18, 732, 124);
    c.fillStyle = ivory;
    c.font = '94px Anton, Impact, sans-serif';
    c.fillText('RESERVED', 51, 119, 434);
    c.fillStyle = '#ffb638';
    for (const x of [710, 611]) {
      c.beginPath();
      for (const [dx, dy] of [[0, 80], [65, 33], [94, 33], [46, 80], [94, 127], [65, 127]] as const) c.lineTo(x - dx, dy);
      c.fill();
    }
  });
  // Flecks in the enamel and tiny chips of masonry showing through the mural.
  const rng = new Rng(702);
  for (let i = 0; i < 6900; i++) {
    c.fillStyle = i % 2 ? 'rgba(245,229,183,.23)' : 'rgba(25,19,16,.24)';
    c.fillRect(rng.next() * 1536, rng.next() * 1024, 0.7 + 2 * rng.next(), 1.4);
  }
  return toTexture(sheet, true, false);
}
