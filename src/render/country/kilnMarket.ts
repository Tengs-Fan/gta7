// Kiln's old industrial gateway opens onto the dockside food stalls. Colour
// comes from canvas stripes, cedar trays and the wares on the front shelves.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { INLET_TABLES, KILN_GATE, KILN_STALLS, WORKSHOPS } from '../../world/country/inlet';
import { rectCX, rectCZ } from '../../world/layout';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import type { CreekSigns } from './creekSigns';
import { weathered } from './westFronts';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const WHITE: RGB = [1, 1, 1];
const CREAM: RGB = [0.95, 0.832, 0.611];
const IRON: RGB = [0.041, 0.074, 0.079];
const RED = weathered([0.62, 0.083, 0.027], 0.75);
const CEDAR: RGB = [0.3, 0.19, 0.115];
const CHAR: RGB = [0.17, 0.082, 0.031];
const UP: V = [0, 1, 0];
const UV = texel(0, 0);

function entrance(view: CountryView, frame: GeoBuilder, art: CreekSigns): void {
  const { x, z, half, clearance: h } = KILN_GATE;
  view.city.overhangs.add(x - 0.48, z - half, x + 0.48, z + half, h);
  for (const side of [-1, 1]) {
    const p = z + side * half;
    boxC(frame, x - 0.54, CURB_H, p - 0.54, x + 0.54, 0.89, p + 0.54, IRON);
    boxC(frame, x - 0.55, 0.67, p - 0.55, x + 0.55, 0.82, p + 0.55, CREAM);
    for (const d of [-1, 1]) {
      const u = x + d * 0.35;
      for (const s of [-1, 1]) {
        const a = p + 0.35 * s;
        boxC(frame, u - 0.082, 0.89, a - 0.082, u + 0.082, 8.34, a + 0.082, RED);
        for (let j = 0; j < 7; j++) {
          const v = j % 2 ? -0.35 : 0.35;
          const y = 0.9 + j;
          const post = (dv: number, h: number): V => s === 1 ? [u, h, p + dv] : [x + dv, h, p + d * 0.35];
          strut(frame, post(v, y), post(-v, y + 1), 0.087, RED, UV, false);
        }
      }
    }
    boxC(frame, x - 0.5, 8.25, p - 0.5, x + 0.5, 8.44, p + 0.5, IRON, true);
    block(art.signs, x - 0.21, 8.44, p - 0.21, x + 0.21, 8.8, p + 0.21, WHITE, art.amber);

    // The painted enamel face sits just forward of the welded steel surround.
    const at = (s: number, y: number): V => [x + side * 0.497, y, z - side * s];
    face(art.signs, at(-7.98, h + 0.11), at(7.98, h + 0.11), at(7.98, 8.2), at(-7.98, 8.2), [side, 0, 0], WHITE, art.market);
    for (let j = 0; j < 11; j++) {
      const a = z - 7.5 + j * 1.5;
      boxC(frame, x - 0.32, 8.29, a - 0.061, x + 0.32, 8.51, a + 0.061, IRON);
      const u = x + side * 0.84;
      strut(frame, [x, 8.48, a], [u, 8.5, a], 0.06, IRON, UV);
      block(art.signs, u - 0.11, 8.33, a - 0.084, u + 0.11, 8.46, a + 0.084, WHITE, art.amber);
    }
  }
  boxC(frame, x - 0.47, h, z - 8.1, x + 0.47, 8.32, z + 8.1, RED, true);
}

function display(g: GeoBuilder, slot: number, x: number, z: number, rng: Rng): void {
  const y = 1.06;
  const slat = (a: number, b: number, u: number, v: number) => boxC(g, x + a, y, z + b, x + u, y + 0.23, z + v, CEDAR);
  slat(-0.71, -0.42, 0.71, -0.37);
  slat(-0.71, 0.37, 0.71, 0.42);
  for (const u of [-0.7, 0.65]) slat(u, -0.37, u + 0.05, 0.37);
  boxC(g, x - 0.66, y, z - 0.37, x + 0.66, y + 0.145, z + 0.37, slot === 0 ? WHITE : CHAR);
  if (slot === 0) {
    // Salmon, on ice.
    for (const v of [-0.18, 0.17]) {
      const at = (dx: number, dz: number, h: number): V => [x + dx, y + h, z + v + dz];
      for (const d of [-1, 1]) {
        const tint: RGB = d > 0 ? [0.17, 0.308, 0.335] : [0.81, 0.362, 0.211];
        face(g, at(-0.59, 0, 0.18), at(-0.18, 0.128 * d, 0.182), at(0.43, 0, 0.22), at(-0.23, 0, 0.32), UP, tint);
      }
      tri(g, at(0.33, 0, 0.219), at(0.595, -0.143, 0.27), at(0.595, 0.143, 0.27), UP, IRON);
      prism(g, x - 0.375, z + v, 0.026, 0.025, y + 0.243, y + 0.283, 4, IRON);
    }
    return;
  }
  const hues: RGB[] = [[0.657, 0.079, 0.022], [0.452, 0.616, 0.076], [0.848, 0.354, 0.035]];
  const hue = rng.pick(hues);
  for (const side of [-1, 1]) for (let j = 0; j < 4; j++) {
    const u = x - 0.45 + j * 0.3;
    const p = z + side * 0.165;
    if (slot === 3) {
      prism(g, u, p, 0.065, 0.113, y + 0.147, y + 0.56, 5, [0.084, 0.214, 0.011]);
      prism(g, u, p, 0.074, 0.15, y + 0.53, y + rng.range(0.64, 0.86), 5, rng.pick(hues));
      continue;
    }
    const colour = slot === 1 ? hue : slot === 2 ? CEDAR : RED;
    const tint = scaleRgb(colour, rng.range(0.77, 1.18));
    prism(g, u, p, 0.115, 0.144, y + 0.13, y + 0.266, 5, tint, false);
    prism(g, u, p, 0.144, 0.056, y + 0.266, y + 0.345, 5, tint);
  }
}

