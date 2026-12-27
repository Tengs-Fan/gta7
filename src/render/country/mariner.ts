// Inlet Street's picture house. Work from the centre of the front wall, with
// +z out over the pavement. Only the marquee and the corner blade hang outside.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { MARINER } from '../../world/country/inletRow';
import { frameAt } from '../../world/frame';
import { frame } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { block, face, strut, type V } from '../setPieceModels';
import { radialTexture } from '../textures/misc';
import { lin } from './burrardTowers';
import { bakeStall, stallMaterial } from './cedarStalls';
import type { CountryView } from './index';
import { marinerSheet, PRINT } from './marinerArt';

const X = (MARINER.minX + MARINER.maxX) / 2, Z = MARINER.maxZ;
const EDGE = MARINER.maxX - X, BACK = MARINER.minZ - Z, TOP = MARINER.h;
const PI = Math.PI;
const ink = lin('#182029'), slate = lin('#555856'), brass = lin('#c88635'), honey = lin('#faca73');
const teal = lin('#174d50'), jade = lin('#378b81'), red = lin('#aa2331'), claret = lin('#5d1525');
const stone = lin('#dec5a5'), chalk = lin('#fff0d3'), shadow = lin('#9c7256'), bronze = lin('#6c432e');
const pearl: RGB = [1.25, 0.89, 0.48], aqua: RGB = [0.08, 1, 0.72], hot: RGB = [1.75, 0.052, 0.029];
const white: RGB = [1, 1, 1];
const plain = PRINT.white.uv, triangle = plain.slice(0, 6);
const signs = [-1, 1];
const street = frame(0, 0, 0, 0);
type At = typeof street;
type Plate = typeof PRINT.white;

function box(g: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: RGB, skip = ''): void {
  block(g, x0, y0, z0, x1, y1, z1, colour, plain, skip);
}

/** Left to right as seen from outside, including on the return walls. */
function board(g: GeoBuilder, at: At, x: number, y: number, z: number, w: number, h: number, print: Plate, glow = 0, tint = white): void {
  g.seed = glow;
  g.quad(...at(x - w / 2, y - h / 2, z), ...at(x + w / 2, y - h / 2, z),
    ...at(x + w / 2, y + h / 2, z), ...at(x - w / 2, y + h / 2, z), print.uv, tint);
  g.seed = 0;
}

function rod(g: GeoBuilder, a: V, b: V, w: number, colour: RGB): void {
  strut(g, a, b, w, colour, plain, false);
}

// Channel letters shared between the two sides of the blade and the marquee.
// Each stroke has a deep painted return and a smaller tube on its front lip.
const M = [[0, 0, 0, 1, 0.5, 0.41, 1, 1, 1, 0]];
const A = [[0, 0, 0.44, 1, 0.56, 1, 1, 0], [0.2, 0.36, 0.8, 0.36]];
const R = [[0, 0, 0, 1, 0.74, 1, 0.98, 0.84, 0.98, 0.65, 0.74, 0.49, 0, 0.49], [0.48, 0.49, 1, 0]];
const I = [[0.5, 0, 0.5, 1], [0.16, 1, 0.84, 1], [0.16, 0, 0.84, 0]];
const N = [[0, 0, 0, 1, 1, 0, 1, 1]];
const E = [[1, 1, 0, 1, 0, 0, 1, 0], [0, 0.51, 0.78, 0.51]];

