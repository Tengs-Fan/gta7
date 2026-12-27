// The two mountain roads share one sign sheet and one hardware map. One carries the steel, cedar and sign backs.
// The other carries the reflective film, including the amber tabs lit by Reflectors.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { OPAL_LOOKOUT } from '../../world/country/crownRoute';
import { crownRoadside, OPAL_POST, OPAL_RAIL } from '../../world/country/crownSafety';
import { KESTREL_VIEWPOINTS, kestrelRoadside } from '../../world/country/kestrelSafety';
import { RAIL_TOP, SIGN_SIZES, signPosts, type RoadPost, type Roadside, type SignFace } from '../../world/country/mountainSafety';
import { frameAt, IDENTITY } from '../../world/frame';
import { GeoBuilder, type RGB } from '../geo';
import { bakedSheet, canvas, noise } from '../textures/misc';
import type { CountryView } from './index';
import type { FallingPosts, PostRange } from './fallingPosts';
import { face, type V } from './parts';
import type { ReflectorPost } from './reflectors';

type Ink = CanvasRenderingContext2D;
type Tile = readonly [x: number, y: number, width: number, height: number];
const WHITE: RGB = [1, 1, 1];
const ZINC: RGB = [0.38, 0.42, 0.43];
const IRON: RGB = [0.075, 0.094, 0.099];
const CEDAR: RGB = [0.43, 0.23, 0.12];
const SUN = '#ffb421', INK = '#121d20', CREAM = '#fff7df';

// One strip per 3.1 m length of corrugated beam, three cuts of timber and a patch
// of plain paint. The steel's highlights come from its folded cross section.
const STOCK_W = 512, STOCK_H = 256;
const BEAM: Tile = [8, 8, 496, 64];
const stock = (x: number, y: number, w: number, h: number) => uv([x, y, w, h], STOCK_W, STOCK_H);
const PAINT = stock(298, 108, 178, 116);
const GRAIN = [0, 1, 2].map((i) => stock(10 + i * 80, 90, 64, 154));

function uv([x, y, w, h]: Tile, width: number, height: number): number[] {
  const a = x / width, b = (x + w) / width, c = 1 - (y + h) / height, d = 1 - y / height;
  return [a, c, b, c, b, d, a, d];
}