function shipwright(g: GeoBuilder, art: CreekSigns): void {
  const hull = WORKSHOPS[5]!;
  const x = hull.minX - 0.29, z = rectCZ(hull);
  boxC(g, x + 0.01, 0.73, z - 12.2, x + 0.27, 6.18, z + 12.2, IRON);
  face(art.signs, [x, 0.82, z - 12.1], [x, 0.82, z + 12.1], [x, 6.09, z + 12.1], [x, 6.09, z - 12.1], [-1, 0, 0], WHITE, art.mural);
  for (const u of [-9.6, -3.2, 3.2, 9.6]) {
    boxC(g, x - 0.83, 6.19, z + u - 0.035, x + 0.3, 6.26, z + u + 0.035, IRON);
    boxC(g, x - 1, 6.08, z + u - 0.42, x - 0.68, 6.24, z + u + 0.42, IRON, true);
    block(art.signs, x - 0.94, 6.034, z + u - 0.33, x - 0.74, 6.08, z + u + 0.33, WHITE, art.amber);
  }
}

function table(g: GeoBuilder, x: number, z: number, tone: RGB): void {
  const pole = (r: number, lo: number, hi: number, c: RGB) => prism(g, x, z, r, r, lo, hi, 10, c);
  pole(0.33, CURB_H, 0.25, IRON);
  pole(0.095, 0.24, 0.94, IRON);
  pole(0.74, 0.94, 1.055, CEDAR);
  pole(0.047, 1.055, 3.36, CREAM);
  for (let a = 0; a < 3; a++) {
    const u = x + 1.037 * Math.sin(2 * a * Math.PI / 3), v = z - 1.037 * Math.cos(2 * a * Math.PI / 3);
    prism(g, u, v, 0.12, 0.075, CURB_H, 0.57, 6, IRON);
    prism(g, u, v, 0.21, 0.239, 0.57, 0.65, 8, CEDAR);
  }
  const canopy = (a: number, h: number): V => [x + 1.64 * Math.cos(a * Math.PI / 6), h, z + 1.64 * Math.sin(a * Math.PI / 6)];
  const peak: V = [x, 3.23, z];
  for (let a = 0; a < 12; a++) {
    const tint = a % 2 ? CREAM : tone;
    const l = canopy(a, 2.48), r = canopy(a + 1, 2.48);
    tri(g, l, peak, r, UP, tint);
    tri(g, r, peak, l, [0, -1, 0], scaleRgb(tint, 0.65));
    face(g, l, r, canopy(a + 1, 2.33), canopy(a, 2.33), [l[0] - x, 0, l[2] - z], tint);
  }
}

