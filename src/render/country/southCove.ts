// The retired Kiln Point ferry. A broken-up linkspan, its two steel hoists,
// the old sailing card and Juniper's bell. All but the swinging bell share
// one static Lake Collines batch, including its headlight and dusk response.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { bellSwing } from '../../sim/lastSailing';
import type { InteractionsView } from '../../sim/viewState';
import {
  COVE_GRAVEL, FERRY_APRON, FERRY_BELL, FERRY_BUMPERS, FERRY_CLOCK, FERRY_EAVES, FERRY_OFFICE, FERRY_PILES, FERRY_SLIP,
} from '../../world/country/southCove';
import { bar } from '../city/promenade';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { beam } from './farms';
import type { Camera, CountryView } from './index';
import { DIRT_Y, type PlacePieces, type PlacesKit } from './kit';
import { boxC, face, type V } from './parts';
import { covePaint, type CovePaint } from './southCoveSigns';
import { BELL_PIN, KNOT_STEP, LANYARD } from './handlePoints';

const IRON: RGB = [0.045, 0.05, 0.044];
const RUST: RGB = [0.21, 0.038, 0.014];
const OXIDE: RGB = [0.61, 0.102, 0.039];
const VERMILION: RGB = [0.78, 0.19, 0.055];
const STONE: RGB = [0.31, 0.29, 0.24];
const GOLD: RGB = [0.86, 0.455, 0.09];
const TEAL: RGB = [0.034, 0.164, 0.16];
const WOOD: RGB = [0.29, 0.175, 0.093];
const CREAM: RGB = [0.77, 0.68, 0.49];
const NORTH = Math.PI;
const EAST = NORTH / 2;

function box(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, tint: RGB): void {
  boxC(g, x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, tint, true);
}

// A sheave with an open centre. The cable tangents touch the upper and outer
// quadrants of the wheel, so it reads as a hoist even from the ends of the curve.
function sheave(g: GeoBuilder, x: number, y: number, z: number): void {
  const n = 20, r = 1.14;
  function at(i: number, dx: number, radius: number): V {
    const a = 2 * Math.PI * i / n;
    return [x + dx, y + Math.cos(a) * radius, z + Math.sin(a) * radius];
  }
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    for (const s of [-1, 1]) {
      const d = s * 0.17;
      face(g, at(i, d, r), at(j, d, r), at(j, d, 0.94), at(i, d, 0.94), [s, 0, 0], OXIDE);
    }
    const a = 2 * Math.PI * (i + 0.5) / n;
    for (const t of [r, 0.94]) {
      const s = t === r ? 1 : -1;
      face(g, at(i, -0.17, t), at(i, 0.17, t), at(j, 0.17, t), at(j, -0.17, t), [0, s * Math.cos(a), s * Math.sin(a)], IRON);
    }
    if (i % 2 === 0) beam(g, [x, y, z], at(i, 0, 0.97), 0.105, VERMILION);
  }
  bar(g, [x - 0.56, y, z], [x + 0.56, y, z], 0.23, IRON, 10);
  for (const s of [-1, 1]) box(g, x + s * 0.51, y, z, 0.19, 0.53, 0.55, RUST);
}

