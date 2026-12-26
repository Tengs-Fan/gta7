// A fishermen's lane through Cedar Public Market, from the net loft on Inlet Street
// to Kit's noodle window on Pacific Way. World x and z, y above the pavement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { LANE, NOODLES, noodlesOpen } from '../../world/country/lanternLane';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { bakeStall, Rounds, stallMaterial } from './cedarStalls';
import { CELL, paintLane, SIZE, type Cell } from './lanternPaint';
import type { CountryView } from './index';

const sheet = { w: SIZE, h: SIZE };
const PLAIN = texel((CELL.white[0] + 48) / SIZE, 1 - (CELL.white[1] + 48) / SIZE);
const WHITE: RGB = [1, 1, 1], GOLD: RGB = [0.93, 0.51, 0.155], OAK: RGB = [0.44, 0.205, 0.094];
const IRON: RGB = [0.041, 0.067, 0.069], BRASS: RGB = [0.61, 0.35, 0.112], BONE: RGB = [0.91, 0.83, 0.59];
const JADE: RGB = [0.027, 0.257, 0.211], BLUE: RGB = [0.08, 0.21, 0.235], RED: RGB = [0.67, 0.079, 0.036];
const SILK: RGB[] = [WHITE, [1, 0.11, 0.028], [1, 0.58, 0.15], [0.91, 0.052, 0.026]];
const POT: V = [NOODLES.kettle.x, NOODLES.top - CURB_H, NOODLES.kettle.z];

function uv([x, y, w, h]: Cell): number[] {
  const l = (x + 3) / SIZE, r = (x + w - 3) / SIZE, b = 1 - (y + h - 3) / SIZE, t = 1 - (y + 3) / SIZE;
  return [l, b, r, b, r, t, l, t];
}
const GRAIN = uv(CELL.boards);
type Lamp = readonly [x: number, y: number, z: number, power: number];

class Batch {
  readonly g = new GeoBuilder(true, true);
  readonly turned = new Rounds(sheet, PLAIN);

  // The cook's wall faces west, so the far end of the picture along z is on the viewer's right.
  picture(cell: Cell, x: number, z: number, y: number, w: number, h: number, glow = 0, side = -1, tint = WHITE): void {
    this.g.seed = glow;
    const a = z + side * w / 2, b = z - side * w / 2;
    face(this.g, [x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], [side, 0, 0], tint, uv(cell));
    this.g.seed = 0;
  }

  // Signs crossing the walk read from both approaches.
  sign(cell: Cell, x: number, z: number, y: number, w: number, h: number, paint: RGB, glow: number): void {
    block(this.g, x - w / 2 - 0.045, y - 0.045, z - 0.061, x + w / 2 + 0.045, y + h + 0.045, z + 0.061, paint, GRAIN);
    this.g.seed = glow;
    for (const s of [-1, 1]) {
      const a = x - s * w / 2, b = x + s * w / 2, d = z + s * 0.066;
      face(this.g, [a, y, d], [b, y, d], [b, y + h, d], [a, y + h, d], [0, 0, s], WHITE, uv(cell));
    }
    this.g.seed = 0;
  }

  finish(lamps: Lamp[]): THREE.BufferGeometry {
    const pieces = [this.g.build(), this.turned.build()];
    const geo = mergeGeometries(pieces, false)!;
    for (const part of pieces) part.dispose();
    return bakeStall(geo, lamps).translate(0, CURB_H, 0);
  }
}

/** A string of red, gold and ivory lanterns hung from the curve of their wire. */
function span(b: Batch, light: GeoBuilder, start: V, end: V, sag: number, count: number, phase: number): void {
  const at = (t: number): V => [
    lerp(start[0], end[0], t),
    lerp(start[1], end[1], t) - 4 * t * (1 - t) * sag,
    lerp(start[2], end[2], t),
  ];
  const steps = (count + 1) * 2;
  for (let i = 0; i < steps; i++) strut(b.g, at(i / steps), at((i + 1) / steps), 0.024, IRON, PLAIN, false);
  // Smoky riveted channels fix each end to the wall.
  for (const [x, y, z] of [start, end]) block(b.g, x - 0.14, y - 0.18, z - 0.16, x + 0.14, y + 0.18, z + 0.16, IRON, PLAIN);
  for (let i = 1; i <= count; i++) {
    const [x, hook, z] = at(i / (count + 1));
    const drop = (i + phase) % 3 === 0 ? 0.24 : 0.1;
    const tint = SILK[(i + phase) % SILK.length]!;
    const h = hook - drop;
    strut(b.g, [x, h, z], [x, hook, z], 0.025, IRON, PLAIN, false);
    const shell = b.turned;
    shell.turned([x, h, z], [[0.114, -0.085], [0.123, -0.057], [0.055, 0.012], [0, 0.012]], 8, IRON);
    shell.glow = (i + phase) % 2 ? 1.72 : 2.14;
    shell.turned([x, h, z], [[0.076, -0.53], [0.198, -0.465], [0.247, -0.315], [0.211, -0.15], [0.109, -0.069]], 10, tint, { cell: CELL.silk, wrap: true, yaw: (i + phase) * 1.87 });
    shell.glow = 0;
    shell.turned([x, h, z], [[0, -0.565], [0.084, -0.556], [0.092, -0.514]], 7, BRASS);
    if (i % 2) pool(light, x, z, 2.12, 2.51, [0.059, 0.022, 0.009]);
  }
}