function channelLetters(g: GeoBuilder, at: At, vertical: boolean): void {
  const lit = vertical ? pearl : hot;
  const paint = vertical ? honey : red;
  [M, A, R, I, N, E, R].forEach((glyph, i) => {
    const x = vertical ? 0 : (i - 3) * 1.27, y = vertical ? 9.81 + (3 - i) * 1.355 : 5.65;
    const w = vertical ? 1.04 : 0.82, h = vertical ? 0.918 : 0.96;
    for (const path of glyph) {
      const points: THREE.Vector2[] = [];
      for (let j = 0; j < path.length; j += 2) {
        points.push(new THREE.Vector2((path[j] - 0.5) * w + x, (path[j + 1] - 0.5) * h + y));
      }
      // Mitre each bend once. Truncate very sharp tips on the M and N.
      const along = points.slice(1).map((p, j) => p.clone().sub(points[j]).normalize());
      const profile = points.map((p, j) => {
        const a = along[Math.max(j - 1, 0)], b = along[Math.min(j, along.length - 1)];
        const k = 1 / Math.max(0.39, 1 + a.dot(b));
        const cap = j === 0 ? -0.77 : j === along.length ? 0.77 : 0;
        return (r: number, d: number) => at(p.x - (a.y + b.y) * k * r + a.x * cap * Math.abs(r),
          p.y + (a.x + b.x) * k * r + a.y * cap * Math.abs(r), d);
      });
      const r = 0.098, d = 0.165, t = 0.051;
      const l = profile[0], u = profile[along.length];
      g.quad(...l(-r, 0), ...l(-r, d), ...l(r, d), ...l(r, 0), plain, paint);
      g.quad(...u(-r, 0), ...u(r, 0), ...u(r, d), ...u(-r, d), plain, paint);
      for (let j = 0; j < along.length; j++) {
        const a = profile[j], b = profile[j + 1];
        g.seed = 0.53;
        g.quad(...a(-r, 0), ...b(-r, 0), ...b(-r, d), ...a(-r, d), plain, paint);
        g.quad(...a(r, d), ...b(r, d), ...b(r, 0), ...a(r, 0), plain, paint);
        g.seed = 0.97;
        g.quad(...a(-r, d), ...b(-r, d), ...b(r, d), ...a(r, d), plain, paint);
        g.seed = vertical ? 2.84 : 3.32;
        g.quad(...a(-t, 0.172), ...b(-t, 0.172), ...b(t, 0.172), ...a(t, 0.172), plain, lit);
        g.seed = 0;
      }
    }
  });
}

const bladeAngle = -0.66;
const bladeX = -EDGE - 1.085, bladeZ = 0.76;
function blade(g: GeoBuilder, trim: GeoBuilder): void {
  box(g, -1.126, 4.76, -0.221, 1.126, 14.88, 0.221, red);
  for (const i of [0, 1, 2]) {
    const r = 0.913 - i * 0.279;
    box(g, -r, 14.88 + i * 0.31, -0.21, r, Math.min(TOP, 15.19 + i * 0.31), 0.21, i === 1 ? brass : claret);
    box(g, -r, 4.42 - i * 0.34, -0.215, r, 4.76 - i * 0.34, 0.215, i === 1 ? red : claret);
  }
  for (const s of signs) {
    const x = s * 0.824;
    box(g, x - 0.045, 4.83, -0.249, x + 0.045, 14.815, 0.249, brass);
    const at = frame(0, 0, s * 0.221, s < 0 ? PI : 0);
    board(g, at, 0, 9.81, 0.006, 1.596, 9.87, PRINT.white, 0.5, claret);
    channelLetters(g, at, true);
    for (const k of signs) {
      board(g, at, k * 1.054, 9.81, 0.009, 0.045, 9.97, PRINT.white, 3.3, aqua);
      for (let j = 0; j < 9; j++) {
        const lamp = frame(...at(k * 0.958, 5.42 + j * 1.095, 0.01), s < 0 ? PI : 0);
        const turn = (u: number, v: number) => lamp(-v, u, 0);
        board(trim, turn, 0, 0, 0, 1.095, 0.18, PRINT.bulbs, 2.75);
      }
      for (let i = 0; i < 2; i++) {
        g.seed = 2.7;
        rod(g, at(k * 0.688, 4.714 - i * 0.285, 0.01), at(0, 4.262 - i * 0.285, 0.01), 0.084, pearl);
        g.seed = 0;
      }
    }
    for (let i = 0; i < 3; i++) {
      const t = 15.63 - i * 0.308;
      board(g, at, 0, t, 0.009, 0.548 + i * 0.559, 0.081, PRINT.white, 2.76, aqua);
    }
  }
  const plan = frameAt(0, 0, bladeX, bladeZ, bladeAngle);
  g.stand(plan);
  trim.stand(plan);
  const mount = frame(bladeX, 0, bladeZ, bladeAngle);
  for (const y of [5.72, 10.32, 12.44]) {
    const end = mount(0.934, y, -0.18);
    rod(g, [-EDGE + 0.56, y, -0.48], end, 0.146, ink);
    rod(g, [-EDGE + 0.56, y + 0.85, -0.48], end, 0.088, bronze);
    rod(g, [-EDGE + 0.12, y, -0.75], end, 0.094, ink);
  }
}

const west = frame(-EDGE + 0.18, 0, 0, -PI / 2);
const alley = frame(0, 0, BACK + 0.18, PI);
const roof = 13.15;