function hoist(g: GeoBuilder, { panel }: CovePaint, s: number): void {
  const { x: mid, z, half } = FERRY_SLIP;
  const x = mid + s * half, v = s * EAST;
  boxC(g, x - 0.85, -0.09, z - 4.5, x + 0.85, 0.78, z + 4.5, STONE);
  panel('concrete', x + s * 0.857, 0.41, z, 8.98, 0.72, v, [0.55, 0.51, 0.47]);
  for (const d of [-1, 1]) {
    const post = z + d * 4;
    // Rusted webs, edges exposed to the weather, flange plates and shoes.
    box(g, x, 6.7, post, 0.54, 11.94, 0.39, RUST);
    for (const a of [-1, 1]) box(g, x + a * 0.305, 6.7, post, 0.08, 12, 0.66, OXIDE);
    box(g, x, 1.02, post, 0.96, 0.5, 0.93, IRON);
    for (const y of [1.38, 4.66, 8.02, 11.59, 12.45]) {
      box(g, x, y, post, 0.78, 0.27, 0.71, y === 1.38 ? GOLD : VERMILION);
    }
    for (const a of [-1, 1]) {
      const u = x + a * 0.45;
      beam(g, [u, 12.45, post], [u, 13.8, z + d * 3.04], 0.22, OXIDE);
      beam(g, [u, 12.45, z + d * 2.03], [u, 13.8, z + d * 3.04], 0.22, OXIDE);
    }
    sheave(g, x, 13.8, z + d * 3.04);
    const wire = z + d * 4.18;
    bar(g, [x, 1.35, wire], [x, 13.8, wire], 0.047, IRON);
    // Short ends of the lift chains are shackled back to the shoes.
    bar(g, [x, 1.47, wire], [x, 1.25, post], 0.08, IRON);
    for (const a of [-1, 1]) {
      beam(g, [x + a * 0.24, 1.27, post], [x + a * 0.24, 4.65, z], 0.18, OXIDE);
      beam(g, [x + a * 0.24, 4.65, z], [x + a * 0.24, 8.03, post], 0.18, OXIDE);
    }
  }
  bar(g, [x, 14.94, z - 3.04], [x, 14.94, z + 3.04], 0.053, IRON);
  for (const y of [4.66, 8.02, 11.59, 12.45]) box(g, x, y, z, 0.71, 0.25, 8.42, y === 12.45 ? RUST : OXIDE);
  // The braked weight lies on its block, wire still reeved.
  box(g, x, 1.04, z, 1.17, 0.55, 1.21, IRON);
  for (let j = 0; j < 4; j++) box(g, x, 1.45 + j * 0.31, z, 1.1, 0.28, 1.28, scaleRgb(STONE, 0.6 + 0.05 * j));
  for (const d of [-1, 1]) {
    bar(g, [x, 2.54, z + d * 0.26], [x, 12.12, z + d * 0.26], 0.065, IRON);
    beam(g, [x + d * 0.46, 12.24, z - 4.53], [x + d * 0.46, 12.24, z + 4.53], 0.17, VERMILION);
  }
  panel('warning', x + s * 0.567, 1.92, z, 1.2, 0.54, v);
  box(g, x, 12.04, z, 1.52, 0.2, 9.18, IRON);
  // The handrail and ladder stand outside the running line of the rope.
  const edge = x + s * 0.69;
  for (let i = -2; i <= 2; i++) box(g, edge, 12.67, z + i * 2.24, 0.064, 1.14, 0.064, RUST);
  for (const y of [12.66, 13.21]) box(g, edge, y, z, 0.074, 0.074, 9.02, y > 13 ? GOLD : OXIDE);
  const ladder = z + s * 4.47;
  for (const a of [-1, 1]) {
    const u = x + a * 0.29;
    beam(g, [u, 0.79, ladder], [u, 13.14, ladder], 0.071, RUST);
    for (const y of [2, 5.6, 8.5, 11.4]) beam(g, [u, y, ladder], [u, y, ladder - s * 0.39], 0.07, IRON);
    beam(g, [u, 13.12, ladder], [u, 13.12, ladder - s * 0.39], 0.07, GOLD);
    beam(g, [u, 13.14, ladder - s * 0.39], [u, 12.13, ladder - s * 0.39], 0.07, GOLD);
  }
  for (let i = 0; i < 33; i++) {
    const y = 1.01 + i * 0.348;
    beam(g, [x - 0.29, y, ladder], [x + 0.29, y, ladder], 0.048, i % 4 === 0 ? GOLD : STONE);
  }
  // Brake drum with the cable still wound round it. End plates are bolted to the bed.
  const drum = z - s * 2.03;
  bar(g, [x - 0.48, 1.34, drum], [x + 0.48, 1.34, drum], 0.405, IRON, 12);
  for (let i = -2; i <= 2; i++) {
    const u = x + i * 0.167;
    bar(g, [u - 0.042, 1.34, drum], [u + 0.042, 1.34, drum], 0.43, scaleRgb(STONE, 0.45), 12);
  }
  for (const d of [-1, 1]) {
    box(g, x + d * 0.49, 1.31, drum, 0.115, 1.06, 1, RUST);
    box(g, x + d * 0.58, 1.34, drum, 0.095, 0.31, 0.31, IRON);
  }
  box(g, x + s * 0.47, 9.8, z, 0.26, 3.45, 8.46, RUST);
  panel('ferry', x + s * 0.62, 9.8, z, 8.36, 3.34, v);
  // Port and starboard bands on the old channel piles. The lower timber is tar-black.
  for (const pz of FERRY_PILES) {
    const top = pz === 530 ? 1.8 : 2.65;
    for (let i = 0; i < 3; i++) {
      const a = 2 * Math.PI * i / 3;
      const px = x + 0.32 * Math.sin(a), v = pz + 0.32 * Math.cos(a);
      prism(g, px, v, 0.31, 0.29, -4, 0.24, 8, IRON, false);
      prism(g, px, v, 0.29, 0.27, 0.24, top - 0.09 * i, 8, scaleRgb(WOOD, 0.56 + 0.16 * i));
    }
    for (const y of [0.38, top - 0.62]) prism(g, x, pz, 0.61, 0.61, y, y + 0.16, 9, IRON, false);
    prism(g, x, pz, 0.604, 0.604, top - 0.39, top - 0.2, 9, s > 0 ? OXIDE : TEAL, false);
  }
}