/** The two gates and the fishing lines between them, above a van roof at the lowest point. */
function overhead(b: Batch, light: GeoBuilder): void {
  const gate = (x0: number, x1: number, z: number) => {
    const x = (x0 + x1) / 2;
    block(b.g, x0, 5.63, z - 0.072, x1, 5.74, z + 0.072, IRON, PLAIN);
    for (const s of [-1, 1]) {
      const end = s > 0 ? x1 : x0;
      strut(b.g, [end, 4.69, z], [end - s * 1.5, 5.68, z], 0.102, IRON, PLAIN);
      strut(b.g, [x + s * 2.15, 5.72, z], [x + s * 2.15, 5.20, z], 0.06, BRASS, PLAIN);
    }
    b.sign(CELL.gate, x, z, 4.54, 5.5, 0.71, IRON, 0.75);
    b.g.seed = 3.2;
    for (let i = 0; i < 16; i++) {
      const u = x - 2.65 + 5.3 * i / 15;
      block(b.g, u - 0.026, 5.29, z - 0.044, u + 0.026, 5.35, z + 0.044, GOLD, PLAIN);
    }
    b.g.seed = 0;
  };
  gate(-2793.24, -2782.85, 101.7);
  gate(-2799.15, -2784.85, 30);
  // Screens beside the two gates, then progressively wider strings strung diagonally over the yard.
  for (const [z, t] of [[99.3, 100], [96.3, 96.3], [90.1, 88], [83.8, 85.1], [77.5, 76.4], [70.2, 73.8]]) {
    span(b, light, [-2793.14, 5.42, z], [-2782.95, 5.93, t], 0.66, 5, Math.round(z));
  }
  span(b, light, [-2799.04, 6.2, 56], [-2782.96, 6.4, 72.5], 1.43, 10, 3);
  for (const [z, t] of [[52.8, 51], [45.5, 46.8], [39.3, 39.1], [32.7, 34]]) {
    span(b, light, [-2799.05, 5.81, z], [-2784.95, 5.84, t], 1.04, 7, Math.round(z));
  }
}

function loadingBay(b: Batch, x: number, z: number, side: number, color: RGB): void {
  b.picture(CELL.door, x + side * 0.017, z, 0.02, 3.4, 2.75, 0.09, side, color);
  for (const s of [-1, 1]) {
    const end = z + s * 1.72;
    block(b.g, x - 0.061, 0, end - 0.07, x + 0.061, 2.95, end + 0.07, IRON, GRAIN, 'y');
  }
  block(b.g, x - 0.118, 2.75, z - 1.91, x + 0.118, 3.04, z + 1.91, IRON, PLAIN);
  block(b.g, x - 0.229, 3.21, z - 0.65, x + 0.229, 3.28, z + 0.65, BRASS, PLAIN);
  b.g.seed = 1.3;
  block(b.g, x - 0.221, 3.147, z - 0.54, x + 0.221, 3.21, z + 0.54, BONE, PLAIN);
  b.g.seed = 0;
}