/** Capped brick fly house, the painted wall, and the two exit pairs off the stalls. */
function house(g: GeoBuilder, trim: GeoBuilder): void {
  const east = frame(EDGE - 0.18, 0, 0, PI / 2);
  for (let i = 0; i < 2; i++) {
    const y = 3.4 + i * 6.5;
    for (let j = -1; j <= 1; j++) board(g, alley, j * 7.88, y, 0, 7.88, 6.5, PRINT.brick);
    for (let j = 0; j < 2; j++) {
      const z = BACK + 0.18 + (j + 0.5) * 7.66;
      board(g, west, z, y, 0, 7.66, 6.5, PRINT.brick);
      board(g, east, -z, y, 0, 7.66, 6.5, PRINT.brick);
    }
  }
  box(g, -EDGE + 0.18, CURB_H, -1.5, EDGE - 0.18, roof, -1.42, bronze, 'y');
  board(g, west, -9.16, 8.54, 0.016, 13.03, 7.94, PRINT.mural, 0.14);
  // Break the stone skirt at each exit so the thresholds are flush with the walk.
  for (const [a, b] of [[BACK, -15.13], [-12.61, -5.5], [-2.98, -1.44]]) {
    box(g, -EDGE, CURB_H, a, -EDGE + 0.21, 0.63, b, slate, 'Xy');
  }
  for (const [a, b] of [[-EDGE + 0.21, -7.4], [-4.88, 4.14], [6.66, EDGE - 0.21]]) {
    box(g, a, CURB_H, BACK, b, 0.63, BACK + 0.21, slate, 'Zy');
  }
  box(g, EDGE - 0.21, CURB_H, BACK, EDGE, 0.63, -1.44, slate, 'xy');
  for (const [y, h, colour] of [[3.46, 0.29, shadow], [3.75, 0.11, stone],
    [12.81, 0.19, shadow], [13, 0.26, stone], [13.26, 0.12, teal]] as const) {
    for (const s of signs) {
      const x = s * (EDGE - 0.146);
      box(g, x - 0.146, y, BACK + 0.29, x + 0.146, y + h, -1.44, colour, 'zZ');
    }
    box(g, -EDGE, y, BACK, EDGE, y + h, BACK + 0.29, colour, 'Z');
  }
  for (const z of [-16.52, -1.79]) for (const s of signs) {
    const x = s * (EDGE - 0.32);
    box(g, x - 0.156, CURB_H, z - 0.39, x + 0.156, roof, z + 0.39, shadow);
  }
  for (const x of [-8.74, -0.54, 8.55]) {
    box(g, x - 0.25, CURB_H, BACK + 0.05, x + 0.25, roof, BACK + 0.34, bronze);
    box(trim, x - 0.066, 0.63, BACK + 0.008, x + 0.066, 12.95, BACK + 0.084, slate);
  }
  for (const [at, u] of [[west, -13.87], [west, -4.24], [alley, -5.4], [alley, 6.14]] as const) {
    board(g, at, u, 1.47, 0.048, 2.52, 2.64, PRINT.white, 0, ink);
    for (const s of signs) {
      const x = u + s * 0.586;
      board(g, at, x, 1.41, 0.077, 1.134, 2.5, PRINT.white, 0, teal);
      board(trim, at, x, 1.72, 0.085, 0.387, 0.738, PRINT.white, 0, brass);
      board(trim, at, x, 1.72, 0.096, 0.315, 0.679, PRINT.pane, 0.41);
      board(trim, at, x, 0.29, 0.099, 1.086, 0.182, PRINT.white, 0, bronze);
      const jamb = u + s * 1.25;
      rod(g, at(jamb, CURB_H, 0.067), at(jamb, 2.754, 0.067), 0.123, shadow);
      rod(trim, at(x - 0.516, 1.119, 0.11), at(x + 0.516, 1.119, 0.11), 0.077, brass);
    }
    rod(g, at(u - 1.44, 2.823, 0.066), at(u + 1.44, 2.823, 0.066), 0.182, stone);
    board(g, at, u, 3.066, 0.075, 0.535, 0.251, PRINT.exit, 1.62);
  }
  for (const u of [-5.4, 5.4]) for (const y of [6.07, 10.24]) {
    board(g, alley, u, y, 0.023, 2.76, 1.39, PRINT.white, 0, ink);
    for (let i = 0; i < 7; i++) board(trim, alley, u, y - 0.52 + i * 0.17, 0.061, 2.59, 0.103, PRINT.white, 0, slate);
  }

  // Roof inset between the stone rails. The high centre spans the auditorium.
  box(g, -EDGE + 0.18, roof - 0.21, BACK + 0.18, EDGE - 0.18, roof, -1.42, slate, 'y');
  box(g, -7.89, roof, -14.94, 7.89, 14.31, -2.09, bronze, 'y');
  box(g, -8, 14.31, -15.01, 8, 14.5, -2, slate);
  for (let x = -7.6; x < 8; x += 1.6) box(trim, x, 14.5, -14.96, x + 0.083, 14.571, -2, ink, 'y');
  for (const s of signs) {
    const x = 9.74 * s;
    box(g, x - 0.89, roof, -12.58, x + 0.89, 14.2, -8.1, teal, 'y');
    for (let i = 0; i < 10; i++) box(trim, x - 0.85, 14.201, -12.46 + i * 0.446, x + 0.85, 14.26, -12.29 + i * 0.446, slate, 'y');
  }
}

