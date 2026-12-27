// The Mariner's two one-sheets, its holdover lettering on the Cedar Street brick
// and the small prints above and behind the doors. All share one colour sheet.
import { Rng } from '../../core/rng';
import { canvas, noise, toTexture } from '../textures/misc';

const W = 1536, H = 1024;
type Brush = CanvasRenderingContext2D;
function plate(x: number, y: number, w: number, h: number) {
  const a = (x + 3) / W, b = (x + w - 3) / W;
  const l = 1 - (y + h - 3) / H, u = 1 - (y + 3) / H;
  return { x, y, w, h, uv: [a, l, b, l, b, u, a, u] };
}

export const PRINT = {
  boat: plate(0, 0, 336, 528), crown: plate(336, 0, 336, 528), mural: plate(672, 0, 864, 528),
  brick: plate(0, 528, 480, 496), bill: plate(480, 528, 1056, 128), stone: plate(480, 656, 288, 368),
  pane: plate(768, 656, 96, 368),
  lobby: plate(864, 656, 432, 368), tickets: plate(1296, 656, 240, 92), bulbs: plate(1296, 748, 240, 64),
  transom: plate(1296, 812, 240, 88), prices: plate(1296, 900, 160, 124), exit: plate(1456, 900, 80, 44),
  white: plate(1456, 944, 80, 80),
};
const display = 'Anton, Impact, sans-serif', serif = 'Georgia, serif', sans = 'Rajdhani, Arial, sans-serif';
const cream = '#fff1cd', ink = '#0c2031', coral = '#ff6534', gold = '#fcbb50';

function paint(c: Brush, fill: string, ...p: number[]): void {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.fillStyle = fill;
  c.fill();
}

function circle(c: Brush, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
}

function type(c: Brush, words: string, x: number, y: number, size: number, width: number, fill: string, font = display): void {
  c.font = (font === display ? '' : 'bold ') + size + 'px ' + font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = fill;
  c.fillText(words, x, y, width);
}

function pine(c: Brush, x: number, y: number, size: number, fill: string): void {
  for (let i = 1; i <= 4; i++) {
    const h = y - size * (1 - i / 4), w = 0.051 * i * size;
    paint(c, fill, x - w, h, x, h - size * 0.51, x + w, h);
  }
}

function border(c: Brush, colour: string): void {
  c.strokeStyle = colour;
  c.lineWidth = 3;
  c.strokeRect(12, 12, 312, 504);
}

/** A lone boat in the flash of Pilot Light. */
function pilot(c: Brush, rng: Rng): void {
  c.fillStyle = '#116174';
  c.fillRect(0, 0, 336, 528);
  circle(c, 103, 148, 91, '#ed5935');
  paint(c, '#ffca77', 258, 167, -4, 112, -4, 221);
  paint(c, '#1b4057', 0, 243, 46, 197, 76, 226, 117, 189, 148, 219, 204, 171, 318, 245, 340, 263, 0, 263);
  for (let i = 0; i < 29; i++) pine(c, 205 + i * 5, 264, rng.range(23, 68), ink);
  paint(c, ink, 141, 296, 218, 222, 302, 228, 340, 240, 340, 307);
  paint(c, cream, 248, 180, 268, 180, 277, 239, 240, 239);
  paint(c, coral, 245, 199, 271, 199, 273, 214, 243, 214);
  paint(c, ink, 261, 180, 268, 180, 277, 239, 266, 239, 262, 215);
  c.fillStyle = ink;
  c.fillRect(240, 176, 36, 6);
  c.fillRect(246, 155, 24, 22);
  paint(c, ink, 240, 156, 257, 139, 277, 156);
  circle(c, 257, 166, 8, cream);
  // Long bands of reflected light interrupted by the launch and its wake.
  for (let i = 0; i < 105; i++) {
    c.fillStyle = rng.pick([cream, '#489b92', ink, '#ee8743']);
    c.fillRect(96 + rng.range(-96, 74), rng.range(259, 349), rng.range(5, 83), rng.range(1, 4));
  }
  paint(c, ink, -3, 339, 108, 318, 123, 301, 240, 288, 212, 322, 157, 331, 34, 355);
  paint(c, ink, 138, 307, 135, 278, 183, 273, 199, 301);
  paint(c, cream, 133, 277, 185, 271, 190, 277, 134, 281);
  c.fillStyle = gold;
  for (let i = 0; i < 4; i++) c.fillRect(142 + i * 11, 285 - i, 8, 9);
  c.fillStyle = ink;
  c.fillRect(154, 247, 3, 33);
  paint(c, coral, 154, 247, 133, 252, 155, 257);
  paint(c, ink, 0, 173, 39, 235, 75, 355, 336, 288, 336, 528, 0, 528);
  for (const x of [12, 38, 72, 291, 316]) pine(c, x, 370, rng.range(56, 132), ink);
  type(c, 'IRIS SHAW     •     KIT DUVAL', 168, 39, 21, 280, cream, sans);
  c.save();
  c.translate(168, 385);
  c.rotate(-0.103);
  type(c, 'LAST BOAT', 0, -17, 58, 280, cream);
  type(c, 'to', -119, 48, 29, 35, cream, serif);
  type(c, 'PILOT ROCK', 21, 45, 68, 236, coral);
  c.restore();
  type(c, 'THERE IS NO RETURN SAILING', 168, 492, 17, 277, gold, sans);
  border(c, cream);
}