function netLoft(b: Batch, lamps: Lamp[], light: GeoBuilder): void {
  const { minX, maxX, minZ, maxZ } = LANE.loft;
  const roof = LANE.loftRoof;
  const wall = maxX, z = (minZ + maxZ) / 2;
  const { g, turned } = b;
  const rng = new Rng(3391);
  const timber = scaleRgb(OAK, 0.46);
  // A stack of leaded bins. Mesh at two depths, corks bound on the top line.
  block(g, minX + 0.02, 0, minZ, wall, 0.86, maxZ, timber, GRAIN, 'Xy');
  block(g, minX, 0.79, minZ, wall, 0.87, maxZ, IRON, PLAIN, 'Xy');
  block(g, wall - 0.14, 0.87, minZ, wall, 4.38, maxZ, BLUE, GRAIN, 'Xy');
  for (let k = 0; k < 8; k++) {
    const d = minZ + k;
    if (k % 2 === 0) b.picture(CELL.crate, minX + 0.013, d + 0.5, 0.18, 0.8, 0.5, 0.08);
    block(g, minX, 0, d, minX + 0.02, 0.78, d + 0.049, IRON, PLAIN, 'Xy');
  }
  for (const d of [z - 3.45, z, z + 3.45]) block(g, wall - 0.82, 3.12, d - 0.081, wall, 3.26, d + 0.081, OAK, GRAIN, 'X');
  for (let i = 0; i < 3; i++) {
    const d = z + (i - 1) * 2.4;
    block(g, wall - 0.55, 2.94, d - 1.23, wall - 0.45, 3.08, d + 1.23, IRON, PLAIN);
    b.picture(CELL.net, wall - 0.54, d, 1.03, 2.41, 2, 0.16);
    b.picture(CELL.net, wall - 0.47, d + 0.16, 0.88, 2.4, 2.1, 0.1, -1, OAK);
    for (let j = -3; j < 4; j++) {
      turned.turned([wall - 0.56, 2.95, d + j / 3], [[0, -0.082], [0.074, -0.057], [0.081, 0.05], [0, 0.087]], 6, j % 3 ? GOLD : BONE);
    }
    // The skiffs' paired fenders and the buoys tumbled over each other on the bins.
    for (let j = 0; j < 7; j++) {
      const r = rng.range(0.107, 0.154);
      const x = wall - rng.range(0.56, 0.82), a = d + (j - 3) * 0.314;
      turned.turned([x, 0.87, a], [[r * 0.43, 0], [r, r], [r * 0.87, r * 1.47], [r * 0.31, r * 2.2]], 7, rng.pick([JADE, RED, BLUE, BONE]));
      turned.turned([x, 0.87, a], [[r * 0.35, r * 2.18], [r * 0.22, r * 2.49], [0, r * 2.5]], 7, IRON);
    }
    for (const s of [-1, 1]) {
      const v: V = [minX + 0.25, 2.06, d + s * 0.73];
      strut(g, v, [wall - 0.51, 3.012, v[2]], 0.023, BONE, PLAIN, false);
      turned.turned(v, [[0, -0.26], [0.114, -0.16], [0.115, 0.21], [0.044, 0.3]], 7, i % 2 ? RED : BONE);
      turned.turned(v, [[0.116, -0.11], [0.117, -0.033]], 7, i % 2 ? BONE : BLUE);
    }
    lamps.push([minX - 0.8, 3.05, d, 1.34]);
    pool(light, minX - 0.4, d, 1.8, 2, [0.135, 0.081, 0.038]);
  }
  // A zinc roof, timber sign and three amber work lamps.
  block(g, roof.minX, 3.25, roof.minZ, wall, 3.37, roof.maxZ, IRON, PLAIN, 'X');
  block(g, roof.minX - 0.015, 3.33, z - 1.35, roof.minX + 0.14, 4.51, z + 1.35, timber, GRAIN);
  b.picture(CELL.loft, roof.minX - 0.023, z, 3.42, 2.57, 1.03, 0.73);
  for (const s of [-1, 1]) {
    const d = z + s * 1.06;
    strut(g, [roof.minX + 0.09, 4.42, d], [wall - 0.14, 3.32, d], 0.068, BRASS, PLAIN);
  }
  for (const d of [z - 2.41, z, z + 2.41]) {
    const x = wall - 1.2;
    turned.turned([x, 3.23, d], [[0.218, -0.16], [0.089, 0.02], [0, 0.02]], 9, JADE);
    turned.glow = 1.7;
    turned.turned([x, 3.23, d], [[0, -0.257], [0.117, -0.211], [0.135, -0.15]], 9, BONE);
    turned.glow = 0;
  }
}

/** Split storm curtains at the ends of the awning. The whole cooking aisle is walkable underneath. */
function curtains(g: GeoBuilder, z: number, low: number, wall: number): void {
  const left = wall - 2.53, right = wall - 0.15;
  const [u, v, u1, , , v1] = uv(CELL.curtain);
  block(g, left - 0.06, low + 0.052, z - 0.035, right, low + 0.135, z + 0.035, BRASS, PLAIN);
  g.seed = 0.46;
  for (let i = 0; i < 4; i++) {
    const edge = (j: number) => {
      const t = (i + j / 4) / 4;
      const x = lerp(left, right, t) + (j === 4 ? -0.018 : j === 0 ? 0.018 : 0);
      const offset = 0.054 * Math.cos(i * 5 + j * 1.42);
      const base: V = [x, low - 0.61 + offset, z + offset * 1.4];
      const top: V = [x, low + 0.07, z + offset * 0.42];
      return { base, top, s: lerp(u, u1, t) };
    };
    let a = edge(0);
    for (let j = 1; j <= 4; j++) {
      const b = edge(j);
      const color = scaleRgb(WHITE, 0.86 + 0.14 * Math.cos(i + j * 2));
      const coords = [a.s, v, b.s, v, b.s, v1, a.s, v1];
      for (const s of [-1, 1]) face(g, a.base, b.base, b.top, a.top, [0, 0, s], color, coords);
      a = b;
    }
  }
  g.seed = 0;
}

