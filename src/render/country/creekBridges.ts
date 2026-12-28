// Two different generations of crossing. The older bridge has a pair of
// carved gateways and a steel through truss. The viaduct stays low and open
// so the water and the science pavilion are visible over its handrails.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import {
  CREEK_CHANNEL, CREEK_HALF, CREEK_NORTH, CREEK_SLAB, CREEK_SOUTH, CREEK_STEP,
  CREEK_X, GULL_ARCH, GULL_PANELS, GULL_PORTALS, GULL_X, ORCA_X, creekHeight, gullJoint,
} from '../../world/country/creekBridges';
import { PARAPET_H, PARAPET_T } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import type { CreekSigns } from './creekSigns';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const UP: V = [0, 1, 0];
const WHITE: RGB = [1, 1, 1];
const SEAL: RGB = [0.067, 0.088, 0.097];
const LIMESTONE: RGB = [0.94, 0.823, 0.64];
const SHADE: RGB = [0.45, 0.46, 0.419];
const BRASS: RGB = [0.72, 0.375, 0.118];
const PATINA: RGB = [0.052, 0.256, 0.22];
const RIB: RGB = [0.082, 0.37, 0.303];
const GREEN: RGB = [0.025, 0.125, 0.12];
const BLUE: RGB = [0.055, 0.168, 0.233];
const ALLOY: RGB = [0.532, 0.644, 0.69];
const WAVE: RGB = [0.059, 0.543, 0.568];
const NO_UV = texel(0, 0);

// Stencilled bike and an arrow pointing in the direction of travel.
function cycle(g: GeoBuilder, x: number, z: number, dir: number): void {
  const at = (u: number, v: number): V => [x + dir * u, creekHeight(z + dir * v) + CURB_H + 0.017, z + dir * v];
  const mark = (ax: number, az: number, bx: number, bz: number, w = 0.072) => {
    const h = 0.5 * w / Math.hypot(ax - bx, az - bz);
    const u = h * (bz - az), v = h * (ax - bx);
    face(g, at(ax + u, az + v), at(bx + u, bz + v), at(bx - u, bz - v), at(ax - u, az - v), UP, WHITE);
  };
  for (const u of [-0.415, 0.415]) {
    const rim = (i: number, r: number) => at(u + r * Math.cos(i * Math.PI / 6), 0.46 + r * Math.sin(i * Math.PI / 6));
    for (let j = 0; j < 12; j++) face(g, rim(j, 0.2), rim(j, 0.27), rim(j + 1, 0.27), rim(j + 1, 0.2), UP, WHITE);
  }
  mark(-0.415, 0.46, -0.17, 0.02);
  mark(-0.415, 0.46, 0, 0.46);
  mark(-0.19, -0.07, 0, 0.46);
  mark(-0.16, 0.08, 0.245, 0.08);
  mark(0, 0.46, 0.245, 0.08);
  mark(0.415, 0.46, 0.2, -0.15);
  mark(0.18, -0.15, 0.37, -0.15);
  mark(-0.3, -0.07, -0.06, -0.07);
  for (const side of [-1, 1]) mark(0.42 * side, -0.62, 0, -1.12, 0.14);
}

