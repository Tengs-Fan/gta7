// The lit room behind the bench at North Star TV on East Elm: a rack of working sets, pegged tools and shelves of parts.
// One painting, 768 x 344 px at about 100 px to the metre, in one-point perspective from a customer's eye at the opening.
import { Rng } from '../../core/rng';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
type P = readonly [x: number, y: number];
type Picture = 'star' | 'bars' | 'snow' | 'off';

const W = 768, H = 344, TAU = Math.PI * 2;
const EYE: P = [384, 180];
/** How far towards the eye point the back wall stands. */
const DEEP = 44 / 384;
const [L, T] = toward([0, 0], DEEP), [R, B] = toward([W, H], DEEP);

/** The bank of sets, each row from its ends inwards so that nearer cabinets cover the sides of those beyond. */
const SETS: readonly (readonly [x: number, foot: number, w: number, h: number, walnut: boolean, picture: Picture, turn: number])[] = [
  [286, 137, 100, 74, true, 'star', 0.1], [494, 137, 108, 80, true, 'star', 0.75], [392, 137, 96, 68, false, 'bars', 0],
  [286, 245, 88, 76, false, 'snow', 0], [518, 245, 84, 72, false, 'bars', 0], [380, 245, 132, 96, true, 'star', 0.4],
  [286, 335, 104, 74, true, 'off', 0], [500, 335, 102, 74, false, 'bars', 0], [396, 335, 98, 68, true, 'star', 0.95],
];
const SPILL: Record<Picture, string> = { star: '62,140,235', bars: '150,190,170', snow: '150,190,205', off: '0,0,0' };
const LAMPS = [[250, 54, 23], [672, 58, 25]] as const;

function toward([x, y]: P, k: number): P {
  return [x + (EYE[0] - x) * k, y + (EYE[1] - y) * k];
}

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

function poly(c: Ink, paint: Paint, ...points: P[]): void {
  c.fillStyle = paint;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}

function disc(c: Ink, paint: Paint, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = paint;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function line(c: Ink, color: string, width: number, ...points: P[]): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

function fade(c: Ink, x0: number, y0: number, x1: number, y1: number, ...stops: (readonly [number, string])[]): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

/** Light added to whatever is already painted. */
function glow(c: Ink, x: number, y: number, rx: number, ry: number, rgb: string, a: number): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [at, k] of [[0, 1], [0.35, 0.5], [0.7, 0.12], [1, 0]] as const) g.addColorStop(at, `rgba(${rgb},${a * k})`);
  rect(c, g, -rx, -rx, rx * 2, rx * 2);
  c.restore();
}

/** A box square to the wall: its front, and whichever of its sides the eye can see. */
function block(c: Ink, x: number, y: number, w: number, h: number, k: number, front: Paint, side: Paint, top: Paint): void {
  const flank = (paint: Paint, a: P, b: P) => poly(c, paint, a, b, toward(b, k), toward(a, k));
  if (y > EYE[1]) flank(top, [x, y], [x + w, y]);
  if (y + h < EYE[1]) flank(side, [x, y + h], [x + w, y + h]);
  if (x + w < EYE[0]) flank(side, [x + w, y], [x + w, y + h]);
  if (x > EYE[0]) flank(side, [x, y], [x, y + h]);
  rect(c, front, x, y, w, h);
}

function plank(c: Ink, x: number, y: number, w: number): void {
  block(c, x, y, w, 6, 0.09, fade(c, 0, y, 0, y + 6, [0, '#b57a45'], [0.3, '#70401f'], [1, '#371c0e']), '#1d0f08', '#6a4226');
}

function room(c: Ink): void {
  rect(c, '#0b1214', 0, 0, W, H);
  rect(c, fade(c, 0, T, 0, B, [0, '#1b4347'], [0.6, '#16353a'], [1, '#0a1719']), L, T, R - L, B - T);
  for (let x = L; x < R; x += 17) {
    rect(c, '#081517', x, T, 1.3, B - T);
    rect(c, '#2f646440', x + 1.3, T, 1, B - T);
  }
  poly(c, '#17100c', [0, 0], [W, 0], [R, T], [L, T]);
  for (let x = -32; x < W; x += 80) poly(c, '#2d1d13', [x, 0], [x + 17, 0], toward([x + 17, 0], DEEP), toward([x, 0], DEEP));
  // The side walls are shelved to the ceiling, seen nearly edge on and left in shadow.
  for (const x of [0, W]) {
    poly(c, '#070b0c', [x, 0], toward([x, 0], DEEP), toward([x, H], DEEP), [x, H]);
    for (const [y, h, color] of [[92, 47, '#2b1a11'], [168, 40, '#14292b'], [246, 52, '#20170f'], [322, 45, '#122022']] as const) {
      poly(c, color, [x, y - h], toward([x, y - h], 0.07), toward([x, y], 0.07), [x, y]);
      poly(c, '#6d4425', [x, y], toward([x, y], DEEP), toward([x, y + 5], DEEP), [x, y + 5]);
    }
  }
}