/** A single red car crossing a sunrise in the Crown Range. */
function dawn(c: Brush, rng: Rng): void {
  const blue = '#25365a', red = '#ab2530', rose = '#fa8854';
  c.fillStyle = gold;
  c.fillRect(0, 0, 336, 528);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    paint(c, rose, 230, 248, 230 + Math.cos(a) * 440, 248 + Math.sin(a) * 440, 230 + Math.cos(a + 0.17) * 440, 248 + Math.sin(a + 0.17) * 440);
  }
  circle(c, 230, 248, 80, cream);
  type(c, 'THE   CROWN', 168, 62, 57, 283, blue);
  type(c, 'AT  DAWN', 168, 119, 65, 281, red);
  paint(c, '#957780', 0, 346, 93, 241, 163, 311, 249, 209, 302, 263, 354, 194, 350, 461, 0, 461);
  paint(c, cream, 189, 281, 249, 209, 280, 241, 257, 231, 235, 278, 233, 253);
  paint(c, blue, -5, 207, 38, 257, 115, 159, 209, 306, 262, 258, 341, 342, 342, 454, -5, 454);
  paint(c, cream, 13, 288, 115, 159, 144, 204, 121, 184, 89, 263, 92, 220, 60, 272, 65, 242);
  paint(c, '#6799af', 30, 348, 74, 273, 84, 288, 125, 218, 100, 296, 161, 255, 85, 358);
  paint(c, cream, 187, 394, 262, 258, 294, 291, 267, 278, 232, 374, 240, 314);
  c.save();
  c.translate(155, 289);
  c.rotate(-0.336);
  c.fillStyle = ink;
  c.fillRect(-192, -3, 392, 4);
  c.fillRect(-192, 4, 392, 2);
  c.fillRect(-12, -8, 24, 12);
  c.restore();
  c.fillRect(152, 287, 7, 35);
  paint(c, red, 105, 322, 165, 307, 202, 316, 209, 376, 171, 396, 110, 392);
  paint(c, coral, 105, 322, 165, 307, 171, 396, 110, 392);
  paint(c, ink, 96, 321, 165, 301, 211, 312, 207, 321, 165, 312, 100, 329);
  for (const x of [111, 129, 147, 174, 189]) {
    const y = 331 - (x - 111) * 0.2 + (x >= 174 ? 7 : 0);
    paint(c, ink, x, y, x + 13, y - 2, x + 15, y + 22, x + 2, y + 25);
  }
  type(c, '07', 142, 374, 18, 30, cream, sans);
  paint(c, ink, 0, 367, 171, 421, 336, 355, 336, 528, 0, 528);
  for (let i = 0; i < 35; i++) {
    const x = i * 10;
    pine(c, x, 428, rng.range(0.33, 1) * (17 + 0.74 * Math.abs(x - 168)), ink);
  }
  type(c, 'A  NORTH  SHORE  ADVENTURE', 168, 450, 21, 288, cream, sans);
  type(c, 'IN GLORIOUS COLOUR', 168, 486, 21, 260, gold, serif);
  border(c, gold);
}

