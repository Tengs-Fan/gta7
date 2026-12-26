// The same run of salmon crosses the old net loft, the counter's blind and the lights over the lane.
// One sheet, including the clear spaces between the strands of the fishing nets.
import { Rng } from '../../core/rng';
import { LANE, NOODLES } from '../../world/country/lanternLane';
import { paintFish } from '../city/fourArt';
import { bakedSheet, canvas, toTexture } from '../textures/misc';

export type Cell = readonly [x: number, y: number, width: number, height: number];
export const SIZE = 1024;
export const CELL = {
  gate: [0, 0, 1024, 128],
  fascia: [0, 128, 672, 148],
  loft: [672, 128, 352, 148],
  blind: [0, 276, 576, 300],
  menu: [576, 276, 224, 300],
  blade: [800, 276, 224, 300],
  net: [0, 576, 512, 144],
  ledge: [0, 720, 512, 112],
  door: [512, 576, 256, 256],
  tiles: [768, 576, 256, 256],
  silk: [0, 832, 256, 192],
  boards: [256, 832, 256, 192],
  crate: [512, 832, 256, 128],
  curtain: [512, 960, 256, 64],
  tin: [768, 832, 160, 80],
  mat: [768, 912, 160, 112],
  white: [928, 832, 96, 96],
  steam: [928, 928, 96, 96],
} as const;

const DARK = '#132d38', DEEP = '#123b41', JADE = '#39ab9b', GOLD = '#feb945', BONE = '#fff0c7', POPPY = '#ee5b3e';
const BOLD = 'Anton, Impact, "Arial Black", sans-serif';
const BOOK = 'Georgia, "Times New Roman", serif';