/** Cast bronze ocean liner in a fan of sun rays. Its bow projects in front of the waves. */
function relief(g: GeoBuilder): void {
  const point = (a: number, r: number, z: number): V => [Math.cos(a) * r, 9.52 + Math.sin(a) * r, z];
  for (let i = 0; i < 28; i++) {
    const a = i * PI / 28, b = a + PI / 28;
    g.seed = 0.74;
    const r = i % 2 ? 3.32 : 3.99;
    g.quad(...point(a, 2.26, -0.089), ...point(a, r, -0.087),
      ...point(b, r, -0.087), ...point(b, 2.26, -0.089), plain, i % 2 ? jade : brass);
    g.seed = 1.31;
    g.tri(0, 9.52, -0.064, ...point(a, 2.204, -0.063), ...point(b, 2.204, -0.063), triangle, honey);
    g.seed = 0;
  }
  // Two funnels, three decks and a split bow.
  for (const x of [-0.64, 0.62]) {
    box(g, x - 0.235, 10.51, -0.079, x + 0.235, 11.25, 0.029, red);
    box(g, x - 0.247, 11.25, -0.083, x + 0.247, 11.46, 0.032, ink);
  }
  for (let i = 0; i < 3; i++) {
    const w = 1.25 + i * 0.4, y = 10.472 - i * 0.403;
    box(g, -w, y, -0.063, w, y + 0.36, 0.064 + i * 0.044, chalk);
    board(g, street, 0, y + 0.17, 0.071 + i * 0.044, 2 * w - 0.214, 0.133, PRINT.white, 0, ink);
  }
  for (const s of signs) {
    const hull: V = [2.45 * s, 9.22, 0.13], keel: V = [1.04 * s, 8.422, 0.139];
    const bow: V = [0, 10.068, 0.456], bottom: V = [0, 8.081, 0.371];
    face(g, bow, hull, keel, bottom, [0, 0, 1], s < 0 ? teal : ink, plain);
    face(g, bow, [0, bow[1], -0.151], [hull[0], hull[1], -0.151], hull, [0, 1, 0], brass, plain);
    face(g, hull, [hull[0], hull[1], -0.151], [keel[0], keel[1], -0.151], keel, [s, 0, 0], ink, plain);
    face(g, keel, [keel[0], keel[1], -0.151], [0, bottom[1], -0.151], bottom, [0, -1, 0], ink, plain);
    rod(g, [0, 10.068, 0.466], hull, 0.09, honey);
    for (let i = 0; i < 3; i++) {
      const y = 7.57 + i * 0.27;
      g.seed = 1.29;
      rod(g, [0, y, 0.418], [s * 3.713, y + 0.493, 0.12], 0.113, i === 1 ? aqua : jade);
      g.seed = 0;
    }
  }
  rod(g, [0, 10.068, 0.466], [0, 8.078, 0.41], 0.063, brass);
}