function loadingLanes(p: PlacePieces, paint: CovePaint): void {
  const { x, z, half, gateZ } = FERRY_SLIP;
  const { panel, concrete } = paint;
  const g = p.plain;
  // Faded lane paint on the last few bays of the concrete slipway.
  const level = DIRT_Y + 0.017;
  boxC(g, FERRY_APRON.minX, -0.12, FERRY_APRON.minZ, FERRY_APRON.maxX, level - 0.007, FERRY_APRON.maxZ, scaleRgb(STONE, 0.52));
  const rng = new Rng(4771);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 10; j++) {
    const a = x - 6.94 + i * 3.47, b = 492.01 + j * 3;
    const c = rng.range(0.7, 0.96) * ((i === 0 || i === 3) && j > 4 ? 0.64 : 1);
    p.painted.quad(a, level, b + 2.97, a + 3.44, level, b + 2.97, a + 3.44, level, b, a, level, b, concrete, [c, 0.98 * c, 0.93 * c]);
  }
  for (const dx of [-5, 0, 5]) for (let i = 0; i < 5; i++) {
    const b = 492.3 + i * 2.8;
    g.flat(x + dx - 0.084, b, x + dx + 0.084, b + rng.range(1.85, 2.64), level + 0.01, { kind: 'unit' }, scaleRgb(GOLD, rng.range(0.59, 0.91)));
  }
  for (const s of [-1, 1]) {
    hoist(g, paint, s);
    const zz = z + s * 4;
    for (const y of [s < 0 ? 7.46 : 8.43, 10.01]) box(g, x, y, zz, 12, 0.31, 0.5, OXIDE);
    for (let i = 0; i < 8; i++) {
      const u = x - 6 + i * 1.5, y = s < 0 ? 7.46 : 8.43;
      beam(g, [u, i % 2 ? 10 : y, zz], [u + 1.5, i % 2 ? y : 10, zz], 0.2, VERMILION);
    }
    // Crossed stays up high. No wire crosses a path at player height.
    beam(g, [x + s * half, 10, z - 4], [x - s * half, 10, z + 4], 0.09, IRON);
    box(g, x + s * 5.86, 0.77, gateZ, 0.53, 1.54, 0.53, OXIDE);
    box(g, x + s * 5.86, 1.55, gateZ, 0.58, 0.08, 0.58, IRON);
    for (const y of [0.54, 1.35]) box(g, x + s * 2.88, y, gateZ, 5.74, 0.128, 0.18, OXIDE);
    beam(g, [x + s * 5.7, 0.54, gateZ], [x + s * 0.2, 1.36, gateZ], 0.115, RUST);
    for (let i = 0; i < 6; i++) box(g, x + s * (i + 0.21), 0.953, gateZ, 0.086, 0.82, 0.09, VERMILION);
    box(g, x + s * 4.18, 1.19, gateZ - 0.11, 2.72, 0.48, 0.06, IRON);
    for (const a of [-1, 1]) panel('warning', x + s * (4.18 + 0.66 * a), 1.19, gateZ - 0.145, 1.32, 0.43, NORTH);
  }
  box(g, x, 8.74, z - 4.29, 11.2, 2.31, 0.13, RUST);
  panel('name', x, 8.74, z - 4.37, 11.1, 2.23, NORTH);
  // The player stands in front of the latch to look out to sea. Keep the
  // wording clear of their shoulders, one enamel plate on each gate leaf.
  for (const side of [-1, 1]) {
    const mid = x + side * 1.626;
    box(g, mid, 1.048, gateZ - 0.128, 2.385, 0.675, 0.063, IRON);
    panel(side > 0 ? 'closed' : 'detour', mid, 1.048, gateZ - 0.165, 2.34, 0.632, NORTH);
    box(g, x + side * 0.21, 0.95, gateZ - 0.061, 0.134, 0.93, 0.074, RUST);
  }
  box(g, x, 1.106, gateZ - 0.124, 0.688, 0.157, 0.048, IRON);
  for (const dx of [-0.21, 0.21]) box(g, x + dx, 1.106, gateZ - 0.152, 0.093, 0.216, 0.032, STONE);
  box(g, x, 1.106, gateZ - 0.154, 0.823, 0.052, 0.042, RUST);
  box(g, x, 1.02, gateZ - 0.162, 0.053, 0.146, 0.022, STONE);
  box(g, x, 0.917, gateZ - 0.139, 0.104, 0.11, 0.071, GOLD);
  for (const u of FERRY_BUMPERS) {
    box(g, u, 0.182, 496.8, 2.8, 0.294, 0.4, WOOD);
    for (const d of [-1, 1]) box(g, u + d * 0.96, 0.189, 496.8, 0.19, 0.31, 0.445, IRON);
  }
}

