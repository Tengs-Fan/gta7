// The lit room behind the counter at East Elm Kitchen: hood and hot range, copper on its rails, bowls, tins and produce.
// One painting at about 100 px to the metre. From the road the awning hides its top 60 px, so all worth seeing hangs lower.
import { Rng } from '../../core/rng';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
type P = readonly [x: number, y: number];
type Tones = readonly string[];

const W = 768, H = 344, EYE: P = [384, 180];
/** A point carried towards the eye point, by default as far as the back wall. */
const toward = ([x, y]: P, k = 0.12): P => [x + (EYE[0] - x) * k, y + (EYE[1] - y) * k];
const [L, T] = toward([0, 0]), [R, B] = toward([W, H]);

const STEEL: Tones = ['#343c39', '#a4aca3', '#f3eedb', '#828c87', '#c6c0a9', '#5b6460', '#272d2b'];
const COPPER: Tones = ['#4a1a0a', '#b4572a', '#ffd6a4', '#dc7a3d', '#96411e', '#e28c4c', '#3f1609'];
const CREAM: Tones = ['#8c7855', '#f2e8cd', '#fffbea', '#ddd0ad', '#836c4a'];
const TIN: Tones = ['#560e07', '#d5381f', '#f3643d', '#a62313', '#430b06'];
const AMBER: Tones = ['#4f2307', '#e8962c', '#ffe3a0', '#bf6817', '#421c05'];
const ENAMEL: Tones = ['#06241b', '#17805b', '#8ed8b4', '#0f6446', '#051d16'];
const WOOD: Tones = ['#c08a52', '#7a4825', '#381d0f'];
const GLEAM: Tones = ['#fff3d0', '#f7ad68', '#d06c34', '#8f3c1a', '#4d1a0a'];
const IRON: Tones = ['#b0aa98', '#4e4d48', '#2a2927', '#171615', '#0a0909'];

/** Signwriter's capitals as brush strokes, 13 wide and 34 tall, so no installed font can change them; `@` is a steaming bowl. */
const GLYPHS: Record<string, string> = {
  H: 'M0 0V34M13 0V34M0 17H13', O: 'M6.5 0Q13 0 13 8V26Q13 34 6.5 34Q0 34 0 26V8Q0 0 6.5 0Z', T: 'M0 0H13M6.5 0V34',
  S: 'M13 8.5V8Q13 0 6.5 0Q0 0 0 8Q0 14 6.5 17Q13 20 13 26Q13 34 6.5 34Q0 34 0 26V25.5', U: 'M0 0V26Q0 34 6.5 34Q13 34 13 26V0',
  P: 'M0 34V0H6Q13 0 13 9Q13 18 6 18H0', F: 'M0 34V0H12M0 16H9', R: 'M0 34V0H6Q13 0 13 8.5Q13 17 6 17H0M6.5 17L13 34',
  E: 'M12 0H0V34H12M0 17H9', '@': 'M0 18H36Q34 34 24 34H12Q2 34 0 18ZM6 25H30M11 8Q7 4 11 0M25 8Q21 4 25 0',
};

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

const path = (points: readonly P[]) => new Path2D('M' + points.join('L'));
function poly(c: Ink, paint: Paint, ...points: P[]): void {
  c.fillStyle = paint;
  c.fill(path(points));
}

function line(c: Ink, color: string, width: number, ...points: P[]): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(path(points));
}

function disc(c: Ink, paint: Paint, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = paint;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

function tint(g: CanvasGradient, tones: Tones): CanvasGradient {
  tones.forEach((tone, i) => g.addColorStop(i / (tones.length - 1), tone));
  return g;
}
const across = (c: Ink, x: number, w: number, tones: Tones) => tint(c.createLinearGradient(x, 0, x + w, 0), tones);
const down = (c: Ink, y: number, h: number, tones: Tones) => tint(c.createLinearGradient(0, y, 0, y + h), tones);

/** Light added to whatever is already painted. */
function glow(c: Ink, x: number, y: number, rx: number, ry: number, rgb: string, a: number): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  c.translate(x, y);
  c.scale(1, ry / rx);
  rect(c, tint(c.createRadialGradient(0, 0, 0, 0, 0, rx), [1, 0.56, 0.24, 0.07, 0].map((k) => `rgba(${rgb},${a * k})`)), -rx, -rx, rx * 2, rx * 2);
  c.restore();
}