/** The shutter rolls down in front of the worktop. The two open ends behind it let Kit step away. */
function noodleWindow(b: Batch, lamps: Lamp[], light: GeoBuilder): void {
  const { counter, canopy, top, clearance, cook } = NOODLES;
  const { g, turned } = b;
  const z = cook.z, x = counter.minX, y = top - CURB_H;
  const front = canopy.minX, wall = canopy.maxX, low = clearance - CURB_H;
  const { minZ: l, maxZ: r } = counter;
  const redwood = scaleRgb(OAK, 0.54);
  // Six rubber mats meet the lip of the counter. Their outside edge follows the dry
  // paving on the rain grid and stays below the shadows at the player's feet.
  g.seed = 0.85;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const a = lerp(-2788, x, i / 2), d = lerp(-2788, x, (i + 1) / 2);
    const p = z - 2 + 4 * j / 3, q = p + 4 / 3;
    face(g, [a, 0.017, p], [a, 0.017, q], [d, 0.017, q], [d, 0.017, p], [0, 1, 0], WHITE, uv(CELL.mat));
  }
  g.seed = 0;
  // A tiled splashback, a hood and two shelves in the recess behind the cook.
  block(g, wall - 0.08, 0, canopy.minZ, wall, 3.32, canopy.maxZ, redwood, GRAIN, 'yX');
  for (let j = 0; j < 2; j++) b.picture(CELL.tiles, wall - 0.087, z - 1.13 + 2.26 * j, 0.67, 2.26, 2.26, 0.14);
  for (const s of [-1, 1]) {
    const end = z + s * 2.29;
    block(g, wall - 0.16, 0, end - 0.09, wall, 3.27, end + 0.09, JADE, GRAIN, 'yX');
  }
  block(g, wall - 0.35, 0, z - 2.25, wall, 0.79, z + 2.25, BLUE, GRAIN, 'yX');
  block(g, wall - 0.366, 0.78, z - 2.27, wall, 0.85, z + 2.27, OAK, GRAIN, 'X');
  block(g, wall - 0.64, 2.42, l, wall, 2.93, r, IRON, PLAIN, 'X');
  block(g, wall - 0.71, 2.4, l - 0.22, wall - 0.16, 2.54, r + 0.22, BRASS, PLAIN);
  for (let i = -8; i <= 8; i++) {
    const d = z + 0.151 * i;
    block(g, wall - 0.652, 2.612, d - 0.044, wall - 0.635, 2.839, d + 0.044, scaleRgb(IRON, 0.19), PLAIN, 'X');
  }
  for (const row of [1.29, 1.99]) {
    block(g, wall - 0.31, row - 0.08, z - 2.16, wall, row, z + 2.16, redwood, GRAIN, 'X');
    for (const end of [-1.87, -0.82, 0.82, 1.87]) {
      strut(g, [wall - 0.26, row - 0.06, z + end], [wall - 0.09, row - 0.31, z + end], 0.044, BRASS, PLAIN);
    }
  }
  // Wooden slats, cane rails and a thick live-edge counter, set just inside the collider.
  block(g, x + 0.04, 0, l + 0.06, counter.maxX - 0.04, y - 0.07, r - 0.06, IRON, GRAIN, 'yY');
  for (let i = 0; i < 23; i++) {
    const w = (r - l - 0.12) / 23, z0 = l + 0.06 + i * w;
    block(g, x + 0.02, 0.07, z0, x + 0.05, y - 0.07, z0 + w - 0.008, scaleRgb(JADE, 0.7 + 0.25 * Math.cos(i * 27)), GRAIN, 'XyY');
  }
  for (const h of [0.09, 0.61, 0.94]) {
    block(g, x + 0.005, h - 0.03, l, x + 0.09, h + 0.03, r, BRASS, PLAIN, 'X');
    for (let i = -3; i <= 3; i++) {
      const d = z + i * 0.47;
      block(g, x - 0.001, h - 0.011, d - 0.011, x + 0.01, h + 0.011, d + 0.011, IRON, PLAIN, 'X');
    }
  }
  block(g, x, y - 0.08, l, counter.maxX, y, r, [0.92, 0.56, 0.33], GRAIN);
  // Nothing crosses the slot reserved for the photograph next to the till.
  for (const end of [l, r]) {
    block(g, x + 0.024, y, end - 0.05, x + 0.137, low + 0.1, end + 0.05, OAK, GRAIN, 'yY');
    block(g, x + 0.02, y, end - 0.052, x + 0.16, y + 0.2, end + 0.052, BRASS, PLAIN, 'y');
  }
  block(g, x - 0.065, low + 0.04, l - 0.07, x + 0.18, low + 0.33, r + 0.07, IRON, PLAIN);
  // Copper roof over the entire waiting area. A trickle of light comes through the rafters.
  block(g, front, low + 0.31, canopy.minZ, wall, low + 0.49, canopy.maxZ, BLUE, GRAIN, 'X');
  for (let i = 0; i <= 10; i++) {
    const d = canopy.minZ + 0.035 + i * (canopy.maxZ - canopy.minZ - 0.07) / 10;
    block(g, front + 0.04, low + 0.48, d - 0.024, wall, low + 0.54, d + 0.024, IRON, PLAIN, 'Xy');
    if (i % 2 === 0) block(g, front, low + 0.11, d - 0.07, wall, low + 0.32, d + 0.07, redwood, GRAIN, 'XY');
  }
  for (const s of [-1, 1]) curtains(g, z + s * 2.548, low, wall);
  for (const d of [z - 1.98, z, z + 1.98]) {
    const x0 = x - 0.36;
    turned.turned([x0, low, d], [[0.235, 0.01], [0.091, 0.13], [0.078, 0.32]], 10, BRASS);
    turned.glow = 2.7;
    turned.turned([x0, low, d], [[0.001, -0.019], [0.207, 0.011]], 10, BONE);
    turned.glow = 0;
  }
  block(g, front - 0.025, low, canopy.minZ, front + 0.15, low + 1.15, canopy.maxZ, redwood, GRAIN);
  b.picture(CELL.fascia, front - 0.035, z, low + 0.054, 5.06, 1.045, 0.84);
  block(g, front - 0.068, low + 1.15, canopy.minZ - 0.05, front + 0.2, low + 1.22, canopy.maxZ + 0.05, BRASS, PLAIN);
  // The projecting sign is visible from the market and from the net loft.
  const bladeX = front - 0.54, bladeZ = canopy.maxZ - 0.33;
  block(g, bladeX - 0.57, 4.42, bladeZ - 0.061, wall, 4.53, bladeZ + 0.061, IRON, PLAIN, 'X');
  for (const s of [-1, 1]) strut(g, [bladeX + s * 0.34, 4.45, bladeZ], [bladeX + s * 0.34, 4.15, bladeZ], 0.038, BRASS, PLAIN);
  b.sign(CELL.blade, bladeX, bladeZ, 2.94, 0.96, 1.29, IRON, 0.86);
  for (const pos of [-1.2, 0, 1.2]) {
    lamps.push([x - 0.38, 2.45, z + pos, 0.83]);
    lamps.push([wall - 0.65, 1.97, z + pos * 1.32, 0.37]);
  }
  pool(light, x - 0.82, z, 2.27, 3.6, [0.21, 0.099, 0.045]);
}