function coil(c: Ink, color: string, shine: string, x: number, y: number, r: number): void {
  for (let i = 0; i < 6; i++) {
    c.strokeStyle = i % 2 ? '#0c0b0a70' : color;
    c.lineWidth = i % 2 ? 0.8 : 2.8;
    c.beginPath();
    c.ellipse(x + Math.sin(i * 2.4), y + Math.cos(i * 1.7), r - i * 1.3, (r - i * 1.3) * 1.07, 0, 0, TAU);
    c.stroke();
  }
  c.strokeStyle = shine;
  c.lineWidth = 0.9;
  c.beginPath();
  c.arc(x, y, r, 3.6, 5.3);
  c.stroke();
  rect(c, color, x - 2.5, y + r - 9, 5, 11);
}

/** What hangs on the pegboard; given a `shade`, only the shadow it throws. */
function tools(c: Ink, shade?: string): void {
  const ink = (color: string): string => shade ?? color;
  for (let i = 0; i < 5; i++) {
    const [x, tall] = [70 + i * 12, 54 - i * 6];
    rect(c, ink('#c5c6b8'), x - 1.1, 124 + tall * 0.42, 2.2, tall * 0.58);
    rect(c, ink(['#b43a22', '#e09a2f', '#1f7f7c'][i % 3]), x - 3.4, 122, 6.8, tall * 0.44);
    rect(c, ink('#fff0c066'), x + 1, 123, 1.2, tall * 0.4);
  }
  c.lineCap = 'round';
  for (const [x, grip] of [[142, '#c2412a'], [168, '#23858a']] as const) for (const s of [-1, 1]) {
    line(c, ink('#a9ada6'), 3.6, [x - s * 1.4, 124], [x - s * 2.6, 134], [x + s * 2, 146]);
    line(c, ink(grip), 4.2, [x + s * 2, 147], [x + s * 7, 160], [x + s * 5.5, 180]);
  }
  line(c, ink('#b9bcb2'), 4.4, [194, 128], [194, 178]);
  for (const y of [127, 179]) disc(c, ink('#b9bcb2'), 194, y, 6.4);
  if (!shade) for (const y of [124, 182]) disc(c, '#6a431f', 194, y, 3.2);
  c.lineCap = 'butt';
  coil(c, ink('#1b1d1e'), ink('#8d8f88'), 226, 144, 17);
  coil(c, ink('#2a8f8c'), ink('#a5e6d7'), 224, 198, 17);
  // A bench meter, two rolls of tape and a hammer along the foot of the board.
  rect(c, ink('#d08d27'), 64, 186, 34, 34);
  rect(c, ink('#f7e9bf'), 68, 190, 26, 13);
  if (!shade) line(c, '#8a2114', 1.2, [81, 203], [88, 193]);
  disc(c, ink('#241a13'), 81, 212, 5);
  for (const [x, color] of [[116, '#e0692a'], [142, '#191b1c']] as const) {
    disc(c, ink(color), x, 205, 11.5);
    if (!shade) disc(c, '#6a431f', x, 205, 5.5);
  }
  rect(c, ink('#a5622f'), 176, 190, 5, 32);
  rect(c, ink('#8c918e'), 165, 187, 26, 8);
}

