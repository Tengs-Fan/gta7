// Mount Kestrel's red trail and the public instruments at the summit and Opal.
// Both heads turn independently around the same pivots used by the cameras.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { kestrelGround } from '../../world/country/kestrel';
import { KESTREL_TRAIL, SUMMIT } from '../../world/country/kestrelRoute';
import {
  KESTREL_BENCH, KESTREL_CAIRN, KESTREL_SCOPE, KESTREL_TABLE, TRAIL_BOARDS, TRAIL_METRES, kestrelTrailPosts,
} from '../../world/country/kestrelTrail';
import { OPAL_SCOPE } from '../../world/country/opalScope';
import { IDENTITY } from '../../world/frame';
import { pointsOn } from '../../world/outline';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { bakedSheet, canvas, noise, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const CEDAR: RGB = [0.39, 0.18, 0.074];
const BARK: RGB = [0.145, 0.071, 0.039];
const VERMILION: RGB = [0.81, 0.044, 0.014];
const SNOW: RGB = [0.89, 0.93, 0.99];
const SLATE: RGB = [0.19, 0.21, 0.235];
const ZINC: RGB = [0.35, 0.38, 0.4];
const GLASS: RGB = [0.086, 0.173, 0.237];
const IRON: RGB = [0.049, 0.064, 0.077];
const BRONZE: RGB = [0.42, 0.185, 0.066];
const OXIDE: RGB = [0.076, 0.244, 0.226];
const BRASS: RGB = [0.86, 0.52, 0.155];
const TEAL: RGB = [0.023, 0.157, 0.174];
const AMBER: RGB = [0.97, 0.29, 0.032];
const ENAMEL: RGB = [0.914, 0.823, 0.62];
const OPAL: RGB = [0.049, 0.45, 0.474];
const TURN = Math.PI * 2;
const Y = SUMMIT.y;

type Ink = CanvasRenderingContext2D;
type Patch = readonly [x: number, y: number, width: number, height: number];
const W = 1024, H = 1152;
const chart: Patch = [8, 8, 1008, 268];
const compass: Patch = [8, 292, 496, 496];
const map: Patch = [520, 292, 496, 284];
const plaque: Patch = [520, 592, 496, 196];
const finger: Patch = [8, 804, 496, 152];
const lodge: Patch = [520, 804, 496, 152];
const blaze: Patch = [899, 972, 115, 166];
const milestone = (i: number): Patch => [8 + i * 148, 972, 134, 84];

function label(c: Ink, name: string, x: number, y: number, size: number, width: number, color = '#fff1cf'): void {
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px "Trebuchet MS", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(name, x, y, width);
}

function circle(c: Ink, x: number, y: number, r: number, color: string): void {
  c.beginPath(); c.arc(x, y, r, 0, TURN); c.fillStyle = color; c.fill();
}

function fill(c: Ink, color: string, ...points: number[]): void {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath(); c.fill();
}

/** The view from the low table. Read left to right from the tram landing to the city behind the bridge. */
function paintChart(c: Ink): void {
  const cream = '#fff1cf', green = '#103940', gold = '#ffbf5e';
  c.fillStyle = green; c.fillRect(0, 0, 1008, 268);
  c.fillStyle = gold; c.fillRect(15, 15, 10, 36);
  label(c, 'THE SOUTH FACE', 174, 34, 33, 272);
  label(c, 'MOUNT KESTREL     /     168 m', 816, 35, 25, 346, gold);
  const sky = c.createLinearGradient(0, 60, 0, 187);
  sky.addColorStop(0, '#31899b'); sky.addColorStop(1, '#ffdf88');
  c.fillStyle = sky; c.fillRect(15, 62, 978, 127);
  circle(c, 662, 110, 28, '#ffdfa1');
  fill(c, '#47848c', 15,90, 68,72, 140,137, 198,84, 234,110, 273,99, 328,150, 405,130, 441,139, 495,116,
    526,123, 558,109, 595,133, 650,121, 749,152, 792,147, 863,117, 935,146, 993,124, 993,189, 15,189);
  fill(c, '#255665', 15,121, 104,137, 148,124, 220,147, 307,134, 394,187, 425,150, 495,137, 549,163, 648,162, 735,186, 15,189);
  c.fillStyle = '#2e94a4'; c.fillRect(408, 164, 585, 25);
  // Timber lodge and its cable, with a car suspended above the valley.
  c.fillStyle = '#582d1e'; c.fillRect(88, 113, 90, 26); c.fillRect(204, 111, 43, 35);
  fill(c, '#e9f1e1', 71,115, 87,96, 119,96, 133,85, 146,96, 174,96, 191,115);
  fill(c, '#943f2d', 196,111, 209,99, 245,99, 256,111);
  for (let i = 0; i < 6; i++) { c.fillStyle = gold; c.fillRect(94 + 14 * i, 119, 8, 12); }
  c.strokeStyle = '#172f38'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(229, 109); c.quadraticCurveTo(335, 52, 475, 163); c.stroke();
  c.fillStyle = '#25383b'; c.fillRect(354, 103, 4, 21);
  c.fillStyle = '#ff7729'; c.fillRect(335, 120, 39, 26);
  c.fillStyle = green; c.fillRect(340, 123, 29, 12);
  // Harbour piers and the orange arch.
  c.fillStyle = '#153f4d';
  for (const [i, h] of [16, 34, 40, 19, 24, 67, 22, 57, 38, 22, 45, 20, 11].entries()) {
    c.fillRect(806 + i * 14, 164 - h, 12, h);
  }
  c.strokeStyle = '#ff7729'; c.lineWidth = 7;
  c.beginPath(); c.moveTo(555, 173); c.quadraticCurveTo(642, 78, 729, 173); c.stroke();
  c.fillStyle = '#c2532c'; c.fillRect(538, 171, 210, 7);
  for (let i = -3; i <= 3; i++) c.fillRect(640 + 20 * i, 127 + 2.4 * i * i, 4, 45 - 2.4 * i * i);
  for (const [x, name, detail] of [
    [133, 'Kestrel Lodge', '119°   /   140 m'], [356, 'Sky Tram', 'UPPER LINE'],
    [642, 'Kestrel Bridge', '171°   /   450 m'], [889, 'Cedar Harbour', '177°   /   1 km'],
  ] as const) {
    circle(c, x, 188, 6, gold);
    label(c, name, x, 214, 27, 242, cream);
    label(c, detail, x, 245, 21, 202, gold);
  }
}

function paintCompass(c: Ink): void {
  c.translate(248, 248);
  const gold = '#dfa653', pale = '#fce4a6', dark = '#16383c';
  for (const [r, color] of [[248, dark], [237, gold], [231, dark], [194, gold], [191, dark]] as const) circle(c, 0, 0, r, color);
  for (let i = 0; i < 72; i++) {
    c.fillStyle = i % 3 === 0 ? pale : gold;
    c.fillRect(-1.5, -226, 3, i % 3 === 0 ? 23 : 11);
    c.rotate(TURN / 72);
  }
  for (let i = 0; i < 8; i++) {
    const len = i % 2 === 0 ? 133 : 98;
    fill(c, i === 0 ? '#eb5a2e' : pale, -23, -29, 0, -len, 0, -14);
    fill(c, i === 0 ? '#ae281d' : gold, 23, -29, 0, -len, 0, -14);
    c.rotate(TURN / 8);
  }
  for (const [name, x, y] of [['N', 0, -159], ['E', 157, 0], ['S', 0, 164], ['W', -157, 0]] as const) {
    label(c, name, x, y, 44, 55, pale);
  }
  circle(c, 0, 0, 37, gold); circle(c, 0, 0, 31, dark);
  label(c, '168', 0, -3, 24, 47, pale);
  label(c, 'm', 0, 15, 14, 22, gold);
}

function paintMap(c: Ink): void {
  c.fillStyle = '#163b3b'; c.fillRect(0, 0, 496, 284);
  label(c, 'SUMMIT TRAIL', 248, 36, 47, 414);
  label(c, 'FOLLOW THE RED POSTS', 248, 81, 24, 404, '#ffc073');
  c.fillStyle = '#e8dabc'; c.fillRect(12, 103, 472, 126);
  c.strokeStyle = '#bdbda2'; c.lineWidth = 2;
  for (let x = -22; x < 458; x += 27) {
    c.beginPath(); c.moveTo(x + 65, 106); c.bezierCurveTo(x - 36, 164, x + 123, 183, x + 45, 226); c.stroke();
  }
  // Actual plan of the switchbacks. South is at the bottom, across the road.
  const px = (x: number) => 70 + (x - SUMMIT.x) * 3.58;
  const pz = (z: number) => 123 + (z + 958) * 1.25;
  c.beginPath();
  for (let i = 0; i < KESTREL_TRAIL.length; i += 2) c.lineTo(px(KESTREL_TRAIL[i]!), pz(KESTREL_TRAIL[i + 1]!));
  c.strokeStyle = '#ac3c27'; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  circle(c, px(SUMMIT.x), pz(SUMMIT.z), 8, '#ac3c27');
  circle(c, 415, 182, 10, '#163b3b'); circle(c, 415, 182, 5, '#f8d06c');
  label(c, '168 m', 65, 167, 23, 78, '#163b3b');
  label(c, 'Lodge', 412, 216, 20, 101, '#163b3b');
  label(c, '0.19 km     •     36 m climb', 248, 258, 32, 420);
}

function trailSheet(): THREE.DataTexture {
  const [sheet, c] = canvas(W, H);
  c.fillStyle = '#41281f'; c.fillRect(0, 0, W, H);
  function paint([x, y, w, h]: Patch, draw: (c: Ink) => void): void {
    c.save(); c.translate(x, y);
    c.beginPath(); c.rect(0, 0, w, h); c.clip();
    draw(c); c.restore();
  }
  paint(chart, paintChart);
  paint(compass, paintCompass);
  paint(map, paintMap);
  paint(plaque, (c) => {
    c.fillStyle = '#1b4546'; c.fillRect(0, 0, 496, 196);
    c.strokeStyle = '#eab667'; c.lineWidth = 4; c.strokeRect(9, 9, 478, 178);
    label(c, 'MOUNT KESTREL', 248, 65, 59, 416, '#ffdf98');
    label(c, 'SUMMIT     /     168 m', 248, 139, 40, 381, '#efb758');
    for (const x of [26, 470]) for (const y of [26, 170]) circle(c, x, y, 5, '#e6b467');
  });
  for (const tile of [finger, lodge]) paint(tile, (c) => {
    const up = tile === finger;
    c.fillStyle = '#562d1b'; c.fillRect(0, 0, 496, 152);
    label(c, up ? 'Summit Trail' : 'Kestrel Lodge', 302, 80, 57, 353);
    fill(c, '#dd4026', 72, 11, 128, 76, 72, 141, 16, 76);
    if (up) fill(c, '#ffefd7', 48, 57, 90, 57, 90, 99, 79, 99, 79, 76, 54, 101, 45, 92, 70, 68, 48, 68);
    else fill(c, '#ffefd7', 72, 40, 98, 68, 90, 77, 78, 65, 78, 110, 66, 110, 66, 65, 54, 77, 46, 68);
  });
  for (let i = 0; i < 6; i++) paint(milestone(i), (c) => {
    const up = i < 3, distance = 150 - i % 3 * 50;
    const metres = up ? distance : Math.round((TRAIL_METRES - distance) / 10) * 10;
    c.fillStyle = '#532c1c'; c.fillRect(0, 0, 134, 84);
    label(c, up ? 'SUMMIT' : 'LODGE', 67, 19, 22, 119, '#ffc579');
    label(c, metres + ' m', 67, 56, 35, 115);
  });
  paint(blaze, (c) => {
    c.fillStyle = '#d73d1e'; c.fillRect(0, 0, 115, 166);
    fill(c, '#fff1d7', 58, 5, 110, 83, 58, 161, 5, 83);
    fill(c, '#b22e1a', 23, 94, 54, 50, 76, 78, 82, 72, 94, 94);
  });
  return bakedSheet(sheet);
}

function grain(): THREE.CanvasTexture {
  const [sheet, c] = canvas(256, 256);
  const rng = new Rng(0x5f04);
  c.fillStyle = '#ebeced'; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 660; i++) {
    const x = rng.range(0, 256), y = rng.range(0, 256);
    c.fillStyle = rng.chance(0.56) ? '#3b20071c' : '#fffceb37';
    const len = rng.range(4, 85);
    c.fillRect(x, y, 1, len);
    if (y + len > 256) c.fillRect(x, y - 256, 1, len);
  }
  noise(c, 256, 256, rng, 39);
  return toTexture(sheet);
}

