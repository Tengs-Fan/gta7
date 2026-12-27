// The working side of Cedar Harbour. Fir Street runs past the glass globe, round a
// seawater inlet and back west along the old factory wharves to Kiln Point.
import { PACIFIC_OFFSET } from './coastalSurvey';
import { IDENTITY } from '../frame';
import { CURB_H } from '../constants';
import { Rng } from '../../core/rng';
import { addProp, mkRect, rectContains, type CityLayout, type Rect } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, pointsOn, lineLength, shoreCurve, type Shore } from '../outline';
import { farZ, INLET_JUNCTIONS, INLET_ROADS } from './inletRoads';

export { INLET_JUNCTIONS, INLET_ROADS };

export const KILN_POINT = 'Kiln Point';
export const GLASS_INLET = 'Glass Inlet';
export const TIDEGLASS = { x: -3230, z: 298, r: 25 };
export const SILOS = { x: -3458, z: 368, r: 6, count: 5 };
// A straight run south all the way down Cedar Street, across the water, and
// through the twelve-metre opening between the studios. Keep the landing clear.
export const GLASS_GAP = { x: -3508, z: 287, heading: 0, length: 14, width: 8, height: 3.36, stunt: true, gap: { name: 'Glass Gap', distance: 47 } };
// Paved service lanes are shortcuts, outside the legal traffic graph.
// The approach and landing are separated by open water on the map as well.
const gapX = GLASS_GAP.x;
export const YARD_LANES = [
  mkRect(gapX - 5, -26, gapX + 5, 11),
  mkRect(gapX - 5, 221, gapX + 5, 281),
  mkRect(gapX - 5, 350, gapX + 5, 401),
  mkRect(gapX - 5.9, 411, gapX + 5.9, 491),
  mkRect(-3559, 448.1, gapX - 5.9, 457.9),
  mkRect(gapX + 5.9, 448.1, -3433, 457.9),
];
export const GANTRY = { x: GLASS_GAP.x, z: 243, half: 5.8, post: 0.34, clearance: 6.5, top: 9.8 };
// Kiln Point's stacks of timber packing cases share their footprints with the renderer.
export const FREIGHT = [
  [-3571, 369, 2], [-3571, 370.75, 1], [-3567, 369, 1], [-3561, 380, 2], [-3559, 380, 2],
  [-3527, 377, 1], [-3525, 377, 1], [-3525, 378.75, 2], [-3495, 359, 2], [-3493, 359, 1],
  [-3440, 382, 1], [-3438, 382, 2], [-3428, 359, 1], [-3426, 359, 1], [-3414, 351, 2],
  [-3547, 449.25, 1], [-3545, 449.25, 2], [-3525, 456.7, 1], [-3498, 449.25, 2], [-3496, 449.25, 1],
  [-3461, 456.75, 2], [-3459, 456.75, 1], [-3457, 456.75, 1], [-3455, 456.75, 1],
].map(([x, z, n]) => ({ ...mkRect(x - 0.95, z - 0.8, x + 0.95, z + 0.8), layers: n, height: 1.32 * n }));

export const INLET_BOX = mkRect(-3768, 144, -3128, 620);

