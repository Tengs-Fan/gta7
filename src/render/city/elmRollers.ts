// The murals neighbours painted on two East Elm shutters, seen only while they are down: Jo's soup and the North Star.
// Each is 512 x 256 at about 75 px to the metre. An awning can hide the top 60 px and people stand before the bottom third,
// so leave the upper slats free for the shadows of the pendant lamps.
import { Rng } from '../../core/rng';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;

const W = 512, H = 256, TAU = Math.PI * 2;
/** The height of a slat, the bare metal in the guides at either side, and the space between letters in their own units. */
const PITCH = 9, GUIDE = 10, GAP = 7;

/** Stencil capitals as [width, strokes], 40 tall with a stroke of 6. Most round letters keep the bridges of a cut card. */
const GLYPHS: Record<string, readonly [number, string]> = {
  ' ': [6, ''], '–': [14, 'M1 20H13'], A: [22, 'M3 40L9 0M19 40L13 0M6 27H16'], E: [18, 'M18 3H3V37H18M3 20H15'],
  G: [20, 'M17 12V10Q17 3 10 3Q3 3 3 10V30Q3 37 10 37Q17 37 17 30V22H10'], H: [20, 'M3 0V40M17 0V40M3 20H17'], I: [6, 'M3 0V40'],
  J: [18, 'M15 0V30Q15 37 9 37Q3 37 3 30V27'], L: [18, 'M3 0V37H18'], M: [26, 'M3 40V0M23 40V0M4 1L13 26L22 1'],
  N: [20, 'M3 0V40M17 0V40M4 1L16 39'], O: [20, 'M8.7 3Q3 3 3 11V29Q3 37 8.7 37M11.3 3Q17 3 17 11V29Q17 37 11.3 37'],
  P: [20, 'M3 0V40M8.5 3H10Q17 3 17 12Q17 21 10 21H8.5'], R: [20, 'M3 0V40M8.5 3H10Q17 3 17 11.5Q17 20 10 20H8.5M10.5 20L17 40'],
  S: [20, 'M17 12V10Q17 3 10 3Q3 3 3 10Q3 17 10 20Q17 23 17 30Q17 37 10 37Q3 37 3 30V28'], T: [20, 'M0 3H20M10 3V40'],
  U: [20, 'M3 0V29Q3 37 8.7 37M17 0V29Q17 37 11.3 37'], V: [20, 'M3 0L10 37L17 0'], 1: [10, 'M1 8L7 3V40'],
  6: [20, 'M17 11V10Q17 3 10 3Q3 3 3 10V30Q3 37 8.7 37M11.3 37Q17 37 17 30V25Q17 18 10 18H3'],
  8: [20, 'M8.7 3Q3 3 3 11Q3 19 10 19Q17 19 17 11Q17 3 11.3 3M8.7 37Q3 37 3 28Q3 19 10 19Q17 19 17 28Q17 37 11.3 37'],
};

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