function uv([x, y, w, h]: Patch): number[] {
  const a = x / W, b = (x + w) / W, c = 1 - (y + h) / H, d = 1 - y / H;
  return [a, c, b, c, b, d, a, d];
}

function plate(g: GeoBuilder, tile: Patch, x: number, y: number, width: number, height: number, z: number, side = 1): void {
  const a = x - side * width / 2, b = x + side * width / 2;
  g.quad(a,y,z, b,y,z, b,y+height,z, a,y+height,z, uv(tile));
}

/** A solid of revolution along +y, or the local +z axis of the scope. */
function turned(g: GeoBuilder, x: number, y: number, z: number, lo: number, hi: number, r0: number, r1: number,
  color: RGB, n = 12, horizontal = false): void {
  const point = (a: number, r: number, h: number): V => {
    const u = x + Math.sin(a) * r, v = Math.cos(a) * r;
    return horizontal ? [u, y - v, z + h] : [u, y + h, z + v];
  };
  for (let i = 0; i < n; i++) {
    const a = i * TURN / n, b = (i + 1) * TURN / n;
    const p = point(a, r0, lo), q = point(b, r0, lo), r = point(b, r1, hi), s = point(a, r1, hi);
    g.quad(...p, ...q, ...r, ...s, [0,0, 1,0, 1,1, 0,1], color);
    g.tri(...point(0, 0, hi), ...s, ...r, [0,0, 0,1, 1,0], color);
    g.tri(...point(0, 0, lo), ...q, ...p, [0,0, 0,1, 1,0], color);
  }
}