// Follow the water from the west end of the timber promenade, into the inlet and
// out again, round the point to the east. Straight cuts are the old cargo berths.
const wharf: Shore[] = [
  [-3658, 162, 'quay', 'cut'], [-3684, 164, 'rock'], [-3710, 177, 'rock'], [-3726, 213, 'rock'],
  [-3708, 238, 'rock'], [-3652, 273, 'quay'], [-3613, 282, 'quay', 'cut'], [-3557, 282, 'quay', 'cut'],
  [-3528, 299, 'quay'], [-3484, 296, 'quay'], [-3442, 274, 'quay'], [-3413, 270, 'quay'],
  [-3378, 280, 'quay'], [-3360, 304, 'quay'], [-3374, 329, 'quay'],
  [-3408, 343, 'quay', 'cut'], [-3502, 343, 'quay', 'cut'],
  [-3527, 357, 'quay', 'cut'], [-3627, 357, 'quay', 'cut'], [-3670, 369, 'rock'],
  [-3711, 392, 'rock'], [-3732, 428, 'rock'], [-3721, 473, 'rock'], [-3694, 484, 'rock'],
  [-3661, 512, 'rock'], [-3619, 526, 'rock'], [-3567, 523, 'rock'], [-3511, 546, 'rock'],
  [-3482, 581, 'rock'], [-3423, 591, 'rock'], [-3380, 569, 'rock'], [-3332, 579, 'rock'],
  [-3293, 553, 'rock'], [-3236, 540, 'rock'], [-3198, 501, 'rock'], [-3202, 459, 'rock'],
  [-3228, 413, 'rock'], [-3218, 383, 'rock'], [-3185, 350, 'quay'], [-3163, 326, 'quay'],
  [-3157, 287, 'quay'], [-3184, 242, 'quay'], [-3179, 199, 'rock'], [-3221, 169, 'rock'],
  [-3268, 150, 'quay', 'cut'],
];
const edge = shoreCurve([...wharf, [-3268, 256, 'quay', 'cut']], 5);
export const INLET_EDGE = Float64Array.from(edge.pts);
export const INLET_BANK = edge.edge;
// Close directly along the three walls of the original quay. The pinched polygon
// excludes the six older blocks, including where the new ground wraps their corners.
export const INLET_LAND = Float64Array.from([...INLET_EDGE, -3268, 256, -3658, 256]);
const ground = new OutlineIndex([INLET_LAND], true);
export const onInlet = (x: number, z: number) => rectContains(INLET_BOX, x, z) && ground.contains(x, z);
export const inletShore = new LineIndex([INLET_EDGE], 30);

const routes = INLET_ROADS.map(r => Float64Array.from(r.pts));
const streets = new LineIndex(routes, 20);
// The exterior kerb runs from one side of Fir Street to the other. Split the inner
// kerb into three blocks wherever the two cross streets touch it.
export function inletKerbs(d: number, footpath = false): { outer: number[]; blocks: number[][] } {
  const pts = routes[1]!.slice(0, -2);
  const out = offsetLine(pts, d, true);
  const inn = offsetLine(pts, -d, true);
  const westStart = pts.indexOf(-3564);
  const westEnd = pts.indexOf(-3564, westStart + 2);
  const middleEnd = pts.indexOf(-3428, westEnd);
  const outer = [-3308 - d, 406 - d, ...out.slice(2), -3308 + d, 406 - d];
  // Remove the old midpoint at both southern mouths for a single walk crossing.
  // The kerb turns onto the ramp until the deck stands above the pavement.
  for (const { x, z } of INLET_JUNCTIONS) if (z > 490) {
    const cut = [x - d, z + d, x - d, z + 22, x + d, z + 22, x + d, z + d];
    outer.splice(outer.lastIndexOf(x), 2, ...(footpath ? [] : cut));
  }
  return {
    outer,
    blocks: [
      [-3564 - d, 406 + d, ...inn.slice(westStart + 2, westEnd), -3564 - d, 496 - d],
      [-3564 + d, 406 + d, -3564 + d, 496 - d, ...inn.slice(westEnd + 2, middleEnd), -3428 - d, farZ - d, -3428 - d, 406 + d],
      [-3428 + d, 406 + d, -3428 + d, farZ - d, ...inn.slice(middleEnd + 2), -3308, 406 + d],
    ],
  };
}

export function inletRoadDistance(x: number, z: number): number {
  let d = streets.dist(x, z);
  if (z >= 496 && z <= 518) d = Math.min(d, Math.abs(x + 3564));
  if (z >= farZ && z <= farZ + 22) d = Math.min(d, Math.abs(x + 3428));
  return d;
}