function facade(g: GeoBuilder, trim: GeoBuilder): void {
  box(g, -EDGE + 0.12, 3.19, -1.63, EDGE - 0.12, 13.51, -0.635, stone);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    board(g, street, (i - 3.5) * 2.97, 4.91 + j * 3.44, -0.623, 2.97, 3.44, PRINT.stone, 0, stone);
  }
  for (const [y, h, c] of [[3.18, 0.31, teal], [3.49, 0.23, brass], [3.72, 0.54, jade], [4.26, 0.21, stone],
    [12.99, 0.27, shadow], [13.26, 0.25, chalk], [13.51, 0.09, teal]] as const) {
    box(g, -EDGE, y, -1.62, EDGE, y + h, -0.19, c);
  }
  box(g, -5.8, 4.39, -2.23, 5.8, 14.18, -0.304, stone);
  box(g, -4.84, 4.39, -1.96, 4.84, 14.62, -0.219, chalk);
  box(g, -3.7, 14.62, -1.77, 3.7, 14.97, -0.273, stone);
  box(g, -2.22, 14.97, -1.63, 2.22, 15.27, -0.326, chalk);
  box(g, -4.31, 4.77, -0.29, 4.31, 13.84, -0.139, teal);
  for (const s of signs) {
    // One skyline reflection spans the three panes between the fluted piers.
    const x = s * 8.558;
    box(g, x - 1.624, 5.17, -0.63, x + 1.624, 11.76, -0.503, shadow, 'z');
    box(g, x - 1.498, 5.453, -0.53, x + 1.498, 11.47, -0.466, ink, 'z');
    board(g, street, x, 8.465, -0.452, 2.828, 5.78, PRINT.pane, 0.291);
    for (let j = 0; j < 5; j++) {
      const y = 6.614 + j * 1.175;
      board(g, street, x, y, -0.447, 2.837, 0.089, PRINT.white, 0, ink);
      board(trim, street, x, y - 0.044, -0.439, 2.79, 0.032, PRINT.white, 0.68, brass);
    }
    for (let i = -1; i <= 1; i++) {
      const a = s * (6.142 + 0.288 * i), b = s * (10.957 + 0.287 * i);
      for (const p of [a, b]) {
        const h = 13.87 - Math.abs(i) * 0.43 + (p === a ? 0.45 : 0);
        box(g, p - 0.119, 3.19, -0.629, p + 0.119, h, -0.094 - Math.abs(i) * 0.077, i ? stone : chalk);
        box(g, p - 0.118, h - 0.41, -0.53, p + 0.118, h - 0.286, -0.062 - Math.abs(i) * 0.077, brass);
      }
    }
    for (const k of signs) {
      const u = x + k * 1.721, bar = x + k * 0.481;
      box(g, bar - 0.048, 5.48, -0.474, bar + 0.048, 11.405, -0.391, ink, 'z');
      box(g, u - 0.107, 5.006, -0.6, u + 0.107, 11.83, -0.321, chalk);
      box(g, u - 0.041, 5.062, -0.432, u + 0.041, 11.816, -0.268, brass);
    }
    box(g, x - 1.84, 4.885, -0.619, x + 1.84, 5.176, -0.166, chalk);
    for (let i = 0; i < 3; i++) {
      const w = 1.823 - i * 0.362;
      const y = 11.83 + i * 0.238;
      box(g, x - w, y, -0.641, x + w, y + 0.173, -0.312, i === 1 ? brass : teal);
    }
    const jamb = s * 4.273;
    box(g, jamb - 0.063, 6.42, -0.192, jamb + 0.063, 13.85, -0.053, brass, 'z');
    for (let i = 0; i < 4; i++) {
      const p = (4.582 + 0.276 * i) * s;
      box(g, p - 0.104, 5.16, -0.32, p + 0.104, 13.94 - 0.527 * i, -0.08 + i * 0.033, i % 2 ? chalk : shadow);
    }
  }
  box(g, -4.21, 13.742, -0.183, 4.21, 13.842, -0.092, brass, 'z');
  for (let i = -3; i <= 3; i++) {
    const h = TOP - Math.abs(i) * 0.319, x = i * 0.434;
    box(g, x - 0.185, 13.73, -1.144, x + 0.185, h, -0.062, i % 2 ? stone : chalk);
    board(g, street, x, h - 0.365, -0.052, 0.138, 0.674, PRINT.white, 1.4, brass);
  }
  relief(g);
}

const SOFFIT = 3.22, WING = 6.688;
const titleZ = 2.293;
/** The enamel folds back around two radiused ends. Each course follows
 * the last, so the neon and the rows of clear bulbs turn the corner too. */