// The asphalt is continuous with the city streets. Its two-metre section
// planes also locate the kerb lips, cycle lanes, handrails and underside.
function deck(view: CountryView, stone: GeoBuilder, steel: GeoBuilder, art: CreekSigns, cx: number): void {
  const old = cx === GULL_X;
  const edgeColour = old ? PATINA : BLUE;
  const paint: RGB = old ? [0.1, 0.38, 0.236] : [0.062, 0.4, 0.33];
  const { minZ: north, maxZ: south } = CREEK_CHANNEL;
  const left = cx - CREEK_HALF, right = cx + CREEK_HALF;
  for (let z = CREEK_NORTH; z < CREEK_SOUTH; z += CREEK_STEP) {
    const end = z + CREEK_STEP;
    const a = creekHeight(z), b = creekHeight(end);
    const open = z >= north && z < south;
    const strip = (x: number, h: number, u: number, k: number, out: V, tint: RGB) => {
      const l = (x === u ? a + h : x) / 3;
      const r = (x === u ? a + k : u) / 3;
      face(stone, [x, a + h, z], [x, b + h, end], [u, b + k, end], [u, a + k, z], out, tint,
        [l, z / 3, l, end / 3, r, end / 3, r, z / 3]);
    };
    if (open) {
      strip(left, -CREEK_SLAB, right, -CREEK_SLAB, [0, -1, 0], [0.43, 0.48, 0.47]);
      view.city.overhangs.add(left, z, right, end, Math.min(a, b) - CREEK_SLAB);
      if (z % 6 === 0) boxC(steel, left, a - CREEK_SLAB - 0.11, z - 0.1, right, a - CREEK_SLAB + 0.05, z + 0.1, edgeColour, true);
    }
    for (const d of [-1, 1]) {
      const kerb = cx + d * 5, edge = cx + d * CREEK_HALF;
      const outward: V = [d, 0, 0];
      strip(kerb, -0.025, kerb, CURB_H, [-d, 0, 0], WHITE);
      strip(kerb, CURB_H, edge, CURB_H, UP, old ? LIMESTONE : WHITE);
      const cycleY = CURB_H + 0.006;
      strip(kerb + d * 0.19, cycleY, kerb + d * 1.86, cycleY, UP, paint);
      strip(kerb + d * 1.86, cycleY, kerb + d * 1.96, cycleY, UP, WHITE);
      if (open) strip(edge, CURB_H, edge, -CREEK_SLAB, outward, old ? SHADE : ALLOY);
      else face(stone, [edge, -0.15, z], [edge, a + CURB_H, z], [edge, b + CURB_H, end], [edge, -0.15, end],
        outward, old ? LIMESTONE : ALLOY, [z / 3, 0, z / 3, a / 3, end / 3, b / 3, end / 3, 0]);
      const post = edge - d * PARAPET_T / 2;
      const h = CURB_H + PARAPET_H;
      const bar = (x: number, y: number, w: number, tint: RGB) =>
        strut(steel, [x, a + y, z], [x, b + y, end], w, tint, NO_UV, false);
      boxC(steel, post - 0.07, a + CURB_H, z - 0.07, post + 0.07, a + h, z + 0.07, edgeColour);
      bar(post, h - 0.04, 0.13, old ? RIB : ALLOY);
      bar(post, 0.64, 0.058, edgeColour);
      bar(post, 0.26, 0.18, edgeColour);
      if (old) {
        if (open) {
          bar(edge, -0.342, 0.35, GREEN);
          if (z % 8 === 2) {
            const lamp = edge + d * 0.18;
            block(art.signs, lamp - 0.056, a - 0.42, z - 0.31, lamp + 0.056, a - 0.25, z + 0.31, WHITE, art.amber);
          }
        }
        continue;
      }
      // Inverted pairs of stays incline towards the water on the new crossing.
      const stay = z % 4 === 0;
      strut(steel, [post - 0.068 * d, a + (stay ? 0.29 : 1.1), z],
        [post - 0.068 * d, b + (stay ? 1.1 : 0.29), end], 0.073, ALLOY, NO_UV, false);
      if (open) {
        bar(edge, -0.146, 0.34, BLUE);
        bar(edge + d * 0.16, -0.245, 0.104, WAVE);
        strut(art.signs, [edge + d * 0.178, a - 0.054, z], [edge + d * 0.178, b - 0.054, end], 0.06, WHITE, art.turquoise, false);
      }
    }
  }
  for (const d of [-1, 1]) {
    const z = d < 0 ? north : south;
    const h = creekHeight(z) - CREEK_SLAB;
    face(stone, [left, -0.2, z], [right, -0.2, z], [right, h, z], [left, h, z], [0, 0, -d], SHADE,
      [0, 0, 6, 0, 6, h / 3, 0, h / 3]);
    for (const edge of [left, right]) {
      // Fenders and a harbour light on either bank. Red on the starboard
      // (south) side for skippers returning from the open strait.
      const x = edge + Math.sign(edge - cx) * 0.05;
      const y = creekHeight(z);
      boxC(steel, x - 0.22, 0, z - 0.35, x + 0.22, y, z + 0.35, SEAL);
      block(art.signs, x - 0.24, y - 0.46, z - 0.28, x + 0.24, y - 0.18, z + 0.28, WHITE, d > 0 ? art.red : art.green);
    }
    for (const where of [273, 326, 379]) cycle(steel, cx + d * 6, where, d);
  }
}