function kitchen(b: Batch): void {
  const { g, turned } = b;
  const { cook, counter, canopy } = NOODLES;
  const [x, y, z] = POT;
  const tileX = canopy.maxX - 0.205;
  const top = y + 0.003, a0 = counter.minX, a1 = counter.maxX, z0 = counter.minZ, z1 = counter.maxZ;
  face(g, [a0, top, z0], [a0, top, z1], [a1, top, z1], [a1, top, z0], [0, 1, 0], WHITE, uv(CELL.ledge));
  const rng = new Rng(726);
  function bowls(cx: number, cy: number, cz: number, count: number, radius = 0.12): void {
    for (let i = 0; i < count; i++) {
      const at: V = [cx, cy + i * 0.039, cz];
      const tint = i % 3 ? BONE : JADE;
      turned.turned(at, [[radius * 0.43, 0, 0.52], [radius * 0.79, 0.05], [radius, 0.092], [radius * 0.88, 0.092], [0, 0.025, 0.36]], 11, tint);
    }
  }
  for (const row of [1.29, 1.99]) {
    for (let i = -6; i <= 6; i++) {
      const d = cook.z + 0.31 * i;
      if (Math.abs(i) < 3) continue;
      if (i % 3 === 0) {
        bowls(tileX - 0.006, row, d, rng.int(2, 5), 0.11);
      } else if (i % 2) {
        for (let k = 0; k < 2; k++) {
          const at: V = [tileX, row + k * 0.134, d];
          // The mirrored half of the wrap faces the tile wall.
          turned.turned(at, [[0.067, 0], [0.067, 0.13]], 10, WHITE, { cell: CELL.tin, wrap: true, yaw: -Math.PI / 2 });
          turned.turned(at, [[0.069, 0.126], [0.069, 0.135], [0, 0.135]], 10, BONE);
        }
      } else {
        const at: V = [tileX, row, d];
        turned.turned(at, [[0.065, 0], [0.066, 0.165], [0.027, 0.2], [0.021, 0.27]], 8, rng.pick([RED, BLUE, JADE, GOLD]));
        turned.turned(at, [[0.026, 0.25], [0.026, 0.284], [0, 0.287]], 8, BRASS);
        turned.turned(at, [[0.068, 0.04], [0.068, 0.102]], 8, BONE);
      }
    }
  }
  // Jars of fresh scallions on the back counter. Bent leaves with a dark outer edge.
  for (const s of [-1, 1]) {
    const d = cook.z + s * 2;
    turned.turned([tileX, 0.85, d], [[0.095, 0], [0.101, 0.16], [0.073, 0.174]], 10, RED);
    for (let j = 0; j < 17; j++) {
      const a = j * 2.4, h = rng.range(0.35, 0.55);
      const stem: V = [tileX + 0.057 * Math.sin(a), 0.9, d + 0.057 * Math.cos(a)];
      const mid: V = [tileX + 0.102 * Math.sin(a), 1.094, d + 0.097 * Math.cos(a)];
      const tip: V = [tileX + 0.154 * Math.sin(a), 0.9 + h, d + 0.196 * Math.cos(a)];
      strut(g, stem, mid, 0.019, [0.49, 0.64, 0.24], PLAIN, false);
      strut(g, mid, tip, 0.018, scaleRgb([0.11, 0.35, 0.064], rng.range(0.6, 1.3)), PLAIN, false);
    }
  }
  // A row of hanging copper pans over the stove.
  for (const j of [-1, 0, 1]) {
    const d = cook.z + j * 0.293;
    strut(g, [tileX - 0.04, 1.98, d], [tileX - 0.04, 1.61, d], 0.045, IRON, PLAIN);
    for (let k = 0; k < 12; k++) {
      const rim = (i: number, r: number, f: number): V => [tileX - f, 1.62 + r * Math.sin(i * Math.PI / 6), d + r * Math.cos(i * Math.PI / 6)];
      const copper = scaleRgb([0.72, 0.27, 0.1], 0.72 + 0.45 * Math.sin((k + 0.5) * Math.PI / 6));
      face(g, rim(k, 0.115, 0.058), rim(k + 1, 0.115, 0.058), rim(k + 1, 0.064, 0.097), rim(k, 0.064, 0.097), [-1, 0, 0], copper, PLAIN);
      g.tri(...rim(k, 0.064, 0.097), ...rim(k + 1, 0.064, 0.097), tileX - 0.097, 1.62, d, PLAIN.slice(0, 6), OAK);
    }
  }
  // Menu on the left post and a small register to the right.
  block(g, counter.minX - 0.012, 1.38, cook.z - 1.51, counter.minX + 0.07, 2.414, cook.z - 0.73, BRASS, GRAIN);
  b.picture(CELL.menu, counter.minX - 0.019, cook.z - 1.12, 1.409, 0.731, 0.971, 0.86);
  const till = cook.z + 1.341;
  block(g, x - 0.26, y, till - 0.132, x + 0.154, y + 0.188, till + 0.132, IRON, PLAIN, 'y');
  block(g, x - 0.108, y + 0.188, till - 0.121, x + 0.043, y + 0.283, till + 0.121, JADE, PLAIN, 'y');
  block(g, x - 0.265, y + 0.044, till - 0.112, x - 0.26, y + 0.052, till + 0.112, BRASS, PLAIN);
  for (let i = -2; i <= 2; i++) for (let j = 0; j < 3; j++) {
    const k = x - 0.224 + j * 0.035, d = till + i * 0.042;
    block(g, k, y + 0.188, d - 0.015, k + 0.025, y + 0.198, d + 0.015, i === 2 && j === 1 ? RED : BONE, PLAIN, 'y');
  }
  g.seed = 1.6;
  block(g, x - 0.12, y + 0.22, till - 0.089, x - 0.105, y + 0.26, till + 0.089, BONE, PLAIN);
  g.seed = 0;
  bowls(x - 0.1, y, cook.z + 0.32, 5);
  // A broth kettle and a finished bowl with two chopsticks, scallions, egg, noodles and a dark strip of nori.
  turned.turned(POT, [[0.181, 0, 0.45], [0.198, 0.027, 0.65], [0.208, 0.216], [0.203, 0.229], [0.197, 0.225], [0.184, 0.028, 0.31]], 16, BLUE);
  turned.turned(POT, [[0.209, 0.2], [0.212, 0.228], [0.192, 0.23]], 16, BRASS);
  turned.turned(POT, [[0.197, 0.19, 0.43], [0, 0.19]], 16, OAK);
  for (let j = 0; j < 17; j++) {
    const a = j * 2.4, r = rng.range(0.015, 0.161);
    const garnish: V = [x + r * Math.sin(a), y + 0.189, z + r * Math.cos(a)];
    turned.turned(garnish, [[0.013, 0], [0.011, 0.006], [0, 0.008]], 5, j % 3 ? [0.26, 0.68, 0.13] : GOLD, { yaw: a, long: 1.36 });
  }
  for (const s of [-1, 1]) {
    const d = z + s * 0.238;
    strut(g, [x - 0.071, y + 0.144, d], [x + 0.071, y + 0.144, d], 0.034, IRON, PLAIN);
    for (const k of [-1, 1]) strut(g, [x + 0.071 * k, y + 0.144, d], [x + 0.071 * k, y + 0.138, z + s * 0.185], 0.023, BRASS, PLAIN);
  }
  const a = x - 0.212, d = cook.z;
  bowls(a, y, d, 1, 0.154);
  const plate: V = [a, y + 0.077, d];
  turned.turned(plate, [[0.135, 0], [0, 0]], 14, [0.89, 0.352, 0.153]);
  for (let i = 0; i < 11; i++) {
    const at: V = [a + 0.079 * Math.sin(i), y + 0.076, d - 0.085 + i * 0.008];
    turned.turned(at, [[0.009, 0], [0.009, 0.012], [0, 0.012]], 6, BONE, { long: 2.6, yaw: i * 0.45 });
  }
  turned.turned([a, y + 0.076, d + 0.037], [[0.043, 0], [0.043, 0.015], [0, 0.016]], 10, WHITE, { long: 1.3 });
  turned.turned([a, y + 0.093, d + 0.037], [[0.025, 0], [0.024, 0.008], [0, 0.016]], 10, GOLD);
  block(g, a + 0.092, y + 0.068, d - 0.015, a + 0.101, y + 0.18, d + 0.071, IRON, PLAIN);
  for (const s of [-1, 1]) strut(g, [a - 0.11, y + 0.098, d - 0.078], [a + 0.08, y + 0.129 + s * 0.023, d + 0.18], 0.01, OAK, PLAIN);
  for (let j = 0; j < 2; j++) {
    const k = j ? -1.26 : 0.58;
    const at: V = [x, y, cook.z + k];
    turned.turned(at, [[0.06, 0], [0.067, 0.124], [0.061, 0.13]], 8, JADE);
    for (let i = 0; i < 9; i++) strut(g, [x, y + 0.01, at[2]], [x + rng.range(-0.08, 0.08), y + rng.range(0.24, 0.32), at[2] + rng.range(-0.09, 0.09)], 0.009, OAK, PLAIN);
  }
}