function masonry(c: Brush, w: number, h: number, rng: Rng, sign: boolean): void {
  c.fillStyle = '#ac8671';
  c.fillRect(0, 0, w, h);
  const course = h / (sign ? 64 : 62), length = w / (sign ? 36 : 20);
  for (let i = 0; i * course < h; i++) {
    for (let x = i % 2 ? -length / 2 : 0; x < w; x += length) {
      c.fillStyle = 'hsl(' + rng.int(9, 20) + ',38%,' + rng.int(28, 42) + '%)';
      c.fillRect(x, i * course, length - 1, course - 1);
    }
  }
  if (!sign) return;
  // Let the brick and mortar show through the old paint, particularly below the coping.
  c.globalAlpha = 0.69;
  c.fillStyle = '#193137';
  c.fillRect(26, 28, 812, 472);
  c.strokeStyle = cream;
  c.lineWidth = 7;
  c.strokeRect(45, 46, 774, 436);
  c.strokeStyle = gold;
  c.lineWidth = 2;
  c.strokeRect(57, 58, 750, 412);
  for (const y of [139, 149, 399, 409]) {
    c.fillStyle = gold;
    c.fillRect(79, y, 146, 5);
    c.fillRect(639, y, 146, 5);
  }
  type(c, 'CEDAR  HARBOUR', 432, 146, 43, 377, gold, serif);
  type(c, 'MARINER', 436, 274, 169, 690, '#8f4228');
  type(c, 'MARINER', 430, 268, 169, 690, cream);
  type(c, 'MOTION  PICTURES', 432, 404, 43, 374, cream, sans);
  for (let i = 0; i < 1600; i++) {
    c.globalAlpha = rng.range(0.06, 0.29);
    c.fillStyle = rng.pick(['#773929', '#d4966c', '#381f14']);
    const x = rng.int(0, w), y = rng.int(0, h);
    c.fillRect(x, y, rng.range(1, 20), rng.range(0.6, 4));
    if (y < 30) c.fillRect(x, y, rng.range(1, 9), rng.range(50, 180));
  }
}

function curtains(c: Brush): void {
  c.fillStyle = '#4e121c';
  c.fillRect(0, 0, 432, 368);
  for (let i = 0; i < 24; i++) {
    const x = i * 18;
    const fold = c.createLinearGradient(x, 0, x + 18, 0);
    fold.addColorStop(0, '#300e19');
    fold.addColorStop(0.28, '#9b2b27');
    fold.addColorStop(1, '#480b16');
    c.fillStyle = fold;
    c.fillRect(x, 0, 18, 368);
  }
  for (const y of [328, 336]) {
    c.fillStyle = '#af6330';
    c.fillRect(0, y, 432, 3);
  }
  const halo = c.createRadialGradient(216, 77, 9, 216, 77, 200);
  halo.addColorStop(0, '#ffbf5daa');
  halo.addColorStop(1, '#ff9a3600');
  c.fillStyle = halo;
  c.fillRect(0, 0, 432, 368);
  c.fillStyle = ink;
  c.fillRect(212, 0, 8, 96);
  for (let i = -2; i <= 2; i++) {
    c.fillStyle = cream;
    c.fillRect(209 + i * 18, 69 - 8 * Math.abs(i), 14, 48);
  }
}