// North-facing waiting room. The original metal shutter is down, with the
// sailing card still in its case and the empty bench under a deep eave.
function ticketHouse(g: GeoBuilder, { panel }: CovePaint): void {
  const { minX, minZ, maxX, maxZ } = FERRY_OFFICE;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const w = maxX - minX, d = maxZ - minZ;
  boxC(g, minX, -0.09, minZ, maxX, 0.31, maxZ, STONE);
  boxC(g, minX, 0.31, minZ, maxX, 3.22, maxZ, TEAL);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const tint = i === 2 ? [0.62, 0.59, 0.51] as const : [1.28, 1.2, 1.02] as const;
      panel('siding', cx, 1.25 + i * 0.765, cz + s * (d / 2 + 0.008), w, 0.765, s > 0 ? 0 : NORTH, tint);
      panel('siding', cx + s * (w / 2 + 0.008), 1.25 + i * 0.765, cz, d, 0.765, s * EAST, tint);
    }
    box(g, cx, 0.91, cz + s * d / 2, w, 0.12, 0.09, OXIDE);
    box(g, cx + s * w / 2, 0.91, cz, 0.09, 0.12, d, OXIDE);
    for (const a of [-1, 1]) box(g, cx + s * w / 2, 1.73, cz + a * d / 2, 0.18, 2.9, 0.18, CREAM);
  }

  // Windows with separate heavy frames, sash bars and projecting sills.
  const window = (x: number, z: number, rot: number, width: number, boarded: boolean) => {
    const side = Math.abs(rot) === EAST;
    const here = (u: number, y: number, v: number): V =>
      [x + u * Math.cos(rot) + v * Math.sin(rot), y, z - u * Math.sin(rot) + v * Math.cos(rot)];
    const rail = (u: number, y: number, v: number, w: number, h: number, d: number, color: RGB) =>
      box(g, ...here(u, y, v), side ? d : w, h, side ? w : d, color);
    rail(0, 1.83, 0.055, width + 0.22, 1.64, 0.106, IRON);
    panel('glass', ...here(0, 1.83, 0.114), width, 1.5, rot);
    for (const t of [-1, 0, 1]) rail(t * width / 2, 1.83, 0.126, 0.077, 1.62, 0.082, CREAM);
    rail(0, 2.19, 0.127, width, 0.07, 0.07, CREAM);
    rail(0, 1.035, 0.103, width + 0.32, 0.091, 0.24, TEAL);
    if (boarded) for (const a of [-1, 1]) beam(g, here(-width * 0.53, 1.87 - a * 0.52, 0.21), here(width * 0.53, 1.87 + a * 0.52, 0.21), 0.155, scaleRgb(WOOD, 0.95 + 0.2 * a));
  };
  for (const s of [-1, 1]) {
    window(cx + s * w / 2, cz + 0.7, s * EAST, 2.9, s < 0);
    window(cx + s * 2.65, maxZ, 0, 2.7, true);
  }
  window(-2003.48, minZ, NORTH, 2.45, false);

  const roof = FERRY_EAVES;
  const roofX = (roof.minX + roof.maxX) / 2, roofZ = (roof.minZ + roof.maxZ) / 2;
  const roofW = roof.maxX - roof.minX, roofD = roof.maxZ - roof.minZ;
  box(g, roofX, 3.285, roofZ, roofW, 0.23, roofD, TEAL);
  box(g, roofX, 3.45, roofZ, roofW + 0.09, 0.11, roofD + 0.09, CREAM);
  box(g, roofX, 3.565, roofZ, roofW + 0.18, 0.13, roofD + 0.18, OXIDE);
  box(g, roofX, 3.64, roofZ, roofW, 0.035, roofD, IRON);
  for (let i = 0; i <= 9; i++) box(g, minX + i * w / 9, 3.664, roofZ, 0.056, 0.063, roofD, scaleRgb(TEAL, 0.52));
  // The last 19:50 departure. Viewed from the road, west (+screen x)
  // is decreasing world x. Both hands therefore point towards the east.
  const clock = FERRY_CLOCK;
  box(g, clock.x, 3.75, clock.z, 2.72, 0.24, 0.62, IRON);
  box(g, clock.x, clock.y, clock.z, 2.24, 2.24, 0.44, OXIDE);
  panel('clock', clock.x, clock.y, clock.z - 0.235, 2.1, 2.1, NORTH);
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {
    const d = 1.26 - j * 0.29;
    box(g, clock.x + s * (1.11 + d * 0.5), 4.99 - j * 0.26, clock.z, d, 0.13, 0.16, j === 1 ? OXIDE : GOLD);
  }
  for (const [t, len, w] of [[50 / 60, 0.87, 0.063], [(7 + 50 / 60) / 12, 0.5, 0.105]]) {
    const a = t * 2 * Math.PI;
    const at = (r: number): V => [clock.x - r * Math.sin(a), clock.y + r * Math.cos(a), clock.z - 0.292];
    beam(g, at(-0.11), at(len), w, IRON);
  }
  box(g, clock.x, clock.y, clock.z - 0.35, 0.135, 0.135, 0.096, OXIDE);
  for (const x of [minX, -2009.52, -2006.71, -2004.98, maxX]) {
    box(g, x, 3.05, 492.33, 0.125, 0.26, 1.32, TEAL);
    beam(g, [x, 2.52, 493], [x, 3.04, 492.09], 0.125, TEAL);
  }

  // The booth has a recessed roll-up grille and a deep plank counter.
  box(g, -2011.04, 1.82, 492.951, 2.74, 1.66, 0.124, IRON);
  for (let j = 0; j < 13; j++)
    box(g, -2011.04, 1.12 + j * 0.111, 492.864, 2.59, 0.106, 0.07, scaleRgb([0.23, 0.286, 0.266], 0.83 + Math.sin(4.7 * j) * 0.1));
  box(g, -2011.04, 0.975, 492.845, 2.72, 0.152, 0.34, WOOD);
  box(g, -2011.04, 2.747, 492.875, 2.58, 0.67, 0.14, IRON);
  panel('booth', -2011.04, 2.747, 492.797, 2.49, 0.59, NORTH);
  box(g, -2008.09, 1.692, 492.925, 2.65, 1.49, 0.14, WOOD);
  panel('sailings', -2008.09, 1.692, 492.843, 2.52, 1.35, NORTH);
  box(g, -2008.09, 2.477, 492.861, 2.76, 0.082, 0.3, TEAL);
  // Locked narrow door. Only the amber lamps under the eave still work.
  box(g, -2005.84, 1.26, 492.928, 1.38, 2.52, 0.14, IRON);
  panel('glass', -2005.84, 1.683, 492.84, 1.09, 1.33, NORTH);
  for (const y of [0.39, 0.84, 2.3]) box(g, -2005.84, y, 492.808, 1.17, 0.083, 0.095, TEAL);
  box(g, -2006.33, 1.11, 492.737, 0.059, 0.36, 0.09, GOLD);
  for (const x of [-2004.35, -2002.51]) {
    box(g, x, 0.28, 492.65, 0.12, 0.55, 0.42, IRON);
    box(g, x, 0.695, 492.88, 0.12, 0.45, 0.1, IRON);
  }
  for (let i = 0; i < 3; i++) box(g, -2003.425, 0.49, 492.47 + i * 0.16, 2.45, 0.08, 0.145, WOOD);
  for (let i = 0; i < 2; i++) box(g, -2003.425, 0.67 + i * 0.166, 492.814, 2.45, 0.144, 0.064, WOOD);
  for (const x of [-2012.46, -2008.08, -2003.51]) {
    box(g, x, 3.107, 492.4, 0.42, 0.13, 0.35, IRON);
    box(g, x, 2.97, 492.4, 0.29, 0.15, 0.23, GOLD);
    panel('light', x, 2.97, 492.277, 0.29, 0.145, NORTH);
  }
}