// A pair of stepped lantern towers flanks a shallow limestone arch. The
// undercut ribs have their own soffits so the gateway reads from a car below.
function gateway(stone: GeoBuilder, steel: GeoBuilder, art: CreekSigns, z: number): void {
  const cx = GULL_X;
  const deck = creekHeight(z);
  for (const d of [-1, 1]) {
    const x = cx + 9.8 * d;
    const plinth = (w: number, depth: number, lo: number, hi: number, tone: RGB) =>
      boxC(stone, x - w, lo, z - depth, x + w, hi, z + depth, tone, true);
    plinth(1.26, 1.96, -0.2, deck + 0.39, SHADE);
    plinth(1.21, 1.88, deck + 0.39, 5.4, LIMESTONE);
    plinth(1.26, 1.96, 5.4, 5.63, SHADE);
    plinth(1.14, 1.81, 5.63, 19.42, LIMESTONE);
    plinth(1.26, 1.91, 17.68, 17.93, SHADE);
    plinth(1.33, 1.94, 18, 18.27, LIMESTONE);
    plinth(1.19, 1.77, 19.32, 19.71, SHADE);
    plinth(1.27, 1.84, 19.71, 19.97, LIMESTONE);
    plinth(0.99, 1.58, 19.97, 22.71, GREEN);
    plinth(1.14, 1.71, 22.71, 22.92, LIMESTONE);
    plinth(0.93, 1.49, 22.93, 23.2, BRASS);
    plinth(0.73, 1.28, 23.2, 23.56, PATINA);
    plinth(0.48, 1.03, 23.56, 23.83, GREEN);
    // Flutes and the three narrow lit panes below the copper cap.
    for (const side of [-1, 1]) {
      const zz = z + side * 1.85;
      for (const u of [-0.98, -0.59, 0.59, 0.98]) {
        boxC(stone, x + u - 0.068, 5.6, zz - 0.09, x + u + 0.068, 17.7, zz + 0.09, LIMESTONE);
      }
      const panel = z + side * 1.815;
      boxC(steel, x - 0.36, 7.6, panel - 0.033, x + 0.36, 17.38, panel + 0.033, GREEN);
      for (const u of [-0.29, 0, 0.29]) {
        const h = Math.abs(u) * 4;
        block(art.signs, x + u - 0.054, 8 + h, zz - 0.042, x + u + 0.054, 17.1 - h, zz + 0.042, WHITE, art.amber);
      }
      for (const u of [-0.535, 0, 0.535]) {
        const p = z + side * 1.58;
        block(art.signs, x + u - 0.185, 20.28, p - 0.016, x + u + 0.185, 22.4, p + 0.016, WHITE, art.amber);
      }
      const p = x + side * 0.99;
      for (const u of [-1.05, -0.35, 0.35, 1.05]) {
        block(art.signs, p - 0.016, 20.28, z + u - 0.24, p + 0.016, 22.4, z + u + 0.24, WHITE, art.amber);
      }
      for (const u of [-1.26, -0.66, 0.66, 1.26]) {
        const p = x + side * 1.13;
        boxC(stone, p - 0.12, 5.61, z + u - 0.12, p + 0.12, 17.72, z + u + 0.12, LIMESTONE);
      }
    }
    const edge = x + d * 1.165;
    // Recessed vertical shadow line on the long seaward faces.
    boxC(steel, edge - 0.03, 6.71, z - 0.42, edge + 0.03, 16.91, z + 0.42, SHADE);
    block(art.signs, edge - 0.046, 7.28, z - 0.12, edge + 0.046, 16.35, z + 0.12, WHITE, art.amber);
  }

  const back = z - 0.92, front = z + 0.92;
  for (let j = 1; j < GULL_ARCH.length; j++) {
    const { x: l, y: a } = GULL_ARCH[j - 1]!, { x: r, y: b } = GULL_ARCH[j]!;
    const u = l - cx, v = r - cx;
    face(stone, [l, a, back], [r, b, back], [r, b, front], [l, a, front], [0, -1, 0], SHADE);
    for (const d of [-1, 1]) {
      const p = z + d * 0.92;
      face(stone, [l, a, p], [r, b, p], [r, 15.38, p], [l, 15.38, p], [0, 0, d], LIMESTONE,
        [u / 3, a / 3, v / 3, b / 3, v / 3, 5.13, u / 3, 5.13]);
      const lip = p + d * 0.06;
      strut(steel, [l, a + 0.095, lip], [r, b + 0.095, lip], 0.23, GREEN, NO_UV, false);
      strut(art.signs, [l, a + 0.35, lip], [r, b + 0.35, lip], 0.064, WHITE, art.amber, false);
    }
  }
  boxC(stone, cx - 8.84, 15.38, z - 1.08, cx + 8.84, 15.71, z + 1.08, LIMESTONE, true);
  boxC(steel, cx - 8.8, 15.71, z - 1.04, cx + 8.8, 15.82, z + 1.04, GREEN, true);
  boxC(steel, cx - 6.6, 13.39, z - 1.01, cx + 6.6, 14.98, z + 1.01, BRASS, true);
  for (const d of [-1, 1]) {
    const p = z + d * 1.03;
    face(art.signs, [cx - d * 6.49, 13.49, p], [cx + d * 6.49, 13.49, p], [cx + d * 6.49, 14.88, p], [cx - d * 6.49, 14.88, p], [0, 0, d], WHITE, art.gull);
    // A bronze gull in silhouette, visible in both directions.
    for (const sign of [-1, 1]) {
      const at = (u: number, y: number): V => [cx + u * sign, y, z + d * 0.14];
      face(steel, at(0, 15.78), at(1.52, 16.89), at(1.52, 17.41), at(0, 16.36), [0, 0, d], BRASS);
      tri(steel, at(1.52, 16.89), at(3.98, 16.62), at(1.52, 17.41), [0, 0, d], BRASS);
      strut(steel, at(0, 16.36), at(1.52, 17.41), 0.08, LIMESTONE, NO_UV, false);
      strut(steel, at(1.52, 17.41), at(3.98, 16.62), 0.08, LIMESTONE, NO_UV, false);
    }
  }
}