// Reclaimed warehouses with a short cut between the courtyards, and a marine
// works facing the pontoon. The rectangles include the loading doors and piers.
export interface Workshop extends Rect {
  name: string;
  bays: number;
  height: number;
  south: boolean;
}
function shed(x: number, z: number, w: number, depth: number, height: number, bays: number, name: string, south = false): Workshop {
  return { ...mkRect(x, z, x + w, z + depth), height, bays, name, south };
}
export const WORKSHOPS = [
  shed(-3618, 424, 41, 53, 10, 3, 'KILN 04'),
  shed(-3550, 419, 36, 29, 8.6, 3, 'HOT GLASS'),
  shed(-3502, 419, 60, 29, 11, 4, 'INK & PAPER'),
  shed(-3550, 458, 36, 25, 7, 3, 'WHEELHOUSE', true),
  shed(-3502, 458, 62, 34, 10, 5, 'NIGHT SHIFT', true),
  shed(-3416, 418, 48, 30, 10.4, 4, 'HULL NO. 6'),
  shed(-3621, 368, 45, 27, 8, 3, 'SAIL LOFT', true),
  shed(-3408, 357, 39, 33, 11, 3, 'MARINE WORKS', true),
  shed(-3350, 319, 29, 26, 8, 2, 'OAR HOUSE'),
];
/** The last two workshops have full-width slipways on their north sides. */
export const INLET_SLIPS = [mkRect(-3405, 318, -3399, 352), mkRect(-3383, 311, -3377, 345)];
export const SLIPWAY = 'Marine Works';
export const INLET_PROMENADE = mkRect(-3634, 256, -3371, 266);

// A continuous margin, wider along the broken sea coast than in the inset docks.
// The map traces this same field and tree trunks are planted inside it.
function originalLawn(x: number, z: number): number {
  const park = Math.min(
    x + 3658, 520 - z,
    Math.max(-3235 - x, 385 - z), Math.max(-3268 - x, z - 248),
    Math.max(-3297 - x, z - 394, 322 - z, 50 - Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z))
  );
  const edge = inletShore.dist(x, z);
  return Math.max(park, 10 - streets.dist(x, z), 2 + (onInlet(x, z) ? -edge : edge));
}
export function inletLawn(x: number, z: number): number {
  const lawn = originalLawn(x, z);
  return z < 496 ? lawn : Math.max(lawn, 10 - Math.min(Math.abs(x + 3428), Math.abs(x + 3564)));
}

export const INLET_TREES: Array<{ x: number; z: number; size: number; pine: boolean }> = [];
const green = new Rng(47333);
const tree = (x: number, z: number, pine: boolean) => {
  if (!onInlet(x, z) || inletShore.dist(x, z) < 4 || streets.dist(x, z) < 12 ||
      Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z) < 47) return;
  INLET_TREES.push({ x, z, size: green.range(0.95, pine ? 1.68 : 1.19), pine });
};
for (let z = 149; z < 610; z += 9) for (let x = -3735; x < -3150; x += 9) {
  const a = x + green.range(-3.8, 3.8);
  const b = z + green.range(-3.8, 3.8);
  const park = originalLawn(a, b) < -1.4;
  if (park && green.chance(0.54 + 0.19 * Math.sin((a + PACIFIC_OFFSET) / 11))) tree(a, b, green.chance(0.9));
}

// Transplant the eleven trees on the Keel St approach to the adjoining verge after
// the seeded planting, preserving all other trees and every prop number.
const verge = [[-3442, 528], [-3414, 528], [-3414, 536], [-3442, 548], [-3442, 556], [-3442, 564],
  [-3448, 560], [-3442, 572], [-3448, 576], [-3414, 582], [-3454, 580]] as const;
let moved = 0;
for (const p of INLET_TREES) if (p.z > farZ && Math.abs(p.x + 3428) < 13) [p.x, p.z] = verge[moved++]!;