/** A ribbon of fired paving, with two gutters and a turn through the open loading yard.
 * It uses the same wet-road reflections and headlight beam as the adjacent pavement. */
function paving(view: CountryView): void {
  const g = new GeoBuilder(true);
  const y = CURB_H + 0.005;
  const centre = (z: number) => lerp(LANE.inlet.x, LANE.pacific.x, smoothstep(54, 72, z));
  const slate: RGB = [0.19, 0.228, 0.235], rust: RGB = [0.57, 0.337, 0.251], band: RGB = [0.79, 0.70, 0.52];
  function strip(z: number, a: number, b: number, color: RGB): void {
    const x = centre(z), x1 = centre(z + 1);
    const u = a / 2, v = b / 2, j = z / 3, k = (z + 1) / 3;
    g.quad(x1 + a, y, z + 1, x1 + b, y, z + 1, x + b, y, z, x + a, y, z, [u, k, v, k, v, j, u, j], color);
  }
  for (let z = 23; z < 109; z++) {
    for (const s of [-1, 1]) {
      strip(z, s * 2 - 0.105, s * 2 + 0.105, slate);
      strip(z, s * 1.815 - 0.08, s * 1.815 + 0.08, (z % 12 === 0) ? slate : band);
    }
    strip(z, -1.735, 1.735, z % 18 === 0 ? scaleRgb(slate, 1.52) : rust);
  }
  const mat = view.city.wet.patch(view.city.surface('plaza', 0.85));
  mat.vertexColors = true;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  view.add(g.build(), mat, { name: 'lantern-paving', split: false });
}

