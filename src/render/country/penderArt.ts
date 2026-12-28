// Hand-painted shop fascias, small transom lights, stock behind the windows
// and the glazed panels of Pender Gate. One shared colour and emission sheet.
import { regatta } from './penderPrints';
import { PENDER_SHOPS } from '../../world/country/pender';
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';

export const PENDER_PAINT = ['#be3823', '#086363', '#73424b', '#1e5146', '#233944', '#8d2c20',
  '#2f505a', '#923733', '#315953', '#345a73', '#4a2846', '#ab3818'];
const W = 1024, H = 2048;
const han = '"Noto Sans TC Subset", "PingFang TC", sans-serif';
const cream = '#fff0c9', amber = '#ffbd50';
type Cell = readonly [x: number, y: number, w: number, h: number];

export const fascia = (i: number): Cell => [(i % 2) * 512, Math.floor(i / 2) * 112, 512, 112];
export const goods = (i: number): Cell => i < 8
  ? [i % 4 * 256, 672 + Math.floor(i / 4) * 208, 256, 208]
  : [i % 4 * 256, 1856, 256, 192];
export const wallPrint = (x0: number, x1: number): Cell =>
  [(x0 + 3296) * 1024 / 38.2, 1536, (x1 - x0) * 1024 / 38.2, 320];
export const GATE_PANEL: Cell = [0, 1088, 512, 160];
export const ARCADE_SIGN: Cell = [0, 1248, 512, 84];
export const SIDE_PANEL: Cell = [0, 1332, 512, 136];
export const RECEIVER_PANEL: Cell = [768, 1203, 256, 92];
export const BRICK: Cell = [512, 1088, 256, 208];
export const sash = (i: number): Cell => [768 + i * 64, 1088, 64, 113];
export const banner = (i: number): Cell => [512 + (i % 8) * 64, 1296, 64, 240];
export const menu = (i: number): Cell => [i * 256, 1468, 256, 68];

export function region([x, y, w, h]: Cell) {
  const l = (x + 2) / W, r = (x + w - 2) / W, b = 1 - (y + h - 2) / H, t = 1 - (y + 2) / H;
  return [l, b, r, b, r, t, l, t];
}