// Put an unbroken footpath down each side of a street. Split its straight
// stretches at crossing ends, so a pedestrian waits on the kerb for the light.
export function layInlet(layout: CityLayout): void {
  layout.ramps.push({ id: layout.ramps.length, ...GLASS_GAP });
  const walks = layout.country.walks;
  const walk = (ax: number, az: number, bx: number, bz: number) => walks.push({ ax, az, bx, bz, spawn: true });
  const d = 7.5;
  const { outer, blocks } = inletKerbs(d, true);
  const crossings = [-3564, -3428, -3308];
  for (const path of [[-3308 - d, 216 + d, ...outer, -3308 + d, 216 + d], ...blocks.map(p => [...p, p[0]!, p[1]!])]) {
    for (let i = 2; i < path.length; i += 2) {
      const x = path[i - 2]!, z = path[i - 1]!, a = path[i]!, b = path[i + 1]!;
      if (z !== b) {
        walk(x, z, a, b);
        continue;
      }
      const cuts = INLET_JUNCTIONS.filter(q => Math.abs(q.z - z) === d)
        .flatMap(q => [q.x - d, q.x + d]).filter(q => q > Math.min(x, a) && q < Math.max(x, a));
      const xs = [x, ...cuts.sort((u, v) => (u - v) * Math.sign(a - x)), a];
      for (let j = 1; j < xs.length; j++) walk(xs[j - 1]!, z, xs[j]!, z);
    }
  }
  for (const { x, z, north } of INLET_JUNCTIONS) {
    for (const a of [x - d, x + d]) walk(a, z - d, a, z + d);
    const b = z + (north ? -d : d);
    walk(x - d, b, x + d, b);
  }
  for (const rect of INLET_SLIPS) layout.decks.push({ rect, name: SLIPWAY, frame: IDENTITY, bridge: false, y: CURB_H + 0.01 });
  for (const x of [-3618, -3588, -3558, -3528, -3498, -3468, -3438, -3408, -3378]) {
    addProp(layout, 'lamp', x, 265, Math.PI, 1, CURB_H);
    addProp(layout, 'bench', x + 4, 264, 0, 1, CURB_H);
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * 2 * i / 14;
    if (i === 7) continue; // Straight into the main doors.
    const x = TIDEGLASS.x + 43 * Math.cos(a);
    const z = TIDEGLASS.z + 43 * Math.sin(a);
    if (i % 2 === 0) addProp(layout, 'lamp', x, z, -Math.PI / 2 - a, 1, CURB_H);
    else addProp(layout, 'bench', x, z, Math.PI / 2 - a, 1, CURB_H);
  }
  for (const d of [-1, 1]) {
    addProp(layout, 'lamp', GLASS_GAP.x + d * 5.6, 278, -d * Math.PI / 2, 1);
    addProp(layout, 'lamp', GLASS_GAP.x + d * 7, 359, -d * Math.PI / 2, 1);
  }
  // A restored ship unloader overlooks Glass Inlet. Its bogies flank the
  // original tracks, leaving an open passage beside the jump.
  addProp(layout, 'crane', -3541, 367, Math.PI, 1);
  for (const x of [-3557, -3528, -3488, -3420, -3359]) {
    addProp(layout, 'lamp', x, 390, Math.PI * 0.5, 1);
    addProp(layout, 'bench', x + 1, 387, 0, 1);
  }
  // A line of shade trees, interspersed with waste bins and hydrants. The
  // turning paths at both ends and the loading doors are kept clear.
  for (const x of [-3603, -3586, -3526, -3484, -3460, -3392, -3348, -3292]) {
    const dz = x === -3603 || x === -3484 || x === -3348 ? -1 : 1;
    addProp(layout, 'tree', x, 406 + dz * 9.6, x, 0.87);
    addProp(layout, x < -3484 ? 'bin' : 'hydrant', x - 3, 406 + dz * 6.2, 0, 1);
  }
  for (const p of INLET_TREES) addProp(layout, p.pine ? 'pine' : 'tree', p.x, p.z, p.x * 2, p.size, CURB_H);
  for (const route of routes) {
    const at = pointsOn(route);
    const length = lineLength(route);
    for (let i = 22; i < length - 10; i += 27) {
      const { x, z, dx, dz } = at(i);
      const px = x - 6 * dz, pz = z + 6 * dx;
      if (inletRoadDistance(px, pz) < 5.9 || crossings.some(c => Math.abs(px - c) < 13 && Math.abs(dx) > 0.99)) continue;
      if (YARD_LANES.some(lane => rectContains(lane, px, pz))) continue;
      addProp(layout, 'lamp', px, pz, Math.atan2(dz, -dx), 1, CURB_H);
    }
  }
}