function posts(body: GeoBuilder, ink: GeoBuilder): void {
  for (const { y, frame, board } of kestrelTrailPosts()) {
    const { height, bottom, width } = TRAIL_BOARDS[board];
    const top = y + bottom + height;
    const end = board === 'stake' ? top : top + 0.16;
    for (const x of board === 'map' ? [-0.75, 0.75] : [0]) {
      const red = board === 'stake' ? top - 0.55 : y + bottom - 0.37;
      boxC(body, x-0.084, y-0.15, -0.084, x+0.084, red, 0.084, CEDAR);
      boxC(body, x-0.085, red, -0.085, x+0.085, end, 0.085, VERMILION);
      boxC(body, x-0.087, red+0.027, -0.087, x+0.087, red+0.088, 0.087, SNOW);
      boxC(body, x-0.095, end-0.046, -0.095, x+0.095, end+0.012, 0.095, y > 144 ? SNOW : IRON);
      for (const side of [-1, 1]) plate(ink, blaze, x, red + 0.132, 0.15, 0.218, side * 0.09, side);
    }
    if (board !== 'stake') {
      const r = width / 2;
      boxC(body, -r, y + bottom, -0.113, r, top, 0.113, BARK, true);
      let front = finger, back = lodge;
      if (board === 'map') {
        front = map;
        boxC(body, -r-0.109, top, -0.19, r+0.109, top+0.113, 0.19, BARK, true);
        boxC(body, -r-0.114, top+0.112, -0.20, r+0.114, top+0.143, 0.20, IRON, true);
      } else if (board !== 'finger') {
        const i = (150 - Number(board)) / 50;
        front = milestone(i); back = milestone(i + 3);
      }
      plate(ink, front, 0, y + bottom + 0.022, width - 0.048, height - 0.044, 0.118);
      const h = board === 'map' ? 0.48 : height;
      plate(ink, back, 0, y + bottom + (height - h) / 2 + 0.022, width - 0.048, h - 0.044, -0.118, -1);
    }
    body.stand(frame); ink.stand(frame);
  }
}