// The curved chord bears on the two portals. Exposed gussets, lighter
// flange plates and cross ties keep the geometry readable in silhouette.
function truss(steel: GeoBuilder, art: CreekSigns): void {
  for (const d of [-1, 1]) {
    for (let j = 0; j < GULL_PANELS; j++) {
      const a = gullJoint(d, j, true), b = gullJoint(d, j + 1, true);
      const bottom = gullJoint(d, j, false);
      const off = ([x, y, z]: V, h: number): V => [x, y + h, z];
      strut(steel, a, b, 0.59, PATINA, NO_UV, false);
      strut(steel, off(a, 0.32), off(b, 0.32), 0.156, RIB, NO_UV, false);
      strut(steel, bottom, gullJoint(d, j + 1, false), 0.43, GREEN, NO_UV, false);
      strut(steel, j % 2 ? bottom : a, gullJoint(d, j + 1, j % 2 === 1), 0.3, PATINA, NO_UV, false);
      const rim = a[0] + d * 0.32;
      strut(art.signs, [rim, a[1] - 0.04, a[2]], [rim, b[1] - 0.04, b[2]], 0.079, WHITE, art.amber, false);
      if (j === 0) continue;
      const [x, y, z] = a;
      boxC(steel, x - 0.067, bottom[1], z - 0.235, x + 0.067, y, z + 0.235, GREEN);
      for (const side of [-1, 1]) {
        const p = z + side * 0.235;
        boxC(steel, x - 0.2, bottom[1], p - 0.05, x + 0.2, y, p + 0.05, PATINA);
      }
      boxC(steel, x - 0.23, y - 0.68, z - 0.66, x + 0.23, y + 0.03, z + 0.66, RIB, true);
      boxC(steel, x - 0.25, bottom[1] - 0.27, z - 0.47, x + 0.25, bottom[1] + 0.42, z + 0.47, PATINA, true);
      if (j % 2 === 0) continue;
      strut(steel, a, [GULL_X + 6.5 * d, y - 0.27, z], 0.39, RIB, NO_UV, false);
      strut(steel, [x, y - 3.05, z], [GULL_X + 6.6 * d, y - 0.24, z], 0.265, PATINA, NO_UV, false);
      if (d === 1) strut(steel, [GULL_X - 6.6, y - 0.27, z], [GULL_X + 6.6, y - 0.27, z], 0.34, PATINA, NO_UV, false);
      if (j + 2 <= GULL_PANELS) strut(steel, a, gullJoint(-d, j + 2, true), 0.127, GREEN, NO_UV, false);
    }
  }
}