function disc(c: Ink, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

function hardwareMap(): THREE.DataTexture {
  const [sheet, c] = canvas(STOCK_W, STOCK_H);
  const rng = new Rng(0x1ec105);
  c.fillStyle = '#f8f8f8';
  c.fillRect(0, 0, STOCK_W, STOCK_H);
  c.fillStyle = '#b5bcc1';
  c.fillRect(0, 0, STOCK_W, 80);
  for (let i = 0; i < 830; i++) {
    c.fillStyle = rng.chance(0.5) ? '#263f5312' : '#fff9ed28';
    c.fillRect(rng.next() * STOCK_W, rng.next() * 80, rng.range(2, 11), rng.range(1, 6));
  }
  c.fillStyle = '#344451';
  c.fillRect(16, 8, 2, 64);
  c.fillStyle = '#efefef';
  c.fillRect(18, 8, 2, 64);
  for (const x of [26, 39]) for (const y of [22, 40, 58]) {
    disc(c, x, y, 3.5, '#4e5a64');
    disc(c, x, y - 0.7, 2.5, '#e6e8ea');
  }
  const damp = c.createLinearGradient(0, 100, 0, 235);
  damp.addColorStop(0, '#f2eae2'); damp.addColorStop(0.7, '#d5ccb9'); damp.addColorStop(1, '#878373');
  c.fillStyle = damp;
  c.fillRect(0, 80, 252, 176);
  for (let i = 0; i < 320; i++) {
    const x = rng.range(4, 247), y = rng.range(15, 245);
    c.strokeStyle = rng.chance(0.7) ? '#482e182a' : '#fffbe842';
    c.lineWidth = rng.range(0.5, 2);
    c.beginPath(); c.moveTo(x, Math.max(84, y)); c.quadraticCurveTo(x - 2, y + 50, x + 1, y + 100); c.stroke();
  }
  for (const x of [22, 121, 179]) {
    const y = rng.range(146, 190);
    c.beginPath(); c.ellipse(x, y, 4, 8, 0, 0, Math.PI * 2); c.fillStyle = '#63473461'; c.fill();
  }
  noise(c, STOCK_W, STOCK_H, rng, 25);
  return bakedSheet(sheet);
}

// Each sign has a gutter. The two different sides of each chevron share one post.
const SHEET_W = 1024, SHEET_H = 2048;
const wide = (col: number, row: number): Tile => [col * 512 + 8, row * 208 + 8, 496, 192];
const tiles = {
  welcome: wide(0, 0), lodge: wide(1, 0), ravenLeft: wide(0, 1), ravenRight: wide(1, 1),
  uphill: wide(0, 2), downhill: wide(1, 2), bluffLeft: wide(0, 3), bluffRight: wide(1, 3),
  pointLeft: wide(0, 4), pointRight: wide(1, 4), distance: wide(0, 5),
  jumpLeft: [520, 1048, 186, 164], jumpRight: [720, 1048, 186, 164],
  left: [744, 1256, 120, 152], right: [880, 1256, 120, 152],
  turnLeft: [8, 1256, 184, 270], turnRight: [208, 1256, 184, 270], grade: [408, 1256, 184, 270],
  limit: [608, 1256, 120, 160],
  orca: [8, 1544, 496, 112], sunrise: [520, 1544, 496, 112],
  crown: wide(0, 8), opal: [8, 1880, 496, 112],
  opalLeft: [520, 1672, 294, 114], opalRight: [520, 1802, 294, 114], grade13: [830, 1672, 184, 270],
  tab: [924, 1048, 80, 88], end: [920, 1152, 88, 92],
} satisfies Record<SignFace | 'tab' | 'end', Tile>;

function path(c: Ink, fill: string, points: number[]): void {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath(); c.fill();
}

function text(c: Ink, label: string, size: number, x: number, y: number, width: number, color = CREAM): void {
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold ' + size + 'px "Trebuchet MS", Arial, sans-serif';
  c.fillStyle = color; c.fillText(label, x, y, width);
}

function arrow(c: Ink, x: number, y: number, scale: number, direction: -1 | 0 | 1): void {
  c.save();
  c.translate(x, y); c.scale(scale, scale); c.rotate(direction * Math.PI / 2);
  path(c, CREAM, [0, -42, 36, -6, 24, 6, 10, -9, 10, 38, -10, 38, -10, -9, -24, 6, -36, -6]);
  c.restore();
}

// An evening sun over the coastal range, cut out by the fork of a diving kestrel.
function crest(c: Ink, x: number, y: number, scale: number, orca = false): void {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  disc(c, 0, 0, 61, CREAM);
  disc(c, 0, 0, 55, '#177677');
  disc(c, 0, -10, 38, SUN);
  if (orca) {
    path(c, INK, [-49, 15, -12, 0, -19, -36, -7, -27, 7, -2, 31, 0, 44, 6, 50, 17, 20, 23, -21, 27]);
    path(c, CREAM, [19, 9, 33, 6, 27, 12, 17, 13]);
    path(c, CREAM, [-56, 22, -20, 17, 5, 23, 52, 17, 35, 25, 3, 31, -23, 25, -41, 29]);
    path(c, CREAM, [-33, 37, 8, 34, 30, 38, 12, 40]);
  } else {
    path(c, CREAM, [-53, 16, -19, -16, -5, -4, 14, -22, 52, 15, 38, 31, 8, 37, -24, 31, -46, 25]);
    path(c, '#185256', [-50, 21, -23, 0, -15, 7, -11, 2, -3, 7, 11, 0, 12, -8, 24, 6, 27, 1, 49, 23, 33, 39, 0, 49, -26, 42]);
    path(c, INK, [-39, -43, -18, -38, -9, -30, -3, -34, 2, -32, 17, -42, 39, -43, 17, -35, 2, -24, 4, -17, -5, -19, -8, -25, -20, -33]);
  }
  c.restore();
}

function guide(c: Ink, sign: SignFace): void {
  const bluff = sign.startsWith('bluff'), point = sign.startsWith('point');
  const welcome = sign === 'welcome' || sign === 'crown';
  const opal = sign.startsWith('opal');
  c.fillStyle = bluff || point || opal ? '#704125' : welcome ? '#113d39' : '#006454';
  c.fillRect(0, 0, 496, 192);
  c.strokeStyle = welcome ? '#efb85d' : CREAM; c.lineWidth = 5; c.lineJoin = 'round';
  c.strokeRect(9, 9, 478, 174);
  if (welcome) {
    crest(c, 97, 96, 1.13);
    text(c, sign === 'crown' ? 'Crown Range' : 'Mount Kestrel', 55, 321, 75, 298);
    text(c, sign === 'crown' ? 'PACIFIC WAY' : 'SWITCHBACK ROAD', 28, 322, 136, 276, '#ffc469');
  } else if (opal) {
    const left = sign.endsWith('Left');
    const x = left ? 406 : 90;
    c.fillStyle = CREAM;
    c.fillRect(x - 47, 70, 94, 67);
    path(c, CREAM, [x - 30, 76, x - 21, 56, x + 17, 56, x + 25, 76]);
    disc(c, x, 103, 28, '#704125');
    disc(c, x, 103, 21, CREAM);
    disc(c, x, 103, 15, '#704125');
    arrow(c, left ? 59 : 437, 96, 0.89, left ? -1 : 1);
    text(c, OPAL_LOOKOUT.name, 48, left ? 219 : 277, 72, 246);
    text(c, '100 m', 34, left ? 219 : 277, 132, 216, '#ffca74');
  } else if (bluff || point || sign.startsWith('raven')) {
    const left = sign.endsWith('Left');
    const lookout = bluff || point;
    const label = bluff ? KESTREL_VIEWPOINTS[0].name : point ? KESTREL_VIEWPOINTS[1].name : 'Mount Kestrel';
    crest(c, left ? 408 : 88, 96, 0.98, bluff);
    arrow(c, left ? 59 : 437, 96, 0.89, left ? -1 : 1);
    text(c, label, 50, left ? 219 : 277, 72, 246);
    text(c, lookout ? 'VIEWPOINT   60 m' : 'LODGE  •  SKY TRAM', 28, left ? 219 : 277, 132, 238);
  } else if (sign === 'distance') {
    crest(c, 86, 96, 0.9);
    text(c, 'Kestrel Lodge', 48, 269, 71, 238);
    text(c, '500 m', 43, 269, 136, 192);
    arrow(c, 434, 96, 0.94, 0);
  } else {
    c.fillStyle = CREAM; c.fillRect(11, 94, 474, 4);
    text(c, sign === 'downhill' ? 'Raven Head' : 'Kestrel Lodge', 54, 205, 56, 340);
    arrow(c, 435, 54, 0.75, 0);
    text(c, 'Sky Tram', 51, 230, 144, 252);
    arrow(c, 435, 142, 0.75, sign === 'uphill' ? 1 : sign === 'downhill' ? -1 : 0);
    // Cable, hanger, gondola and glazing.
    path(c, CREAM, [30, 124, 98, 106, 98, 112, 69, 120, 69, 129, 62, 129, 62, 121, 30, 130]);
    path(c, CREAM, [46, 127, 85, 127, 92, 143, 84, 165, 46, 165, 39, 143]);
    c.fillStyle = '#006454';
    for (const x of [48, 68]) c.fillRect(x, 133, 15, 13);
  }
}

function warning(c: Ink, sign: SignFace): void {
  c.fillStyle = SUN; c.fillRect(0, 0, 184, 270);
  c.strokeStyle = INK; c.lineWidth = 5; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(7, 92); c.lineTo(92, 7); c.lineTo(177, 92); c.lineTo(92, 177); c.closePath(); c.stroke();
  c.strokeRect(5, 205, 174, 60);
  if (sign.startsWith('grade')) {
    text(c, sign === 'grade13' ? '13%' : '10%', 30, 92, 54, 66, INK);
    path(c, INK, [42, 97, 125, 133, 60, 118]);
    c.translate(92, 95); c.rotate(0.41);
    c.fillStyle = INK; c.fillRect(-43, -13, 50, 24);
    path(c, INK, [10, -8, 24, -8, 38, 6, 38, 13, 10, 13]);
    for (const x of [-31, -3, 27]) disc(c, x, 16, 6, INK);
    c.rotate(-0.41); c.translate(-92, -95);
    text(c, 'LOW GEAR', 32, 92, 238, 154, INK);
  } else {
    text(c, '30', 61, 68, 239, 82, INK);
    text(c, 'km/h', 25, 135, 240, 56, INK);
    if (sign === 'turnLeft') { c.translate(184, 0); c.scale(-1, 1); }
    c.lineWidth = 15;
    c.beginPath(); c.moveTo(68, 130); c.lineTo(68, 83); c.arc(92, 83, 24, Math.PI, 2 * Math.PI); c.lineTo(116, 100); c.stroke();
    path(c, INK, [96, 96, 136, 96, 116, 122]);
  }
}

function marker(c: Ink, sign: keyof typeof tiles, w: number, h: number): void {
  c.fillStyle = sign === 'limit' ? '#fcf9ef' : sign.startsWith('jump') ? '#ff872b' : SUN;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = INK; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10);
  if (sign === 'tab') {
    for (let y = 12; y < h; y += 12) for (let x = 12; x < w; x += 12) disc(c, x, y, 4, '#ffef9c');
  } else if (sign === 'end') {
    c.lineWidth = 21;
    for (let x = -62; x <= w; x += 50) {
      c.beginPath(); c.moveTo(x, h); c.lineTo(x + 64, 0); c.stroke();
    }
  } else if (sign === 'limit') {
    text(c, 'MAXIMUM', 21, 60, 29, 96, INK);
    text(c, '50', 83, 60, 88, 97, INK);
    text(c, 'km/h', 22, 60, 135, 72, INK);
  } else if (sign === 'left' || sign === 'right') {
    if (sign === 'left') { c.translate(w, 0); c.scale(-1, 1); }
    path(c, INK, [15, 13, 64, 13, 107, 76, 64, 139, 15, 139, 59, 76]);
  } else {
    text(c, 'JUMP', 42, 64, 132, 95, INK);
    text(c, '15 m', 25, 144, 134, 57, INK);
    if (sign === 'jumpLeft') { c.translate(w, 0); c.scale(-1, 1); }
    path(c, INK, [16, 97, 100, 70, 100, 98]);
    path(c, INK, [103, 42, 140, 29, 134, 14, 172, 30, 149, 63, 144, 47, 108, 59]);
    c.translate(59, 54); c.rotate(-0.32);
    path(c, INK, [-39, 8, -38, -9, -27, -10, -15, -22, 8, -22, 22, -10, 39, -6, 40, 8]);
    for (const x of [-23, 23]) disc(c, x, 8, 8, INK);
  }
}

