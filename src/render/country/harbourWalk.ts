import { GUIDES, HARBOUR_WALK, LOOP_METRES, PIER_WALK } from '../../world/country/harbourWalk';
import { CEDAR_PIER_HEAD, DOWNTOWN_SECTIONS, HARBOUR_FRONT, PIER_WAY, DOWNTOWN_RIM } from '../../world/country/downtown';
import { harbourBuildings } from '../../world/country/harbour';
import { CAPSTAN, MARINER } from '../../world/country/inletRow';
import { MERIDIAN } from '../../world/country/meridian';
import { STEAM_CLOCK } from '../../world/country/steamClock';
import { HALL_X, PASSAGE_Z, WINDWARD_DECK, WINGS } from '../../world/country/windward';
import { GeoBuilder, type RGB } from '../geo';
import { block } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import { bakeStall, stallMaterial } from './cedarStalls';
import type { CountryView } from './index';
import type { V } from './parts';

const WIDTH = 1792, HEIGHT = 1024;
const scale = 1.65;
const xOf = (x: number) => 42 + (x + 3978) * scale;
const zOf = (z: number) => 253 + (z + 151) * scale;
const colours = { paper: '#fbecc8', ink: '#10313c', sea: '#247787', mint: '#75d7c4', gold: '#ffc45e', red: '#cd402c' };
type Point = readonly [number, number];
type Route = readonly Point[];
const sights = [
  [HALL_X, PASSAGE_Z, 'Windward Hall', 'Walk under the five sails'],
  [STEAM_CLOCK.x, STEAM_CLOCK.z, 'Steam Clock', 'Whistles every quarter hour'],
  [CAPSTAN.x, CAPSTAN.z, 'Capstan Hotel', 'Save at the brass doors'],
  [(MARINER.minX + MARINER.maxX) / 2, -3, 'The Mariner', 'Two silent films for $7'],
  [MERIDIAN.x, MERIDIAN.z, 'Meridian Lookout', 'Free lift to the gallery'],
  [-3578, 85, 'Public Market', 'Fish, flowers and waffles'],
] as const;

