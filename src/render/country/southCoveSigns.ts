// The enamel signs, the faded sailing card and the materials at South Cove.
import { Rng } from '../../core/rng';
import type { RGB } from '../geo';
import type { PlacePieces, PlacesKit } from './kit';

// The landing uses the last 864 rows of the lake's 5,120-row atlas.
const HEIGHT = 864;
const INK = '#133638';
const IVORY = '#fff2cd';
const GOLD = '#f8b34e';
const RED = '#a23b24';

const plates = {
  name: [4, 4, 568, 152],
  ferry: [580, 4, 440, 152],
  sailings: [6, 165, 500, 268],
  concrete: [518, 167, 106, 176],
  clock: [632, 184, 132, 132],
  glass: [774, 167, 181, 176],
  wood: [964, 167, 54, 175],
  booth: [516, 356, 252, 78],
  plaque: [780, 356, 238, 78],
  closed: [4, 516, 1016, 168],
  detour: [4, 692, 1016, 168],
  siding: [518, 445, 308, 62],
  warning: [838, 445, 134, 62],
  light: [988, 450, 28, 52],
} as const;

/** The little double-ended ferry taking the last of the light across the water. */
function badge(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.save();
  c.translate(x, y);
  c.scale(r / 60, r / 60);
  c.fillStyle = GOLD;
  c.beginPath();
  c.arc(0, 0, 56, 0, 2 * Math.PI);
  c.fill();
  c.fillStyle = '#e96d36';
  for (const d of [0, 10, 20, 30]) c.fillRect(d * 0.4 - 56, d, 112 - d * 0.8, 7);
  c.fillStyle = INK;
  c.fill(new Path2D('M-54 9H54L42 25H-42ZM-40 5V-9H-25V-18H-8V-32H6V-18H25V-9H40V5Z'));
  c.fillStyle = IVORY;
  for (let i = -3; i <= 3; i++) c.fillRect(i * 10 - 3, -5, 6, 6);
  c.strokeStyle = IVORY;
  c.lineWidth = 4;
  c.stroke(new Path2D('M-55 34Q-47 28 -38 34T-20 34T-2 34T16 34T34 34T52 34 M-32 45Q-24 39 -16 45T0 45T16 45T32 45'));
  c.restore();
}