// The guide faces inland. Looking over it, west is the open water below Orca
// Bluff and east is the harbour skyline beyond Sunrise Point.
function panorama(c: Ink, west: boolean): void {
  const bay = KESTREL_VIEWPOINTS[west ? 0 : 1];
  c.fillStyle = west ? '#123c49' : '#703429'; c.fillRect(0, 0, 496, 112);
  crest(c, 58, 56, 0.71, west);
  text(c, bay.name, 39, 207, 39, 185);
  text(c, (west ? 'WEST' : 'EAST') + '   •   ELEV. ' + Math.round(bay.y) + ' m', 19, 207, 80, 183, '#ffcb72');
  const sky = c.createLinearGradient(0, 11, 0, 77);
  sky.addColorStop(0, west ? '#318691' : '#f18043'); sky.addColorStop(1, '#ffda81');
  c.fillStyle = sky; c.fillRect(316, 12, 167, 67);
  disc(c, west ? 380 : 429, 56, 17, '#fff6cf');
  if (west) {
    path(c, '#4a797e', [316, 28, 349, 51, 359, 46, 387, 63, 427, 50, 446, 32, 456, 37, 483, 26, 483, 78, 316, 78]);
    path(c, '#225764', [316, 48, 347, 64, 390, 72, 411, 62, 439, 66, 483, 54, 483, 79, 316, 79]);
  } else {
    c.fillStyle = '#69424a'; c.fillRect(316, 64, 167, 15);
    for (const [i, h] of [12, 5, 9, 17, 23, 17, 32, 16, 25, 35, 22, 9, 18, 22, 12, 15, 8, 13].entries()) {
      c.fillRect(317 + i * 9, 65 - h, 8, h);
    }
  }
  // Degree ticks and the bearing of the horizon directly ahead.
  c.fillStyle = CREAM;
  for (let i = 0; i < 13; i++) c.fillRect(321 + i * 13, 74, 2, i % 3 === 0 ? 9 : 5);
  text(c, west ? '250°     270° W     290°' : '070°     090° E     110°', 14, 399, 96, 166);
}

