// The "Beat the Tram" display at Kestrel's lower station: an enamel poster in a cedar park monument, under a brass-capped
// skyline of the mountain. The letters and the tram stand proud of the sheet, cut from the outlines they are painted with.
// Metres in the display's plan: the reader at +z, their right +x. Two draws: the frame, and all that is on the art sheet.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { SUMMIT } from '../../world/country/kestrelRoute';
import type { Frame } from '../../world/frame';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { bakedSheet, canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { face, type V } from './parts';

type Ink = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
/** An upright edge of a board seen in perspective, px. */
type Edge = readonly [x: number, top: number, bottom: number];

const TAU = Math.PI * 2;
const SIDES = [-1, 1] as const;

// ---------------------------------------------------------------------------
// The sheet: the art, and under it the plaque for the back, the lamps' glass and the cut edge of the relief.

const W = 2048, H = 1024, ART_H = 928;
const PLAQUE = [0, 936, 700, 88] as const;
const GLASS: P = [764, 980], CUT: P = [874, 980];
/** The picture inside its cream margin; the times stand in the margin's foot. */
const PIC = { x0: 24, y0: 24, x1: 2024, y1: 784 } as const;

const CREAM = '#f8e6ba', NIGHT = '#08222c', PETROL = '#0d3544', TEAL = '#1d626a', MIST = '#77afa3';
const VERMILION = '#f4481d', OXBLOOD = '#a92a18', ORANGE = '#ee7a2c', GOLD = '#f7b333', YELLOW = '#ffd21c';

const pts = (...n: number[]): P[] => Array.from({ length: n.length / 2 }, (_, i): P => [n[i * 2], n[i * 2 + 1]]);

/** The poster's own capitals, 100 tall: their width, their outline, then any holes. */
const GLYPHS: Record<string, readonly [width: number, ...loops: P[][]]> = {
  B: [79, pts(0,0, 48,0, 62,4, 71,13, 73,24, 71,35, 63,45, 72,51, 78,60, 79,72, 76,85, 67,96, 52,100, 0,100),
    pts(27,18, 41,18, 46,21, 48,27, 46,34, 41,37, 27,37), pts(27,55, 44,55, 51,60, 53,69, 51,77, 44,82, 27,82)],
  E: [67, pts(0,0, 66,0, 61,20, 27,20, 27,38, 56,38, 52,56, 27,56, 27,80, 62,80, 67,100, 0,100)],
  A: [88, pts(30,0, 58,0, 88,100, 60,100, 56,83, 32,83, 28,100, 0,100), pts(44,24, 52,65, 36,65)],
  T: [74, pts(0,0, 74,0, 70,21, 50.5,21, 50.5,100, 23.5,100, 23.5,21, 4,21)],
  H: [78, pts(0,0, 27,0, 27,38, 51,38, 51,0, 78,0, 78,100, 51,100, 51,58, 27,58, 27,100, 0,100)],
  R: [82, pts(0,0, 50,0, 65,5, 74,16, 76,30, 73,45, 61,56, 82,100, 53,100, 37,62, 27,62, 27,100, 0,100),
    pts(27,19, 42,19, 48,24, 49,31, 47,38, 42,43, 27,43)],
  M: [104, pts(0,0, 30,0, 52,46, 74,0, 104,0, 104,100, 78,100, 78,47, 59,88, 45,88, 26,47, 26,100, 0,100)],
};
const KERN: Record<string, number> = { EA: 6, AT: -9, RA: 6, AM: 6 };

/** Where (u, v) of a flat board falls when its two upright edges look `a` and `b`: what is nearer is also wider. */
function plane(a: Edge, b: Edge): (u: number, v: number) => P {
  const [far, near] = [a[2] - a[1], b[2] - b[1]];
  return (u, v) => {
    const s = (u * far) / (near - u * (near - far));
    const [top, bottom] = [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
    return [a[0] + (b[0] - a[0]) * s, top + (bottom - top) * v];
  };
}

/** A word's letters, each as its loops, filling the board between two edges. */
function word(text: string, a: Edge, b: Edge): P[][][] {
  const at = plane(a, b);
  const starts = [0];
  for (let i = 0; i < text.length; i++) starts.push(starts[i] + GLYPHS[text[i]][0] + (i === text.length - 1 ? 0 : KERN[text.slice(i, i + 2)] ?? 8));
  return [...text].map((ch, i) => {
    const [, ...loops] = GLYPHS[ch];
    return loops.map((loop) => loop.map(([x, y]) => at((starts[i] + x) / starts[text.length], y / 100)));
  });
}

// Both big words fan out of the far left, towards the hill the race climbs.
const BEAT = word('BEAT', [66, 122, 316], [1050, 40, 318]);
const THE = word('THE', [440, 346, 412], [676, 344, 414]);
const TRAM = word('TRAM', [66, 440, 642], [1050, 436, 748]);
/** The tram's long side and its nose, and the outline of the two. */
const CAR: readonly [Edge, Edge, Edge] = [[1560, 215, 360], [1830, 180, 405], [1925, 205, 380]];
const CAR_LOOP: P[] = [...CAR.map(([x, top]): P => [x, top]), ...CAR.map(([x, , bottom]): P => [x, bottom]).reverse()];

function trace(c: Ink, loops: readonly (readonly P[])[]): void {
  c.beginPath();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }
}

function shape(c: Ink, color: string, ...n: number[]): void {
  trace(c, [pts(...n)]);
  c.fillStyle = color;
  c.fill();
}

function disc(c: Ink, color: string, x: number, y: number, r: number): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

/** A line of type whose ink fills the box exactly, in whichever face the browser has. */
function type(c: Ink, text: string, x: number, y: number, w: number, h: number, color: string): void {
  c.save();
  c.font = '400 100px Anton, Impact, "Arial Black", sans-serif';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const m = c.measureText(text);
  c.translate(x, y);
  c.scale(w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight), h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
  c.fillStyle = color;
  c.fillText(text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  c.restore();
}

/** Letters on a solid block of shadow falling back down the hill. */
function letters(c: Ink, glyphs: P[][][], color: string, deep: number, rim = 0): void {
  c.lineJoin = 'miter';
  c.fillStyle = NIGHT;
  for (let k = deep; k > 0; k--) for (const loops of glyphs) {
    trace(c, loops.map((loop) => loop.map(([x, y]): P => [x - k * 0.9, y + k])));
    c.fill('evenodd');
  }
  for (const loops of glyphs) {
    trace(c, loops);
    if (rim) {
      c.strokeStyle = CREAM;
      c.lineWidth = rim;
      c.stroke();
    }
    c.fillStyle = color;
    c.fill('evenodd');
  }
}

/** A sharp fir, its sunward half in a second ink. */
function fir(c: Ink, x: number, foot: number, h: number, dark: string, light: string): void {
  for (const s of SIDES) {
    const edge = [x, foot - h];
    for (let i = 1; i <= 6; i++) {
      const [y, w] = [foot - h + (h * i) / 6, h * (0.03 + 0.034 * i)];
      edge.push(x + s * w, y, x + s * w * 0.42, y - h * 0.025);
    }
    shape(c, s < 0 ? dark : light, ...edge, x, foot);
  }
}

function paintLand(c: Ink, rng: Rng): void {
  const [sx, sy] = [1650, 292];
  c.fillStyle = PETROL;
  c.fillRect(0, 0, W, ART_H);
  for (let i = 0; i < 22; i++) {
    const [a, b] = [(i / 22) * TAU, ((i + 0.5) / 22) * TAU];
    shape(c, '#154a57', sx, sy, sx + 2400 * Math.cos(a), sy + 2400 * Math.sin(a), sx + 2400 * Math.cos(b), sy + 2400 * Math.sin(b));
  }
  // The sun in flat inks, its last ring breaking up into halftone.
  for (let j = 0; j < 5; j++) for (let i = 0; i < 84; i++) {
    const a = ((i + (j % 2) / 2) / 84) * TAU;
    disc(c, TEAL, sx + (474 + j * 21) * Math.cos(a), sy + (474 + j * 21) * Math.sin(a), 10 - j * 1.8);
  }
  for (const [r, color] of [[462, TEAL], [366, ORANGE], [286, GOLD], [204, '#ffe9a8']] as const) disc(c, color, sx, sy, r);

  shape(c, '#2c7d7e', 24,640, 180,560, 300,610, 480,520, 640,600, 800,540, 950,600, 1090,500, 1240,400, 1400,520, 1520,470, 1650,540, 1800,430, 1960,300, 2024,350, 2024,784, 24,784);
  shape(c, TEAL, 1240,400, 1400,520, 1470,784, 1290,784, 1262,540, 1246,474);
  shape(c, TEAL, 1960,300, 2024,350, 2024,784, 1990,784, 1966,380);
  shape(c, CREAM, 1240,400, 1296,442, 1264,440, 1246,474, 1226,446, 1182,439);
  shape(c, CREAM, 1960,300, 2012,341, 1986,346, 1966,380, 1938,350, 1896,352);
  shape(c, '#144f5a', 24,700, 200,640, 420,700, 650,630, 900,690, 1100,570, 1260,630, 1440,550, 1700,610, 2024,480, 2024,784, 24,784);
  shape(c, '#0b2f3a', 24,770, 2024,560, 2024,784, 24,784);
  for (let x = 14; x < 2040; x += rng.range(21, 40)) fir(c, x, 792 - x * 0.105, rng.range(66, 142), '#0b2f3a', '#0f3d49');

  // The road up, one hard diagonal.
  shape(c, VERMILION, 1010,784, 2024,590, 2024,712, 1640,784);
  shape(c, CREAM, 1010,784, 2024,590, 2024,597, 1046,784);
  for (let x = 1500; x < 2024; x += 120) shape(c, CREAM, x,784 - (x - 1420) * 0.17, x + 62,773.5 - (x - 1420) * 0.17, x + 62,780 - (x - 1420) * 0.17, x,791 - (x - 1420) * 0.17);
}

function paintTram(c: Ink): void {
  c.lineCap = 'butt';
  c.strokeStyle = NIGHT;
  for (const [y, w] of [[0, 7], [17, 4]] as const) {
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(1020, 296 + y * 0.4);
    c.lineTo(2030, 28 + y);
    c.stroke();
  }
  for (const [y, reach, color] of [[232, 330, CREAM], [282, 420, VERMILION], [330, 260, CREAM]] as const) shape(c, color, 1556,y, 1556,y + 13, 1556 - reach,y + 13 + reach * 0.26);
  // The bogie on its rope, the arm and the roof.
  shape(c, NIGHT, 1650,118, 1826,71, 1832,93, 1656,140);
  for (const [x, y] of [[1672, 123], [1741, 105], [1810, 86]] as const) {
    disc(c, NIGHT, x, y, 15);
    disc(c, GOLD, x, y, 6);
  }
  shape(c, NIGHT, 1732,104, 1754,98, 1768,186, 1736,190);
  shape(c, NIGHT, 1552,218, 1582,199, 1846,160, 1932,192, 1932,210, 1830,184);

  const cut = (at: (u: number, v: number) => P, color: string, u0: number, v0: number, u1: number, v1: number, lean = 0): void =>
    shape(c, color, ...at(u0 + lean, v0), ...at(u1 + lean, v0), ...at(u1, v1), ...at(u0, v1));
  const [side, nose] = [plane(CAR[0], CAR[1]), plane(CAR[1], CAR[2])];
  cut(side, VERMILION, 0, 0, 1, 1);
  cut(nose, OXBLOOD, 0, 0, 1, 1);
  for (let i = 0; i < 5; i++) {
    const u = 0.045 + i * 0.188;
    cut(side, NIGHT, u, 0.13, u + 0.162, 0.54);
    cut(side, MIST, u + 0.02, 0.17, u + 0.07, 0.5, 0.045);
  }
  for (const u of [0.09, 0.54]) cut(nose, NIGHT, u, 0.13, u + 0.37, 0.56);
  cut(nose, MIST, 0.14, 0.18, 0.26, 0.51, 0.1);
  for (const at of [side, nose]) {
    cut(at, CREAM, 0, 0.62, 1, 0.7);
    cut(at, NIGHT, 0, 0.92, 1, 1);
  }
  disc(c, GOLD, ...nose(0.5, 0.81), 15);
  disc(c, CREAM, ...nose(0.5, 0.81), 9);
}

/** The yellow bike and its rider, 100 units between the axles' outer rims and the road at 0; first as its keyline alone. */
function paintBike(c: Ink, keyline: boolean): void {
  const ink = (color: string): void => {
    c.fillStyle = keyline ? CREAM : color;
    c.fill();
    if (keyline) c.stroke();
  };
  const cut = (color: string, ...n: number[]): void => {
    trace(c, [pts(...n)]);
    ink(color);
  };
  const ring = (color: string, x: number, y: number, r: number): void => {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    ink(color);
  };
  c.strokeStyle = CREAM;
  c.lineWidth = 2.8;
  c.lineJoin = 'round';
  cut(VERMILION, 14,-70, 0,-75, -16,-72, -38,-81, -29,-73, -40,-70, -18,-66, -2,-69, 12,-65);
  for (const x of [-35, 36]) {
    ring(NIGHT, x, -17, 17);
    ring(GOLD, x, -17, 12);
    ring(NIGHT, x, -17, 10.4);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + 0.3;
      cut(GOLD, x + 3 * Math.cos(a - 0.9), -17 + 3 * Math.sin(a - 0.9), x + 11 * Math.cos(a), -17 + 11 * Math.sin(a), x + 3 * Math.cos(a + 0.9), -17 + 3 * Math.sin(a + 0.9));
    }
  }
  cut(MIST, -37,-20, -8,-27, -5,-19, -35,-14.5);
  cut(CREAM, 34.5,-16, 24,-46, 28,-47, 38,-17);
  cut(PETROL, -13,-36, 16,-38, 21,-16, 9,-9, -12,-10);
  cut(MIST, -10,-20, -36,-32, -35,-26, -12,-14.5);
  cut(YELLOW, 21,-29, 32,-37, 45,-34, 54,-24, 44,-31, 33,-33);
  cut(YELLOW, -10,-42, -30,-50, -51,-58, -42,-47, -26,-40, -8,-34);
  cut(NIGHT, -10,-43, -26,-49.5, -28,-46, -9,-38);
  cut(YELLOW, -10,-40, -6,-48, 6,-52, 15,-48, 12,-37, -4,-34);
  cut(MIST, 21,-50, 30,-58, 41,-48, 36,-47);
  cut(YELLOW, 10,-46, 26,-53, 38,-50, 48,-41, 40,-37, 31,-35, 24,-22, 17,-9, -3,-8, -9,-14, 6,-22, 4,-33);
  cut(NIGHT, 8,-37, 37,-45, 23,-32, 17,-19, 5,-14, 12,-28);
  cut(CREAM, 40,-46, 47,-41, 40,-39.5);
  // The rider, flat along the tank.
  cut(TEAL, -25,-50, -22,-59, -6,-69, 10,-72, 18,-67, 15,-59, 2,-55, -12,-48);
  cut(CREAM, -22,-59, -6,-69, 10,-72, 8,-68.5, -5,-65, -19,-56);
  cut(TEAL, -23,-53, -12,-56, 8,-42, 8,-34, -5,-17, -14,-19, -2,-34, -16,-44);
  cut(MIST, -12,-56, 8,-42, 8,-34, 3,-38, -14,-51);
  cut(NIGHT, -16,-20, -6,-19, -3,-13.5, -15,-14);
  cut(MIST, 7,-68, 17,-67, 21,-55, 30,-52.5, 29,-48.5, 15,-50, 8,-58);
  ring(YELLOW, 24, -70, 8.6);
  cut(NIGHT, 24,-75, 32,-73, 33,-67, 26,-66.5);
}

function paintArt(c: Ink): void {
  const rng = new Rng(0x7a4);
  c.save();
  c.beginPath();
  c.rect(PIC.x0, PIC.y0, PIC.x1 - PIC.x0, PIC.y1 - PIC.y0);
  c.clip();
  paintLand(c, rng);
  paintTram(c);
  for (const [y, reach] of [[640, 170], [688, 220], [736, 150]] as const) shape(c, CREAM, 1196,y, 1196,y + 9, 1196 - reach,y + 9 + reach * 0.194);
  for (const keyline of [true, false]) {
    c.save();
    c.translate(1430, 742);
    c.rotate(-0.194);
    c.scale(4.7, 4.7);
    paintBike(c, keyline);
    c.restore();
  }
  for (const [x, h] of [[1884, 190], [2016, 400], [1946, 292]] as const) fir(c, x, 800, h, NIGHT, '#0f3d49');
  type(c, 'MOUNT KESTREL SPEED TRIAL', 66, 50, 372, 32, GOLD);
  letters(c, BEAT, CREAM, 17);
  letters(c, THE, GOLD, 7);
  for (const s of SIDES) for (const y of [366, 379, 392]) c.fillRect(s < 0 ? 66 : 702, y, 348, 5);
  letters(c, TRAM, '#ff5a2b', 18, 8);
  c.restore();

  c.strokeStyle = PETROL;
  c.lineWidth = 6;
  c.strokeRect(PIC.x0, PIC.y0, PIC.x1 - PIC.x0, PIC.y1 - PIC.y0);
  type(c, '1.41 km', 52, 806, 350, 92, OXBLOOD);
  for (const [x, time, w, metal, dark] of [[506, '58 s', 196, '#f0ac25', '#8a5510'], [858, '71 s', 176, '#b9c4c4', '#57686c'], [1186, '100 s', 216, '#c9733a', '#6f3415']] as const) {
    for (const s of SIDES) shape(c, s < 0 ? VERMILION : OXBLOOD, x,832, x + s * 32,796, x + s * 14,796, x,816);
    disc(c, dark, x, 859, 41);
    disc(c, metal, x, 859, 36);
    shape(c, dark, x - 25,874, x - 7,840, x + 1,853, x + 8,845, x + 25,874);
    type(c, time, x + 60, 806, w, 92, PETROL);
  }
  shape(c, TEAL, 1522,898, 1584,810, 1650,898);
  shape(c, GOLD, 1584,810, 1607,841, 1590,836, 1580,850, 1563,840);
  type(c, `${SUMMIT.y} m`, 1672, 806, 178, 92, PETROL);
  type(c, 'SUMMIT', 1870, 806, 126, 42, OXBLOOD);
  type(c, 'ABOVE SEA', 1870, 860, 126, 38, TEAL);

  // Weather gets in at the rim: chipped ink, and rust under it.
  for (let i = 0; i < 230; i++) {
    const [flat, first, d] = [rng.chance(0.65), rng.chance(0.5), rng.range(0, 13)];
    const along = rng.range(0, flat ? W : ART_H);
    const across = first ? d : (flat ? ART_H : W) - d;
    disc(c, rng.chance(0.4) ? '#8d4a2999' : '#d8c08f', flat ? along : across, flat ? across : along, rng.range(0.7, 3.4));
  }
}

function posterSheet(): THREE.DataTexture {
  const [sheet, c] = canvas(W, H);
  c.fillStyle = CREAM;
  c.fillRect(0, 0, W, H);
  paintArt(c);
  const [x, y, w, h] = PLAQUE;
  c.fillStyle = PETROL;
  c.fillRect(x, y, w, h);
  type(c, 'KESTREL TRAIL CREW   •   CEDAR, STONE & PATIENCE', x + 26, y + 26, w - 52, h - 52, GOLD);
  c.fillStyle = '#fff0c4';
  c.fillRect(GLASS[0] - 44, y, 88, h);
  c.fillStyle = NIGHT;
  c.fillRect(CUT[0] - 44, y, 88, h);
  return bakedSheet(sheet);
}

// ---------------------------------------------------------------------------
// The frame's finishes: four columns of one small sheet that repeats up its length, tinted by the vertices.

const WOOD = 0, STONE = 1, ENAMEL = 2, METAL = 3;
type Finish = 0 | 1 | 2 | 3;

const CEDAR: RGB = [0.46, 0.185, 0.07];
const SILVERED: RGB = [0.4, 0.33, 0.25];
const GRANITE: RGB = [0.25, 0.265, 0.27];
const BLUE: RGB = [0.014, 0.082, 0.102];
const BRASS: RGB = [0.82, 0.52, 0.17];
const IVORY: RGB = [0.86, 0.79, 0.6];

/** Colour, and roughness (green) with metalness (blue). */
function finishes(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [[tint, c], [surface, s]] = [canvas(512, 256), canvas(512, 256)];
  const rng = new Rng(0xceda);
  const looks = [[0.8, 0, 210, 1.6, 70, '#4a2c1c'], [0.92, 0, 260, 4, 4, '#4c5450'], [0.3, 0, 34, 3, 3, '#7a6a58'], [0.3, 0.85, 90, 7, 12, '#4f7a68']] as const;
  looks.forEach(([rough, metal, marks, wide, tall, stain], i) => {
    const mat = (r: number, m: number) => `rgb(0,${Math.round(r * 255)},${Math.round(m * 255)})`;
    c.fillStyle = '#f0f0ee';
    c.fillRect(i * 128, 0, 128, 256);
    s.fillStyle = mat(rough, metal);
    s.fillRect(i * 128, 0, 128, 256);
    for (let k = 0; k < marks; k++) {
      const [w, h] = [rng.range(0.6, wide), rng.range(1, tall)];
      const [x, y] = [i * 128 + rng.range(0, 128 - w), rng.range(0, 256)];
      c.globalAlpha = s.globalAlpha = rng.range(0.12, 0.5);
      c.fillStyle = rng.chance(0.72) ? stain : '#ffffff';
      s.fillStyle = mat(Math.min(1, rough + 0.3), metal * 0.3);
      for (const up of [0, 256]) for (const on of [c, s]) on.fillRect(x, y - up, w, h);
    }
    c.globalAlpha = s.globalAlpha = 1;
  });
  return [toTexture(tint), toTexture(surface, false)];
}

const skin = (f: Finish, s: number, t: number): P => [(f + 0.06 + 0.88 * s) / 4, t];

/** A sawn or cast piece between two corners, its front and back edges eased so that they catch the light; bleached on top. */
function slab(g: GeoBuilder, a: V, b: V, color: RGB, f: Finish, soft = 0.01): void {
  const ease = Math.min(soft, 0.3 * Math.min(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  const long = b[0] - a[0] > b[1] - a[1] ? 0 : 1;
  const other = 1 - long;
  const girth = b[other] - a[other] + b[2] - a[2];
  const own = Math.abs(a[0] * 7.31 + a[1] * 3.17 + a[2] * 5.73) % 1;
  const span = Math.min(1, girth / 0.5);
  const uv = (p: V) => skin(f, own * (1 - span) + (span * (p[other] - a[other] + p[2] - a[2])) / girth, p[long] * 0.9 + own * 7);
  const quad = (p: readonly V[], toward: V, k: number) => face(g, p[0], p[1], p[2], p[3], toward, scaleRgb(color, k), p.flatMap((q) => uv(q)));
  const ring = (z: number, i: number): V[] => [[a[0] + i, a[1] + i, z], [b[0] - i, a[1] + i, z], [b[0] - i, b[1] - i, z], [a[0] + i, b[1] - i, z]];
  const rings = [ring(a[2], ease), ring(a[2] + ease, 0), ring(b[2] - ease, 0), ring(b[2], ease)];
  quad(rings[0], [0, 0, -1], 1);
  quad(rings[3], [0, 0, 1], 1);
  for (let k = 0; k < 3; k++) for (const [i, x, y, light] of [[0, 0, -1, 0.65], [1, 1, 0, 0.95], [2, 0, 1, 1.25], [3, -1, 0, 0.95]] as const) {
    const j = (i + 1) % 4;
    quad([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], [x, y, k - 1], k === 1 ? light : light * 1.3);
  }
}

/** Where a pipe that lies in the plane of one x passes, and its radius there. */
type Joint = readonly [y: number, z: number, r: number];

/** The i-th of n points round a pipe's k-th joint, square to its run. */
function round(joints: readonly Joint[], x: number, k: number, i: number, n: number): V {
  const [p, q] = [joints[Math.max(0, k - 1)], joints[Math.min(joints.length - 1, k + 1)]];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [dy, dz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  const [y, z, r] = joints[k];
  const [c, s] = [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r];
  return [x + c, y + s * dz, z - s * dy];
}

function pipe(g: GeoBuilder, x: number, joints: readonly Joint[], color: RGB, f: Finish, n: number): void {
  for (let k = 0; k + 1 < joints.length; k++) for (let i = 0; i < n; i++) {
    g.quad(...round(joints, x, k, i, n), ...round(joints, x, k, i + 1, n), ...round(joints, x, k + 1, i + 1, n), ...round(joints, x, k + 1, i, n),
      [...skin(f, i / n, k * 0.1), ...skin(f, (i + 1) / n, k * 0.1), ...skin(f, (i + 1) / n, k * 0.1 + 0.1), ...skin(f, i / n, k * 0.1 + 0.1)], color);
  }
}

// ---------------------------------------------------------------------------
// The display

/** The art's half width and its foot; it keeps the sheet's proportions. */
const HALF = 1.95, FOOT = 0.72;
const PX = (2 * HALF) / W;
const HEAD = FOOT + ART_H * PX;
const ART_Z = 0.078;
/** The mountain's skyline over the head rail. */
const CREST = pts(-2.06,2.77, -1.5,2.79, -1.12,2.93, -0.86,2.85, -0.2,2.9, 0.52,3.11, 0.98,2.92, 1.3,2.97, 1.72,2.8, 2.06,2.77);
const LAMPS = [-1.22, 1.22] as const;
const NECK: readonly Joint[] = [[2.66, 0.13, 0.013], [2.77, 0.138, 0.013], [2.88, 0.185, 0.013], [2.937, 0.27, 0.013], [2.942, 0.36, 0.013], [2.905, 0.42, 0.013]];
const SHADE: readonly Joint[] = [[2.912, 0.424, 0.018], [2.88, 0.404, 0.048], [2.803, 0.356, 0.088]];
const RIM: readonly Joint[] = [[2.809, 0.36, 0.09], [2.796, 0.352, 0.09]];

function structure(g: GeoBuilder): void {
  // Two courses of granite, their joints broken, under a capstone and a worn plank step.
  slab(g, [-2.22, -0.15, -0.4], [2.22, 0.3, 0.4], scaleRgb(GRANITE, 0.3), STONE);
  for (const [y0, y1, n] of [[-0.15, 0.145, 7], [0.155, 0.297, 9]] as const) for (let i = 0; i < n; i++) {
    const [w, k] = [4.54 / n, (i * 0.618 + n * 0.37) % 1];
    slab(g, [-2.27 + i * w + 0.006, y0, -0.42 - 0.03 * k], [-2.27 + (i + 1) * w - 0.006, y1, 0.42 + 0.03 * k], scaleRgb(GRANITE, 0.72 + 0.55 * k), STONE, 0.022);
  }
  slab(g, [-2.3, 0.297, -0.47], [2.3, 0.355, 0.47], scaleRgb(GRANITE, 1.25), STONE, 0.018);
  for (let i = 0; i < 5; i++) slab(g, [-2.25, 0.355, -0.39 + i * 0.157], [2.25, 0.393, -0.24 + i * 0.157], scaleRgb(SILVERED, 0.82 + ((i * 0.618) % 1) * 0.35), WOOD);

  for (const s of SIDES) {
    const post = (x0: number, y0: number, x1: number, y1: number, z: number, color: RGB, f: Finish, back = -z) =>
      slab(g, [s > 0 ? x0 : -x1, y0, back], [s > 0 ? x1 : -x0, y1, z], color, f);
    post(2.06, 0.39, 2.28, 2.84, 0.12, CEDAR, WOOD);
    post(2.045, 0.39, 2.295, 0.5, 0.135, BLUE, ENAMEL);
    post(2.045, 0.5, 2.295, 0.522, 0.135, BRASS, METAL);
    post(2.04, 2.8, 2.3, 2.86, 0.14, BLUE, ENAMEL);
    post(2.08, 2.86, 2.26, 2.9, 0.1, BRASS, METAL);
    post(2.115, 0.8, 2.225, 2.52, 0.127, BLUE, ENAMEL, 0.1);
    post(2.162, 0.84, 2.178, 2.48, 0.136, BRASS, METAL, 0.11);
    post(0.7, 0.39, 0.86, 0.52, 0.09, CEDAR, WOOD);
    post(HALF, FOOT - 0.024, HALF + 0.024, HEAD + 0.024, 0.106, BRASS, METAL, 0.06);
  }
  slab(g, [-2.06, 0.5, -0.1], [2.06, 0.635, 0.125], CEDAR, WOOD, 0.016);
  slab(g, [-2.06, 2.58, -0.1], [2.06, 2.74, 0.125], CEDAR, WOOD, 0.016);
  slab(g, [-2.06, 0.63, 0.02], [2.06, 2.585, 0.07], BLUE, ENAMEL);
  for (const y of [FOOT - 0.024, HEAD]) slab(g, [-HALF, y, 0.06], [HALF, y + 0.024, 0.106], BRASS, METAL, 0.007);

  // The back is as it was built: upright cedar boards, two ledgers across them and the makers' plate.
  for (let i = 0; i < 12; i++) {
    const [w, k] = [4.12 / 12, (i * 0.618) % 1];
    slab(g, [-2.06 + i * w + 0.003, 0.63, -0.04 - 0.008 * k], [-2.06 + (i + 1) * w - 0.003, 2.585, 0.021], scaleRgb(SILVERED, 0.7 + 0.4 * k), WOOD);
  }
  for (const y of [0.98, 2.1]) slab(g, [-2.06, y, -0.095], [2.06, y + 0.13, -0.04], CEDAR, WOOD);
  slab(g, [-0.62, 1.45, -0.075], [0.62, 1.65, -0.04], BRASS, METAL);

  crest(g);
  for (const x of LAMPS) {
    slab(g, [x - 0.045, 2.615, 0.12], [x + 0.045, 2.705, 0.142], BRASS, METAL);
    pipe(g, x, NECK, BRASS, METAL, 7);
    pipe(g, x, SHADE, BLUE, ENAMEL, 14);
    pipe(g, x, RIM, BRASS, METAL, 14);
  }
}

/** The skyline: enamel, a bent brass strip along its top, and snow on each summit, the same from behind. */
function crest(g: GeoBuilder): void {
  const flat = (f: Finish, p: readonly P[]) => p.flatMap(([x, y]) => skin(f, (x + 2.06) / 4.12, y));
  CREST.slice(1).forEach(([x1, y1], i) => {
    const [x0, y0] = CREST[i];
    const uv = flat(ENAMEL, [[x0, 2.735], [x1, 2.735], [x1, y1], [x0, y0]]);
    for (const s of SIDES) face(g, [x0, 2.735, s * 0.045], [x1, 2.735, s * 0.045], [x1, y1, s * 0.045], [x0, y0, s * 0.045], [0, 0, s], y1 > y0 ? scaleRgb(BLUE, 1.9) : BLUE, uv);
    const strip = [[-0.07, 0], [0.07, 0], [0.07, 0.022], [-0.07, 0.022]] as const;
    strip.forEach(([z, up], k) => {
      const [z2, up2] = strip[(k + 1) % 4];
      const lay = [...skin(METAL, 0, x0), ...skin(METAL, 0, x1), ...skin(METAL, 1, x1), ...skin(METAL, 1, x0)];
      face(g, [x0, y0 + up, z], [x1, y1 + up, z], [x1, y1 + up2, z2], [x0, y0 + up2, z2], ([[0, -1, 0], [0, 0, 1], [0, 1, 0], [0, 0, -1]] as const)[k], BRASS, lay);
    });
  });
  for (const i of [2, 5, 7]) {
    const [top, west, east] = [CREST[i], CREST[i - 1], CREST[i + 1]];
    const down = (to: P, k: number): P => [top[0] + (to[0] - top[0]) * k, top[1] + (to[1] - top[1]) * k];
    const [l, r] = [down(west, 0.45), down(east, 0.4)];
    const p: P[] = [top, l, [top[0] + 0.015, Math.min(l[1], r[1]) - 0.018], r];
    for (const s of SIDES) face(g, [...p[0], s * 0.054], [...p[1], s * 0.054], [...p[2], s * 0.054], [...p[3], s * 0.054], [0, 0, s], IVORY, flat(ENAMEL, p));
  }
}

const texel = ([x, y]: P): P => [x / W, 1 - y / H];

/** A piece of the picture raised `lift` off it, cut round its painted outline, with dark edges. */
function relief(g: GeoBuilder, loops: readonly P[][], lift: number): void {
  const at = loops.map((loop) => loop.map(([x, y]) => new THREE.Vector2(x * PX - HALF, HEAD - y * PX)));
  const [px, all] = [loops.flat(), at.flat()];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(at[0], at.slice(1))) {
    const [p, q, r] = THREE.ShapeUtils.area([all[a], all[b], all[c]]) > 0 ? [a, b, c] : [a, c, b];
    g.tri(all[p].x, all[p].y, ART_Z + lift, all[q].x, all[q].y, ART_Z + lift, all[r].x, all[r].y, ART_Z + lift, [...texel(px[p]), ...texel(px[q]), ...texel(px[r])]);
  }
  const edge = [...texel(CUT), ...texel(CUT), ...texel(CUT), ...texel(CUT)];
  at.forEach((loop, k) => {
    const out = Math.sign(THREE.ShapeUtils.area(loop)) * (k ? -1 : 1);
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      face(g, [p.x, p.y, ART_Z], [q.x, q.y, ART_Z], [q.x, q.y, ART_Z + lift], [p.x, p.y, ART_Z + lift], [out * (q.y - p.y), out * (p.x - q.x), 0], IVORY, edge);
    });
  });
}

function pictures(g: GeoBuilder): void {
  const [bottom, top] = [1 - ART_H / H, 1];
  g.quad(-HALF, FOOT, ART_Z, HALF, FOOT, ART_Z, HALF, HEAD, ART_Z, -HALF, HEAD, ART_Z, [0, bottom, 1, bottom, 1, top, 0, top]);
  for (const loops of [...BEAT, ...TRAM]) relief(g, loops, 0.02);
  for (const loops of THE) relief(g, loops, 0.012);
  relief(g, [CAR_LOOP], 0.016);

  const [x, y, w, h] = PLAQUE;
  const [[u0, v1], [u1, v0]] = [texel([x + 2, y + 2]), texel([x + w - 2, y + h - 2])];
  g.quad(0.59, 1.476, -0.077, -0.59, 1.476, -0.077, -0.59, 1.624, -0.077, 0.59, 1.624, -0.077, [u0, v0, u1, v0, u1, v1, u0, v1]);

  // The lamps' glass closes the mouth of each shade.
  const glass = [...texel(GLASS), ...texel(GLASS), ...texel(GLASS)];
  const mouth = SHADE.length - 1;
  for (const lamp of LAMPS) for (let i = 0; i < 14; i++) g.tri(lamp, SHADE[mouth][0], SHADE[mouth][1], ...round(SHADE, lamp, mouth, i, 14), ...round(SHADE, lamp, mouth, i + 1, 14), glass);
}

/** Both draws' geometry in the world, for a display whose plan stands in `frame` with its ground at `y`. */
export function kestrelPosterGeometry(frame: Frame, y: number): { body: THREE.BufferGeometry; art: THREE.BufferGeometry } {
  const body = new GeoBuilder(true), art = new GeoBuilder();
  structure(body);
  pictures(art);
  for (const g of [body, art]) g.stand(frame);
  return { body: body.build().translate(0, y, 0), art: art.build().translate(0, y, 0) };
}

/** Builds the display; what it returns lights the poster for the evening (`night` 0 to 1). */
export function buildKestrelPoster(view: CountryView, frame: Frame, y: number): (night: number) => void {
  const { body, art } = kestrelPosterGeometry(frame, y);
  const sheet = posterSheet();
  const [map, surface] = finishes();
  view.city.kitTextures.push(sheet, map, surface);
  const built = new THREE.MeshStandardMaterial({ map, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, vertexColors: true });
  const print = new THREE.MeshStandardMaterial({ map: sheet, emissiveMap: sheet, emissive: 0xffffff, roughness: 0.52 });
  view.add(body, built, { name: 'kestrel-poster-frame', shadow: true, split: false });
  view.add(art, print, { name: 'kestrel-poster-art', split: false });
  const light = (night: number): void => {
    print.emissiveIntensity = 0.03 + 0.4 * night;
    built.emissive.setRGB(0.014 * night, 0.009 * night, 0.004 * night);
  };
  light(0);
  return light;
}