function marquee(g: GeoBuilder, trim: GeoBuilder): void {
  const half = 5.448, radius = 1.16, bend = titleZ - radius;
  const path: number[][] = [[-WING + 0.08, -0.34, -1, 0]];
  for (const s of signs) for (let i = 0; i <= 8; i++) {
    const angle = (s < 0 ? i - 8 : i) * PI / 16;
    const nx = Math.sin(angle), nz = Math.cos(angle);
    path.push([s * half + radius * nx, bend + radius * nz, nx, nz]);
  }
  path.push([WING - 0.08, -0.34, 1, 0]);
  for (let i = 1; i < path.length; i++) {
    const [x0, z0, u0, v0] = path[i - 1], [x1, z1, u1, v1] = path[i];
    const l = (y: number, d: number): V => [x0 + d * u0, y, z0 + d * v0];
    const r = (y: number, d: number): V => [x1 + d * u1, y, z1 + d * v1];
    let y = SOFFIT, depth = 0.08;
    g.tri(0, y, 0, ...r(y, depth), ...l(y, depth), triangle, bronze);
    for (const [top, d, colour, glow] of [
      [3.334, 0.08, brass, 0.8], [3.402, 0.08, hot, 2.65], [3.612, 0.066, claret, 0.3],
      [3.683, 0.061, brass, 0.5], [4.788, -0.032, teal, 0.5], [4.89, 0.08, brass, 0.8],
      [4.948, 0.08, aqua, 2.7], [6.343, 0, teal, 0.55], [6.409, 0.064, aqua, 2.5],
      [6.556, 0.08, brass, 0.61], [6.621, 0.08, hot, 2.4], [6.707, 0.08, red, 0.2],
    ] as const) {
      if (d !== depth) g.quad(...l(y, depth), ...r(y, depth), ...r(y, d), ...l(y, d), plain, bronze);
      g.seed = glow;
      g.quad(...l(y, d), ...r(y, d), ...r(top, d), ...l(top, d), plain, colour);
      g.seed = 0;
      y = top;
      depth = d;
    }
    g.tri(0, y, 0, ...l(y, depth), ...r(y, depth), triangle, slate);
    // Keep the three speed lines off the flat part occupied by the bill.
    if (x1 - x0 > 9) continue;
    for (const h of [3.913, 4.221, 4.533, 5.444, 5.657, 5.87]) {
      g.seed = 1.81;
      g.quad(...l(h, 0.019), ...r(h, 0.019), ...r(h + 0.067, 0.019), ...l(h + 0.067, 0.019), plain, h < 5 ? honey : hot);
      g.seed = 0;
    }
  }
  box(g, -WING + 0.08, SOFFIT, -0.64, WING - 0.08, 6.71, -0.337, teal);
  board(g, street, 0, 4.237, titleZ - 0.02, 10.819, 1.071, PRINT.bill, 1.039);
  channelLetters(g, frame(0, 0, titleZ, 0), false);
  for (let i = -6; i <= 6; i++) {
    board(trim, street, i * 0.831, 3.509, titleZ + 0.073, 0.831, 0.19, PRINT.bulbs, 3.45);
    for (const z of [0.427, 1.428, 2.041]) {
      trim.seed = 2.11;
      box(trim, i * 0.825 - 0.121, 3.178, z - 0.122, i * 0.825 + 0.121, 3.229, z + 0.122, pearl, 'Y');
      trim.seed = 0;
    }
  }
  for (const s of signs) {
    for (const h of [5.476, 5.689, 5.902]) board(g, street, s * 5.018, h, titleZ + 0.019, 0.86, 0.067, PRINT.white, 1.86, hot);
    for (const x of [4.943, 5.783]) rod(g, [s * x, 6.69, 1.738], [s * x, 8.47, -0.277], 0.08, bronze);
  }
}

function casework(g: GeoBuilder, trim: GeoBuilder, at: At, u: number, poster: Plate): void {
  const y = 1.854;
  board(g, at, u, y, 0.021, 1.636, 2.414, PRINT.white, 0, ink);
  board(g, at, u, y, 0.088, 1.364, 2.149, poster, 0.98);
  for (const s of signs) {
    const x = u + s * 0.742;
    rod(g, at(x, y - 1.191, 0.092), at(x, y + 1.191, 0.092), 0.123, brass);
    const top = y + s * 1.134;
    rod(g, at(u - 0.687, top, 0.092), at(u + 0.687, top, 0.092), 0.123, brass);
    board(trim, at, x, y, 0.158, 0.037, 2.329, PRINT.white, 1.46, honey);
    board(trim, at, u, top, 0.158, 1.344, 0.036, PRINT.white, 1.46, honey);
  }
}

function doors(g: GeoBuilder, trim: GeoBuilder, glass: GeoBuilder, x: number): void {
  board(g, street, x, 1.673, -1.403, 2.528, 3.046, PRINT.lobby, 0.685);
  board(g, street, x, 2.877, -0.304, 2.416, 0.549, PRINT.transom, 0.676);
  box(g, x - 1.26, 2.514, -1.421, x + 1.26, 2.624, -0.12, bronze, 'z');
  for (const s of signs) {
    const u = x + s * 0.61;
    box(g, u - 0.589, CURB_H, -0.339, u + 0.589, 0.565, -0.167, teal);
    box(g, u - 0.591, 0.18, -0.22, u + 0.591, 0.299, -0.152, brass, 'z');
    for (const dx of [-0.555, 0.555]) {
      box(g, u + dx - 0.046, 0.536, -0.329, u + dx + 0.046, 2.517, -0.148, brass, 'z');
    }
    box(trim, u - 0.526, 1.055, -0.224, u + 0.526, 1.141, -0.123, brass);
    const a = x + 0.179 * s;
    for (const y of [0.937, 1.377]) box(trim, a - 0.031, y, -0.259, a + 0.031, y + 0.051, -0.056, brass);
    box(trim, a - 0.027, 0.904, -0.076, a + 0.027, 1.467, -0.02, honey);
  }
  board(glass, street, x, 1.546, -0.257, 2.397, 2.015, PRINT.pane);
}