function opalGuide(c: Ink): void {
  c.fillStyle = '#102f32'; c.fillRect(0, 0, 496, 112);
  c.strokeStyle = '#d4b57d'; c.lineWidth = 3; c.strokeRect(3, 3, 490, 106);
  text(c, 'OPAL LAKE', 30, 110, 33, 186);
  text(c, 'Fine rock dust carried by ice', 13, 110, 66, 196, '#b1e8dc');
  text(c, 'turns the water blue-green.', 13, 110, 84, 196, '#b1e8dc');
  c.translate(218, 10);
  path(c, '#75968d', [0,50, 42,21, 56,31, 99,9, 125,28, 157,24, 190,36, 243,15, 264,41, 264,63, 0,63]);
  path(c, '#315959', [0,36, 82,58, 152,57, 264,27, 264,80, 0,80]);
  path(c, '#62b8b7', [3,60, 171,57, 211,64, 188,70, 264,80, 0,80, 69,70]);
  text(c, 'E', 17, 142, 34, 20);
  text(c, 'N', 15, 14, 12, 20); text(c, 'S', 15, 251, 12, 20);
}

function signMap(): THREE.DataTexture {
  const [sheet, c] = canvas(SHEET_W, SHEET_H);
  c.fillStyle = '#425045'; c.fillRect(0, 0, SHEET_W, SHEET_H);
  for (const sign of Object.keys(tiles) as (keyof typeof tiles)[]) {
    const [x, y, w, h] = tiles[sign];
    c.save(); c.translate(x, y);
    c.beginPath(); c.rect(0, 0, w, h); c.clip();
    if (sign === 'end' || sign === 'tab') marker(c, sign, w, h);
    else if (sign === 'orca' || sign === 'sunrise') panorama(c, sign === 'orca');
    else if (sign === 'opal') opalGuide(c);
    else if (SIGN_SIZES[sign].width > 2) {
      c.scale(w / 496, h / 192);
      guide(c, sign);
    }
    else if (sign.startsWith('grade') || sign.startsWith('turn')) warning(c, sign);
    else marker(c, sign, w, h);
    c.restore();
  }
  return bakedSheet(sheet);
}