function pool(g: GeoBuilder, x: number, z: number, dx: number, dz: number, color: RGB): void {
  const y = 0.013;
  g.quad(x - dx, y, z + dz, x + dx, y, z + dz, x + dx, y, z - dz, x - dx, y, z - dz, uv(CELL.steam), color);
}

/** The lit parts of the ground and six wisps above the broth share one additive draw.
 * Only those last 24 vertices move, and only close enough to see the pot. */
function steam(g: GeoBuilder, map: THREE.Texture): { mesh: THREE.Mesh; update: (time: number, night: number, open: boolean) => void } {
  const count = 6, first = g.vertexCount;
  const [x, y, z] = POT;
  for (let i = 0; i < count; i++) {
    const width = 0.08 + 0.021 * i, bottom = y + 0.22, top = bottom + 0.73;
    g.quad(x, bottom, z - width, x, bottom, z + width, x, top, z + width, x, top, z - width, uv(CELL.steam), WHITE);
  }
  const geo = g.build();
  const mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  mat.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lantern-light';
  mesh.position.y = CURB_H;
  const colors = geo.getAttribute('color') as THREE.BufferAttribute;
  const positions = geo.getAttribute('position') as THREE.BufferAttribute;
  const update = (time: number, night: number, open: boolean) => {
    mat.opacity = night;
    mesh.visible = night > 0.01;
    geo.setDrawRange(0, geo.index!.count - (open ? 0 : 6 * count));
    if (!open || !mesh.visible) return;
    for (let i = 0; i < count; i++) {
      const t = (time * 0.72 + i / count) % 1;
      const h = y + 0.2 + 0.69 * t, width = 0.08 + 0.113 * t;
      const a = x - Math.sin(time * 2 + i) * width * 0.6, b = z + 0.12 * Math.sin(i * 3.2 + time * 2.5);
      const alpha = 0.39 * Math.sin(t * Math.PI);
      for (let k = 0; k < 4; k++) {
        const n = first + 4 * i + k;
        positions.setXYZ(n, a, h + (k < 2 ? 0 : 0.38), b + (k === 0 || k === 3 ? -width : width));
        colors.setXYZ(n, alpha, 0.84 * alpha, 0.63 * alpha);
      }
    }
    for (const attr of [positions, colors]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(3 * first, 3 * 4 * count);
      attr.needsUpdate = true;
    }
  };
  return { mesh, update };
}