function disc(c: Ink, paint: Paint, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = paint;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

/** An SVG path: its outline first, then its fill over the inner half of that. */
function shape(c: Ink, d: string, paint: Paint | null, ink?: string, width = 5): void {
  const p = new Path2D(d);
  if (ink) {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.stroke(p);
  }
  if (!paint) return;
  c.fillStyle = paint;
  c.fill(p);
}

/** A gradient along a line, its colours evenly spaced. */
function fade(c: Ink, x0: number, y0: number, x1: number, y1: number, ...colors: string[]): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

/** Stencilled words filling a box exactly, outlined in `ink` all round and through the bridges, with a `drop` below right. */
function lettering(c: Ink, words: string, x: number, y: number, w: number, h: number, paint: string, ink: string, drop: string): void {
  const glyphs = [...words].map((ch) => GLYPHS[ch]!);
  const wide = w / glyphs.reduce((sum, [size]) => sum + size + GAP, -GAP);
  const stamp = (color: string, dx: number, dy: number): void => {
    c.save();
    c.translate(x + dx, y + dy);
    c.scale(wide, h / 40);
    for (const [size, d] of glyphs) {
      shape(c, d, null, color, 6);
      c.translate(size + GAP, 0);
    }
    c.restore();
  };
  stamp(drop, 4, 4);
  for (let i = 0; i < 8; i++) stamp(ink, 2.6 * Math.cos((i / 8) * TAU), 2.6 * Math.sin((i / 8) * TAU));
  stamp(paint, 0, 0);
}

/** A copper pan rising like the sun behind the table, and on the table a bowl whose steam makes a heart. */
function soup(c: Ink): void {
  const ink = '#0d2b2d', cream = '#fff3d0';
  rect(c, fade(c, 0, 0, 0, H, '#328d84', '#287b76', '#1b5c5e'), 0, 0, W, H);
  c.fillStyle = '#e6f4c81c';
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    c.moveTo(106, 100);
    for (const a of [i, i + 0.5]) c.lineTo(106 + 640 * Math.cos((a / 16) * TAU), 100 + 640 * Math.sin((a / 16) * TAU));
  }
  c.fill();
  disc(c, ink, 106, 100, 67);
  disc(c, '#ffd9a0', 106, 100, 64.5);
  disc(c, fade(c, 60, 50, 150, 140, '#eda066', '#c86f3a', '#9c4a26'), 106, 100, 61);

  // A checked cloth with a scalloped hem, hanging from the table's copper edge.
  let hem = `M0 130H${W}V166`;
  for (let i = 0; i < 16; i++) hem += 'q-16 30 -32 0';
  shape(c, hem + 'Z', '#ecdcb6', '#0d2b2d90', 6);
  c.save();
  c.clip(new Path2D(hem + 'Z'));
  for (let x = 0; x < W; x += 32) rect(c, '#b9582d8c', x, 130, 16, 60);
  for (const y of [146, 178]) rect(c, '#b9582d8c', 0, y, W, 16);
  c.restore();
  rect(c, fade(c, 0, 127, 0, 136, '#ffd3a0', '#c06a37', '#5b2511'), 0, 127, W, 9);

  shape(c, 'M60 103Q63 126 88 127H120Q145 126 148 103Z', fade(c, 60, 0, 148, 0, '#d9c79c', '#fffbea', '#efe3c2', '#a8966c'), ink);
  shape(c, 'M64 113Q104 124 144 113', null, '#17805b', 3.4);
  disc(c, ink, 104, 102, 46.5, 11.5);
  disc(c, cream, 104, 102, 44, 9.5);
  disc(c, '#b9521a', 104, 102.5, 39.5, 7);
  // Lentils on a sunflower spiral, flattened with the surface they float on, and a few leaves.
  for (let i = 1; i < 34; i++) {
    const r = Math.sqrt(i / 34);
    disc(c, i % 8 === 0 ? '#6fae4a' : i % 3 ? '#ffc063' : '#7f3210', 104 + 37 * r * Math.cos(i * 2.4), 102.5 + 5.8 * r * Math.sin(i * 2.4), 2.7, 1.4);
  }
  // Two ribbons of steam cross at the point of the heart and curl over to close it.
  const heart = 'C73 74 70 51 87 47C97 46 103 53 104 60C105 53 111 46 121 47C138 51 135 74 104 91';
  const steam = `M94 105Q113 99 104 91${heart}Q95 99 114 105`;
  shape(c, steam, null, ink, 13);
  shape(c, `M104 91${heart}Z`, '#d8452f');
  shape(c, steam, null, cream, 7.5);

  shape(c, 'M133 127Q129 107 156 106Q183 107 179 127Z', fade(c, 0, 106, 0, 127, '#ffcb7c', '#d5833a', '#8a4419'), ink);
  shape(c, 'M141 119l6 -9M153 119l6 -10M165 119l6 -9', null, '#fff0c4', 3.2);
  // Leave the right-hand slats behind Jo's notice clear even when seen from across the walk.
  lettering(c, 'SOUP ALL NIGHT', 186, 60, 218, 34, cream, ink, '#8e3d1c');
  lettering(c, 'JO  6 AM – 11 PM', 186, 102, 218, 25, '#ffdb9c', ink, ink);
}