// All hardware uses a swatch on the same sheet. The four vertical faces on a post
// run with its grain. Flush support feet have no underside.
function solid(g: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
  color: RGB, tile = PAINT, bottom = true): void {
  g.quad(x0,y0,z1, x1,y0,z1, x1,y1,z1, x0,y1,z1, tile, color);
  g.quad(x1,y0,z1, x1,y0,z0, x1,y1,z0, x1,y1,z1, tile, color);
  g.quad(x1,y0,z0, x0,y0,z0, x0,y1,z0, x1,y1,z0, tile, color);
  g.quad(x0,y0,z0, x0,y0,z1, x0,y1,z1, x0,y1,z0, tile, color);
  g.quad(x0,y1,z1, x1,y1,z1, x1,y1,z0, x0,y1,z0, tile, color);
  if (bottom) g.quad(x0,y0,z0, x1,y0,z0, x1,y0,z1, x0,y0,z1, tile, color);
}

function panel(g: GeoBuilder, tile: Tile, half: number, base: number, top: number, z: number, dir = 1): void {
  const x = half * dir;
  g.quad(-x,base,z, x,base,z, x,top,z, -x,top,z, uv(tile, SHEET_W, SHEET_H));
}

function tab(g: GeoBuilder, film: GeoBuilder, y: number, onRail: boolean): void {
  if (onRail) {
    solid(g, -0.069, y + 0.71, -0.039, 0.069, y + 0.967, 0.039, IRON);
  } else {
    solid(g, -0.058, y - 0.07, -0.039, 0.058, y + 1.05, 0.039, WHITE);
    solid(g, -0.06, y + 0.66, -0.041, 0.06, y + 0.76, 0.041, IRON);
  }
  for (const dir of [-1, 1]) panel(film, tiles.tab, 0.05, y + 0.82, y + 0.94, dir * 0.042, dir);
}

function hasTab(i: number, count: number): boolean {
  return i === count - 1 || (i % 4 === 0 && i + 2 < count);
}

export function roadsideReflectors(road: Roadside): ReflectorPost[] {
  const markers = road.delineators.slice();
  for (const { posts } of road.rails) posts.forEach((p, i) => {
    if (hasTab(i, posts.length)) markers.push(p);
  });
  return markers.map(({ x, y, z, heading, prop }) => ({ x, y, z, dx: Math.sin(heading), dz: Math.cos(heading), prop }));
}