/** A plank or cabinet square to the wall: its front, and its top or underside, whichever the eye can see. */
function block(c: Ink, x: number, y: number, w: number, h: number, tones: Tones, edge: string): void {
  const v = y > EYE[1] ? y : y + h;
  poly(c, edge, [x, v], [x + w, v], toward([x + w, v], 0.09), toward([x, v], 0.09));
  rect(c, down(c, y, h, tones), x, y, w, h);
}

function room(c: Ink, rng: Rng): void {
  rect(c, '#64543a', 0, 0, W, H);
  for (let row = 0; row < 33; row++) for (let x = L - (row % 2) * 9.2; x < R; x += 18.4) {
    const y = T + row * 9.2, t = rng.range(-13, 12) - (rng.chance(0.07) ? 34 : 0);
    rect(c, row === 15 || row === 16 ? `rgb(${16 + t},${104 + t},${74 + t})` : `rgb(${212 + t},${193 + t},${148 + t})`, x, y, 17.4, 8.2);
    rect(c, '#fff6d855', x, y, 17.4, 1.1);
  }
  poly(c, '#1c110a', [0, 0], [W, 0], [R, T], [L, T]);
  poly(c, '#2b1a10', [0, H], [W, H], [R, B], [L, B]);
  for (const x of [0, W]) poly(c, '#4b3d28', [x, 0], [x, H], toward([x, H]), toward([x, 0]));
  rect(c, down(c, 0, H, ['#1a0b03d8', '#1a0b0358', '#1a0b0318', '#1a0b0360', '#110703d8']), 0, 0, W, H);
}

function hood(c: Ink, rng: Rng): void {
  rect(c, down(c, 134, 58, ['#140803c0', '#14080300']), L, 134, 292, 58);
  for (const x of [118, 252]) glow(c, x, 150, 88, 72, '255,184,96', 0.62);
  poly(c, '#262b28', [250, 36], [322, 118], toward([322, 118]), toward([250, 36]));
  rect(c, across(c, 128, 122, STEEL), 128, 0, 122, 37);
  const face: P[] = [[128, 36], [250, 36], [322, 118], [54, 118]];
  poly(c, across(c, 54, 268, STEEL), ...face);
  c.save();
  c.clip(path(face));
  for (let i = 0; i < 70; i++) rect(c, i % 2 ? '#ffffff20' : '#1b222022', rng.range(40, 280), rng.range(36, 117), rng.range(20, 110), 0.8);
  for (let i = 0; i < 16; i++) rect(c, '#7d3f1420', rng.range(60, 312), 118 - rng.range(8, 34), rng.range(2, 9), 34);
  rect(c, down(c, 36, 82, ['#0c0f0eb0', '#0c0f0e30', '#ffb25a10', '#ffa04a70']), 50, 36, 280, 82);
  c.restore();
  for (const [a, b] of [[169, 144], [209, 232]] as const) line(c, '#1c2220', 1.6, [a, 36], [b, 118]);
  poly(c, '#0e0b09', [50, 134], [326, 134], toward([326, 134]), toward([50, 134]));
  for (const x of [118, 252]) disc(c, '#fff4cc', x, 137, 25, 2.5);
  rect(c, across(c, 50, 276, STEEL), 50, 117, 276, 17);
  rect(c, down(c, 117, 17, ['#fffbe8d0', '#ffffff10', '#12161560']), 50, 117, 276, 17);
  for (let x = 58; x < 324; x += 13) disc(c, '#2b3230', x, 126, 1.3);
}