/** North up, with a separate locator pin for each side of the pier. */
export function walkSheet() {
  const [sheet, c] = canvas(WIDTH, HEIGHT);
  const { ink, paper, sea, mint, gold, red } = colours;
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const label = (x: number, y: number, words: string, size: number, fill = ink, width = 900, face = 'Rajdhani, sans-serif') => {
    c.fillStyle = fill;
    c.font = 'bold ' + size + 'px ' + face;
    c.fillText(words, x, y, width);
  };
  const stroke = (pts: Route, w: number, color: string) => {
    c.beginPath();
    for (const [u, v] of pts) c.lineTo(u, v);
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  };
  const disc = (x: number, z: number, r: number, color: string) => {
    c.beginPath();
    c.arc(x, z, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  };
  const shape = (pts: Route, color: string) => {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    c.fillStyle = color;
    c.fill();
  };
  const pin = (x: number, y: number, n: number) => {
    disc(x, y, 26, paper);
    disc(x, y, 23, ink);
    c.textAlign = 'center';
    label(x, y + 12, String(n), 34, gold);
    c.textAlign = 'left';
  };
  rect(0, 0, 1536, 1024, ink);
  rect(14, 14, 1508, 996, paper);
  rect(17, 17, 1502, 210, ink);
  label(49, 72, 'C E D A R   H A R B O U R    /    O N   F O O T', 37, mint);
  label(46, 187, 'HARBOUR WALK', 106, paper, 678, 'Anton, Impact, sans-serif');
  c.save();
  c.beginPath();
  c.rect(736, 18, 783, 208);
  c.clip();
  disc(1301, 149, 110, '#fe8553');
  shape([[717, 220], [878, 70], [939, 142], [1062, 44], [1180, 147], [1216, 124], [1327, 188], [1476, 51], [1528, 114], [1528, 238], [716, 238]], sea);
  shape([[834, 111], [878, 70], [904, 101], [874, 88], [872, 103], [863, 95]], paper);
  shape([[990, 101], [1062, 44], [1113, 88], [1070, 72], [1052, 99], [1044, 78]], paper);
  for (let i = 0; i < 13; i++) rect(752 + i * 39, 118 + (73 * i) % 77, 29, 108, ink);
  rect(957, 82, 19, 125, mint);
  rect(930, 65, 73, 18, paper);
  rect(944, 55, 45, 7, gold);
  rect(964, 21, 5, 40, paper);
  for (let j = 0; j < 5; j++) {
    const x = 1118 + j * 68;
    shape([[x - 49, 189], [x - 17, 161], [x, 83], [x + 13, 165], [x + 29, 189]], paper);
  }
  rect(735, 199, 786, 28, mint);
  for (let i = 0; i < 27; i++) rect(747 + i * 29, 201 + (7 * i) % 24, 23, 3, sea);
  c.restore();

  c.save();
  c.beginPath();
  c.rect(43, 251, 931, 557);
  c.clip();
  rect(42, 250, 935, 560, sea);
  for (let i = 0; i < 140; i++) rect(40 + (i * 73) % 908, 264 + (i * 53) % 508, 33, 3, '#358b93');
  const land = (x: number, z: number, w: number, d: number, color: string) => rect(xOf(x), zOf(z), w * scale, d * scale, color);
  const onPlan = (line: Float64Array) => Array.from({ length: line.length / 2 },
    (_, i): Point => [xOf(line[i * 2]!), zOf(line[i * 2 + 1]!)]);
  shape(onPlan(DOWNTOWN_RIM), '#e7c591');
  land(WINDWARD_DECK.minX, WINDWARD_DECK.minZ, 66, 64, '#e7c591');
  for (const street of DOWNTOWN_SECTIONS) stroke(onPlan(street), 10 * scale, paper);
  for (const r of [CEDAR_PIER_HEAD, PIER_WAY]) land(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ, '#ead3aa');
  for (let i = 0; i < 5; i++) land(HARBOUR_FRONT - 16 - 18 * i, 30, 4, 26, '#ead3aa');
  for (const b of harbourBuildings) {
    const width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
    c.save();
    c.translate(xOf(b.minX + width / 2), zOf(b.minZ + depth / 2));
    c.rotate(-(b.frame?.rot ?? 0));
    rect(-width * scale / 2, -depth * scale / 2, width * scale, depth * scale, '#aa886b');
    c.restore();
  }
  for (const b of [...WINGS, MARINER, CAPSTAN]) land(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ, '#aa886b');
  c.lineJoin = 'round';
  for (const path of [PIER_WALK, HARBOUR_WALK]) {
    const line = path.map(([x, z]): Point => [xOf(x), zOf(z)]);
    stroke(line, 18, paper);
    stroke(line, 11, red);
  }
  for (const [x, z, turn] of [[-3830, 24, 0], [-3881, 1, -1], [-3820, -44, 1], [-3686, -11, 1.28], [-3500.5, 56, 2], [-3631, 108, -0.96], [-3778, 49, -1]]) {
    c.save();
    c.translate(xOf(x), zOf(z));
    c.rotate(turn * Math.PI / 2);
    shape([[-12, 7], [0, -11], [12, 7]], red);
    c.restore();
  }
  label(562, 415, 'INLET ST', 24, paper);
  label(550, 735, 'PACIFIC WAY', 24);
  label(83, 728, 'CEDAR PIER', 28, paper);
  label(86, 773, 'Ferry to Pilot Rock', 29, paper);
  label(81, 310, 'N', 29, paper);
  shape([[89, 264], [80, 284], [98, 284]], paper);
  for (const [i, [x, z]] of sights.entries()) pin(xOf(x), zOf(z), i + 1);
  c.restore();
  for (const [i, [, , name, detail]] of sights.entries()) {
    const y = 287 + i * 93;
    pin(1047, y + 9, i + 1);
    label(1094, y + 3, name, 43, ink, 385);
    label(1094, y + 39, detail, 33, sea, 385);
  }
  rect(17, 836, 1502, 171, ink);
  label(54, 906, 'Follow the brass arrows', 51, gold, 525);
  label(54, 961, LOOP_METRES.toLocaleString('en-CA') + ' m loop from the pier', 38, paper);
  label(695, 906, 'Free ferry from Cedar Pier', 48, mint, 720);
  label(695, 964, 'Pilot Rock   →   Rivet Yard   →   Cedar Pier', 42, paper, 773);

  // A die-cast guide arrow for the path, and the little red locator for the map.
  disc(1664, 128, 123, '#684426');
  disc(1664, 128, 118, gold);
  disc(1664, 128, 106, ink);
  disc(1664, 128, 96, gold);
  disc(1664, 128, 91, '#084a4a');
  shape([[1664, 54], [1730, 165], [1664, 135], [1598, 165]], gold);
  stroke([[1611, 182], [1664, 160], [1717, 182]], 8, gold);
  rect(1540, 260, 248, 63, red);
  label(1555, 305, 'YOU ARE HERE', 42, '#fff', 220);
  shape([[1640, 322], [1688, 322], [1664, 350]], red);
  rect(1542, 366, 112, 104, '#fff');
  return toTexture(sheet, true, false);
}

// Both faces use the same artwork, upright and legible from either side.
function uv(x: number, y: number, w: number, h: number) {
  const l = x / WIDTH, r = (x + w) / WIDTH, t = 1 - y / HEIGHT, b = 1 - (y + h) / HEIGHT;
  return [l, b, r, b, r, t, l, t];
}
const white: RGB = [1, 1, 1];
const brass: RGB = [0.83, 0.49, 0.155], enamel: RGB = [0.021, 0.078, 0.094];
const plain = uv(1564, 380, 54, 54);
const face = uv(3, 3, 1530, 1018);
const locator = uv(1536, 257, 256, 94);
const badge = uv(1537, 1, 254, 254);

export function buildHarbourWalk(view: CountryView): void {
  const g = new GeoBuilder(true, true);
  for (const { x, y, z } of GUIDES) {
    const box = (a: number, b: number, low: number, high: number, depth: number, paint: RGB) =>
      block(g, x - depth, y + low, z + a, x + depth, y + high, z + b, paint, plain);
    box(-1.66, 1.66, 0.39, 2.73, 0.103, enamel);
    box(-1.72, 1.72, 2.7, 2.77, 0.18, brass);
    box(-1.69, 1.69, 2.77, 2.84, 0.15, enamel);
    for (const side of [-1, 1]) {
      const u = side * 1.54;
      box(u - 0.101, u + 0.101, 0, 0.46, 0.134, enamel);
      box(u - 0.137, u + 0.137, 0.01, 0.086, 0.15, brass);
      const point = (a: number, v: number, d: number): V => [x - side * d, y + v, z + side * a];
      g.seed = 0.84;
      g.quad(...point(-1.62, 0.48, 0.11), ...point(1.62, 0.48, 0.11),
        ...point(1.62, 2.64, 0.11), ...point(-1.62, 2.64, 0.11), face, white);
      const u0 = Math.max(-1.334, 3.24 * (xOf(x) / 1536 - 0.5));
      const v0 = 2.64 - zOf(z) * 2.16 / 1024;
      g.quad(...point(u0 - 0.25, v0, 0.117), ...point(u0 + 0.25, v0, 0.117),
        ...point(u0 + 0.25, v0 + 0.185, 0.117), ...point(u0 - 0.25, v0 + 0.185, 0.117), locator, white);
      g.seed = 0;
    }
  }
  g.seed = 0.33;
  for (const path of [PIER_WALK, HARBOUR_WALK]) for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1]!, [ex, ez] = path[i]!;
    const dx = ex - x, dz = ez - z;
    const length = Math.hypot(dx, dz);
    const count = Math.max(1, Math.round(length / 17));
    for (let j = 0; j < count; j++) {
      const a = x + dx * j / count, b = z + dz * j / count;
      const y = view.world.groundHeight(a, b) + 0.016;
      const r = (j ? 0.36 : 0.52) / length;
      const p = (u: number, v: number): V => [a + (dx * v - dz * u) * r, y, b + (dz * v + dx * u) * r];
      g.quad(...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, 1), badge, white);
    }
  }
  const mat = stallMaterial(view, 'harbour-walk', walkSheet());
  view.add(bakeStall(g.build(), []), mat, { name: 'harbour-walk', split: false });
}