// Folded W beam from the lower return to the top lip. Each pair is height above
// the post's foot and distance towards traffic. Share the exact same section
// at the end of one span and the start of the next, even in the tightest hairpin.
const SECTION = [
  [0.42, 0.008], [0.447, 0.083], [0.512, 0.163], [0.563, 0.163],
  [0.622, 0.064], [0.679, 0.163], [0.733, 0.163], [0.799, 0.084], [RAIL_TOP, 0.008],
] as const;

type Ranges = { hardware: PostRange[]; film: PostRange[] };

function rails(g: GeoBuilder, film: GeoBuilder, road: Roadside, parts: Ranges): void {
  for (const { side, posts } of road.rails) {
    const section = (p: RoadPost) => SECTION.map(([height, offset]): V => [
      p.x + side * Math.cos(p.heading) * offset, p.y + height, p.z - side * Math.sin(p.heading) * offset,
    ]);
    let old = section(posts[0]!);
    posts.forEach((p, i) => {
      const f = frameAt(0, 0, p.x, p.z, p.heading);
      const { y } = p;
      if (i > 0) {
        const next = section(p);
        const inside: V = [side * f.cos, 0, -side * f.sin];
        for (let j = 1; j < next.length; j++) {
          const h0 = SECTION[j - 1]![0], h1 = SECTION[j]![0];
          const strip = stock(BEAM[0], BEAM[1] + (RAIL_TOP - h1) * 160, BEAM[2], (h1 - h0) * 160);
          face(g, old[j - 1]!, next[j - 1]!, next[j]!, old[j]!, inside, WHITE, strip);
        }
        face(g, old[0]!, next[0]!, next.at(-1)!, old.at(-1)!, [-inside[0], 0, -inside[2]], ZINC, PAINT);
        old = next;
        g.stand(IDENTITY);
      }
      const x = -side * 0.076;
      solid(g, x - 0.081, y - 0.09, -0.087, x + 0.081, y + 0.771, 0.087, CEDAR, GRAIN[i % 3], false);
      if (hasTab(i, posts.length)) tab(g, film, y, true);
      if (i === 0 || i === posts.length - 1) {
        const dir = i === 0 ? -1 : 1;
        solid(g, -0.177, y + 0.315, -0.098, 0.177, y + 0.822, 0.098, IRON);
        panel(film, tiles.end, 0.164, y + 0.33, y + 0.807, dir * 0.102, dir);
      }
      g.stand(f); film.stand(f);
    });
  }
  for (const { x, y, z, heading, prop } of road.delineators) {
    const first = g.vertexCount, label = film.vertexCount;
    const f = frameAt(0, 0, x, z, heading);
    tab(g, film, y, false);
    g.stand(f); film.stand(f);
    if (prop !== undefined) {
      parts.hardware.push([prop, first, g.vertexCount]);
      parts.film.push([prop, label, film.vertexCount]);
    }
  }
}