export function buildKilnMarket(view: CountryView, frame: GeoBuilder, art: CreekSigns): void {
  entrance(view, frame, art);
  shipwright(frame, art);
  const rng = new Rng(20608);
  for (const [x, z] of INLET_TABLES) table(frame, x, z, z < 380 ? [0.02, 0.32, 0.313] : RED);
  KILN_STALLS.forEach((r, slot) => {
    const l = r.minX, end = r.maxX, n = r.minZ, s = r.maxZ;
    const cx = rectCX(r), cz = rectCZ(r);
    view.city.overhangs.add(l - 0.34, n - 0.42, end + 0.34, s + 0.42, 2.63);
    const paint = new THREE.Color(r.colour);
    const tone: RGB = [paint.r, paint.g, paint.b];
    // A counter facing the walking aisle and a stained board wall at the back.
    boxC(frame, l, 0.14, n, end, 1.02, n + 1.38, CHAR);
    boxC(frame, l - 0.06, 1, n - 0.11, end + 0.06, 1.06, n + 1.47, CEDAR, true);
    boxC(frame, l, 0.165, n - 0.084, end, 0.23, n, IRON);
    for (let j = 0; j < 4; j++) {
      boxC(frame, l + 0.11 + j * 1.67, 0.27, n - 0.04, l + 1.67 + j * 1.67, 0.9, n, tone);
      const center = l + 0.896 + j * 1.67;
      display(frame, slot, center, n + 0.63, rng);
      for (const h of [0.32, 0.835]) boxC(frame, center - 0.7, h, n - 0.062, center + 0.7, h + 0.027, n - 0.032, CEDAR);
      // Price cards clipped to the tray rims.
      boxC(frame, center - 0.172, 1.096, n + 0.137, center + 0.172, 1.285, n + 0.224, IRON);
      for (const h of [1.153, 1.212]) boxC(frame, center - 0.1, h, n + 0.127, center + 0.1, h + 0.013, n + 0.138, CREAM);
    }
    for (let j = 0; j < 8; j++) {
      const y = 0.16 + j * 0.302;
      boxC(frame, l, y, s - 0.12, end, y + 0.292, s, scaleRgb(CEDAR, rng.range(0.62, 0.94)));
    }
    // Enamel supplier badge between two shelves of labelled tins.
    const badge = (u: number, h: number): V => [cx - u, h, s - 0.209];
    boxC(frame, cx - 1.05, 0.76, s - 0.2, cx + 1.05, 2.37, s - 0.1, CREAM);
    face(art.signs, badge(-1, 0.81), badge(1, 0.81), badge(1, 2.32), badge(-1, 2.32), [0, 0, -1], WHITE, art.board(slot));
    for (const d of [-1, 1]) {
      const a = cx + d * 2.19;
      boxC(frame, a - 0.98, 1.27, s - 0.59, a + 0.98, 1.37, s - 0.09, CHAR, true);
      for (let j = -2; j <= 2; j++) {
        const x = a + j * 0.36;
        prism(frame, x, s - 0.37, 0.137, 0.137, 1.37, 1.8, 6, j % 2 ? CREAM : tone);
        prism(frame, x, s - 0.37, 0.147, 0.147, 1.8, 1.86, 6, IRON);
      }
    }
    for (const x of [l + 0.09, end - 0.09]) for (const z of [n + 0.09, s - 0.09]) {
      boxC(frame, x - 0.08, 0.1, z - 0.08, x + 0.08, 2.68, z + 0.08, IRON);
    }
    for (const d of [-1, 1]) {
      const eave = cz + d * 2.62;
      for (let j = 0; j < 11; j++) {
        const x = cx - 3.74 + j * 0.68;
        const cloth = j % 2 ? CREAM : tone;
        const a: V = [x, 2.65, eave], b: V = [x + 0.68, 2.65, eave];
        face(frame, a, b, [x + 0.68, 3.51, cz], [x, 3.51, cz], UP, cloth);
        face(frame, a, b, [x + 0.68, 3.51, cz], [x, 3.51, cz], [0, -1, 0], scaleRgb(cloth, 0.61));
        const u: V = [x, 2.43, eave], v: V = [x + 0.68, 2.43, eave];
        face(frame, a, b, v, u, [0, 0, d], cloth);
        tri(frame, u, v, [x + 0.34, 2.29, eave], [0, 0, d], cloth);
      }
      const x = cx + d * 3.74;
      tri(frame, [x, 2.65, cz + 2.62], [x, 2.65, cz - 2.62], [x, 3.51, cz], [d, 0, 0], tone);
      for (const t of [-1, 1]) {
        const u = cx + d * 2 + t * 0.36;
        boxC(frame, u - 0.018, 2.45, n + 0.29, u + 0.018, 2.91, n + 0.33, IRON);
      }
      const u = cx + d * 2;
      boxC(frame, u - 0.48, 2.43, n + 0.19, u + 0.48, 2.52, n + 0.43, IRON);
      block(art.signs, u - 0.42, 2.38, n + 0.23, u + 0.42, 2.44, n + 0.39, WHITE, art.amber);
      strut(frame, [cx + d, 3.2, n - 0.4], [cx + d, 2.58, n + 0.7], 0.056, IRON, UV);
    }
    const p = n - 0.49;
    const at = (dx: number, y: number): V => [cx - dx, y, p];
    boxC(frame, cx - 1.31, 2.29, p + 0.01, cx + 1.31, 3.36, p + 0.12, CREAM, true);
    face(art.signs, at(-1.24, 2.36), at(1.24, 2.36), at(1.24, 3.29), at(-1.24, 3.29), [0, 0, -1], WHITE, art.stall(slot));
  });
}