/** The ticket window is set into the jambs between the two banks of doors. */
function office(g: GeoBuilder, trim: GeoBuilder, glass: GeoBuilder): void {
  box(g, -1.324, CURB_H, -1.421, 1.324, 1.107, -0.114, teal, 'y');
  box(g, -1.327, 1.109, -1.421, 1.327, 1.183, 0, brass);
  box(g, -1.32, 2.457, -1.421, 1.32, 3.217, -0.055, claret);
  board(g, street, 0, 2.823, -0.034, 1.812, 0.637, PRINT.tickets, 1.51);
  board(g, street, 0, 1.771, -1.378, 2.574, 1.766, PRINT.lobby, 0.75);
  for (const s of signs) {
    const x = s * 0.944;
    box(g, x - 0.046, 1.183, -0.433, x + 0.046, 2.492, -0.166, brass, 'z');
    box(g, x - 0.069, 0.258, -0.142, x + 0.069, 1.109, -0.092, jade, 'z');
  }
  for (const y of [0.32, 0.93, 2.454, 3.132]) box(trim, -1.236, y, -0.19, 1.236, y + 0.036, -0.021, brass, 'z');
  for (let j = -4; j <= 4; j++) {
    const x = j * 0.149, h = 0.219 - Math.abs(j) * 0.028;
    box(trim, x - 0.026, 0.633 - h, -0.131, x + 0.026, 0.633 + h, -0.071, honey, 'z');
  }
  board(glass, street, 0, 1.865, -0.283, 2.42, 1.225, PRINT.pane);
  board(g, street, 0.611, 1.591, -0.268, 0.53, 0.394, PRINT.prices, 0.91);
  // Brass speaking port, cash tray and the ticket rolls on the shelf.
  for (let j = 0; j < 16; j++) {
    const pt = (i: number, r: number): V => [Math.cos(i * PI / 8) * r, 1.738 + Math.sin(i * PI / 8) * r, -0.256];
    trim.tri(0, 1.738, -0.227, ...pt(j, 0.142), ...pt(j + 1, 0.142), triangle, brass);
    rod(trim, pt(j, 0.144), pt(j + 1, 0.144), 0.021, honey);
  }
  for (let j = -2; j <= 2; j++) board(trim, street, 0, 1.737 + j * 0.032, -0.22, 0.177, 0.013, PRINT.white, 0, ink);
  box(g, -0.275, 1.182, -0.563, 0.275, 1.207, -0.049, ink);
  for (let i = 0; i < 3; i++) {
    const x = -0.751 + i * 0.182;
    const end = (a: number, r: number, z = -0.467): V => [x + r * Math.cos(a * PI / 6), 1.267 + r * Math.sin(a * PI / 6), z];
    for (let j = 0; j < 12; j++) {
      trim.quad(...end(j, 0.083, -0.56), ...end(j + 1, 0.083, -0.56), ...end(j + 1, 0.083), ...end(j, 0.083), plain, stone);
      trim.quad(...end(j, 0.083), ...end(j + 1, 0.083), ...end(j + 1, 0.025), ...end(j, 0.025), plain, i === 1 ? honey : red);
      trim.tri(x, 1.267, -0.467, ...end(j, 0.025), ...end(j + 1, 0.025), triangle, bronze);
    }
  }
  // A low desk lamp tucked behind the rolls.
  box(trim, -0.803, 1.182, -1.03, -0.52, 1.218, -0.823, brass);
  box(trim, -0.679, 1.216, -0.954, -0.652, 1.639, -0.921, brass);
  box(trim, -0.843, 1.598, -1.025, -0.487, 1.709, -0.814, jade);
  board(trim, street, -0.665, 1.586, -0.843, 0.291, 0.044, PRINT.white, 2.22, pearl);
}