function signs(g: GeoBuilder, film: GeoBuilder, road: Roadside, parts: Ranges): void {
  for (const { face: sign, back, frame, y, prop } of road.signs) {
    const first = g.vertexCount, label = film.vertexCount;
    const { width, height, bottom } = SIGN_SIZES[sign];
    const r = width / 2, base = y + bottom, top = base + height;
    const wood = width > 2;
    const leg = wood ? 0.081 : 0.04;
    for (const x of signPosts(sign)) {
      solid(g, x - leg, y - 0.2, -leg, x + leg, top - 0.11, leg, wood ? CEDAR : ZINC, wood ? GRAIN[1] : PAINT, !wood);
    }
    if (wood) {
      for (const v of [base + 0.17, top - 0.17]) solid(g, -r + 0.08, v, -0.034, r - 0.08, v + 0.072, 0.083, IRON);
    }
    if (sign === 'welcome' || sign === 'crown') {
      for (const v of [base - 0.115, top]) solid(g, -r - 0.09, v, -0.087, r + 0.09, v + 0.115, 0.143, CEDAR, GRAIN[0]);
      for (const x of [-r, r]) solid(g, x - 0.035, base, -0.082, x + 0.035, top, 0.134, CEDAR, GRAIN[2]);
    }
    if (sign.startsWith('grade') || sign.startsWith('turn')) {
      // A cut diamond with a separate advisory plaque underneath.
      const [x, v, w] = tiles[sign], mid = top - r;
      const l = x / SHEET_W, m = (x + w / 2) / SHEET_W, h = (x + w) / SHEET_W;
      const s = 1 - v / SHEET_H, t = 1 - (v + w / 2) / SHEET_H, b = 1 - (v + w) / SHEET_H;
      film.quad(0,mid-r,0.115, r,mid,0.115, 0,top,0.115, -r,mid,0.115, [m,b, h,t, m,s, l,t]);
      g.quad(0,mid-r,0.11, -r,mid,0.11, 0,top,0.11, r,mid,0.11, PAINT, ZINC);
      solid(g, -0.051, mid - 0.29, 0.038, 0.051, mid + 0.29, 0.11, ZINC);
      solid(g, -r, base, 0.038, r, base + 0.48, 0.11, ZINC);
      panel(film, [x, v + 200, w, 70], r, base, base + 0.48, 0.115);
    } else {
      solid(g, -r, base, back ? -0.11 : leg - 0.004, r, top, 0.11, ZINC);
      panel(film, tiles[sign], r, base, top, 0.115);
      if (back) panel(film, tiles[back], r, base, top, -0.115, -1);
    }
    g.stand(frame); film.stand(frame);
    if (prop !== undefined) {
      parts.hardware.push([prop, first, g.vertexCount]);
      parts.film.push([prop, label, film.vertexCount]);
    }
  }
}

function benches(g: GeoBuilder, film: GeoBuilder, road: Roadside): void {
  for (const { frame, y } of road.bumpers) {
    solid(g, -1.12, y+0.07, -0.13, 1.12, y+0.34, 0.13, CEDAR, GRAIN[1]);
    for (const x of [-0.82, 0.82]) {
      solid(g, x-0.062, y-0.05, -0.138, x+0.062, y+0.35, 0.138, IRON, PAINT, false);
      film.quad(x+0.05,y+0.17,-0.141, x-0.05,y+0.17,-0.141, x-0.05,y+0.28,-0.141, x+0.05,y+0.28,-0.141,
        uv(tiles.tab, SHEET_W, SHEET_H));
    }
    g.stand(frame); film.stand(frame);
  }
  for (const { frame, y } of road.benches) {
    for (const x of [-0.83, 0.83]) {
      solid(g, x-0.055, y-0.12, -0.052, x+0.055, y+0.388, 0.052, IRON, PAINT, false);
      solid(g, x-0.049, y+0.31, -0.31, x+0.049, y+0.389, 0.29, IRON);
      solid(g, x-0.038, y+0.31, -0.321, x+0.038, y+0.886, -0.251, IRON);
    }
    for (let i = 0; i < 4; i++) {
      const z = -0.201 + 0.141 * i;
      solid(g, -1.18, y+0.386, z, 1.18, y+0.446, z+0.12, CEDAR, GRAIN[i % 3]);
    }
    for (const y0 of [y + 0.566, y + 0.759]) solid(g, -1.18, y0, -0.256, 1.18, y0+0.156, -0.193, CEDAR, GRAIN[0]);
    g.stand(frame);
  }
}