function art(c: CanvasRenderingContext2D, glow: boolean): void {
  const rng = new Rng(1484);
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const text = (str: string, x: number, y: number, px: number, w: number, color: string, narrow = true) => {
    c.font = narrow ? px + 'px Anton, Impact, sans-serif' : '700 ' + px + 'px Rajdhani, sans-serif';
    c.fillStyle = color;
    c.fillText(str, x, y, w);
  };
  fill(INK, 0, 0, 1024, 512);
  for (const [x, w] of [[14, 548], [590, 420]] as const) {
    c.strokeStyle = IVORY;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(x, 14, w, 132, 9);
    c.stroke();
  }
  text('SOUTH COVE', 288, 86, 112, 500, IVORY);
  badge(c, 668, 79, 60);
  text('FERRY', 862, 86, 113, 251, IVORY);

  // An old timetable behind glass. North is up, the run dipped south
  // around the valley's headland before turning back north to Kiln Point.
  fill('#e2d2a7', 0, 160, 512, 278);
  fill(INK, 14, 173, 484, 44);
  text('SOUTH COVE   /   KILN POINT', 256, 197, 33, 450, IVORY);
  fill('#44767a', 14, 224, 214, 151);
  c.fillStyle = '#bfc08d';
  c.fill(new Path2D('M14 224H61L68 266L46 313L14 322Z M108 224H228V283L208 259H193L169 309L140 318L121 271Z'));
  c.lineWidth = 4;
  c.strokeStyle = '#fff7c7';
  c.setLineDash([7, 4]);
  c.stroke(new Path2D('M65 268Q84 356 139 351T200 264'));
  c.setLineDash([]);
  for (const [x, y] of [[65, 268], [200, 264]] as const) {
    c.beginPath();
    c.arc(x, y, 6, 0, 2 * Math.PI);
    c.fillStyle = GOLD;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.stroke();
  }
  text('KILN', 43, 248, 17, 42, INK);
  text('COVE', 195, 243, 17, 45, INK);
  text('CEDAR HARBOUR', 360, 240, 24, 234, INK);
  text('DEPARTURES', 360, 269, 20, 232, RED, false);
  for (const [i, row] of ['06:30     08:10     09:50', '11:30     13:10     14:50', '16:30     18:10     19:50'].entries()) {
    fill('#927358', 243, 282 + 31 * i, 251, 1.5);
    text(row, 368, 301 + 31 * i, 24, 240, INK, false);
  }
  fill(RED, 14, 383, 484, 40);
  text('LAST SAILING    •    14 OCT 1984', 256, 405, 27, 456, IVORY);
  // At the gate each leaf can fill half the screen. Give the text on each
  // its own full-width strip, with the pictograms nearest the centre lock.
  for (const detour of [false, true]) {
    c.save();
    c.translate(0, detour ? 688 : 512);
    // Draw to the metal's real proportions before packing into the atlas.
    c.scale(1024 / 624, 1);
    const enamel = detour ? '#16483e' : '#a6301d';
    fill(enamel, 0, 0, 624, 176);
    c.strokeStyle = IVORY;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(15, 18, 594, 140, 12);
    c.stroke();
    c.fillStyle = IVORY;
    if (detour) {
      text('USE NARROWS BRIDGE', 359, 98, 75, 471, IVORY);
      c.translate(4, 27);
      c.scale(0.65, 0.65);
      // The green suspension bridge, seen across the Narrows.
      c.lineWidth = 7;
      c.stroke(new Path2D('M46 105H169 M78 49V123 M136 49V123 M46 96Q65 80 78 54Q108 104 136 54Q152 83 169 96'));
      for (const x of [61, 92, 107, 122, 153]) fill(IVORY, x, 77, 3, 28);
      fill(IVORY, 55, 124, 104, 5);
    } else {
      text('FERRY CLOSED', 267, 100, 87, 474, IVORY);
      c.beginPath();
      c.arc(555, 88, 42, 0, Math.PI * 2);
      c.fill();
      fill(enamel, 522, 79, 66, 18);
    }
    c.restore();
  }
  text('TICKETS', 642, 398, 55, 230, IVORY);
  fill('#452914', 774, 350, 250, 87);
  text('MV JUNIPER', 898, 383, 33, 216, '#ffd799');
  text('1948  –  1984', 898, 417, 21, 211, '#ffd799', false);

  if (!glow) {
    // Chipped edge paint, salt streaks under the bolts and flecks of sun-bleached stock.
    weather(c, rng);
  } else {
    // A faint return on the signs. The hoist and winches are unpowered.
    fill('#000b', 0, 0, 1024, HEIGHT);
    fill('#000', 512, 160, 512, 192);
    fill('#000', 512, 440, 512, 72);
    fill('#ffb658', 980, 440, 44, 72);
  }

  // Cast face of the stopped departure clock. Its hands stand proud of the face.
  fill(glow ? '#000' : INK, 630, 181, 136, 138);
  c.beginPath();
  c.arc(698, 250, 63, 0, 2 * Math.PI);
  c.fillStyle = glow ? '#5c421e' : IVORY;
  c.fill();
  c.fillStyle = glow ? '#120e01' : INK;
  for (let i = 0; i < 60; i++) {
    c.save();
    c.translate(698, 250);
    c.rotate(i * Math.PI / 30);
    if (i % 5) c.fillRect(-0.75, -60, 1.5, 4);
    else c.fillRect(-2, -60, 4, 10);
    c.restore();
  }
  for (let j = 1; j <= 12; j++) {
    const a = j * Math.PI / 6;
    text(String(j), 698 + 41 * Math.sin(a), 251 - 41 * Math.cos(a), 14, 17, glow ? '#000' : INK);
  }
}