function foyer(g: GeoBuilder, trim: GeoBuilder, glass: GeoBuilder): void {
  box(g, -EDGE, CURB_H, -1.551, EDGE, CURB_H + 0.025, 0, slate, 'y');
  for (const s of signs) {
    const poster = s < 0 ? PRINT.boat : PRINT.crown;
    casework(g, trim, west, -9.11 + s * 1.283, poster);
    const u = s * 7.872;
    box(g, u - 1.459, CURB_H, -1.47, u + 1.459, 3.245, -0.183, teal, 'y');
    casework(g, trim, frame(0, 0, -0.18, 0), u, poster);
    for (const x of [1.27, 3.866, 6.541, 9.209, 11.702]) {
      const p = s * x, r = x === 11.702 ? 0.298 : x === 3.866 ? 0.098 : 0.145;
      box(g, p - r, CURB_H, -1.571, p + r, 3.24, -0.034, ink, 'y');
      board(g, street, p, 1.76, -0.016, r * 0.86, 2.758, PRINT.white, 0.42, brass);
      if (x === 6.541 || x === 9.209 || x === 11.702) {
        board(g, street, p, 2.154, -0.01, 0.167, 0.877, PRINT.white, 2.7, pearl);
        for (const k of signs) {
          const y = 2.131 + k * 0.463, u = p + k * 0.102;
          box(trim, p - 0.119, y, -0.063, p + 0.119, y + 0.044, 0, brass, 'z');
          box(trim, u - 0.012, 1.638, -0.063, u + 0.012, 2.669, 0, brass, 'z');
        }
      }
    }
    for (const x of [2.584, 5.168, 10.364]) doors(g, trim, glass, s * x);
  }
  office(g, trim, glass);
}

function pavement(view: CountryView): THREE.Mesh {
  const map = radialTexture(r => (1 - r * r) ** 3);
  view.city.kitTextures.push(map);
  const g = new GeoBuilder(true);
  for (const x of [-4.323, 0, 4.323]) {
    g.flat(X + x - 4.4, Z - 1.856, X + x + 4.4, Z + 5.212, CURB_H + 0.013, { kind: 'unit' }, [1, 0.47, 0.16]);
  }
  g.flat(X + bladeX - 2.4, Z + bladeZ - 3, X + bladeX + 2.4, Z + bladeZ + 3,
    CURB_H + 0.013, { kind: 'unit' }, [0.9, 0.127, 0.081]);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map });
  m.onBeforeRender = () => { m.opacity = 0.131 * view.city.nightU.night.value; };
  return new THREE.Mesh(g.build(), m);
}

export function buildMariner(view: CountryView): void {
  const g = new GeoBuilder(true, true), trim = new GeoBuilder(true, true), glass = new GeoBuilder(true);
  blade(g, trim);
  house(g, trim);
  facade(g, trim);
  foyer(g, trim, glass);
  marquee(g, trim);

  const lamps: [number, number, number, number][] = [
    [0, 2.35, 0.316, 1.26], [0, 7.61, 1.62, 2.4], [bladeX, 7.88, bladeZ, 2.47], [-0.66, 1.563, -0.61, 0.456],
  ];
  for (const s of signs) {
    for (const x of [2.72, 5.528, 8.768]) lamps.push([x * s, 2.93, 0.926, 1.241]);
    lamps.push([4.831 * s, 6.832, 0.831, 1.27]);
  }
  const mat = stallMaterial(view, 'mariner', marinerSheet());
  mat.roughness = 0.57;
  view.add(bakeStall(g.build(), lamps).translate(X, 0, Z), mat, { name: 'mariner', shadow: true, split: false });
  view.city.overhangs.add(X - WING, Z, X + WING, Z + 2.47, 3.178);
  view.city.overhangs.add(-1.126, -0.39, 1.126, 0.39, 3.74, frameAt(0, 0, X + bladeX, Z + bladeZ, bladeAngle));

  const detail = new THREE.Mesh(bakeStall(trim.build(), lamps).translate(X, 0, Z), mat);
  detail.receiveShadow = true;
  detail.name = 'mariner-trim';
  const panes = new THREE.Mesh(glass.build().translate(X, 0, Z),
    new THREE.MeshStandardMaterial({ map: mat.map, transparent: true, opacity: 0.29, depthWrite: false, roughness: 0.08 }));
  panes.name = 'mariner-glass';
  const spill = pavement(view);
  spill.name = 'mariner-lights';
  view.moving.add(detail, panes, spill);
  view.city.detailed({
    update(x, z, reach) {
      const near = (X - x) ** 2 + (Z - z) ** 2 < reach ** 2;
      detail.visible = panes.visible = near;
      spill.visible = near && view.city.nightU.night.value > 0.01;
    },
  });
}