// The path gains 36 m. Recess timber water bars into the steep straight runs.
// Each top corner samples its own triangle to leave just the worn tread exposed.
function waterBars(g: GeoBuilder): void {
  const at = pointsOn(KESTREL_TRAIL);
  for (const [start, count] of [[31, 6], [58, 5], [98, 5], [134, 5], [153, 6], [171, 4]] as const) {
    for (let i = 0; i < count; i++) {
      const p = at(start + i * 1.08), width = 1.18 + 0.101 * Math.cos(i * 21 + start);
      const point = (side: number, d: number): V => {
        const x = p.x + p.dx * d - side * p.dz * width, z = p.z + p.dz * d + side * p.dx * width;
        return [x, kestrelGround(x, z) + 0.031 - 0.13 * d, z];
      };
      const a = point(-1, -0.124), b = point(1, -0.124), c = point(1, 0.124), d = point(-1, 0.124);
      const foot = ([x, y, z]: V): V => [x, y - 0.12, z];
      face(g, a, b, c, d, [0, 1, 0], scaleRgb(CEDAR, 0.73 + i * 0.045));
      face(g, foot(a), foot(b), b, a, [-p.dx, 0, -p.dz], BARK);
      face(g, foot(c), foot(d), d, c, [p.dx, 0, p.dz], BARK);
      for (const [v, u] of [[a, d], [b, c]] as const) {
        face(g, foot(v), foot(u), u, v, [v[0] - p.x, 0, v[2] - p.z], BARK);
        boxC(g, v[0]-0.046, v[1]-0.12, v[2]-0.046, v[0]+0.046, v[1]+0.033, v[2]+0.046, BARK);
      }
    }
  }
  g.stand(IDENTITY);
}

function summitDisc(body: GeoBuilder, metal: GeoBuilder, ink: GeoBuilder): void {
  const { x, z } = SUMMIT;
  turned(body, x, Y, z, -0.02, 0.015, 1.5, 1.45, SLATE, 48);
  turned(metal, x, Y, z, 0.014, 0.024, 1.33, 1.32, BRASS, 48);
  const [u, v, size] = compass, r = size / 2;
  const point = (a: number): V => [x + 1.28 * Math.sin(a), Y + 0.032, z - 1.28 * Math.cos(a)];
  const tex = (a: number) => [(u + r + r * Math.sin(a)) / W, 1 - (v + r - r * Math.cos(a)) / H];
  for (let i = 0; i < 48; i++) {
    const a = TURN * i / 48, b = TURN * (i + 1) / 48;
    ink.tri(x,Y+0.032,z, ...point(b), ...point(a), [(u+r)/W, 1-(v+r)/H, ...tex(b), ...tex(a)]);
  }
  body.stand(IDENTITY); metal.stand(IDENTITY); ink.stand(IDENTITY);
}