export function paintLane(software: boolean, contacts: ReadonlyArray<readonly [x: number, z: number, dx: number, dz: number]>) {
  const [sheet, c] = canvas(SIZE, SIZE);
  const rng = new Rng(54198);
  function on([x, y, w, h]: Cell, ground: string, draw: (w: number, h: number) => void): void {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    if (ground) rect(0, 0, w, h, ground);
    draw(w, h);
    c.restore();
  }
  function rect(x: number, y: number, w: number, h: number, color: string): void {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function oval(x: number, y: number, w: number, h: number, color: string, tilt = 0): void {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, tilt, 0, Math.PI * 2);
    c.fill();
  }
  function ink(d: string, color: string, width = 0): void {
    const p = new Path2D(d);
    if (width === 0) {
      c.fillStyle = color;
      c.fill(p);
    } else {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(p);
    }
  }
  function text(line: string, x: number, y: number, size: number, span: number, color = BONE, font = BOLD): void {
    c.font = size + 'px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(line, x, y, span);
  }
  function border(w: number, h: number, color: string): void {
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.strokeRect(9, 9, w - 18, h - 18);
    for (const x of [17, w - 17]) for (const y of [17, h - 17]) oval(x, y, 3, 3, color);
  }
  function wear(w: number, h: number): void {
    for (let i = 0; i < w; i++) {
      const x = rng.range(0, w), y = rng.range(0, h);
      rect(x, y, rng.range(1, 7), rng.range(0.8, 2), rng.pick(['#fcdda736', '#fff8db1b', '#2f170a35']));
    }
  }

  function salmon(x: number, y: number, scale: number, turn: number, color: string, fin: string): void {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.rotate(turn);
    ink('M-48 0 Q-20 -6 -15 -19 L0 -23 L-1 -15 Q28 -19 49 -2 Q39 -3 33 -1 L47 3 Q37 18 6 14 L-8 21 L-7 12 L-28 5 L-50 13 L-44 1 L-54 -17 L-27 -5Z', color);
    ink('M-28 3 Q7 11 23 1 Q9 18 -28 3Z M23 -9 Q12 -2 23 11 Q8 -3 23 -9Z', fin);
    for (let i = 0; i < 5; i++) oval(-14 + i * 6, -4 - Math.sin(i * 0.7) * 3, 1.5, 2, fin);
    oval(31, -5, 3.3, 3.3, DARK);
    oval(32, -6, 1, 1, BONE);
    c.restore();
  }
  function bowl(x: number, y: number, scale: number): void {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    ink('M-75 0 Q-62 57 -25 60 L-24 68 H24 L25 60 Q60 56 75 0Z', BONE);
    oval(0, 0, 75, 19, GOLD);
    oval(0, -1, 65, 15, '#ab382c');
    for (const i of [-2, -1, 0, 1, 2]) ink('M' + (i * 12) + ' 9 q -18 -16 -4 -24 t 5 -28', '#ffe294', 5);
    for (const a of [76, 91]) ink('M0 -38 L' + a + ' -68', BONE, 5.3);
    ink('M-68 15 Q0 34 68 15 M-61 28 Q0 42 61 28', DEEP, 5);
    salmon(0, 47, 0.48, 0, POPPY, DARK);
    c.restore();
  }

  on(CELL.gate, DEEP, (w, h) => {
    border(w, h, '#e5b778');
    for (let row = 0; row < 4; row++) for (let x = 0; x < w; x += 42) {
      ink('M' + x + ' ' + (h - row * 10) + ' q 19 -15 42 0', '#5ab2a247', 3);
    }
    for (const s of [-1, 1]) {
      c.save();
      c.translate(w / 2 + s * 388, 65);
      c.scale(-s, 1);
      salmon(0, -4, 1.38, -0.07, GOLD, POPPY);
      for (let j = -1; j <= 1; j++) rect(76, j * 13 - 6, j ? 15 : 38, 5, '#fad472');
      c.restore();
    }
    text(LANE.name.toUpperCase(), 514, 69, 84, 515, '#001527');
    text(LANE.name.toUpperCase(), 512, 64, 84, 515);
    wear(w, h);
  });
  on(CELL.fascia, '#9f351e', (w, h) => {
    border(w, h, '#f7b651');
    bowl(95, 73, 0.88);
    text('NIGHT TIDE', 398, 59, 80, 427);
    rect(195, 101, 409, 2, GOLD);
    text('HAND-PULLED NOODLES', 395, 121, 25, 384, BONE, BOOK);
    wear(w, h);
  });
  on(CELL.loft, '#203c47', (w, h) => {
    border(w, h, '#e0bb7a');
    salmon(65, 65, 0.95, -0.55, JADE, DARK);
    text('NET LOFT', 217, 59, 67, 198);
    text('MENDING   •   CEDAR HARBOUR', 174, 112, 17, 285, GOLD, BOOK);
    wear(w, h);
  });
  on(CELL.blind, '#276778', (w, h) => {
    // A sun drops behind Mount Kestrel, the tram barely visible over the water.
    oval(418, 93, 76, 76, '#fed26f');
    ink('M-10 134L70 43 154 96 199 61 270 125 350 94 403 131 541 48 595 104V222H-20Z', '#67b1a6');
    ink('M0 126L49 86 95 122 134 105 191 131 296 75 327 91 351 76 412 145 467 126 551 109 585 120V209H-20Z', DEEP);
    ink('M249 100L296 75 327 91 351 76 379 111 349 99 341 117 294 91 274 113Z', BONE);
    ink('M304 72 Q448 114 580 139', DARK, 3);
    rect(471, 115, 4, 13, DARK);
    rect(457, 124, 32, 20, POPPY);
    rect(460, 128, 26, 8, BONE);
    rect(0, 155, w, 200, '#307b84');
    for (let i = 0; i < 170; i++) {
      const x = rng.range(0, w), y = rng.range(155, 255);
      rect(x, y, rng.range(7, 47), rng.range(2, 6), Math.abs(x - 401) < 30 ? GOLD : '#a9d8c366');
    }
    // Kit painted this one on the delivery van as a kid.
    c.save();
    c.translate(167, 115);
    c.rotate(-0.29);
    c.scale(0.368, 0.368);
    c.translate(-384, -216);
    paintFish(c);
    c.restore();
    rect(0, 213, w, 86, DARK);
    text('NIGHT TIDE   •   7 PM – 3 AM', 288, 254, 47, 495);
    for (let y = 0; y < h; y += 14) {
      rect(0, y, w, 3, '#1217137a');
      rect(0, y + 3, w, 1, '#fefde169');
    }
    wear(w, h);
  });
  on(CELL.menu, '#152b2e', (w, h) => {
    border(w, h, '#95b9a5');
    text('HOT NOODLES', 112, 42, 26, 175);
    text('FISH BROTH', 112, 93, 30, 184, '#ffbb81');
    text('or', 112, 124, 22, 66, BONE, BOOK);
    text('MUSHROOM', 112, 154, 30, 190, '#9bddbf');
    text('$' + NOODLES.price, 112, 211, 56, 88, '#ffe27a');
    text('7 PM — 3 AM', 112, 262, 22, 173);
    wear(w, h);
  });
  on(CELL.blade, '#b52c24', (w, h) => {
    border(w, h, GOLD);
    text('NIGHT TIDE', 112, 48, 36, 172);
    bowl(111, 140, 1.12);
    text('NOODLES', 112, 249, 41, 168);
    wear(w, h);
  });
  on(CELL.net, '', (_w, h) => {
    c.scale(1, h / 256);
    // A slack mesh whose knots sag further at the bottom than at the rope.
    for (let t = -16; t < 49; t++) for (const s of [-1, 1]) {
      c.beginPath();
      for (let i = 0; i <= 18; i++) {
        const x = 18 * t + s * 17 * i;
        c.lineTo(x, (1.6 + i * 9.5) * (0.94 + 0.48 * Math.sin(Math.PI * x / 512)));
      }
      c.strokeStyle = s < 0 ? '#a0bb9d' : '#738a78';
      c.lineWidth = 3;
      c.stroke();
    }
    rect(0, 0, 512, 10, '#ad9359');
  });
  on(CELL.ledge, '#cc914c', (w, h) => {
    for (let i = 0; i < 460; i++) rect(rng.range(-45, w), rng.range(0, h), rng.range(3, 112), 0.9, rng.pick(['#55221132', '#ffdfb424']));
    for (const dy of [28, 56, 84]) {
      rect(0, dy, w, 1.7, '#55211a6c');
      rect(0, dy + 1.7, w, 1, '#ffe991a6');
    }
    // The shelf's contact shadows. Left to right as a customer sees them.
    const { minX, minZ, maxX, maxZ } = NOODLES.counter;
    for (const [x, z, dx, dz] of contacts) {
      const u = (z - minZ) / (maxZ - minZ), v = (maxX - x) / (maxX - minX);
      const ru = dz * w / (maxZ - minZ), rv = dx * h / (maxX - minX);
      for (let i = 0; i <= 6; i++) oval(u * w, v * h, ru * (0.8 + i * 0.157), rv * (0.8 + i * 0.157), '#331b0f29');
    }
    wear(w, h);
  });
  on(CELL.door, '#456468', (w, h) => {
    for (let i = 0; i < 20; i++) {
      rect(0, i * 13, w, 3, '#142934ad');
      rect(0, i * 13 + 3, w, 2, '#e6c49380');
    }
    rect(0, 182, w, 38, '#1b383a');
    for (let i = -16; i < 280; i += 32) ink('M' + i + ' 219l15 -37', '#dd982d', 13);
    rect(46, 43, 164, 76, BONE);
    rect(50, 47, 156, 68, '#813323');
    text('LOADING', 128, 72, 31, 143);
    text('ONLY', 128, 99, 17, 76);
    wear(w, h);
  });
  on(CELL.tiles, '#adbab1', (w, h) => {
    for (let i = 0; i < w; i += 32) for (let j = 0; j < h; j += 16) {
      rect(i + 2, j + 2, 30, 14, rng.pick(['#e6dcc5', '#f9ebdc', '#edf3d3', '#e6e7df', '#f3e8cb']));
      rect(i + 2, j + 15, 30, 1, '#542b163a');
      rect(i + 3, j + 2, 27, 1, '#fffcdfb0');
    }
    // Warm shadows beneath the hood and the two fixed shelves.
    for (const y of [58, 107, 184]) {
      const shade = c.createLinearGradient(0, y, 0, y + 38);
      shade.addColorStop(0, '#49271dba');
      shade.addColorStop(0.45, '#52271933');
      shade.addColorStop(1, '#52271900');
      c.fillStyle = shade;
      c.fillRect(0, y, w, 38);
    }
    wear(w, h);
  });
  on(CELL.silk, '', (w, h) => {
    const light = c.createLinearGradient(0, 0, 0, h);
    for (const [p, color] of [[0, '#c2682a'], [0.25, '#ffdf8c'], [0.5, '#ffffd1'], [0.75, '#ffde95'], [1, '#d58236']] as const) light.addColorStop(p, color);
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
    salmon(122, 95, 1.76, -0.37, POPPY, DARK);
    for (let i = 4; i < h; i += 10) {
      rect(0, i, w, 2, '#562b0c40');
      rect(0, i + 2, w, 1, '#ffffff80');
    }
    for (let x = 5; x < w; x += 48) rect(x, 0, 2, h, '#70460c22');
    wear(w, h);
  });
  on(CELL.boards, '#ebd4bc', (w, h) => {
    for (let j = 0; j < 5; j++) {
      const y = j * 38;
      rect(0, y, w, 38, rng.pick(['#edd8bd', '#efdec6', '#dcbfa3']));
      rect(0, y, w, 2, '#765841');
      for (let i = 0; i < 35; i++) rect(rng.range(-15, 238), y + rng.range(1, 36), rng.range(8, 110), 0.9, '#83521a28');
      for (const x of [11, 244]) oval(x, y + 15, 2.2, 2.2, '#6a574a');
    }
    wear(w, h);
  });
  on(CELL.crate, '#e8caa0', (w, h) => {
    for (let j = 0; j < 5; j++) rect(0, 26 * j, w, 2, '#a67951');
    rect(21, 14, 214, 100, DEEP);
    salmon(125, 52, 1.52, -0.14, POPPY, BONE);
    text('CEDAR CO-OP', 128, 94, 21, 186);
    wear(w, h);
  });
  on(CELL.curtain, '#103c52', (w, h) => {
    for (let i = -1; i < 11; i++) {
      ink('M' + i * 24 + ' 22q6 -6 12 0t12 0', '#73beb1', 2);
      ink('M' + (i * 24 + 9) + ' 47q6 -6 12 0t12 0', '#73beb1', 2);
    }
    for (const x of [49, 142, 226]) salmon(x, 33, 0.62, -0.27, BONE, POPPY);
    rect(0, 7, w, 3, GOLD);
    rect(0, h - 8, w, 2, GOLD);
    for (let i = 0; i < w; i += 3) rect(i, 0, 3, h, 'rgba(13, 18, 31, ' + (0.14 + 0.14 * Math.sin(i * 0.28)) + ')');
    wear(w, h);
  });
  on(CELL.tin, POPPY, (w, h) => {
    c.scale(1, h / 192);
    rect(0, 19, w, 154, BONE);
    salmon(77, 76, 1.14, -0.29, POPPY, DARK);
    text('SOCKEYE', 80, 134, 29, 128, DARK);
    wear(w, 192);
  });
  on(CELL.mat, '#495c57', (w, h) => {
    // Grooved rubber interrupted by two lines of brass studs at the threshold.
    for (let y = 9; y < h - 8; y += 9) {
      for (let x = y % 2 ? 9 : 15; x < w - 6; x += 12) {
        ink('M' + (x - 5) + ' ' + y + 'l5 -3 5 3 -5 3Z', '#273330');
        ink('M' + (x - 5) + ' ' + y + 'l5 3 5 -3', '#7c9088', 0.92);
      }
    }
    for (let x = 16; x < w; x += 26) {
      for (const y of [5, h - 5]) oval(x, y, 1.2, 1.2, '#e49c45');
    }
    wear(w, h);
  });
  on(CELL.white, '#ffffff', () => {});
  on(CELL.steam, '', () => {
    const haze = c.createRadialGradient(48, 48, 2, 48, 48, 44);
    haze.addColorStop(0, '#fff6e6ff');
    haze.addColorStop(0.56, '#fff0db74');
    haze.addColorStop(1, '#ffe9c900');
    c.fillStyle = haze;
    c.fillRect(0, 0, 96, 96);
  });
  return software ? toTexture(sheet, true, false) : bakedSheet(sheet);
}