function weather(c: CanvasRenderingContext2D, rng: Rng): void {
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  for (const [ox, oy, w, h] of [plates.ferry, plates.name, plates.closed, plates.detour, plates.booth, plates.plaque]) {
    for (const x of [ox + 8, ox + w - 8]) for (const y of [oy + 8, oy + h - 8]) {
      fill('#a04a2866', x - 2, y, 4, Math.min(32, oy + h - y));
      fill('#462d24', x - 3, y - 2, 6, 6);
      fill('#c2b99b', x - 2, y - 3, 4, 4);
    }
    for (let i = 0; i < w; i++) {
      const x = rng.range(ox, ox + w), y = rng.range(oy, oy + h);
      const edge = Math.min(x - ox, ox + w - x, y - oy, oy + h - y) < 9;
      fill(rng.chance(0.46) ? '#fff6cf48' : '#391f155f', x, y, rng.range(0.8, edge ? 6 : 3), rng.range(0.6, edge ? 3 : 1.4));
    }
  }

  // Old scored concrete, clapboard and dusty slate glass with the opposite bank reflected in it.
  fill('#c2bcb1', 512, 160, 256, 190);
  for (let i = 0; i < 2600; i++)
    fill(rng.chance(0.58) ? '#fffceb60' : '#46352e4f', rng.range(514, 764), rng.range(162, 347), rng.range(0.7, 2.8), rng.range(0.7, 2.5));
  c.strokeStyle = '#493f353d';
  c.lineWidth = 1.2;
  c.stroke(new Path2D('M531 161L542 177L541 190L561 203L570 235L600 263 M562 204L574 211L593 204 M760 272L738 278L724 308L715 310L690 348'));
  fill('#bbb9a5', 512, 440, 320, 72);
  for (let y = 446; y < 512; y += 12) {
    fill('#635649', 512, y, 320, 2);
    fill('#fbf8db', 512, y + 2, 320, 1);
    for (let k = 0; k < 54; k++) fill(rng.chance(0.55) ? '#75482e33' : '#fffddd55', rng.range(512, 813), y + rng.range(3, 12), rng.range(1, 19), 1);
  }
  const sky = c.createLinearGradient(0, 167, 0, 345);
  sky.addColorStop(0, '#122e35');
  sky.addColorStop(0.5, '#64909c');
  sky.addColorStop(1, '#392d23');
  c.fillStyle = sky;
  c.fillRect(768, 160, 256, 190);
  c.fillStyle = '#183035';
  c.fill(new Path2D('M768 291L791 264L799 266L818 254L827 263L843 267L856 256L862 257L872 247L889 256L920 275L943 265L969 257V350H768Z'));
  fill('#a3bfc125', 781, 176, 226, 100);
  for (let y = 170; y < 264; y += 9) fill('#0d181e55', 770, y, 253, 4);
  for (let n = 0; n < 500; n++) fill('#faead929', rng.range(773, 1017), rng.range(169, 340), rng.range(0.5, 2.2), rng.range(1, 7));
  // Split grain and black runs from the iron straps on the salvaged timbers.
  fill('#875b3a', 960, 160, 64, 190);
  for (let n = 0; n < 300; n++)
    fill(rng.chance(0.48) ? '#fff4ce38' : '#341a0a51', rng.range(960, 1023), rng.range(164, 308), rng.range(0.5, 1.65), rng.range(2, 41));
  for (let x = 961; x < 1024; x += 2) {
    fill('#3417094d', x, 163, 2, rng.range(8, 32));
    fill('#261d135a', x, 345, 2, -rng.range(9, 24));
  }
  fill('#e6aa46', 832, 440, 146, 72);
  for (let x = 817; x < 970; x += 33) for (let k = 0; k < 72; k++) fill('#252429', x + k * 0.52, k + 440, 16, 1.1);
  fill('#fff5ce', 980, 440, 44, 72);
}

export function covePaint(kit: PlacesKit, p: PlacePieces) {
  const [lo, hi] = kit.atlas.band(HEIGHT, c => art(c, c.canvas !== kit.atlas.canvas), true);
  const v = (y: number) => hi - (hi - lo) * y / HEIGHT;
  const [u, y, w, h] = plates.concrete;
  const a = u / 1024, b = (u + w) / 1024;
  const concrete = [a, v(y + h), b, v(y + h), b, v(y), a, v(y)];
  function panel(kind: keyof typeof plates, x: number, y: number, z: number, width: number, height: number, rot: number, tint?: RGB) {
    const [u, t, w, h] = plates[kind];
    kit.board(p, [v(t + h), v(t)], width, height, x, y, z, rot, u / 1024, (u + w) / 1024, tint);
  }
  return { panel, concrete };
}

export type CovePaint = ReturnType<typeof covePaint>;