function shelter(g: GeoBuilder): void {
  // Dry stone returns behind the seat screen it from the wind without a roof
  // intruding on the view back down the trail.
  for (let i = 0; i < 5; i++) {
    const h = Y + i * 0.194, count = i % 2 ? 4 : 5;
    for (let j = 0; j < count; j++) {
      const x = -1.4 + j * 2.8 / count;
      boxC(g, x, h, -0.58, x + 2.8/count - 0.009, h+0.187, -0.29 - 0.015 * Math.cos(12*i+j), scaleRgb(SLATE, 0.77 + (j+2*i)%5 * 0.11));
    }
    if (i < 3) for (const x of [-1.41, 1.08]) boxC(g, x, h, -0.3, x+0.33, h+0.19, 0.48, scaleRgb(SLATE, 0.87+0.16*i));
  }
  boxC(g, -1.42, Y+0.961, -0.59, 1.42, Y+1.035, -0.24, SNOW, true);
  for (const x of [-1.41, 1.08]) boxC(g, x, Y+0.57, -0.29, x+0.33, Y+0.637, 0.488, SNOW);
  for (const x of [-0.87, 0.79]) {
    boxC(g, x, Y-0.061, 0.06, x+0.08, Y+0.38, 0.17, IRON);
    boxC(g, x, Y+0.31, -0.25, x+0.08, Y+0.396, 0.45, IRON, true);
    boxC(g, x, Y+0.36, -0.31, x+0.08, Y+0.9, -0.21, IRON, true);
  }
  for (let i = 0; i < 4; i++) {
    const z = -0.16 + i * 0.161;
    boxC(g, -1.08, Y+0.389, z, 1.08, Y+0.45, z+0.144, CEDAR, true);
  }
  for (const h of [Y + 0.51, Y + 0.736]) boxC(g, -1.07, h, -0.218, 1.07, h+0.208, -0.159, CEDAR, true);
  g.stand(KESTREL_BENCH);
}

function table(g: GeoBuilder, ink: GeoBuilder): void {
  for (const x of [-1.12, 1.12]) {
    boxC(g, x-0.114, Y-0.24, -0.118, x+0.114, Y+0.93, 0.118, CEDAR);
    boxC(g, x-0.125, Y-0.27, -0.127, x+0.125, Y+0.124, 0.127, IRON);
  }
  boxC(g, -1.43, Y+0.77, -0.17, 1.43, Y+0.904, 0.01, BARK, true);
  // Tilt the enamelled map towards the reader, with a dark reveal on each edge.
  const p = (x: number, z: number, down = 0): V => [x, Y + 0.978 - 0.48 * z - down, z];
  const ring = [p(-1.68,0.44), p(1.68,0.44), p(1.68,-0.44), p(-1.68,-0.44)];
  const foot = ([x, y, z]: V): V => [x, y-0.087, z];
  for (let i = 0; i < 4; i++) {
    const a = ring[i]!, b = ring[(i + 1) % 4]!;
    face(g, foot(a), foot(b), b, a, [a[0]+b[0], 0, a[2]+b[2]], IRON);
  }
  g.quad(...ring[0]!, ...ring[1]!, ...ring[2]!, ...ring[3]!, [0,0, 1,0, 1,1, 0,1], IRON);
  g.quad(...foot(ring[3]!), ...foot(ring[2]!), ...foot(ring[1]!), ...foot(ring[0]!), [0,0, 1,0, 1,1, 0,1], BARK);
  ink.quad(...p(-1.65,0.411,-0.006), ...p(1.65,0.411,-0.006), ...p(1.65,-0.411,-0.006), ...p(-1.65,-0.411,-0.006), uv(chart));
  g.stand(KESTREL_TABLE); ink.stand(KESTREL_TABLE);
}

// Twin snowcaps beneath a little gilt sun, over an enamel strip of lake.
// The casting is visible on either cheek as the binocular head turns.
function opalBadge(g: GeoBuilder, side: number): void {
  const n: V = [side, 0, 0];
  const p = (u: number, v: number, h = 0): V => [side * (0.24 + h), v, 0.13 + side * u];
  face(g, p(-0.083,-0.058), p(0.083,-0.058), p(0.083,0.052), p(-0.083,0.052), n, IRON);
  tri(g, p(-0.071,-0.023,0.002), p(-0.024,0.04,0.002), p(0.025,-0.023,0.002), n, ENAMEL);
  tri(g, p(-0.016,-0.023,0.003), p(0.028,0.021,0.003), p(0.068,-0.023,0.003), n, SNOW);
  face(g, p(-0.067,-0.03,0.002), p(0.067,-0.03,0.002), p(0.041,-0.046,0.002), p(-0.041,-0.046,0.002), n, OPAL);
  const sun = (a: number) => p(0.056 + 0.012 * Math.sin(a), 0.029 + 0.012 * Math.cos(a), 0.002);
  for (let i = 0; i < 8; i++) tri(g, p(0.056,0.029,0.002), sun(i * TURN / 8), sun((i + 1) * TURN / 8), n, BRASS);
}