function paint(c: CanvasRenderingContext2D, glow: boolean) {
  const rng = new Rng(3397);
  const box = (x: number, y: number, w: number, h: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  };
  const word = (s: string, x: number, y: number, w: number, h: number, colour: string, font = 'Rajdhani, sans-serif') => {
    c.font = '700 ' + h + 'px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = colour;
    c.fillText(s, x, y, w);
  };
  box(0, 0, W, H, '#000');
  for (const b of PENDER_SHOPS) {
    const [x, y, w] = fascia(b.index);
    const ink = PENDER_PAINT[b.index]!;
    box(x, y, w, 112, glow ? '#100908' : ink);
    for (const j of [6, 104]) {
      box(x + 11, y + j, w - 22, 2, amber);
      for (const k of [14, 494]) box(x + k, y + j - 2, 6, 6, cream);
    }
    word([...b.cn].join('  '), x + 256, y + 36, 444, 45, cream, han);
    word(b.en, x + 256, y + 83, 450, 35, amber);
    if (b.index < 8) {
      const [bx, by] = banner(b.index);
      box(bx, by, 64, 240, glow ? '#380909' : ink);
      for (const dx of [5, 57]) box(bx + dx, by + 6, 2, 228, amber);
      [...b.cn].forEach((s, i) => word(s, bx + 32, by + 39 + i * 54, 48, 42, cream, han));
    }
  }

  // Individual stock and lighting for the twelve shop windows.
  for (let i = 0; i < PENDER_SHOPS.length; i++) {
    const [x, y, , height] = goods(i);
    c.save();
    c.translate(x, y);
    c.scale(1, height / 208);
    c.beginPath();
    c.rect(0, 0, 256, 208);
    c.clip();
    const tea = i === 3, baker = i === 0;
    const wall = c.createLinearGradient(0, 0, 0, 208);
    wall.addColorStop(0, '#29191b');
    wall.addColorStop(0.28, tea ? '#b47e4a' : '#795940');
    wall.addColorStop(1, '#30211b');
    c.fillStyle = wall;
    c.fillRect(0, 0, 256, 208);
    box(30, 12, 190, 5, '#ffefbb');
    for (let j = 0; j < 4; j++) {
      const height = 58 + j * 29;
      for (let t = 0; t < 13; t++) {
        const u = 9 + t * 18.7;
        const ink = rng.pick(['#ba3022', '#425052', '#d49449', '#cfba91', '#947e5b', '#cf7747']);
        if (baker) {
          c.fillStyle = rng.pick(['#bd672a', '#e09742', '#d19134']);
          c.beginPath();
          c.ellipse(u + 7, height - 5, 8, rng.range(4, 8), 0, 0, Math.PI * 2);
          c.fill();
        } else {
          const h = tea ? 19 : rng.range(9, 26);
          box(u, height - h, 15, h, ink);
          box(u + 2, height - h + 4, 11, 6, '#f9d8a4');
          box(u, height - h, 15, 2, '#402922');
        }
      }
      box(5, height, 246, 3, '#42231c');
      box(5, height + 3, 246, 1, '#e9b56b');
    }
    box(0, 155, 256, 6, cream);
    for (let j = 0; j < 28; j++) box(j * 9.4, 162, 8.8, 46, j % 3 ? '#714431' : '#603629');
    if (i === 1 || i === 7 || i === 10 || i === 11) {
      box(1, 21, 254, 132, i === 10 ? '#201218' : '#11272b');
      const captions = i === 1 ? ['DOUBLE', 'FEATURE', '7 PM'] : i === 7 ? ['ROOMS', 'BY THE', 'WEEK']
        : i === 10 ? ['FILM', 'CAMERA', 'PRINTS'] : ['RACE', 'DAY', 'SAT.'];
      for (let j = 0; j < 3; j++) {
        const u = 12 + j * 80;
        box(u, 32, 69, 111, cream);
        box(u + 3, 35, 63, 79, ['#225565', '#ac3938', '#155148'][j]!);
        c.fillStyle = ['#d85c3e', '#edb456', '#efe5bc'][j]!;
        c.beginPath();
        c.arc(u + 35, 69 + j * 7, 23, 0, Math.PI * 2);
        c.fill();
        for (let k = 0; k < 9; k++) {
          const h = rng.range(8, 38);
          box(u + 3 + 7 * k, 114 - h, 7.5, h, '#172e34');
        }
        word(captions[j]!, u + 34, 129, 61, 18, '#361e13');
      }
    } else if (i === 2) {
      for (let j = 0; j < 118; j++) {
        const u = rng.range(0, 256), h = rng.range(42, 146);
        box(u, h, 2, 155 - h, '#274029');
        c.fillStyle = rng.pick(['#dd2142', '#eca339', '#fff3bc', '#a42061', '#3d693a']);
        c.beginPath();
        c.arc(u, h, rng.range(4, 10), 0, Math.PI * 2);
        c.fill();
      }
      for (let j = 0; j < 5; j++) box(15 + j * 47, 128, 36, 27, '#213637');
    } else if (i === 3 || i === 5) {
      box(2, 17, 252, 136, '#55301c');
      for (const u of [42, 128, 214]) {
        box(u, 16, 2, 31, '#201412');
        c.fillStyle = i === 5 ? '#da341a' : amber;
        c.beginPath();
        c.ellipse(u, 57, 18, 25, 0, 0, Math.PI * 2);
        c.fill();
        for (let j = 0; j < 4; j++) box(u - 17, 45 + j * 8, 34, 1, '#995029');
        box(u - 31, 124, 63, 5, '#dec9a8');
        box(u - 25, 114, 16, 10, '#ac7553');
        box(u - 3, 104, 4, 20, '#779446');
      }
    } else if (i === 6 || i === 9) {
      for (let j = 0; j < 4; j++) for (let u = 5; u < 246; u += 7) {
        const h = rng.range(16, 28);
        box(u, 58 + j * 29 - h, 6, h, rng.pick(['#1d3d3d', '#bd6648', '#b9956a', '#344262', '#7a2f2b']));
        box(u + 1, 58 + j * 29 - h + 3, 4, 2, '#f6db9e');
      }
    }
    const glass = c.createLinearGradient(14, 0, 238, 111);
    glass.addColorStop(0, '#5b849a18');
    glass.addColorStop(0.3, '#ece7bd36');
    glass.addColorStop(0.32, '#4b6e8414');
    glass.addColorStop(1, '#42537042');
    c.fillStyle = glass;
    c.fillRect(0, 0, 256, 208);
    if (glow) box(0, 0, 256, 208, '#29150b47');
    c.restore();
  }

  if (!glow) {
    regatta(c, rng);
    box(512, 1088, 256, 208, '#aaa69b');
    for (let j = 0; j < 16; j++) for (let k = 0; k < 7; k++) {
      const u = 512 + k * 42 - (j % 2 ? 21 : 0), h = 1088 + j * 13;
      if (u >= 768) continue;
      box(Math.max(u, 512), h, Math.min(41, 768 - u, u - 471), 12, rng.pick(['#d1c5b6', '#d8d0c7', '#e8ddcf', '#ece3d9', '#c7b7ab']));
    }
  }
  for (let i = 0; i < 4; i++) {
    const [x, z, w, h] = sash(i);
    box(x, z, w, h, glow ? '#000' : '#162327');
    box(x + 4, z + 4, w - 8, h - 8, i > 1 ? ['#ffc780', '#ffe6b7'][i - 2]! : glow ? '#030303' : '#45545b');
    for (let j = 0; j < 10; j++) box(x + 6, z + 6 + j * 6, w - 12, 4, i === 2 ? '#84533572' : '#1727404d');
    box(x + 3, z + 54, w - 6, 4, '#382e2a');
    box(x + 30, z, 3, h, '#231f1a');
  }
  for (const cell of [GATE_PANEL, ARCADE_SIGN, SIDE_PANEL]) {
    const [x, y, w, h] = cell;
    box(x, y, w, h, glow ? '#080a07' : '#0d3736');
    for (const j of [6, 12]) {
      c.lineWidth = j === 6 ? 3 : 1;
      c.strokeStyle = amber;
      c.strokeRect(x + j, y + j, w - j * 2, h - j * 2);
    }
  }
  word('杉 港 華 埠', 256, 1144, 448, 75, amber, han);
  word('C E D A R   C H I N A T O W N', 256, 1211, 431, 32, cream);
  word('鵬達里', 118, 1286, 183, 46, amber, han);
  word('PENDER COURT', 344, 1294, 248, 39, cream);
  word('海 風 電 台', 256, 1377, 430, 56, amber, han);
  word('SEA BREEZE FM    100.7', 256, 1432, 434, 39, cream);

  // A tuning scale below the sash windows, in the same lit sheet.
  box(768, 1203, 256, 92, glow ? '#112326' : '#09282a');
  word('FM', 788, 1225, 26, 20, amber);
  word('AM', 788, 1272, 26, 20, amber);
  for (const n of [88, 92, 96, 100, 104, 108]) word(String(n), 815 + 188 * (n - 87.5) / 20.5, 1224, 28, 19, cream);
  for (const n of [530, 800, 1100, 1400, 1700]) word(String(n), 815 + 188 * (n - 530) / 1170, 1275, 32, 19, cream);
  for (let i = 0; i <= 40; i++) {
    const h = i % 5 ? 5 : 12;
    box(815 + 4.7 * i, 1248 - h, 1.4, 2 * h, '#e5c899');
  }
  box(812, 1247, 196, 1.6, amber);
  for (const i of [0, 1]) {
    const [x, y, w, h] = menu(i);
    box(x, y, w, h, '#1b3835');
    word(i ? 'BUN + MILK TEA    $6' : '2 EGG TARTS    $4', x + w / 2, y + h / 2, 234, 29, cream);
  }
}

export function penderArt() {
  // Keep the fine type on the dial and the vertical signs readable after dark.
  const [page, c] = canvas(W, H), [lit, l] = canvas(W / 2, H / 2);
  paint(c, false);
  l.scale(0.5, 0.5);
  paint(l, true);
  return [toTexture(page, true, false), toTexture(lit, true, false)] as const;
}
