// The Capstan's brick, sash windows and sign painter's work. One sheet for
// the building and its fittings, with the lit parts picked out per vertex.
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';

const W = 1536, H = 1280;
function uv(x: number, y: number, w: number, h: number) {
  const l = x / W, r = (x + w) / W, b = 1 - (y + h) / H, t = 1 - y / H;
  return [l, b, r, b, r, t, l, t];
}
export const PLATE = {
  brick: uv(1, 1, 382, 446),
  panes: [388, 580, 772].map(x => uv(x, 5, 184, 436)),
  name: uv(5, 460, 946, 125),
  fan: uv(4, 608, 384, 244),
  saloon: uv(416, 604, 512, 262),
  transom: uv(4, 884, 942, 124),
  door: uv(968, 6, 380, 504),
  plaque: uv(968, 536, 380, 480),
  blade: uv(1367, 6, 162, 914),
  plain: uv(1410, 955, 80, 50),
  library: uv(6, 1030, 372, 244),
  lounge: uv(390, 1030, 372, 244),
  shades: uv(774, 1030, 372, 244),
  anchor: uv(1156, 1030, 376, 244),
};

export function capstanArt() {
  const [sheet, c] = canvas(W, H);
  const rng = new Rng(1909);
  const ink = '#102a2b', cream = '#ffe3a4', gold = '#d79f51', red = '#fc503c';
  const fill = (x: number, y: number, w: number, h: number, paint: string | CanvasGradient) => {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  };
  const rule = (x: number, y: number, w: number, h: number, paint: string, width = 2) => {
    c.strokeStyle = paint;
    c.lineWidth = width;
    c.strokeRect(x, y, w, h);
  };
  const label = (x: number, y: number, max: number, text: string, size: number, color: string, family = 'Georgia, serif') => {
    c.font = 'bold ' + size + 'px ' + family;
    c.textAlign = 'center';
    c.fillStyle = color;
    c.fillText(text, x, y, max);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const gradient = (y: number, h: number, a: string, b: string) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };
  fill(0, 0, W, H, '#fff');

  // Rough pressed brick, half a stretcher out of phase on alternate courses.
  fill(0, 0, 384, 448, '#a58470');
  const clays = ['#99482c', '#94432c', '#a85032', '#8b412b', '#8e4730', '#984125', '#733524'];
  for (let j = 0; j < 28; j++) for (let i = j % 2 ? -1 : 0; i < 8; i++) {
    const x = 48 * i + (j % 2) * 24, y = j * 16;
    fill(x, y, 47, 15, clays[rng.int(0, clays.length - 1)]!);
    fill(x, y, 47, 1.4, '#522f2555');
    for (let k = 0; k < 10; k++) fill(x + 43 * rng.next(), y + 13 * rng.next(), 3, 1.7, k % 2 ? '#ffffff13' : '#29191224');
  }
  fill(0, 0, 384, 448, gradient(0, 448, '#100e1280', '#391b1000'));

  // The three states of an upstairs room, seen behind the raised frames.
  for (const [i, x] of [384, 576, 768].entries()) {
    const lit = i === 2;
    fill(x, 0, 192, 448, gradient(0, 448, lit ? '#924c29' : '#496177', lit ? '#fee9b5' : '#121d2c'));
    if (lit) {
      fill(x + 84, 0, 3, 218, '#563b2f');
      disc(x + 86, 228, 21, '#fff8ca');
      fill(x + 41, 213, 90, 16, '#fff1b3');
      fill(x + 50, 198, 72, 16, '#fed981');
      fill(x + 24, 374, 149, 74, '#815331');
    }
    if (i) {
      for (const d of [-1, 1]) for (let j = 0; j < 8; j++) {
        fill(x + (d < 0 ? 0 : 184) - d * j * 7, 0, 8, 448, lit ? (j % 2 ? '#b37544' : '#cd9656') : (j % 2 ? '#746452' : '#918573'));
      }
    }
    for (let j = 0; j < [8, 29, 4][i]!; j++) fill(x + 3, j * 8, 186, 6, lit ? '#ad7138' : '#7b8994');
    fill(x + 10, 0, 10, 440, '#fff8e922');
    fill(x + 5, 0, 180, 438, gradient(0, 438, '#10101899', '#10101800'));
  }

  // Gold leaf fretted into the glass over the street lobby.
  fill(0, 451, 958, 141, ink);
  rule(12, 467, 932, 111, gold, 3);
  label(478, 551, 895, 'C A P S T A N   H O T E L', 79, cream);
  fill(0, 600, 396, 260, ink);
  c.save();
  c.translate(196, 814);
  c.strokeStyle = gold;
  c.lineWidth = 8;
  for (const r of [78, 158, 176]) {
    c.beginPath();
    c.arc(0, 0, r, Math.PI, 2 * Math.PI);
    c.stroke();
  }
  for (let i = -5; i <= 5; i++) {
    c.save();
    c.rotate(i * Math.PI / 11);
    fill(-3, -158, 6, 80, gold);
    disc(0, -135, 8, i % 2 ? '#7bb8a2' : cream);
    c.restore();
  }
  label(0, -11, 126, '1909', 46, cream);
  c.restore();
  fill(0, 878, 953, 138, ink);
  label(474, 957, 908, 'T E L E P H O N E   •   S T E A M   H E A T', 47, cream);
  for (const y of [898, 986]) fill(20, y, 912, 4, gold);

  // Desk and mail slots behind the two glazed leaves. Side windows look
  // across the backlit counter in the lounge.
  fill(961, 0, 392, 520, gradient(0, 520, '#2b191b', '#925136'));
  fill(983, 34, 347, 305, '#c99756');
  label(1157, 80, 298, 'RECEPTION', 35, '#532423');
  for (let row = 0; row < 6; row++) for (let col = 0; col < 8; col++) {
    const x = 990 + col * 42, y = 97 + row * 34;
    fill(x, y, 39, 31, '#482a20');
    if (rng.next() > 0.63) fill(x + 5, y + 17, 21, 13, '#dbc7a7');
    fill(x + 12, y + 26, 13, 5, gold);
  }
  fill(968, 328, 380, 14, '#482726');
  fill(968, 345, 380, 8, '#c88440');
  for (let j = 0; j < 4; j++) rule(977 + j * 93, 370, 81, 125, '#582327', 6);
  fill(410, 597, 522, 274, gradient(593, 280, '#321e1c', '#b57949'));
  for (let i = 0; i < 4; i++) {
    const x = 423 + i * 127;
    fill(x, 621, 107, 205, '#1d3131');
    for (let j = 0; j < 3; j++) {
      const y = 658 + 50 * j;
      for (let k = 0; k < 7; k++) {
        const u = x + k * 14 + 6;
        const tint = ['#945f2f', '#547249', '#632621', '#c79259'][(j * 11 + k * 7 + i) % 4]!;
        fill(u, y - 17, 9, 24, tint);
        fill(u + 3, y - 24, 3, 12, tint);
        fill(u, y - 9, 9, 9, '#deb568');
      }
      fill(x, y + 7, 107, 5, '#bf9147');
    }
  }
  fill(416, 798, 512, 73, '#3b201d');
  for (const u of [489, 861]) {
    fill(u, 599, 2, 86, '#060c10');
    disc(u, 691, 26, cream);
    fill(u - 34, 697, 68, 8, '#6d3321');
  }
  fill(416, 796, 512, 9, '#a36333');

  // Hand-painted ship at the head of the register.
  fill(960, 527, 397, 496, ink);
  rule(979, 546, 358, 458, gold, 6);
  rule(988, 555, 340, 440, gold);
  label(1158, 641, 300, 'CAPSTAN', 67, cream);
  label(1158, 695, 281, 'H  O  T  E  L', 42, gold);
  disc(1159, 798, 78, '#d55b3f');
  fill(1057, 800, 202, 39, '#fff4d3');
  for (const x of [1116, 1151, 1186]) fill(x, 766, 17, 34, ink);
  for (let i = 0; i < 10; i++) disc(1076 + 18 * i, 815, 4, ink);
  fill(1013, 843, 290, 5, '#98caba');
  fill(1071, 855, 174, 5, '#98caba');
  label(1158, 936, 283, 'L O B B Y', 46, cream);

  fill(1360, 0, 176, 926, '#152426');
  for (const x of [1375, 1520]) {
    fill(x, 18, 3, 888, gold);
    for (let j = 0; j < 43; j++) disc(x + 1, 22 + j * 20.7, 3.3, cream);
  }
  c.save();
  c.shadowColor = red;
  c.textAlign = 'center';
  c.font = '144px Anton, Impact, sans-serif';
  c.lineJoin = 'round';
  for (const [i, letter] of [...'HOTEL'].entries()) {
    const y = 189 + i * 160;
    c.lineWidth = 12;
    c.strokeStyle = red;
    c.shadowBlur = 16;
    c.strokeText(letter, 1448, y, 99);
    c.lineWidth = 4;
    c.strokeStyle = '#ffe2ae';
    c.shadowBlur = 0;
    c.strokeText(letter, 1448, y, 99);
  }
  c.restore();
  // The date belongs over the door. The fanlights on the lounge have
  // the ship's anchor in the centre instead.
  c.drawImage(sheet, 0, 600, 396, 260, 1152, 1024, 384, 256);
  fill(1281, 1179, 126, 51, ink);
  disc(1344, 1183, 9, cream);
  disc(1344, 1183, 5, ink);
  fill(1341, 1190, 6, 34, cream);
  fill(1326, 1194, 36, 4, cream);
  c.beginPath();
  c.arc(1344, 1190, 34, Math.PI * 0.16, Math.PI * 0.84);
  c.lineWidth = 6;
  c.strokeStyle = cream;
  c.stroke();

  fill(0, 1024, 1152, 256, gradient(1024, 256, '#221b22', '#b37845'));
  for (let j = 0; j < 3; j++) {
    const y = 1057 + 56 * j;
    fill(9, y, 366, 51, '#231819');
    for (let x = 24; x < 363;) {
      const w = rng.int(5, 13), h = rng.int(25, 47);
      fill(x, y + 51 - h, w, h, rng.pick(['#684730', '#833b25', '#a76733', '#305358', '#4c3928', '#543237']));
      fill(x + 1, y + 56 - h, w - 2, 1, '#dfb66c');
      x += w + 1;
    }
    fill(9, y + 49, 366, 6, '#6f4424');
  }
  // Tall plants either side of a shaded table lamp, with a pool of light
  // on the panelled wall.
  for (let j = 0; j < 10; j++) fill(396 + j * 38, 1026, 5, 252, '#29161988');
  const pool = c.createRadialGradient(576, 1166, 25, 576, 1166, 181);
  pool.addColorStop(0, '#ffd474e8');
  pool.addColorStop(1, '#d4892500');
  fill(384, 1024, 384, 256, pool);
  for (const x of [452, 704]) {
    c.fillStyle = '#142c25';
    for (let i = -5; i <= 5; i++) {
      c.beginPath();
      c.moveTo(x, 1246);
      c.quadraticCurveTo(x + i * 4, 1162, x + i * 12, 1102 + i * i * 3);
      c.quadraticCurveTo(x + i * 4 + 18, 1195, x, 1246);
      c.fill();
    }
    fill(x - 29, 1221, 58, 58, '#573325');
    fill(x - 32, 1221, 64, 5, gold);
  }
  fill(513, 1240, 126, 37, '#32191a');
  fill(572, 1124, 8, 116, '#9d6a35');
  fill(544, 1232, 64, 8, gold);
  for (let i = 0; i < 44; i++) fill(541 - i * 0.45, 1104 + i * 2, 70 + i * 0.9, 2, i % 4 ? cream : '#e6ac50');

  // Leaded glass in front of the dining room blinds.
  for (let j = 0; j < 26; j++) fill(769, 1024 + j * 10, 382, 7, '#865133');
  for (const x of [795, 1125]) fill(x, 1025, 3, 251, '#271b18');
  rule(813, 1110, 294, 83, cream, 2);
  fill(816, 1113, 288, 77, ink);
  label(960, 1166, 267, 'TEA  ROOM', 44, cream);
  return toTexture(sheet, true, false);
}