function viewer(metal: GeoBuilder, head: GeoBuilder, station = KESTREL_SCOPE): void {
  const { x, y, z, pivot } = station;
  const opal = station === OPAL_SCOPE;
  const paint = opal ? AMBER : TEAL, trim = opal ? ENAMEL : BRASS, barrel = opal ? IRON : OXIDE;
  const h = pivot.y - y;
  const post = (a: number, b: number, r: number, t: number, color: RGB) => turned(metal, x,y,z, a,b,r,t,color,16);
  post(-0.04, 0.08, 0.326, 0.29, IRON);
  post(0.076, 0.19, 0.239, 0.144, paint);
  post(0.189, 0.22, 0.148, 0.146, trim);
  post(0.219, h-0.33, 0.12, 0.084, opal ? IRON : paint);
  if (opal) {
    post(0.91, 0.99, 0.101, 0.098, OPAL);
    post(1.02, 1.048, 0.097, 0.096, trim);
  }
  post(h-0.33, h-0.19, 0.084, 0.174, opal ? paint : barrel);
  post(h-0.192, h-0.15, 0.18, 0.18, trim);
  post(h-0.151, h-0.1, 0.16, 0.116, IRON);
  for (let i = 0; i < 6; i++) {
    const a = i * TURN / 6;
    turned(metal, x+0.261*Math.sin(a),y,z+0.261*Math.cos(a), 0.077,0.105,0.019,0.019,ZINC,6);
  }
  metal.stand(IDENTITY);

  // Twin objectives, retaining collars and the black rubber eye cups. Everything
  // below is in the pivot's local frame, including the two hand grips.
  boxC(head, -0.097, -0.184, -0.113, 0.097, 0.081, 0.14, IRON, true);
  // Cast housing with chamfered shoulders and a narrow brass weather seal.
  const shell = [
    [0.192,-0.118], [0.238,-0.077], [0.238,0.066], [0.173,0.127],
    [-0.173,0.127], [-0.238,0.066], [-0.238,-0.077], [-0.192,-0.118],
  ] as const;
  for (let i = 0; i < shell.length; i++) {
    const [x, y] = shell[i]!, [u, v] = shell[(i+1) % shell.length]!;
    for (const [a, b, tint] of [[-0.161,-0.114,paint], [-0.114,-0.104,trim], [-0.104,0.229,paint]] as const) {
      head.quad(x,y,a, u,v,a, u,v,b, x,y,b, [0,0, 1,0, 1,1, 0,1], tint);
    }
    for (const z of [-0.161, 0.229]) tri(head, [0,0,z], [x,y,z], [u,v,z], [0,0,z], paint);
  }
  for (let i = 0; i < 5; i++) {
    const z = 0.027 + i * 0.035;
    boxC(head, -0.11,0.126,z, 0.11,0.136,z+0.017, barrel);
  }
  for (const side of [-1, 1]) {
    const tube = (x: number, a: number, b: number, r: number, t: number, color: RGB) =>
      turned(head, x*side,0,0, a,b,r,t,color,16,true);
    if (opal) opalBadge(head, side);
    tube(0.107, 0.19, 0.36, 0.11, 0.10, barrel);
    tube(0.107, 0.358, 0.39, 0.106, 0.106, trim);
    tube(0.107, 0.389, 0.45, 0.104, 0.104, IRON);
    tube(0.107, 0.449, 0.46, 0.081, 0.075, GLASS);
    tube(0.055, -0.267, -0.157, 0.052, 0.082, barrel);
    tube(0.055, -0.282, -0.266, 0.053, 0.053, trim);
    tube(0.055, -0.333, -0.28, 0.052, 0.049, IRON);
    tube(0.055, -0.336, -0.332, 0.031, 0.033, GLASS);
    turned(head, 0.055*side+0.009,0.01,0, -0.337,-0.335,0.008,0.008,ZINC,8,true);
    const x = side * 0.242;
    boxC(head, x-0.042,-0.08,-0.083, x+0.042,0.063,0.031, trim, true);
    turned(head, side*0.265, 0,-0.046, -0.267,-0.042,0.036,0.044,IRON);
    turned(head, side*0.265, 0,-0.046, -0.282,-0.258,0.041,0.041,opal ? OPAL : trim);
  }
}