function viaduct(stone: GeoBuilder, steel: GeoBuilder, art: CreekSigns): void {
  const middle = (CREEK_NORTH + CREEK_SOUTH) / 2;
  const y = creekHeight(middle);
  for (const d of [-1, 1]) {
    const x = ORCA_X + d * CREEK_HALF;
    for (const side of [-1, 1]) {
      const z = side < 0 ? CREEK_CHANNEL.minZ : CREEK_CHANNEL.maxZ;
      // Each end broadens into a pair of sloping concrete cheeks. They
      // spring from the solid approach, leaving the seawall open below.
      const end = z - side * 4;
      const spring = z + side * 3;
      const point = (p: number, a: number, h: number): V => [x + d * p, h, a];
      const top = creekHeight(end) - 0.42;
      const leg = (p: number) => [point(p, spring, 0), point(p, z, 0),
        point(p, end, top), point(p, spring, creekHeight(spring))] as const;
      const outer = leg(0.46), inner = leg(-0.32);
      face(stone, ...outer, [d, 0, 0], ALLOY);
      face(stone, ...inner, [-d, 0, 0], SHADE);
      face(stone, inner[1], outer[1], outer[2], inner[2], [0, -1, -side], SHADE);
      face(stone, inner[0], outer[0], outer[3], inner[3], [0, 0, side], ALLOY);
      face(stone, inner[2], outer[2], outer[3], inner[3], UP, WHITE);
      strut(steel, point(0.468, z, 0.21), point(0.468, end, top), 0.131, BLUE, NO_UV);
      // The tapered end ribs pick up the colour of the submerged tiles.
      for (let j = 0; j < 4; j++) {
        const a = z + side * (4 + j * 1.2);
        strut(steel, point(0.09, a, 0.18), point(0.09, a - 1.1 * side, creekHeight(a) + 0.03), 0.19, WAVE, NO_UV);
      }
    }
    const plate = x + d * 0.29;
    boxC(steel, plate - 0.084, y - 0.62, middle - 5.86, plate + 0.084, y + 0.58, middle + 5.86, ALLOY, true);
    const sign = (s: number, h: number): V => [plate + 0.096 * d, y + h, middle - s * d];
    face(art.signs, sign(-5.77, -0.54), sign(5.77, -0.54), sign(5.77, 0.5), sign(-5.77, 0.5), [d, 0, 0], WHITE, art.orca);
  }
}

export function buildCreekSpans(view: CountryView, art: CreekSigns): void {
  const concrete = view.city.surface('concrete', 1, 3);
  concrete.vertexColors = true;
  const wet = view.city.wet.patch(concrete);
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, metalness: 0.24 });
  for (const x of CREEK_X) {
    const stone = new GeoBuilder(true), steel = new GeoBuilder(true);
    deck(view, stone, steel, art, x);
    if (x === GULL_X) {
      for (const z of GULL_PORTALS) gateway(stone, steel, art, z);
      truss(steel, art);
    } else viaduct(stone, steel, art);

    const name = x === GULL_X ? 'gull' : 'orca';
    view.add(stone.build(), wet, { name: name + '-deck', shadow: true, split: false });
    view.add(steel.build(), metal, { name: name + '-steel', shadow: true, split: false });
  }
}