function hanger(g: GeoBuilder, { panel }: CovePaint): void {
  const { x, z } = FERRY_BELL;
  // A salvaged timber yoke on the two ends of a stone sleeper.
  boxC(g, x - 0.85, -0.02, z - 0.25, x + 0.85, 0.27, z + 0.25, STONE);
  for (const s of [-1, 1]) {
    const u = x + 0.68 * s;
    box(g, u, 1.34, z, 0.24, 2.26, 0.31, WOOD);
    for (const d of [-1, 1]) {
      panel('wood', u, 1.34, z + 0.159 * d, 0.24, 1.735, d < 0 ? NORTH : 0);
      panel('wood', u + 0.124 * d, 1.34, z, 0.308, 1.735, d * EAST);
    }
    for (const y of [0.38, 2.3]) box(g, u, y, z, 0.27, 0.19, 0.34, IRON);
    box(g, u, 2.28, z - 0.176, 0.084, 0.084, 0.044, GOLD);
    beam(g, [u, 1.91, z], [x + 0.38 * s, 2.32, z], 0.13, WOOD);
  }
  box(g, x, 2.384, z, 1.71, 0.15, 0.29, scaleRgb(WOOD, 0.81));
  bar(g, [x - 0.65, 2.28, z], [x + 0.65, 2.28, z], 0.046, IRON, 8);
  // Keep the plaque below the lowest point of the swinging lanyard.
  box(g, x, 0.5, z + 0.068, 1.17, 0.48, 0.133, WOOD);
  box(g, x, 0.501, z - 0.009, 1.099, 0.384, 0.073, GOLD);
  panel('plaque', x, 0.501, z - 0.057, 1.06, 0.345, NORTH);
}