// A cast kestrel banking out over the lodge. The wings have an airfoil section,
// overlapping flight feathers and a different patina under the leading edge.
function kestrel(g: GeoBuilder): void {
  // z, height, half width, half depth
  type Ring = readonly [number, number, number, number];
  function hull(rings: Ring[], colors: RGB[]): void {
    const point = ([z, y, rx, ry]: Ring, a: number): V => [rx * Math.sin(a), Y + y - ry * Math.cos(a), z];
    for (let i = 0; i < 14; i++) {
      const a = TURN * i / 14, b = TURN * (i + 1) / 14;
      for (let j = 1; j < rings.length; j++) {
        const lo = rings[j-1]!, hi = rings[j]!;
        const color = colors[Math.min(i, 13-i)] ?? colors.at(-1)!;
        g.quad(...point(lo,a), ...point(lo,b), ...point(hi,b), ...point(hi,a), [0,0, 1,0, 1,1, 0,1], color);
        if (j === 1) tri(g, [0,Y+lo[1],lo[0]], point(lo,a), point(lo,b), [0,0,-1], color);
        if (j === rings.length - 1) tri(g, [0,Y+hi[1],hi[0]], point(hi,a), point(hi,b), [0,0,1], color);
      }
    }
  }
  hull([
    [-0.61,2.49,0.07,0.068], [-0.36,2.5,0.146,0.117], [0.04,2.55,0.225,0.217],
    [0.23,2.57,0.191,0.199], [0.39,2.63,0.182,0.178], [0.5,2.64,0.16,0.147], [0.57,2.62,0.1,0.092],
  ], [BRASS, BRASS, BRONZE, BRONZE, OXIDE, TEAL]);
  hull([[0.535,2.615,0.107,0.069], [0.636,2.605,0.066,0.055], [0.688,2.54,0.024,0.046]], [BRONZE, BRASS]);

  // Swept, banded fan tail.
  for (let i = -3; i <= 3; i++) {
    const vane = (s: number, edge: number): V =>
      [i * (0.023 + s * 0.054) + edge * (0.018 + s * 0.024), Y + 2.514 - s * 0.18 + i*i*0.004, -0.41 - s * (0.653 - 0.009*i*i)];
    for (const [a, b, color] of [[0,0.741,BRONZE], [0.741,0.89,TEAL], [0.89,1,BRASS]] as const) {
      for (const dir of [1, -1]) face(g, vane(a,-1), vane(a,1), vane(b,1), vane(b,-1), [0,dir,0], color);
    }
  }

  for (const side of [-1, 1]) {
    turned(g, 0.129*side, Y+2.667, 0.51, 0,0.041,0.054,0.043,BRASS,10,true);
    turned(g, 0.129*side, Y+2.667, 0.55, 0,0.018,0.036,0.031,IRON,10,true);
    tri(g, [0.158*side,Y+2.63,0.508], [0.145*side,Y+2.55,0.473], [0.149*side,Y+2.64,0.559], [side,0,1], TEAL);

    // The outer sections fall away to the tips. Cut the underside into
    // long bronze primaries, their narrow edges catching the evening sun.
    let old: V[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, x = 0.122 + t * 1.717;
      const h = Y + 2.58 + 0.365 * Math.sin(t * 2.79) + 0.106 * t * side;
      const front = 0.28 + 0.215 * Math.sin(t * Math.PI) - 0.55 * t * t;
      const chord = 0.525 * (1 - t * t) + 0.055;
      const section: V[] = [
        [side*x,h,front], [side*x,h+0.045,front-0.28*chord],
        [side*x,h-0.105,front-chord], [side*x,h-0.081,front-0.29*chord],
      ];
      if (i > 0) {
        const normals: V[] = [[0,1,1], [0,1,0], [0,-1,0], [0,-1,1]];
        const colors = [BRASS, BRONZE, TEAL, BRONZE];
        for (let j = 0; j < 4; j++) {
          const k = (j + 1) % 4;
          face(g, old[j]!, section[j]!, section[k]!, old[k]!, normals[j]!, colors[j]!);
        }
        const a = old[2]!, b = section[2]!;
        // Adjacent vanes meet almost to their tips. A shallow ridge runs down
        // the middle of each one, so the wing reads from above and below.
        const outer = (p: V, u: number): V => [
          p[0] + side*(0.014+0.123*u), p[1]-0.065-0.13*u*u, p[2]-0.205-0.092*u,
        ];
        const c = outer(b, t), d = outer(a, (i-1)/12);
        const tip: V = [0.47*d[0]+0.53*c[0]+side*0.034, c[1]-0.032-0.018*t, c[2]-0.061];
        const ridge: V = [(a[0]+b[0]+tip[0])/3, (a[1]+b[1]+tip[1])/3+0.023, (a[2]+b[2]+tip[2])/3];
        tri(g, a,b,ridge, [0,1,0], BRONZE);
        face(g, a,ridge,tip,d, [0,1,0], OXIDE);
        face(g, ridge,b,c,tip, [0,1,0], BRONZE);
        face(g, a,d,c,b, [0,-1,0], i % 2 ? BRONZE : OXIDE);
        tri(g, d,tip,c, [0,-1,0], BRASS);
      }
      if (i === 12) face(g, section[0]!, section[1]!, section[2]!, section[3]!, [side,0,0], BRONZE);
      old = section;
    }
  }
}