/** A straight-sided pot standing at `foot`, open to show what is in it. */
function pot(c: Ink, x: number, foot: number, w: number, h: number, tones: Tones, fill: string): void {
  const l = x - w / 2, y = foot - h, lip = 1.5 + w * 0.05;
  disc(c, '#b98a48', x, y + h * 0.36, w / 2 + 6, 3);
  rect(c, across(c, l, w, tones), l, y, w, h);
  rect(c, down(c, y, h, ['#fff0c030', '#00000000', '#1d080090']), l, y, w, h);
  disc(c, tones[2], x, y, w / 2 + 2, lip);
  disc(c, fill, x, y + 0.4, w / 2 - 1.5, lip * 0.6);
}

/** A pan hung by its handle, its polished base to the room. */
function pan(c: Ink, x: number, rail: number, r: number, tones: Tones): void {
  const y = rail + 6 + r * 1.6;
  disc(c, '#1605026b', x + 5, y + 6, r);
  line(c, '#1d1511', 4, [x, rail], [x, y - r + 2]);
  for (const k of [1, 0.9, 0.72]) {
    disc(c, k === 1 ? tones[1] : '#2a0d0580', x, y, r * k);
    disc(c, tint(c.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r), tones), x + 0.6, y + 0.8, r * k - 0.8);
  }
}

function range(c: Ink): void {
  block(c, 42, 238, 272, 106, ['#ece2c8', '#666d66', '#2b2f2c', '#1a1c1a', '#101211'], '#15110e');
  for (let x = 62; x < 300; x += 33) disc(c, '#d2a258', x, 252, 3.6);
  for (const x of [52, 182]) {
    rect(c, across(c, x, 118, ['#454c48', '#7c847d', '#343a37']), x + 2, 266, 118, 64);
    rect(c, down(c, 284, 34, ['#5a1d08', '#e2731f', '#ffb84c']), x + 18, 284, 86, 34);
    for (const dx of [38, 61, 84]) disc(c, '#6a2a0c', x + dx, 305, 10, 6);
    rect(c, down(c, 271, 5, ['#fff0c8', '#a8742f']), x + 10, 271, 102, 4.5);
  }
  for (const [x, w] of [[98, 56], [176, 48], [256, 54]] as const) {
    glow(c, x, 231, w * 0.9, 22, '255,120,40', 0.6);
    for (let i = 0, a = x - w / 2; i < 9; i++, a += w / 9) poly(c, i % 2 ? '#ffb340' : '#58b2ff', [a, 238], [a + w / 18, 227], [a + w / 9, 238]);
  }
  pot(c, 98, 230, 62, 36, STEEL, '#7c4a1c');
  pot(c, 176, 230, 54, 29, COPPER, '#e0501d');
  line(c, '#17110e', 5, [284, 221], [320, 213]);
  pot(c, 256, 230, 62, 13, IRON, '#e9a23a');
  line(c, '#e0b466', 3, [58, 144], [318, 144]);
  for (const [x, r] of [[78, 13.5], [113, 11.5], [144, 9.5]] as const) pan(c, x, 144, r, GLEAM);
  pan(c, 274, 144, 15, IRON);
  for (const [x, foot] of [[186, 178], [207, 184], [228, 174]] as const) {
    line(c, '#e9e4d0', 2.2, [x, 143], [x, foot]);
    disc(c, across(c, x - 7, 14, STEEL), x, foot, 7, 6);
  }
  for (const [x, y] of [[92, 178], [104, 150], [176, 184]] as const) glow(c, x, y, 32, 30, '255,226,184', 0.2);
}