function workWall(c: Ink, rng: Rng): void {
  rect(c, '#04090a99', 48, 118, 198, 114);
  rect(c, '#3b2110', 53, 111, 198, 117);
  rect(c, fade(c, 251, 0, 56, 0, [0, '#c98a47'], [0.45, '#8f5c2e'], [1, '#50321b']), 56, 114, 192, 111);
  for (let x = 62; x < 246; x += 9) for (let y = 119; y < 224; y += 9) rect(c, '#2c180b', x, y, 1.6, 1.6);
  c.save();
  c.translate(-4, 5);
  tools(c, '#1f0e0575');
  c.restore();
  tools(c);
  for (const y of [236, 264]) for (let i = 0; i < 7; i++) {
    const x = 55 + i * 28;
    rect(c, '#090807', x, y, 26, 15);
    for (let k = 0; k < 6; k++) disc(c, rng.pick(['#c99a4b', '#a9aea5', '#b4502c', '#5f9a94']), x + rng.range(4, 22), y + rng.range(5, 10), 2.2);
    const color = rng.pick(['#287472', '#b0742a', '#87371f', '#31505a']);
    poly(c, color, [x - 1, y + 9], [x + 27, y + 9], [x + 25, y + 25], [x + 1, y + 25]);
    rect(c, '#ffe2a34d', x - 1, y + 9, 28, 1.4);
    rect(c, '#e6d3a0', x + 8, y + 14, 10, 4.5);
  }
  plank(c, 50, 290, 202);
  rect(c, '#140d09', 54, 296, 194, 30);
}

function partsWall(c: Ink): void {
  rect(c, '#04090a80', 612, 74, 104, 226);
  for (const y of [124, 192, 258]) plank(c, 622, y, 98);
  // An arched wireless, and valve cartons.
  for (const [dx, wood] of [[-5, '#1f1008'], [0, fade(c, 628, 0, 668, 0, [0, '#512b15'], [0.6, '#a9683a'], [1, '#6b3b1e'])]] as const) {
    c.fillStyle = wood;
    c.beginPath();
    c.moveTo(628 + dx, 124);
    c.lineTo(628 + dx, 98);
    c.quadraticCurveTo(628 + dx, 75, 648 + dx, 75);
    c.quadraticCurveTo(668 + dx, 75, 668 + dx, 98);
    c.lineTo(668 + dx, 124);
    c.fill();
  }
  disc(c, '#d3a052', 648, 94, 13);
  for (const x of [640, 646.5, 653]) rect(c, '#4c2814', x, 81, 3, 26);
  rect(c, '#ffd27c', 640, 110, 16, 5);
  for (const x of [634, 662]) disc(c, '#1c100a', x, 114, 2.8);
  for (const [x, w, h, color] of [[678, 17, 27, '#a83f23'], [697, 19, 34, '#d2a252']] as const) {
    block(c, x, 124 - h, w, h, 0.04, color, '#2b140c', color);
    rect(c, '#f0dfae', x + 2, 124 - h + 6, w - 4, 8);
  }
  // The orange reel: far flange, wound cable, near flange.
  disc(c, '#7a3110', 637, 168, 23.5);
  disc(c, '#121314', 643, 168, 18);
  disc(c, fade(c, 640, 144, 664, 192, [0, '#ff9a4a'], [0.45, '#e86721'], [1, '#9c3c12']), 651, 168, 23.5);
  for (let i = 0; i < 5; i++) disc(c, '#2a150b', 651 + 14.5 * Math.cos((i / 5) * TAU + 0.3), 168 + 14.5 * Math.sin((i / 5) * TAU + 0.3), 4.4);
  disc(c, '#ffc58a', 651, 168, 6);
  disc(c, '#1d120c', 651, 168, 3);
  coil(c, '#24292b', '#93a5a2', 698, 173, 17);
  // A table wireless with its dial lit, beside three valves on test.
  block(c, 628, 222, 52, 36, 0.05, fade(c, 0, 222, 0, 258, [0, '#a5673a'], [1, '#4a2612']), '#1f1008', '#b98150');
  rect(c, '#2d1a10', 632, 227, 27, 26);
  for (let y = 230; y < 252; y += 4) rect(c, '#b98a4c', 634, y, 23, 1.7);
  disc(c, '#ffcf73', 669, 236, 7.5);
  line(c, '#71200f', 1.2, [669, 236], [674, 231]);
  disc(c, '#d5a559', 669, 250, 3);
  for (const x of [690, 702, 714]) {
    rect(c, '#1a1511', x - 4, 252, 8, 6);
    disc(c, '#7fa59a70', x, 243, 5, 10);
    rect(c, '#ff9c38', x - 1.5, 239, 3, 10);
    glow(c, x, 243, 11, 14, '255,140,40', 0.7);
  }
  coil(c, '#cf5c22', '#ffc68c', 650, 291, 19);
  coil(c, '#1f7472', '#8fd8cd', 694, 290, 18);
}