function lookout(g: GeoBuilder): void {
  const { frame, rect: { minX, minZ, maxX, maxZ }, y } = OPAL_LOOKOUT;
  // Cribbing below the overhang. The back edge meets the gravel flush.
  const stain: RGB = [0.206, 0.109, 0.055];
  for (let j = 0; j < 26; j++) {
    const top = y - 0.128 - 0.272 * j;
    const off = j % 2 ? 0.15 : 0.04;
    solid(g, minX + off, top - 0.276, minZ + 0.18, maxX - off, top, maxZ - 0.53 + off, stain, GRAIN[j % 3]);
  }
  // Four braced bays face the lake. Recess the timbers behind the pairs
  // of iron straps, keeping the outermost bolt within the deck footprint.
  solid(g, minX, y - 0.57, maxZ - 0.62, maxX, y - 0.14, maxZ, CEDAR, GRAIN[0]);
  const pitch = (maxX - minX - 0.6) / 4;
  for (let i = 0; i <= 4; i++) {
    const x = minX + 0.3 + i * pitch;
    solid(g, x-0.22, y-7.2, maxZ-0.55, x+0.22, y-0.55, maxZ-0.085, CEDAR, GRAIN[i % 3], false);
    for (const h of [y-0.86, y-4.47, y-4.93]) {
      solid(g, x-0.245, h-0.128, maxZ-0.49, x+0.245, h+0.128, maxZ-0.04, IRON);
      for (const dx of [-0.116, 0.116]) solid(g, x+dx-0.044, h-0.044, maxZ-0.05, x+dx+0.044, h+0.044, maxZ, ZINC);
    }
    if (i === 4) continue;
    const a = x + 0.18, b = x + pitch - 0.18;
    const u = y - (i % 2 ? 0.89 : 4.47), v = y - (i % 2 ? 4.47 : 0.89);
    const out = maxZ - 0.19, back = maxZ - 0.54;
    g.quad(a,u-0.25,out, b,v-0.25,out, b,v+0.25,out, a,u+0.25,out, GRAIN[1], CEDAR);
    g.quad(a,u+0.25,out, b,v+0.25,out, b,v+0.25,back, a,u+0.25,back, GRAIN[2], CEDAR);
    g.quad(a,u-0.25,back, b,v-0.25,back, b,v-0.25,out, a,u-0.25,out, GRAIN[0], stain);
  }
  for (let i = 0; i < 42; i++) {
    const z = minZ + i * 0.2;
    solid(g, minX, y - 0.14, z, maxX, y, z + 0.194, CEDAR, GRAIN[i % 3]);
  }
  // Brushed metal cables below the timber handrail keep the view open.
  const r = OPAL_POST / 2;
  const post = (x: number, z: number) => {
    solid(g, x-r, y-0.18, z-r, x+r, y+OPAL_RAIL-0.05, z+r, CEDAR, GRAIN[2], false);
    solid(g, x-r-0.01, y, z-r-0.01, x+r+0.01, y+0.18, z+r+0.01, IRON);
  };
  for (let i = 0; i <= 6; i++) post(minX+r+i*(maxX-minX-2*r)/6, maxZ-r);
  for (const x of [minX+r, maxX-r]) for (let i = 0; i < 5; i++) post(x, minZ+r+i*(maxZ-minZ-2*r)/5);
  for (const h of [0.22, 0.45, 0.68, 0.89, OPAL_RAIL]) {
    const top = h === OPAL_RAIL;
    const w = top ? 0.096 : 0.014, a = y+h-(top ? 0.08 : 0.022);
    const col = top ? CEDAR : ZINC, uv = top ? GRAIN[1] : PAINT;
    solid(g, minX, a, maxZ-r-w, maxX, y+h, maxZ-r+w, col, uv);
    for (const x of [minX+r, maxX-r]) solid(g, x-w, a, minZ, x+w, y+h, maxZ-r-w, col, uv);
  }
  g.stand(frame);
}

export function roadsideGeometry(road: Roadside, opal = false, moving?: FallingPosts): { hardware: THREE.BufferGeometry; film: THREE.BufferGeometry } {
  const hardware = new GeoBuilder(true);
  const film = new GeoBuilder();
  const parts: Ranges = { hardware: [], film: [] };
  rails(hardware, film, road, parts);
  signs(hardware, film, road, parts);
  benches(hardware, film, road);
  if (opal) lookout(hardware);
  const meshes = { hardware: hardware.build(), film: film.build() };
  moving?.bind(meshes.hardware, parts.hardware, 4.5);
  moving?.bind(meshes.film, parts.film, 4.5);
  return meshes;
}

export function buildMountainSafety(view: CountryView): (night: number) => void {
  const stock = hardwareMap(), map = signMap();
  view.city.kitTextures.push(stock, map);
  const base = new THREE.MeshStandardMaterial({ map: stock, vertexColors: true, roughness: 0.64, metalness: 0.14 });
  const ink = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.71 });
  const wet = view.city.wet.patch(base);
  const posts = view.world.roadPosts;
  for (const [name, road] of [['kestrel', posts?.kestrel ?? kestrelRoadside()], ['crown', posts?.crown ?? crownRoadside()]] as const) {
    const { hardware, film } = roadsideGeometry(road, name === 'crown', view.roadside);
    view.add(hardware, wet, { name: name + '-roadside', split: false, shadow: true });
    view.add(film, ink, { name: name + '-signs', split: false });
  }
  return (night) => { ink.emissiveIntensity = 0.07 + 0.41 * night; };
}