export function marinerSheet() {
  const [sheet, c] = canvas(W, H);
  const rng = new Rng(1937);
  const on = ({ x, y, w, h }: ReturnType<typeof plate>, draw: (w: number, h: number) => void) => {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw(w, h);
    c.restore();
  };
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, H);
  on(PRINT.boat, () => pilot(c, rng));
  on(PRINT.crown, () => dawn(c, rng));
  on(PRINT.mural, (w, h) => masonry(c, w, h, rng, true));
  on(PRINT.brick, (w, h) => masonry(c, w, h, rng, false));
  on(PRINT.stone, () => {
    for (let i = 0; i < 8; i++) for (let j = -1; j < 4; j++) {
      const x = j * 96 + (i % 2) * 48, y = i * 46;
      c.fillStyle = '#c5bdac';
      c.fillRect(x, y, 96, 46);
      c.fillStyle = rng.pick(['#f6f0e6', '#fff8ef', '#f9f0db']);
      c.fillRect(x + 1, y + 1, 94, 44);
    }
  });
  // Tall bands of reflected sky on the outer face of the glass, leaving
  // room for the velvet drapes and lamps to be seen a metre behind them.
  on(PRINT.pane, (w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#699c9f');
    sky.addColorStop(0.5, '#346b72');
    sky.addColorStop(1, '#0c2932');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (const [x, y] of [[0, 228], [31, 138], [53, 179], [87, 191]]) {
      c.fillStyle = '#163a48';
      c.fillRect(x, y, 36, h);
      c.fillStyle = '#254958';
      for (let j = 4; j < 140; j += 19) c.fillRect(x + 3, y + j, 30, 3);
    }
    paint(c, '#cbffff2a', 6, 368, 55, 0, 68, 0, 18, 368);
    paint(c, '#caffff26', 23, 368, 73, 0, 78, 0, 28, 368);
  });
  on(PRINT.exit, (w, h) => {
    c.fillStyle = '#90191b';
    c.fillRect(0, 0, w, h);
    type(c, 'EXIT', 40, 22, 28, 61, cream);
  });
  on(PRINT.lobby, () => curtains(c));
  on(PRINT.bill, (w, h) => {
    c.fillStyle = '#ffedc6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#b88d61';
    for (const y of [6, 64, 122]) c.fillRect(0, y, w, 2);
    for (let x = 1; x <= w; x += 132) c.fillRect(x, 0, 1, h);
    for (const [y, time, film] of [[35, '7:00', 'L A S T   B O A T   T O   P I L O T   R O C K'], [93, '9:15', 'T H E   C R O W N   A T   D A W N']] as const) {
      type(c, time, 109, y, 49, 154, '#9f221e');
      type(c, film, 618, y, 49, 825, '#1b1720');
    }
  });
  on(PRINT.tickets, (w, h) => {
    c.fillStyle = '#651525';
    c.fillRect(0, 0, w, h);
    type(c, 'T I C K E T S', 120, 46, 46, 211, cream);
  });
  on(PRINT.prices, (w, h) => {
    c.fillStyle = cream;
    c.fillRect(0, 0, w, h);
    type(c, 'ADMISSION', 80, 29, 24, 144, ink, sans);
    type(c, '$ 7.00', 80, 64, 35, 132, '#941c23', serif);
    type(c, 'BOTH SHOWS', 80, 100, 18, 144, ink, sans);
  });
  on(PRINT.bulbs, (w, h) => {
    c.fillStyle = '#57151e';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const x = i * 46 + 28;
      circle(c, x, 32, 21, '#962516');
      circle(c, x, 32, 15, '#fa892b');
      circle(c, x, 32, 11, cream);
    }
  });
  on(PRINT.transom, (w, h) => {
    c.fillStyle = '#13575a';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i <= 6; i++) {
      const x = i * 40;
      paint(c, '#ffb653', x - 17, 44, x, 8, x + 17, 44, x, 80);
      paint(c, '#8abeba', x - 11, 44, x, 19, x + 11, 44, x, 69);
      circle(c, x, 44, 5, cream);
    }
  });
  // Paper grain belongs on the two prints. Keep the glazed surfaces smooth.
  noise(c, PRINT.mural.x, PRINT.boat.h, rng, 17);
  return toTexture(sheet, true, false);
}