export function buildSouthCove(view: CountryView, kit: PlacesKit): void {
  const p = kit.place('south-cove');
  const paint = covePaint(kit, p);
  // The first row of each driveway slips under the road and its gravel
  // shoulder. The asphalt and white edge stripe continue around the curve.
  const height = (_x: number, z: number) => z <= 476 ? 0.003 : DIRT_Y;
  for (const r of COVE_GRAVEL) kit.pad(view, r, height, { kind: 'world', scale: 6 });
  loadingLanes(p, paint);
  ticketHouse(p.plain, paint);
  hanger(p.plain, paint);
}

/** Pivot about X on the cross pin so the clapper and its lanyard go with the bell. */
export function hangJuniperBell(view: CountryView, kit: PlacesKit, mat: THREE.MeshStandardMaterial): (_night: number, _time: number, sim: { interactions: Pick<InteractionsView, 'lastSailing'> } | null, cam: Camera) => void {
  const g = new GeoBuilder(true);
  const old: RGB = [0.33, 0.155, 0.045], bright: RGB = [0.95, 0.625, 0.232];
  box(g, 0, -0.062, 0, 0.145, 0.171, 0.11, IRON);
  // From the inner wall round the lip and up to the crown. Raised rings
  // catch the sun, with darker tarnished metal in between.
  const rings: ReadonlyArray<readonly [number, number, RGB]> = [
    [-0.19, 0.1, IRON], [-0.44, 0.178, IRON], [-0.556, 0.297, IRON], [-0.571, 0.33, old],
    [-0.537, 0.33, bright], [-0.481, 0.252, GOLD], [-0.46, 0.251, bright],
    [-0.335, 0.191, old], [-0.329, 0.199, IRON], [-0.319, 0.197, GOLD], [-0.313, 0.187, bright],
    [-0.20, 0.174, old], [-0.177, 0.177, bright], [-0.133, 0.114, old], [-0.12, 0.065, GOLD],
  ];
  for (let k = 1; k < rings.length; k++) {
    const [a, r] = rings[k - 1]!, [b, t, color] = rings[k]!;
    prism(g, 0, 0, r, t, a, b, 20, color, k === rings.length - 1);
  }
  prism(g, 0, 0, 0.027, 0.027, -0.64, -0.14, 8, IRON);
  prism(g, 0, 0, 0.06, 0.069, -0.676, -0.574, 10, old);
  const end = LANYARD;
  bar(g, [0, -0.645, 0], [-0.023, -0.969, -0.131], 0.027, CREAM, 8);
  bar(g, [-0.023, -0.969, -0.131], end, 0.026, CREAM, 8);
  for (let i = 0; i < 6; i++) prism(g, end[0], end[2], 0.048, 0.041, end[1] - KNOT_STEP * i, end[1] - KNOT_STEP * i + 0.032, 8, i % 2 ? VERMILION : CREAM);
  const bell = new THREE.Mesh(kit.plainGeometry(g), mat);
  bell.name = 'juniper-bell';
  const { x, y, z } = FERRY_BELL;
  bell.position.set(x, y + BELL_PIN, z);
  bell.receiveShadow = true;
  view.moving.add(bell);
  return (_night, _time, sim, cam) => {
    bell.visible = (cam.x - x) ** 2 + (cam.z - z) ** 2 < 90 ** 2;
    if (bell.visible) bell.rotation.x = bellSwing(sim?.interactions.lastSailing);
  };
}