/** The shop's own star, thrown up over the pines and rooftops with its three colours trailing right across the shutter. */
function northStar(c: Ink): void {
  const ink = '#11183f', far = '#1c2558';
  rect(c, fade(c, 0, 0, 0, 200, '#2c327f', '#3a57a8', '#5688c6'), 0, 0, W, H);
  for (let i = 0; i < 26; i++) disc(c, '#e9f3e0', 18 + ((i * 83) % 478), 8 + ((i * 47) % 128), i % 4 ? 1.1 : 2);
  const trail = (d: number): string => `M400 ${75 + d * 8}Q270 ${146 + d * 12} -8 ${138 + d * 15}`;
  shape(c, `${trail(0)}v45Q270 182 400 99Z`, null, ink, 6);
  for (const [i, color] of ['#ffc660', '#f26d3f', '#7be6d2'].entries()) {
    shape(c, `${trail(i)}v15Q270 ${158 + i * 12} 400 ${83 + i * 8}Z`, color);
  }

  shape(c, 'M0 207L60 187L112 201L190 181L262 203L340 184L420 202L512 183V256H0Z', '#4469a6');
  for (let i = 0; i < 18; i++) {
    const x = 128 + i * 16, y = 238 - ((i * 29) % 37);
    rect(c, far, x, y, 16, H - y);
    rect(c, '#ffd27a', x + 3 + (i % 2) * 6, y + 7, 3.5, 5);
  }
  for (const [x, h] of [[24, 76], [54, 58], [84, 70], [113, 46], [497, 64]] as const) for (let k = 0; k < 3; k++) {
    const half = h * (0.15 + k * 0.06);
    shape(c, `M${x} ${H - h + k * h * 0.24}l${half} ${h * 0.52}h${-2 * half}Z`, '#123543');
  }
  // One lit house, its aerial turned to the star.
  shape(c, 'M452 194V140M428 148H476M430 140v16M441 142v12M463 142v12M474 140v16', null, ink, 3);
  shape(c, 'M418 256V214L452 190L486 214V256Z', far);
  shape(c, 'M443 220h8v14h-8ZM453 220h8v14h-8Z', '#ffd27a');
  const at = (tenth: number): string => {
    const a = 0.2 - TAU / 4 + (tenth / 10) * TAU, r = tenth % 2 ? 17.5 : 40;
    return `${(412 + r * Math.cos(a)).toFixed(2)} ${(87 + r * Math.sin(a)).toFixed(2)}`;
  };
  const tips = Array.from({ length: 10 }, (_, i) => at(i));
  shape(c, `M${tips.join('L')}Z`, '#fffae0', ink, 7);
  for (let i = 0; i < 10; i += 2) shape(c, `M412 87L${at(i)}L${at(i + 1)}Z`, '#f4c877');

  lettering(c, 'TV REPAIR', 48, 60, 290, 38, '#fff3d0', ink, '#a83a24');
  lettering(c, '8 AM – 6 PM', 48, 105, 200, 22, '#ffe0a0', ink, ink);
}

/** Folds, chips and grime laid over the paint, so that the picture bends with the metal. */
function slats(c: Ink, rng: Rng): void {
  const glint = fade(c, 0, 0, W, 0, '#fff4d81c', '#fff4d86c', '#fff4d828', '#fff4d85c', '#fff4d818');
  for (let y = H - 29 * PITCH; y < H; y += PITCH) {
    rect(c, '#0a1218a0', 0, y, W, 1);
    rect(c, '#0a121830', 0, y + 1, W, 2);
    rect(c, '#fff4d812', 0, y + 4, W, 3);
    rect(c, glint, 0, y + 7, W, 1);
  }
  // Paint goes first from the lip of a slat, where it rubs on the roll.
  for (let i = 0; i < 110; i++) rect(c, i % 3 ? '#c3c4b870' : '#3b41408c', rng.range(GUIDE, W - GUIDE), H - PITCH * rng.int(1, 28) + 6.5, rng.range(1.5, 8), 1.4);
  rect(c, fade(c, 0, 196, 0, H, '#140e0a00', '#140e0a80'), 0, 196, W, H - 196);
  for (const x of [0, W]) rect(c, fade(c, x, 0, Math.abs(x - 34), 0, '#070c12b8', '#070c1200'), x ? W - 34 : 0, 0, 34, H);
}

/** Paints one opaque 512 x 256 px shutter at the origin of whatever transform the caller has set, and nothing outside it. */
export function drawElmRoller(c: CanvasRenderingContext2D, kitchen: boolean): void {
  const clip = (x: number): void => {
    c.save();
    c.beginPath();
    c.rect(x, 0, W - 2 * x, H);
    c.clip();
  };
  clip(0);
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  rect(c, '#838a87', 0, 0, W, H);
  clip(GUIDE);
  rect(c, kitchen ? '#328d84' : '#2c327f', 0, 0, W, 23);
  c.translate(0, 22);
  (kitchen ? soup : northStar)(c);
  c.restore();
  slats(c, new Rng(kitchen ? 0x50b1 : 0x57a2));
  c.restore();
}