/** The dark way through to the back kitchen, with a warming lamp and a rail of blank order slips. */
function pass(c: Ink, rng: Rng): void {
  rect(c, '#2c1a10', 332, 146, 110, H - 146);
  rect(c, down(c, 153, 191, ['#7a3a14', '#2b130a', '#0d0706', '#070505']), 340, 153, 94, 191);
  for (const [x, h] of [[358, 24], [388, 17], [416, 28]] as const) pot(c, x, 216, 22, h, COPPER, '#1a0c07');
  rect(c, '#0a040488', 340, 180, 94, 164);
  glow(c, 387, 158, 56, 48, '255,150,62', 0.7);
  for (let i = 0; i < 6; i++) rect(c, rng.pick(['#f6e7bd', '#f1cf74', '#e7a98f']), 344 + i * 15, 155, 11, rng.range(12, 21));
  rect(c, '#d9dccf', 340, 153, 94, 3);
}

/** A nested stack, painted from the top down as each bowl hides the base of the one inside it. */
function bowls(c: Ink, x: number, foot: number, count: number, r: number, band: string): void {
  disc(c, '#fffdf2', x, foot - 4.8 - count * 4.2, r, 2.4);
  for (let y = foot - 4.8 - count * 4.2; y < foot - 8; y += 4.2) {
    c.fillStyle = across(c, x - r, r * 2, CREAM);
    c.fill(new Path2D(`M${x - r} ${y}Q${x - r * 0.85} ${y + 9} ${x - r * 0.4} ${y + 9}H${x + r * 0.4}Q${x + r * 0.85} ${y + 9} ${x + r} ${y}Z`));
    rect(c, band, x - r + 0.8, y + 1.8, r * 2 - 1.6, 1.2);
  }
}

function produce(c: Ink, rng: Rng, x: number, w: number, r: number, colors: Tones): void {
  for (let row = 2; row >= 0; row--) for (let a = x + r + row * r * 0.8; a <= x + w - r - row * r * 0.8 + 1; a += r * 1.7) {
    const y = 238 - row * r * 1.05 + rng.range(-1, 1);
    disc(c, '#1d0a0599', a + 1, y + 1.6, r);
    disc(c, rng.pick(colors), a, y, r);
    disc(c, '#fff3c480', a - r * 0.3, y - r * 0.38, r * 0.3);
  }
  for (const y of [237, 244]) rect(c, down(c, y, 6, WOOD), x - 2, y, w + 4, 6);
}

function stores(c: Ink, rng: Rng): void {
  for (const [x, y, w] of [[632, 108, 80], [632, 158, 80], [452, 205, 262]] as const) {
    rect(c, down(c, y, 24, ['#140602b0', '#14060200']), x, y + 6, w, 20);
    block(c, x, y, w, 6, WOOD, '#2a160b');
  }
  for (const [i, tones] of [AMBER, TIN, AMBER, ENAMEL].entries()) {
    rect(c, across(c, 635 + i * 19, 16, tones), 635 + i * 19, 80, 16, 28);
    rect(c, '#d2a75f', 636 + i * 19, 76, 14, 5);
  }
  for (const [x, foot] of [[634, 158], [653, 158], [672, 158], [691, 158], [643, 136], [662, 136], [681, 136]] as const) {
    rect(c, across(c, x, 17, STEEL), x, foot - 22, 17, 22);
    rect(c, across(c, x, 17, TIN), x, foot - 19.5, 17, 17);
    disc(c, '#ffeec2', x + 8.5, foot - 11, 5.6);
    disc(c, '#cf2f17', x + 8.5, foot - 10.4, 3.7);
  }
  for (const [i, count] of [6, 8, 5, 7, 6].entries()) bowls(c, 472 + i * 34, 205, count, 15, i % 2 ? '#13704f' : '#5c412760');
  pot(c, 660, 205, 44, 27, COPPER, '#3a150a');
  rect(c, '#0e0805', 450, 258, 308, H - 258);
  for (const [x, tones] of [[600, STEEL], [660, ENAMEL], [718, COPPER]] as const) pot(c, x, 336, 44, 50, tones, '#0c0806');
  block(c, 446, 250, 316, 9, ['#eab774', '#a4683a', '#4c2a15'], '#8a5a33');
  for (const [x, y] of [[480, 240], [526, 240], [503, 229]] as const) {
    disc(c, down(c, y - 9, 19, ['#f2b563', '#c1702b', '#6a3110']), x, y, 24, 9.5);
    for (const dx of [-9, 0, 9]) line(c, '#ffe0a0', 1.8, [x + dx - 2, y - 2], [x + dx + 3, y - 7]);
  }
  produce(c, rng, 564, 58, 6.4, ['#d8371c', '#ee5a2a', '#b92614']);
  produce(c, rng, 632, 60, 9.5, ['#6f9a3a', '#9dbb55', '#4f8038']);
  produce(c, rng, 702, 52, 6, ['#f0a02c', '#e47a22', '#f5c04a']);
}

