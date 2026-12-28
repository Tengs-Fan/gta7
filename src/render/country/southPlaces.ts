// Alder's open-air pool, the working wharves, and the landmark east of Kingsway.
// Short-lived street detail shares the city's near batches. Hulls, rooflines and lettering
// remain visible from the water and the streets above the harbour.
import * as THREE from 'three';
import { CURB_H as G, WATER_Y } from '../../world/constants';
import { ALDER_POOL, POOL_LANE, POOL_LANES } from '../../world/country/westCoast';
import {
  BATH_HOUSE, CANNERY, CRANE, DRY_DOCK, EAST_WHARF, FREIGHT, POOL_FLAGS, POOL_LADDERS, WHARF_HALLS,
} from '../../world/country/southPlaces';
import { frameAt, IDENTITY, type Frame } from '../../world/frame';
import { rectCX, rectCZ } from '../../world/layout';
import { LodBatch } from '../city/kitLod';
import { prism } from '../city/rooftops';
import { tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import type { CountryView } from './index';
import { boxC, face, pitched, tri, type V } from './parts';
import { southArt } from './southArt';

const SIDES = [-1, 1] as const;
const UNIT = [0, 0, 1, 0, 1, 1, 0, 1];
const WHITE: RGB = [0.93, 0.92, 0.85];
const RED: RGB = [0.73, 0.061, 0.03];
const AMBER: RGB = [0.96, 0.48, 0.065];
const ZINC: RGB = [0.34, 0.404, 0.426];
const IRON: RGB = [0.041, 0.069, 0.079];
const STEEL: RGB = [0.105, 0.166, 0.184];
const JADE: RGB = [0.03, 0.38, 0.36];
const BLUE: RGB = [0.019, 0.16, 0.29];
const STONE: RGB = [0.43, 0.42, 0.39];
const BRICK: RGB = [0.35, 0.11, 0.063];
const CEDAR: RGB = [0.55, 0.289, 0.122];

const brace = (g: GeoBuilder, a: V, b: V, w: number, color: RGB) => strut(g, a, b, w, color, UNIT, false);
const wall = (g: GeoBuilder, uv: number[], x: number, y: number, z: number, w: number, h: number, dir = 1) => {
  const a = x - dir * w / 2, b = x + dir * w / 2;
  g.quad(a, y, z, b, y, z, b, y + h, z, a, y + h, z, uv);
};

class Works {
  readonly body = new GeoBuilder(true, false, 'no-uv');
  readonly ink = new GeoBuilder();
  readonly art = southArt();
  readonly details = new LodBatch('no-uv');
  stand(f: Frame): void {
    this.body.stand(f);
    this.ink.stand(f);
    this.details.stand(f);
  }
}

/** Six 75-metre lanes with a wide open swimming area beyond the final rope.
 * The pool sides descend through the sea surface. A swimmer can climb out on every edge. */
function baths({ body: g, art, ink, details }: Works) {
  const { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } = ALDER_POOL;
  const near = details.near;
  details.open(rectCX(ALDER_POOL), rectCZ(ALDER_POOL));
  for (const side of SIDES) {
    const x = side > 0 ? x1 : x0, z = side > 0 ? z1 : z0;
    const strip = (a: number, b: number, lo: number, hi: number, color: RGB) => {
      const u = side > 0 ? a : -b, v = side > 0 ? b : -a;
      boxC(g, x + u, lo, z0, x + v, hi, z1, color);
      boxC(g, x0 - Math.max(b, 0), lo, z + u, x1 + Math.max(b, 0), hi, z + v, color);
    };
    strip(-0.018, 0.12, WATER_Y - 1.5, G, [0.318, 0.746, 0.778]);
    strip(-0.028, 0, -0.52, -0.34, BLUE);
    strip(-0.065, 0.38, G - 0.13, G + 0.038, WHITE);
    strip(0.38, 0.61, G, G + 0.024, JADE);
    strip(0.62, 1.48, G, G + 0.016, [0.67, 0.674, 0.567]);
    for (const lane of POOL_LANES) {
      const a = x - side * 0.031;
      boxC(g, a - 0.006, WATER_Y - 0.18, lane - 0.061, a + 0.006, 0, lane + 0.061, BLUE);
      boxC(g, a - 0.007, -0.31, lane - 0.33, a + 0.007, -0.19, lane + 0.33, BLUE);
    }
    for (const ladder of POOL_LADDERS) for (const d of [-0.32, 0.32]) {
      const p = ladder + d;
      tube(near, [p, -1.64, z - side * 0.27], [p, 0.94, z - side * 0.27], 0.042, 0.042, 6, ZINC);
      tube(near, [p, 0.94, z - side * 0.27], [p, 0.94, z + side * 0.44], 0.042, 0.042, 6, ZINC);
      tube(near, [p, 0.94, z + side * 0.44], [p, G, z + side * 0.44], 0.042, 0.042, 6, ZINC);
      if (d > 0) for (let i = 0; i < 6; i++) {
        const h = -1.45 + i * 0.28;
        boxC(near, p - 0.64, h, z - side * 0.27 - 0.078, p, h + 0.052, z - side * 0.27 + 0.078, WHITE, true);
      }
    }
  }
  for (const [lane, axis] of POOL_LANES.entries()) {
    const z = axis + POOL_LANE / 2, y = WATER_Y + 0.04;
    tube(g, [x0, y, z], [x1, y, z], 0.052, 0.052, 5, lane === POOL_LANES.length - 1 ? AMBER : JADE);
    for (let i = 0; i < 38; i++) {
      const x = x0 + 2 * i;
      tube(near, [x, y, z], [x + 0.95, y, z], 0.077, 0.077, 4, i < 3 || i >= 35 ? RED : WHITE);
    }
  }
  for (const x of POOL_FLAGS) {
    for (const z of [z0 - 0.7, z1 + 0.7]) {
      prism(g, x, z, 0.091, 0.068, G, 4.21, 8, ZINC);
      prism(g, x, z, 0.21, 0.12, G, 0.43, 8, IRON);
    }
    const flag = (v: number, down = 0): V => [x - down * 0.21, 4.12 - 0.63 * Math.sin(v * Math.PI) - down, z0 - 0.7 + (z1 - z0 + 1.4) * v];
    for (let i = 0; i < 32; i++) {
      brace(g, flag(i / 32), flag((i + 1) / 32), 0.036, IRON);
      const cloth = [JADE, WHITE, RED, WHITE][i % 4]!;
      for (const side of SIDES) tri(g, flag((i + 0.14) / 32), flag((i + 0.86) / 32), flag((i + 0.42) / 32, 0.61), [side, 0, 0], cloth);
    }
  }

  // The ticket window and changing-room screens are under one seaward canopy.
  const r = BATH_HOUSE, x = rectCX(r), z = r.maxZ;
  boxC(g, r.minX, G, r.minZ, r.maxX, r.h, r.maxZ, CEDAR);
  boxC(g, r.minX - 0.52, r.h, r.minZ - 0.35, r.maxX + 0.52, r.h + 0.26, z + 1.7, BLUE, true);
  for (const s of SIDES) {
    const u = x + 7.42 * s;
    boxC(g, u - 0.88, G, z, u + 0.88, 2.58, z + 0.08, JADE);
    for (let i = 0; i < 18; i++) {
      const h = 0.5 + i * 0.1;
      boxC(near, u - 0.69, h, z + 0.08, u + 0.69, h + 0.044, z + 0.148, BLUE);
    }
  }
  wall(ink, art.glass, x, 1.18, z + 0.04, 10.8, 1.44);
  boxC(g, x - 5.69, 1.06, z, x + 5.69, 1.18, z + 0.46, WHITE, true);
  boxC(g, x - 6, 2.64, z, x + 6, 3.93, z + 0.09, BLUE);
  for (let i = 0; i < 22; i++) {
    const a = x - 5.87 + i * 0.534;
    face(g, [a, 2.81, z + 1.49], [a + 0.535, 2.81, z + 1.49], [a + 0.535, 3.61, z + 0.11],
      [a, 3.61, z + 0.11], [0, 1, 1], i % 2 ? JADE : WHITE);
    boxC(g, a, 2.61, z + 1.43, a + 0.535, 2.81, z + 1.49, i % 2 ? JADE : WHITE);
  }
  const end = r.minX, u = rectCZ(r);
  for (const a of SIDES) {
    const e = a < 0 ? end : r.maxX;
    boxC(g, e - 0.1, G, r.minZ, e + 0.1, 0.47, z, BLUE);
    for (let j = 0; j < 18; j++) {
      const v = r.minZ + j * 0.45;
      boxC(near, e - 0.05, G, v, e + 0.05, r.h, v + 0.056, scaleRgb(CEDAR, 0.55));
    }
  }
  boxC(g, end - 0.1, 1.56, u - 3.46, end, 2.96, u + 3.46, BLUE);
  face(ink, [end - 0.109, 1.68, u - 3.4], [end - 0.109, 1.68, u + 3.4], [end - 0.109, 2.84, u + 3.4],
    [end - 0.109, 2.84, u - 3.4], [-1, 0, 0], WHITE, art.shortSign);
  boxC(g, x - 6.12, 3.94, rectCZ(r) - 0.12, x + 6.12, 5.8, rectCZ(r) + 0.12, BLUE);
  for (const s of SIDES) {
    wall(ink, art.sign, x, 4.38, rectCZ(r) + s * 0.13, 12.08, 1.32, s);
  }
}

/** The foot of Cooper is a pedestrian street. Pin each span of lamps and marine
 * pennants to the shop cornices so the whole pavement remains clear. */
function cooper({ details, body: g, ink, art }: Works) {
  details.open(-3638, 810);
  const colors = [JADE, WHITE, AMBER, RED, BLUE];
  for (const [row, z] of [789, 801, 820, 832].entries()) {
    const span = (v: number, drop = 0): V => [-3653 + 30 * v, 5.46 - 3.41 * v * (1 - v) - drop, z + v * 1.82];
    for (let i = 0; i < 18; i++) {
      const [x, y, t] = span((i + 0.5) / 18);
      brace(g, span(i / 18), span((i + 1) / 18), 0.038, IRON);
      if (i % 3 === 0) {
        boxC(details.near, x - 0.05, y - 0.23, t - 0.05, x + 0.05, y + 0.02, t + 0.05, IRON, true);
        for (const dir of SIDES) wall(ink, art.lamp, x, y - 0.38, t + dir * 0.048, 0.19, 0.19, dir);
      } else for (const dir of SIDES) {
        tri(g, span((i + 0.17) / 18), span((i + 0.83) / 18), [x - 0.14, y - 0.86, t + 0.12], [0, 0, dir], colors[(row + i) % colors.length]!);
      }
    }
  }
}

/** Free-standing enamel channels on a riveted frame. Readable on the way out of
 * town and on the water side, with the same A in both directions. */
function letterMast(w: Works) {
  const { body: g, ink, art, details } = w;
  const { frame, pitch: d, base } = EAST_WHARF;
  const near = details.near;
  details.open(0, 0);
  const cell = (char: string, x: number, y: number, other: string) => {
    const h = d * 0.49;
    boxC(g, x - h, y - h, -0.36, x + h, y + h, 0.36, IRON, true);
    for (const side of SIDES) {
      wall(ink, art.letter(side > 0 ? char : other), x, y - h + 0.054, side * 0.384, 2 * h - 0.108, 2 * h - 0.108, side);
      for (const rim of SIDES) {
        const a = x + rim * (h - 0.041);
        boxC(near, a - 0.044, y - h, side * 0.37 - 0.082, a + 0.044, y + h, side * 0.37 + 0.082, ZINC, true);
      }
    }
  };
  for (const s of SIDES) {
    const u = s * 1.04;
    boxC(g, u - 0.47, G, -0.59, u + 0.47, 1.05, 0.59, STONE);
    boxC(g, u - 0.31, 1.05, -0.37, u + 0.31, 1.26, 0.37, IRON);
    boxC(g, u - 0.2, 1.26, -0.24, u + 0.2, base, 0.24, STEEL);
    for (const flange of [-0.26, 0.26]) boxC(g, u - 0.28, 1.23, flange - 0.04, u + 0.28, base, flange + 0.04, IRON);
    for (const z of [-0.36, 0.36]) prism(near, u + s * 0.22, z, 0.064, 0.064, 1.24, 1.36, 6, ZINC);
    brace(g, [s * 1.34, base + 3.6, 0], [s * (2.5 * d - 0.91), base + 2 * d, 0], 0.21, STEEL);
  }
  for (let i = 0; i < 5; i++) {
    const y = 1.44 + 1.47 * i, u = i % 2 ? 0.91 : -0.91;
    brace(g, [u, y, 0], [-u, y + 1.48, 0], 0.15, STEEL);
    cell('WHARF'[i]!, (i - 2) * d, base + 2.5 * d, 'WHARF'[4 - i]!);
  }
  for (const i of [0, 2, 3]) cell('EAST'[i]!, 0, base + (3.5 - i) * d, 'EAST'[i]!);
  w.stand(frame);
}

function hall(w: Works, r: typeof DRY_DOCK | typeof CANNERY) {
  const { body: g, ink, art, details } = w;
  details.open(0, 0);
  const near = details.near;
  const { minX, minZ, maxX, maxZ, eaves, h, bays, frame } = r;
  const fish = r === CANNERY, width = maxX - minX, step = width / bays;
  const paint = fish ? BRICK : [0.26, 0.395, 0.417] as const;
  boxC(g, minX, G, minZ, maxX, eaves, maxZ, paint);
  for (let i = 0; i < bays; i++) {
    const a = minX + i * step, b = a + step, x = (a + b) / 2;
    pitched(g, { minX: a, minZ, maxX: b, maxZ }, eaves, h, false, 0.36, STEEL, scaleRgb(paint, 1.52));
    boxC(g, x - 0.22, h - 0.18, minZ - 0.36, x + 0.22, h + 0.24, maxZ + 0.36, ZINC);
    // Loading doors, clerestories and corner guards.
    const half = step * 0.38;
    boxC(g, x - half - 0.27, G, maxZ, x + half + 0.27, 5.58, maxZ + 0.14, IRON);
    wall(ink, art.door, x, G, maxZ + 0.155, half * 2, 5.12);
    wall(ink, art.number((fish ? 2 : 0) + i), x, 2.58, maxZ + 0.18, 1.47, 1.71);
    wall(ink, art.glass, x, 6.53, maxZ + 0.048, step - 1.08, 2.5);
    if (!fish) wall(ink, art.glass, x, 6.53, minZ - 0.048, step - 1.08, 2.5, -1);
    for (const side of SIDES) {
      const post = x + (half + 0.39) * side;
      prism(near, post, maxZ + 0.45, 0.135, 0.135, G, 1.4, 8, AMBER);
      prism(near, post, maxZ + 0.45, 0.14, 0.14, 1.01, 1.18, 8, IRON);
      brace(g, [x - step * 0.5 * side, eaves, maxZ + 0.22], [x, h, maxZ + 0.22], 0.22, WHITE);
    }
    for (let j = 1; j < 6; j++) {
      const u = a + j * step / 6;
      const y = eaves + (1 - Math.abs(2 * j / 6 - 1)) * (h - eaves);
      boxC(near, u - 0.036, eaves, maxZ, u + 0.036, y, maxZ + 0.07, ZINC);
    }
    // Every roll-up has a yellow box, open to the traffic lane.
    for (const side of SIDES) {
      const p = x + side * (half + 0.66);
      boxC(near, p - 0.055, G + 0.013, maxZ + 1, p + 0.055, G + 0.02, maxZ + 3.44, AMBER);
      for (let j = 0; j < 4; j++) {
        const q = maxZ + 1.02 + j * 0.54;
        const paint = (u: number, v: number): V => [p + side * u, G + 0.021, q + v];
        face(near, paint(0, 0), paint(0.54, 0.29), paint(0.54, 0.46), paint(0, 0.17), [0, 1, 0], AMBER);
      }
    }
    // Paired extraction vents and rain caps catch the skyline between the ridges.
    for (const v of [-0.54, 0.32]) {
      prism(g, x + 1.84, maxZ * v, 0.49, 0.49, h - 1.36, h + 0.61, 8, ZINC);
      prism(g, x + 1.84, maxZ * v, 0.68, 0.39, h + 0.54, h + 0.89, 8, IRON);
    }
  }
  for (let i = 0; i <= bays; i++) {
    const x = minX + step * i;
    boxC(g, x - 0.22, G, maxZ - 0.2, x + 0.22, eaves + 0.05, maxZ + 0.28, scaleRgb(paint, 1.6));
    boxC(g, x - 0.31, G, maxZ - 0.29, x + 0.31, 1.05, maxZ + 0.37, STONE);
  }
  for (const side of SIDES) {
    const x = maxX * side;
    boxC(g, x - 0.17, G, minZ, x + 0.17, 0.9, maxZ, STONE);
    const n = Math.round((maxZ - minZ) / 7.8);
    const d = (maxZ - minZ) / n;
    for (let i = 0; i < n; i++) {
      const z = minZ + i * d, a = z + 0.38, b = z + d - 0.38;
      const u = x + side * 0.04;
      face(ink, [u, 5.2, a], [u, 5.2, b], [u, 8.82, b], [u, 8.82, a], [side, 0, 0], WHITE, art.glass);
      boxC(g, x - 0.18, G, z - 0.23, x + 0.18, eaves, z + 0.23, scaleRgb(paint, 1.4));
      boxC(g, x - 0.21, 5, a, x + 0.21, 5.19, b, STONE);
    }
  }
  boxC(g, minX - 0.16, 5.73, maxZ, maxX + 0.16, 6.13, maxZ + 1.32, STEEL, true);
  const sign = fish ? art.cannery : art.ship, y = eaves - 1.32;
  boxC(g, -7.76, y, maxZ + 0.26, 7.76, y + 2.7, maxZ + 0.53, IRON, true);
  wall(ink, sign, 0, y + 0.08, maxZ + 0.54, 15.28, 2.54);
  if (fish) {
    wall(ink, art.painting, 0, 0.58, minZ - 0.031, width - 1.44, eaves - 1.02, -1);
    for (const x of [-24, -12, 0, 12, 24]) {
      boxC(g, x - 0.07, eaves - 0.38, minZ - 1.27, x + 0.07, eaves - 0.25, minZ, IRON, true);
      boxC(g, x - 0.57, eaves - 0.53, minZ - 1.4, x + 0.57, eaves - 0.23, minZ - 1.08, ZINC, true);
      face(ink, [x - 0.51, eaves - 0.54, minZ - 1.38], [x + 0.51, eaves - 0.54, minZ - 1.38],
        [x + 0.51, eaves - 0.54, minZ - 1.1], [x - 0.51, eaves - 0.54, minZ - 1.1], [0, -1, 0], WHITE, art.lamp);
    }
  }
  w.stand(frame);
}

// Alternating doors, weathered corner posts and narrow ribs on 40-foot freight boxes.
function containers({ body: g, details }: Works) {
  const colors: RGB[] = [BRICK, STEEL, JADE, RED, [0.16, 0.26, 0.44], [0.59, 0.39, 0.11]];
  for (const [n, r] of FREIGHT.entries()) {
    const { minX, minZ, maxX, maxZ } = r;
    const near = details.near;
    details.open(rectCX(r), rectCZ(r));
    for (let k = 0; k < r.count; k++) {
      const y = G + k * 2.6, paint = colors[(n * 5 + k * 3) % colors.length]!;
      boxC(g, minX, y, minZ, maxX, y + 2.59, maxZ, paint);
      for (const side of SIDES) {
        const z = side < 0 ? minZ : maxZ, x = side < 0 ? minX : maxX;
        const rib = scaleRgb(paint, 1.38);
        boxC(g, minX, y + 2.41, z - 0.045, maxX, y + 2.59, z + 0.045, rib);
        for (let j = 0; j < 23; j++) {
          const a = minX + 0.25 + j * 0.52, b = a + 0.23;
          const v = z + side * 0.07;
          face(near, [a, y + 0.14, z], [a + 0.068, y + 0.14, v], [a + 0.068, y + 2.42, v], [a, y + 2.42, z], [-1, 0, side], rib);
          face(near, [a + 0.068, y + 0.14, v], [b, y + 0.14, v], [b, y + 2.42, v], [a + 0.068, y + 2.42, v], [0, 0, side], rib);
        }
        for (const d of [-0.92, -0.28, 0.28, 0.92]) {
          const t = rectCZ(r) + d;
          boxC(near, x - 0.056, y + 0.11, t - 0.033, x + 0.056, y + 2.46, t + 0.033, ZINC);
        }
      }
    }
  }
}

// A cargo derrick straddles the short southern finger. Both working cables
// stay above the shipping channel, leaving a clear line to the harbour.
function crane({ body: g, ink, art, details }: Works) {
  const { x, z, foot, platform: h } = CRANE;
  const near = details.near;
  details.open(x, z);
  for (const s of SIDES) {
    for (const t of SIDES) {
      const a = x + s * foot, b = z + t * foot;
      boxC(g, a - 0.63, G, b - 0.63, a + 0.63, 1.01, b + 0.63, IRON);
      boxC(g, a - 0.44, 1.01, b - 0.44, a + 0.44, h, b + 0.44, RED);
      boxC(g, a - 0.45, 2.22, b - 0.45, a + 0.45, 2.68, b + 0.45, WHITE);
      brace(g, [a, h - 4.46, b], [x, h, b], 0.52, RED);
      brace(g, [a, h - 4.46, b], [a, h, z], 0.52, RED);
      for (const y of [1.17, 5.47]) boxC(near, a - 0.49, y, b - 0.49, a + 0.49, y + 0.17, b + 0.49, BRICK);
    }
    const edge = z + 4.67 * s;
    for (let i = -4; i <= 4; i++) {
      boxC(near, x + i - 0.046, h + 0.75, edge - 0.04, x + i + 0.046, h + 2.05, edge + 0.04, AMBER);
    }
    for (const y of [h + 1.48, h + 2.02]) boxC(g, x - 4.1, y, edge - 0.05, x + 4.1, y + 0.09, edge + 0.05, AMBER);
  }
  boxC(g, x - 5, h, z - 5, x + 5, h + 0.8, z + 5, RED, true);
  prism(g, x, z, 3.82, 3.5, h + 0.79, h + 2.56, 12, IRON);
  // The upper works turn on the bearing, independent of the four legs.
  g.stand(IDENTITY);
  ink.stand(IDENTITY);
  boxC(g, x - 7.1, h + 2.56, z - 2.86, x + 4.35, h + 3.54, z + 2.86, RED, true);
  boxC(g, x - 6.69, h + 3.51, z - 2.46, x - 1.93, h + 7.73, z + 2.46, BRICK);
  for (let i = 0; i < 7; i++) {
    const y = h + 4.5 + i * 0.36;
    boxC(g, x - 6.79, y, z - 1.75, x - 6.69, y + 0.16, z + 1.75, IRON, true);
  }
  for (const s of SIDES) {
    const v = z + s * 2.46;
    boxC(g, x - 6.76, h + 7.61, v - 0.12, x - 1.88, h + 7.89, v + 0.12, WHITE);
    boxC(g, x - 6.76, h + 4, v - 0.12, x - 1.88, h + 4.46, v + 0.12, AMBER);
    wall(ink, art.ship, x - 4.28, h + 5.23, v + s * 0.035, 4.56, 1.15, s);
  }
  boxC(g, x + 0.41, h + 3.51, z + 1.91, x + 4.1, h + 6.81, z + 4.06, AMBER, true);
  wall(ink, art.glass, x + 2.31, h + 4.72, z + 4.08, 3.21, 1.72);
  for (const side of SIDES) {
    const a = z + side * 1.63;
    brace(g, [x - 5.1, h + 6.61, a], [x - 2, h + 15, a], 0.53, RED);
    brace(g, [x + 2, h + 3.26, a], [x - 2, h + 15, a], 0.47, RED);
    brace(g, [x - 2, h + 15, a], [x + 24, h + 9.72, a], 0.093, IRON);
    const chord = (i: number, upper: boolean): V => [x + 2.1 + i * 3, h + 3.76 + i * 0.47 + (upper ? 2.34 : 0), a];
    brace(g, [x + 2, h + 3.18, a], chord(0, true), 0.43, RED);
    brace(g, chord(8, false), chord(8, true), 0.31, RED);
    for (const top of [true, false]) brace(g, chord(0, top), chord(8, top), 0.36, RED);
    for (let i = 0; i < 8; i++) brace(g, chord(i, !!(i % 2)), chord(i + 1, !(i % 2)), 0.26, RED);
    const end = x + 24.52;
    brace(g, [end, h + 7.21, a], [end, h - 3.14, z + side * 0.42], 0.081, IRON);
  }
  for (const i of [1, 3, 5, 7]) {
    const u = x + 2.1 + 3 * i, v = h + 3.76 + i * 0.47;
    brace(g, [u, v, z - 1.63], [u, v, z + 1.63], 0.14, RED);
  }
  for (const y of [h + 7.54, h + 9.86]) boxC(g, x + 25.75, y, z - 1.72, x + 26.22, y + 0.25, z + 1.72, RED, true);
  boxC(g, x - 2.39, h + 14.56, z - 1.9, x - 1.61, h + 15.44, z + 1.9, RED, true);
  boxC(g, x + 23.84, h - 3.96, z - 0.73, x + 25.22, h - 3.14, z + 0.73, AMBER, true);
  const upper = frameAt(x, z, x, z, CRANE.boomAngle);
  g.stand(upper);
  ink.stand(upper);
}

export function buildSouthPlaces(view: CountryView): void {
  const w = new Works();
  baths(w);
  cooper(w);
  containers(w);
  crane(w);
  w.stand(IDENTITY);
  letterMast(w);
  const overhangs = view.city.overhangs;
  for (const r of WHARF_HALLS) {
    hall(w, r);
    overhangs.add(r.minX, r.maxZ, r.maxX, r.maxZ + 1.32, 5.73, r.frame);
  }
  overhangs.add(BATH_HOUSE.minX, BATH_HOUSE.maxZ, BATH_HOUSE.maxX, BATH_HOUSE.maxZ + 1.7, BATH_HOUSE.h);
  overhangs.add(BATH_HOUSE.minX + 3, BATH_HOUSE.maxZ, BATH_HOUSE.maxX - 3, BATH_HOUSE.maxZ + 1.49, 2.61);
  overhangs.add(CRANE.x - 5, CRANE.z - 5, CRANE.x + 5, CRANE.z + 5, CRANE.platform);
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.09 });
  view.add(w.body.build(), paint, { name: 'southbank-works', shadow: true });
  view.addLod(w.details, paint, 'southbank-fittings');
  const map = w.art.atlas.texture(), emissiveMap = w.art.atlas.texture(true);
  const enamel = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, roughness: 0.71 });
  view.city.kitTextures.push(map, emissiveMap);
  view.city.materials.signs.push(enamel);
  view.add(w.ink.build(), enamel, { name: 'southbank-enamel' });
  if (view.software) return;
  const glow = view.city.wet.fixtures;
  glow.push({ x: EAST_WHARF.x, z: EAST_WHARF.z, y: EAST_WHARF.base + 4.3, nx: -1, nz: 0, size: 2.5, color: [0.93, 0.52, 0.23] });
  glow.push({ x: rectCX(BATH_HOUSE), z: BATH_HOUSE.maxZ, y: 3.28, nx: 0, nz: 1, size: 1.08, color: [0.23, 0.62, 0.64] });
}