function cairn(body: GeoBuilder, metal: GeoBuilder, ink: GeoBuilder): void {
  boxC(body, -0.654,Y-0.09,-0.541, 0.654,Y+0.177,0.541, IRON);
  boxC(body, -0.571,Y+0.17,-0.524, 0.571,Y+1.20,0.524, SLATE);
  boxC(body, -0.597,Y+1.184,-0.543, 0.597,Y+1.254,0.543, IRON, true);
  boxC(body, -0.624,Y+1.253,-0.563, 0.624,Y+1.343,0.563, SNOW, true);
  boxC(metal, -0.542,Y+0.483,0.522, 0.542,Y+0.949,0.552, BRASS, true);
  plate(ink, plaque, 0, Y+0.5, 1.052, 0.432, 0.557);
  turned(metal, 0,Y,0, 1.341,1.419,0.447,0.394, BRONZE, 16);
  turned(metal, 0,Y,0, 1.415,1.455,0.4,0.38, BRASS, 16);

  // Sweep a fluted support into the belly, with its narrow edge to the trail.
  const curve = (t: number, a: number): V => {
    const r = 0.22 - 0.104 * Math.sin(Math.PI*t);
    return [Math.sin(a)*r-0.122*Math.sin(Math.PI*t), Y+1.444+t, Math.cos(a)*r - 0.14*(1-t)];
  };
  for (let i = 0; i < 10; i++) for (let j = 0; j < 7; j++) {
    const a = TURN*i/10, b = TURN*(i+1)/10, t = j/7, u = (j+1)/7;
    metal.quad(...curve(t,a), ...curve(t,b), ...curve(u,b), ...curve(u,a), [0,0, 1,0, 1,1, 0,1], i % 2 ? BRONZE : OXIDE);
  }
  kestrel(metal);
  body.stand(KESTREL_CAIRN); metal.stand(KESTREL_CAIRN); ink.stand(KESTREL_CAIRN);
}

export function kestrelTrailGeometry() {
  const body = new GeoBuilder(true), metal = new GeoBuilder(true), ink = new GeoBuilder(), head = new GeoBuilder(true);
  posts(body, ink);
  waterBars(body);
  summitDisc(body, metal, ink);
  shelter(body);
  table(body, ink);
  cairn(body, metal, ink);
  viewer(metal, head);
  return { body: body.build(), metal: metal.build(), ink: ink.build(), head: head.build() };
}

export function opalScopeGeometry() {
  const metal = new GeoBuilder(true), head = new GeoBuilder(true);
  viewer(metal, head, OPAL_SCOPE);
  return { metal: metal.build(), head: head.build() };
}

export function buildKestrelTrail(view: CountryView): (night: number) => void {
  const { body, metal, ink, head } = kestrelTrailGeometry();
  const sheet = trailSheet(), weather = grain();
  view.city.kitTextures.push(sheet, weather);
  const timber = new THREE.MeshStandardMaterial({ map: weather, vertexColors: true, roughness: 0.84 });
  const cast = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.52, roughness: 0.43 });
  const paint = new THREE.MeshStandardMaterial({ map: sheet, emissiveMap: sheet, emissive: 0xffffff, roughness: 0.69 });
  view.add(body, view.city.wet.patch(timber), { name: 'kestrel-trail', shadow: true, split: false });
  view.add(metal, cast, { name: 'kestrel-bronze', shadow: true, split: false });
  view.add(ink, paint, { name: 'kestrel-enamel', split: false });

  // Separate stands so the distant summit isn't drawn alongside the turnout.
  const opal = opalScopeGeometry();
  view.add(opal.metal, cast, { name: 'opal-scope-base', shadow: true, split: false });
  for (const [name, station, lens] of [['kestrel', KESTREL_SCOPE, head], ['opal', OPAL_SCOPE, opal.head]] as const) {
    const { pivot, heading, pitch } = station;
    const scope = new THREE.Mesh(lens, cast);
    scope.name = name + '-scope-head';
    scope.position.set(pivot.x, pivot.y, pivot.z);
    scope.rotation.set(-pitch, heading, 0, 'YXZ');
    scope.castShadow = scope.receiveShadow = true;
    view.moving.add(scope);
  }
  return (night) => { paint.emissiveIntensity = 0.037 + 0.26 * night; };
}