/** A picture tube's outline: soft corners, every edge bowed out. */
function tube(c: Ink, x: number, y: number, w: number, h: number): void {
  const r = 0.16 * h, b = 0.035 * w;
  c.beginPath();
  c.moveTo(x + r, y);
  c.quadraticCurveTo(x + w / 2, y - b, x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.quadraticCurveTo(x + w + b, y + h / 2, x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.quadraticCurveTo(x + w / 2, y + h + b, x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.quadraticCurveTo(x - b, y + h / 2, x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

/** Test bars bowed by the glass. This and the ident are drawn 100 x 76. */
function bars(c: Ink): void {
  const bend = (u: number, v: number): P => {
    const [p, q] = [u / 50 - 1, v / 38 - 1];
    return [50 + 50 * p * (1 + 0.08 * (1 - q * q)), 38 + 38 * q * (1 + 0.08 * (1 - p * p))];
  };
  const row = (top: number, foot: number, colors: readonly string[]) => colors.forEach((color, i) => {
    const [a, b] = [(i / colors.length) * 100, ((i + 1) / colors.length) * 100 + 0.7];
    const steps = [0, 0.25, 0.5, 0.75, 1].map((t) => top + (foot - top) * t);
    poly(c, color, ...steps.map((v) => bend(a, v)), ...steps.reverse().map((v) => bend(b, v)));
  });
  row(0, 52, ['#d2d0c0', '#d3c23a', '#3fc1c4', '#48b557', '#c257a8', '#cc4433', '#304bb8']);
  row(51.5, 58, ['#304bb8', '#101114', '#c257a8', '#101114', '#3fc1c4', '#101114', '#d2d0c0']);
  row(57.5, 76, ['#173a5c', '#f4f1e2', '#3a2069', '#101114', '#17191c']);
}

/** The shop's own ident: a faceted star, spinning as it trails three colours over midnight-blue mountains. */
function ident(c: Ink, turn: number): void {
  rect(c, fade(c, 0, 0, 0, 62, [0, '#0a1450'], [0.6, '#1d4aa0'], [1, '#55bdb5']), -6, -6, 112, 90);
  for (const [x, y] of [[10, 12], [24, 24], [36, 8], [88, 10], [92, 38], [80, 50], [14, 36]] as const) disc(c, '#e9f3e0', x, y, 0.9);
  poly(c, '#24559a', [-6, 62], [12, 48], [24, 57], [44, 40], [60, 56], [78, 43], [106, 60], [106, 84], [-6, 84]);
  poly(c, '#d5efe6', [44, 40], [51, 47], [46, 46], [43, 50], [37, 46]);
  poly(c, '#d5efe6', [78, 43], [86, 48], [80, 48], [77, 51], [71, 49]);
  poly(c, '#0a1a44', [-6, 72], [18, 58], [34, 68], [58, 55], [80, 67], [106, 56], [106, 84], [-6, 84]);
  for (const [o, color] of [[-9, '#ffb13d'], [-3, '#ee5a2c'], [3, '#35c0b4']] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(66, 27 + o);
    c.quadraticCurveTo(36, 24 + o * 1.2, -8, 48 + o * 1.6);
    c.lineTo(-8, 57.6 + o * 1.6);
    c.quadraticCurveTo(36, 31.2 + o * 1.2, 66, 33 + o);
    c.fill();
  }
  const at = (a: number, r: number): P => [67 + r * Math.cos(a), 27 + r * Math.sin(a)];
  c.strokeStyle = '#fff0b8';
  c.lineWidth = 1.5;
  for (const a of [-1.3, 0.8]) {
    c.beginPath();
    c.arc(67, 27, 21, a + turn, a + turn + 1.2);
    c.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const a = turn - TAU / 4 + (i / 5) * TAU;
    poly(c, '#fff7d2', [67, 27], at(a - TAU / 10, 7.5), at(a, 18));
    poly(c, '#f6b52f', [67, 27], at(a, 18), at(a + TAU / 10, 7.5));
  }
}

function set(c: Ink, rng: Rng, [x, foot, w, h, walnut, picture, turn]: (typeof SETS)[number]): void {
  const y = foot - h;
  const [lit, body, dark] = walnut ? ['#b8763f', '#6d3d20', '#341a0d'] : ['#697273', '#30373a', '#14191b'];
  block(c, x, y, w, h, 0.1, fade(c, 0, y, 0, foot, [0, lit], [0.1, body], [1, dark]), walnut ? '#1f1008' : '#0a0e0f', lit);
  if (walnut) for (let i = 0; i < 9; i++) rect(c, '#1d0b0459', x + rng.range(0, w * 0.4), y + rng.range(2, h - 2), w * rng.range(0.3, 0.6), 0.9);
  rect(c, '#0b0c0c', x + 5, y + 5, w - 10, h - 10);

  // The control panel: a channel knob, a tuning knob and the speaker's slots.
  const px = x + w * 0.79, pw = w * 0.21 - 7, r = Math.min(pw * 0.42, h * 0.1);
  rect(c, fade(c, px, 0, px + pw, 0, [0, '#4a4538'], [0.5, '#8a7a55'], [1, '#383429']), px, y + 7, pw, h - 14);
  for (const [k, cy] of [y + 9 + r * 1.2, y + 12 + r * 3.5].entries()) {
    disc(c, '#d9ad61', px + pw / 2, cy, r);
    disc(c, '#15120f', px + pw / 2, cy, r * 0.76);
    line(c, '#f3dfad', 1.2, [px + pw / 2, cy], [px + pw / 2 + r * (k ? 0.5 : -0.3), cy - r * 0.6]);
  }
  for (let s = y + h * 0.62; s < foot - 10; s += 3.4) rect(c, '#14110d', px + 2, s, pw - 4, 1.6);

  const sx = x + 10, sy = y + 10, sw = w * 0.79 - 15, sh = h - 20;
  tube(c, sx - 2, sy - 2, sw + 4, sh + 4);
  c.fillStyle = '#020303';
  c.fill();
  c.strokeStyle = '#a99c7c70';
  c.lineWidth = 1;
  c.stroke();
  c.save();
  tube(c, sx, sy, sw, sh);
  c.clip();
  if (picture === 'off') rect(c, fade(c, sx, sy, sx + sw, sy + sh, [0, '#3d5552'], [0.4, '#16221f'], [1, '#080d0c']), sx - 5, sy - 5, sw + 10, sh + 10);
  else if (picture === 'snow') {
    for (let v = sy - 3; v < sy + sh + 3; v += 1.6) for (let u = sx - 3; u < sx + sw + 3; u += 2.2) {
      const tone = Math.round(rng.range(35, 235) * (v > sy + sh * 0.58 && v < sy + sh * 0.74 ? 0.5 : 1));
      rect(c, `rgb(${tone * 0.9},${tone},${tone})`, u, v, 2.4, 1.8);
    }
  } else {
    c.save();
    c.translate(sx, sy);
    c.scale(sw / 100, sh / 76);
    if (picture === 'star') ident(c, turn);
    else bars(c);
    c.restore();
  }
  for (let v = sy - 3; v < sy + sh + 3; v += 2) rect(c, '#00000024', sx - 4, v, sw + 8, 0.8);
  // The glass falls away at its edge, and holds a warm reflection of the lamp.
  const curve = c.createRadialGradient(sx + sw * 0.47, sy + sh * 0.44, sh * 0.3, sx + sw / 2, sy + sh / 2, sw * 0.68);
  curve.addColorStop(0, 'rgba(0,4,12,0)');
  curve.addColorStop(1, 'rgba(0,4,12,0.72)');
  rect(c, curve, sx - 5, sy - 5, sw + 10, sh + 10);
  poly(c, '#ffffff14', [sx - 4, sy - 4], [sx + sw * 0.5, sy - 4], [sx + sw * 0.22, sy + sh + 4], [sx - 4, sy + sh + 4]);
  disc(c, '#ffe0a090', sx + sw * (x < EYE[0] ? 0.18 : 0.82), sy + sh * 0.13, sw * 0.07, sh * 0.03);
  c.restore();
}

function bank(c: Ink, rng: Rng): void {
  rect(c, fade(c, 0, 40, 0, B, [0, '#0a1416'], [1, '#040708']), 276, 40, 334, B - 40);
  for (const y of [138, 246, 336]) block(c, 276, y, 334, 7, 0.1, fade(c, 0, y, 0, y + 7, [0, '#61787a'], [0.3, '#273336'], [1, '#0d1214']), '#060a0b', '#1b2628');
  for (const s of [-1, 1]) line(c, '#d8c08a', 1.3, [440, 70], [440 + s * 27, 37 + s * 3]);
  for (const tv of SETS) set(c, rng, tv);
  for (const y of [145, 253]) rect(c, fade(c, 0, y, 0, y + 17, [0, '#000000a0'], [1, '#00000000']), 284, y, 318, 17);
  for (const x of [275, 603]) {
    block(c, x, 36, 8, H - 36, 0.06, fade(c, x, 0, x + 8, 0, [0, '#6f8584'], [0.35, '#2a3739'], [1, '#0e1416']), '#070b0c', '#22302f');
    for (let y = 44; y < H; y += 11) rect(c, '#050808', x + 3, y, 2.4, 5);
  }
  // Aerial leads slung along the lip of the top shelf.
  for (const [a, b, sag, color] of [[312, 404, 24, '#101314'], [452, 566, 28, '#b9571f']] as const) {
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(a, 141);
    c.quadraticCurveTo((a + b) / 2, 141 + sag, b, 141);
    c.stroke();
  }
}

function repairsSign(c: Ink): void {
  rect(c, '#02070899', 44, 53, 180, 57);
  block(c, 50, 42, 178, 56, 0.05, '#c39347', '#38230f', '#e6bd73');
  rect(c, '#1a2324', 52, 44, 174, 52);
  rect(c, fade(c, 0, 46, 0, 94, [0, '#ffd778'], [0.4, '#fff1b8'], [1, '#f4ab3d']), 88, 46, 136, 48);
  rect(c, fade(c, 0, 46, 0, 94, [0, '#1c8783'], [1, '#0d4f52']), 54, 46, 32, 48);
  poly(c, '#fff0a8', [74, 49], [58, 73], [68, 73], [63, 91], [82, 65], [71, 65], [79, 49]);
  c.font = '900 40px Impact, "Arial Black", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#5c120c';
  c.fillText('REPAIRS', 156, 85, 126);
}

function lamp(c: Ink, x: number, y: number, r: number): void {
  // Three nested cones make one soft-edged beam.
  c.save();
  c.globalCompositeOperation = 'screen';
  for (const spread of [46, 66, 88]) poly(c, fade(c, 0, y, 0, y + 200, [0, 'rgba(255,176,82,0.17)'], [1, 'rgba(255,150,60,0)']), [x - r, y], [x + r, y], [x + spread, y + 200], [x - spread, y + 200]);
  c.restore();
  glow(c, x, y + 10, 92, 78, '255,170,74', 0.62);
  line(c, '#0a0908', 2, [x, 0], [x, y - r]);
  rect(c, '#d3a052', x - 4, y - r - 3, 8, 7);
  c.fillStyle = fade(c, x - r, 0, x + r, 0, [0, '#0c3638'], [0.35, '#3f9b94'], [0.6, '#196062'], [1, '#092a2c']);
  c.beginPath();
  c.moveTo(x - r, y);
  c.quadraticCurveTo(x - r * 0.8, y - r * 0.85, x, y - r * 0.9);
  c.quadraticCurveTo(x + r * 0.8, y - r * 0.85, x + r, y);
  c.fill();
  // From below the eye sees up into the shade, to the bulb.
  disc(c, '#c98d3c', x, y, r, r * 0.27);
  disc(c, '#ffd584', x, y + 0.6, r * 0.88, r * 0.2);
  disc(c, '#fffbe6', x, y + 1.5, r * 0.3, r * 0.24);
}

/** Paints the 768 x 344 px room at the origin of whatever transform the caller has set. */
export function drawNorthStar(c: CanvasRenderingContext2D): void {
  const rng = new Rng(0x5747);
  c.save();
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  room(c);
  workWall(c, rng);
  partsWall(c);
  bank(c, rng);
  repairsSign(c);
  // Shadow gathers at the floor and in both corners; the light goes on over it.
  rect(c, fade(c, 0, 215, 0, H, [0, 'rgba(3,5,8,0)'], [1, 'rgba(3,5,8,0.74)']), 0, 215, W, H - 215);
  rect(c, fade(c, 0, 0, W, 0, [0, 'rgba(3,5,8,0.7)'], [0.13, 'rgba(3,5,8,0)'], [0.9, 'rgba(3,5,8,0)'], [1, 'rgba(3,5,8,0.7)']), 0, 0, W, H);
  for (const [x, foot, w, h, , picture] of SETS) if (picture !== 'off') glow(c, x + w * 0.42, foot - h / 2, w * 0.95, h * 0.95, SPILL[picture], 0.3);
  glow(c, 156, 72, 136, 66, '255,176,76', 0.3);
  for (const [x, y, r] of LAMPS) lamp(c, x, y, r);
  c.restore();
}