function letters(c: Ink, word: string, x: number, y: number, size: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.strokeStyle = color;
  c.lineWidth = 5.6;
  c.lineCap = 'square';
  for (const ch of word) {
    if (ch !== ' ') c.stroke(new Path2D(GLYPHS[ch]));
    c.translate(ch === ' ' ? 9 : 20, 0);
  }
  c.restore();
}

function soupSign(c: Ink): void {
  rect(c, '#0f050280', 465, 74, 168, 90);
  for (const x of [476, 610]) line(c, '#d6a656', 1.8, [x, 58], [x, 68]);
  rect(c, down(c, 67, 91, ['#e6b565', '#8a5526', '#c98f45']), 458, 67, 170, 91);
  rect(c, down(c, 70, 85, ['#152a23', '#0a1713']), 461.5, 70.5, 163, 84);
  letters(c, 'HOT SOUP', 474, 79, 1, '#a63a18');
  letters(c, 'HOT SOUP', 472, 77, 1, '#fff3d0');
  letters(c, '@', 492, 122, 0.76, '#fff3d0');
  letters(c, 'FREE', 537, 122, 0.76, '#ffcf70');
}

/** Paints the 768 x 344 px room at the origin of whatever transform the caller has set. */
export function drawElmKitchen(c: CanvasRenderingContext2D): void {
  const rng = new Rng(0x50a9);
  c.save();
  c.clip(path([[0, 0], [W, 0], [W, H], [0, H]]));
  for (const paint of [room, hood, range, pass, stores]) paint(c, rng);
  block(c, 0, 43, W, 17, ['#7a4d2b', '#3d2314', '#1b0e08'], '#0c0604');
  line(c, '#e0b466', 3, [330, 60], [330, 74], [430, 74], [430, 60]);
  for (const [x, r] of [[352, 21], [393, 16], [419, 9]] as const) pan(c, x, 74, r, GLEAM);
  // Shadow gathers at the floor and in both corners; the light goes on over it.
  rect(c, down(c, 236, H - 236, ['#0a040200', '#0a0402b8']), 0, 236, W, H - 236);
  rect(c, across(c, 0, W, ['#0a0402b0', '#0a040200', '#0a040200', '#0a040200', '#0a040200', '#0a040200', '#0a0402b0']), 0, 0, W, H);
  for (const [x, y] of [[113, 302], [652, 226]] as const) glow(c, x, y, 110, 46, '255,155,66', 0.4);
  for (const [x, y, r] of [[24, 92, 16], [443, 86, 13], [742, 92, 16]] as const) {
    glow(c, x, y + 8, 118, 96, '255,186,98', 0.55);
    line(c, '#0c0806', 2, [x, 58], [x, y - r]);
    rect(c, '#d6a656', x - r * 0.4, y - r - 2, r * 0.8, 5);
    disc(c, tint(c.createRadialGradient(x, y + 3, 0, x, y, r + 3), ['#fffef4', '#fff6d6', '#ffe5a8', '#e5a75a']), x, y, r, r * 0.88);
  }
  soupSign(c);
  c.restore();
}