/** Roll the blind into the lintel, keeping the printed slats the same size as they travel. */
function roller(mat: THREE.Material, lamps: Lamp[]) {
  const { counter, cook, clearance, top, opens, closes } = NOODLES;
  const height = clearance - top + 0.09;
  const b = new Batch();
  b.picture(CELL.blind, counter.minX - 0.025, cook.z, top - CURB_H, counter.maxZ - counter.minZ, height, 0.11);
  b.picture(CELL.boards, counter.minX - 0.018, cook.z, top - CURB_H, counter.maxZ - counter.minZ, height, 0.1, 1, BLUE);
  const geo = b.finish(lamps);
  const p = geo.getAttribute('position'), u = geo.getAttribute('uv');
  const sides = [0, 4].map(i => ({ i, v0: u.getY(i), v1: u.getY(i + 2) }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lantern-shutter';
  mesh.castShadow = mesh.receiveShadow = true;
  let previous = 0;
  const update = (hour: number) => {
    const lift = smoothstep(opens - 0.075, opens, hour) + 1 - smoothstep(closes, closes + 0.075, hour);
    mesh.visible = lift < 1;
    if (mesh.visible && lift !== previous) {
      for (const { i, v0, v1 } of sides) {
        for (let n = i; n < i + 2; n++) {
          p.setY(n, top + lift * height);
          u.setY(n + 2, lerp(v1, v0, lift));
        }
      }
      p.needsUpdate = u.needsUpdate = true;
      previous = lift;
    }
    return lift > 0;
  };
  return { mesh, update };
}

export function buildLanternLane(view: CountryView): void {
  paving(view);
  const { canopy, clearance, cook } = NOODLES;
  const { nightU, overhangs } = view.city;
  overhangs.add(canopy.minX, canopy.minZ, canopy.maxX, canopy.maxZ, clearance);
  const roof = LANE.loftRoof;
  overhangs.add(roof.minX, roof.minZ, roof.maxX, roof.maxZ, CURB_H + 3.25);
  const lamps: Lamp[] = [];
  const light = new GeoBuilder(true);
  const shops = new Batch();
  overhead(shops, light);
  loadingBay(shops, -2785, 34.5, -1, WHITE);
  loadingBay(shops, -2799, 39, 1, BONE);
  loadingBay(shops, -2783, 79.8, -1, WHITE);
  netLoft(shops, lamps, light);
  noodleWindow(shops, lamps, light);
  const map = paintLane(view.software, [
    [POT[0], POT[2], 0.18, 0.18],
    [POT[0] - 0.212, cook.z, 0.1, 0.1],
    [POT[0] - 0.1, cook.z + 0.32, 0.085, 0.085],
    [POT[0], cook.z - 1.26, 0.062, 0.062],
    [POT[0], cook.z + 0.58, 0.062, 0.062],
    [POT[0] - 0.053, cook.z + 1.341, 0.2, 0.13],
  ]);
  const mat = stallMaterial(view, 'lantern-lane', map);
  const lane = new THREE.Group();
  lane.name = 'lantern-lane';
  const body = new THREE.Mesh(shops.finish(lamps), mat);
  body.name = 'lantern-arcade';
  body.castShadow = body.receiveShadow = true;
  lane.add(body);

  const warm = new Batch();
  kitchen(warm);
  const shop = new THREE.Mesh(warm.finish(lamps), mat);
  shop.name = 'lantern-kitchen';
  shop.receiveShadow = true;
  const shutter = roller(mat, lamps);
  const spill = steam(light, map);
  lane.add(shop, shutter.mesh, spill.mesh);
  view.moving.add(lane);
  // The lane is on the county grid. Its only long sightlines are at the two gates.
  view.city.detailed({
    update(x, z, reach) {
      const dx = x - LANE.pacific.x;
      const dz = Math.max(0, LANE.inlet.z - z, z - LANE.pacific.z);
      lane.visible = dx * dx + dz * dz <= Math.max(155, reach * 1.8) ** 2;
      if (!lane.visible) return;
      const d2 = (x - cook.x) ** 2 + (z - cook.z) ** 2;
      shop.visible = shutter.update(nightU.hour.value) && d2 < reach * reach;
      spill.update(nightU.time.value, nightU.night.value, noodlesOpen(nightU.hour.value) && d2 < 36 * 36);
    },
  });
}
