// The working side of Cedar Harbour. Fir Street runs past the glass globe, round a
// seawater inlet and back west along the old factory wharves to Kiln Point.
import { IDENTITY } from '../frame';
import { CURB_H } from '../constants';
import { Rng } from '../../core/rng';
import { addProp, mkRect, rectContains, type CityLayout, type Rect } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, pointsOn, lineLength, shoreCurve, type Shore } from '../outline';
import { Centreline } from './centreline';
import type { CountryRoad } from './index';

export const KILN_POINT = 'Kiln Point';
export const GLASS_INLET = 'Glass Inlet';
export const TIDEGLASS = { x: -2462, z: 298, r: 25 };
export const SILOS = { x: -2690, z: 368, r: 6, count: 5 };
// A straight run south all the way down Cedar Street, across the water, and
// through the twelve-metre opening between the studios. Keep the landing clear.
export const GLASS_GAP = { x: -2740, z: 287, heading: 0, length: 14, width: 8, height: 3.36, stunt: true, gap: { name: 'Glass Gap', distance: 47 } };
// Paved service lanes are shortcuts, outside the legal traffic graph.
// The approach and landing are separated by open water on the map as well.
const gapX = GLASS_GAP.x;
export const YARD_LANES = [
  mkRect(gapX - 5, -26, gapX + 5, 11),
  mkRect(gapX - 5, 221, gapX + 5, 281),
  mkRect(gapX - 5, 350, gapX + 5, 401),
  mkRect(gapX - 5.9, 411, gapX + 5.9, 491),
  mkRect(-2791, 448.1, gapX - 5.9, 457.9),
  mkRect(gapX + 5.9, 448.1, -2665, 457.9),
];
export const GANTRY = { x: GLASS_GAP.x, z: 243, half: 5.8, post: 0.34, clearance: 6.5, top: 9.8 };
// Kiln Point's stacks of timber packing cases share their footprints with the renderer.
export const FREIGHT = [
  [-2803, 369, 2], [-2803, 370.75, 1], [-2799, 369, 1], [-2793, 380, 2], [-2791, 380, 2],
  [-2759, 377, 1], [-2757, 377, 1], [-2757, 378.75, 2], [-2727, 359, 2], [-2725, 359, 1],
  [-2672, 382, 1], [-2670, 382, 2], [-2660, 359, 1], [-2658, 359, 1], [-2646, 351, 2],
  [-2779, 449.25, 1], [-2777, 449.25, 2], [-2757, 456.7, 1], [-2730, 449.25, 2], [-2728, 449.25, 1],
  [-2693, 456.75, 2], [-2691, 456.75, 1], [-2689, 456.75, 1], [-2687, 456.75, 1],
].map(([x, z, n]) => ({ ...mkRect(x - 0.95, z - 0.8, x + 0.95, z + 0.8), layers: n, height: 1.32 * n }));

export const INLET_BOX = mkRect(-3000, 144, -2360, 620);

// Follow the water from the west end of the timber promenade, into the inlet and
// out again, round the point to the east. Straight cuts are the old cargo berths.
const wharf: Shore[] = [
  [-2890, 162, 'quay', 'cut'], [-2916, 164, 'rock'], [-2942, 177, 'rock'], [-2958, 213, 'rock'],
  [-2940, 238, 'rock'], [-2884, 273, 'quay'], [-2845, 282, 'quay', 'cut'], [-2789, 282, 'quay', 'cut'],
  [-2760, 299, 'quay'], [-2716, 296, 'quay'], [-2674, 274, 'quay'], [-2645, 270, 'quay'],
  [-2610, 280, 'quay'], [-2592, 304, 'quay'], [-2606, 329, 'quay'],
  [-2640, 343, 'quay', 'cut'], [-2734, 343, 'quay', 'cut'],
  [-2759, 357, 'quay', 'cut'], [-2859, 357, 'quay', 'cut'], [-2902, 369, 'rock'],
  [-2943, 392, 'rock'], [-2964, 428, 'rock'], [-2953, 473, 'rock'], [-2926, 484, 'rock'],
  [-2893, 512, 'rock'], [-2851, 526, 'rock'], [-2799, 523, 'rock'], [-2743, 546, 'rock'],
  [-2714, 581, 'rock'], [-2655, 591, 'rock'], [-2612, 569, 'rock'], [-2564, 579, 'rock'],
  [-2525, 553, 'rock'], [-2468, 540, 'rock'], [-2430, 501, 'rock'], [-2434, 459, 'rock'],
  [-2460, 413, 'rock'], [-2450, 383, 'rock'], [-2417, 350, 'quay'], [-2395, 326, 'quay'],
  [-2389, 287, 'quay'], [-2416, 242, 'quay'], [-2411, 199, 'rock'], [-2453, 169, 'rock'],
  [-2500, 150, 'quay', 'cut'],
];
const edge = shoreCurve([...wharf, [-2500, 256, 'quay', 'cut']], 5);
export const INLET_EDGE = Float64Array.from(edge.pts);
export const INLET_BANK = edge.edge;
// Close directly along the three walls of the original quay. The pinched polygon
// excludes the six older blocks, including where the new ground wraps their corners.
export const INLET_LAND = Float64Array.from([...INLET_EDGE, -2500, 256, -2890, 256]);
const ground = new OutlineIndex([INLET_LAND], true);
export const onInlet = (x: number, z: number) => rectContains(INLET_BOX, x, z) && ground.contains(x, z);
export const inletShore = new LineIndex([INLET_EDGE], 30);

// Keep the long approaches to the signals on the axes, even where the road sweeps
// around the two ends. The two bends on Foundry Crescent take it out to the bay.
const west = -Math.PI / 2;
const south = new Centreline(-2540, 216, 0).to(-2540, 406);
const crescent = new Centreline(-2540, 406, west).to(-2660, 406).to(-2796, 406)
  .to(-2831, 406).arc(45, 180, 18).to(-2796, 496)
  .to(-2768, 496).arc(136, -18, 2).arc(136, 18, 2);
const farZ = crescent.pts.at(-1)!;
crescent.to(-2660, farZ).to(-2514, farZ).arc((farZ - 406) / 2, 180, 18).to(-2540, 406);
const spoke = new Centreline(-2660, 406, 0).to(-2660, farZ);
const kiln = new Centreline(-2796, 406, 0).to(-2796, 496);
export const INLET_JUNCTIONS = [
  ...[south, spoke, kiln].map(r => ({ x: r.pts[0]!, z: 406, north: r === south })),
  { x: -2660, z: farZ, north: true }, { x: -2796, z: 496, north: true },
];

const road = (name: string, { pts, radii }: Centreline): CountryRoad =>
  ({ name, pts, radii, kind: 'country', lanes: 1, width: 10, priority: 1 });
export const INLET_ROADS = [
  road('Fir St', south), road('Foundry Crescent', crescent), road('Keel St', spoke), road('Kiln Lane', kiln),
];
const routes = INLET_ROADS.map(r => Float64Array.from(r.pts));
const streets = new LineIndex(routes, 20);
// The exterior kerb runs from one side of Fir Street to the other. Split the inner
// kerb into three blocks wherever the two cross streets touch it.
export function inletKerbs(d: number): { outer: number[]; blocks: number[][] } {
  const pts = routes[1]!.slice(0, -2);
  const out = offsetLine(pts, d, true);
  const inn = offsetLine(pts, -d, true);
  const westStart = pts.indexOf(-2796);
  const westEnd = pts.indexOf(-2796, westStart + 2);
  const middleEnd = pts.indexOf(-2660, westEnd);
  return {
    outer: [-2540 - d, 406 - d, ...out.slice(2), -2540 + d, 406 - d],
    blocks: [
      [-2796 - d, 406 + d, ...inn.slice(westStart + 2, westEnd), -2796 - d, 496 - d],
      [-2796 + d, 406 + d, -2796 + d, 496 - d, ...inn.slice(westEnd + 2, middleEnd), -2660 - d, farZ - d, -2660 - d, 406 + d],
      [-2660 + d, 406 + d, -2660 + d, farZ - d, ...inn.slice(middleEnd + 2), -2540, 406 + d],
    ],
  };
}

export const inletRoadDistance = (x: number, z: number) => streets.dist(x, z);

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
  shed(-2850, 424, 41, 53, 10, 3, 'KILN 04'),
  shed(-2782, 419, 36, 29, 8.6, 3, 'HOT GLASS'),
  shed(-2734, 419, 60, 29, 11, 4, 'INK & PAPER'),
  shed(-2782, 458, 36, 25, 7, 3, 'WHEELHOUSE', true),
  shed(-2734, 458, 62, 34, 10, 5, 'NIGHT SHIFT', true),
  shed(-2648, 418, 48, 30, 10.4, 4, 'HULL NO. 6'),
  shed(-2853, 368, 45, 27, 8, 3, 'SAIL LOFT', true),
  shed(-2640, 357, 39, 33, 11, 3, 'MARINE WORKS', true),
  shed(-2582, 319, 29, 26, 8, 2, 'OAR HOUSE'),
];
/** The last two workshops have full-width slipways on their north sides. */
export const INLET_SLIPS = [mkRect(-2637, 318, -2631, 352), mkRect(-2615, 311, -2609, 345)];
export const SLIPWAY = 'Marine Works';
export const INLET_PROMENADE = mkRect(-2866, 256, -2603, 266);

// A continuous margin, wider along the broken sea coast than in the inset docks.
// The map traces this same field and tree trunks are planted inside it.
export function inletLawn(x: number, z: number): number {
  const park = Math.min(
    x + 2890, 520 - z,
    Math.max(-2467 - x, 385 - z), Math.max(-2500 - x, z - 248),
    Math.max(-2529 - x, z - 394, 322 - z, 50 - Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z))
  );
  const edge = inletShore.dist(x, z);
  return Math.max(park, 10 - inletRoadDistance(x, z), 2 + (onInlet(x, z) ? -edge : edge));
}

export const INLET_TREES: Array<{ x: number; z: number; size: number; pine: boolean }> = [];
const green = new Rng(47333);
const tree = (x: number, z: number, pine: boolean) => {
  if (!onInlet(x, z) || inletShore.dist(x, z) < 4 || inletRoadDistance(x, z) < 12 ||
      Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z) < 47) return;
  INLET_TREES.push({ x, z, size: green.range(0.95, pine ? 1.68 : 1.19), pine });
};
for (let z = 149; z < 610; z += 9) for (let x = -2967; x < -2382; x += 9) {
  const a = x + green.range(-3.8, 3.8);
  const b = z + green.range(-3.8, 3.8);
  const park = inletLawn(a, b) < -1.4;
  if (park && green.chance(0.54 + 0.19 * Math.sin(a / 11))) tree(a, b, green.chance(0.9));
}

// Put an unbroken footpath down each side of a street. Split its straight
// stretches at crossing ends, so a pedestrian waits on the kerb for the light.
export function layInlet(layout: CityLayout): void {
  layout.ramps.push({ id: layout.ramps.length, ...GLASS_GAP });
  const walks = layout.country.walks;
  const walk = (ax: number, az: number, bx: number, bz: number) => walks.push({ ax, az, bx, bz, spawn: true });
  const d = 7.5;
  const { outer, blocks } = inletKerbs(d);
  const crossings = [-2796, -2660, -2540];
  for (const path of [[-2540 - d, 216 + d, ...outer, -2540 + d, 216 + d], ...blocks.map(p => [...p, p[0]!, p[1]!])]) {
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
  for (const x of [-2850, -2820, -2790, -2760, -2730, -2700, -2670, -2640, -2610]) {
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
  addProp(layout, 'crane', -2773, 367, Math.PI, 1);
  for (const x of [-2789, -2760, -2720, -2652, -2591]) {
    addProp(layout, 'lamp', x, 390, Math.PI * 0.5, 1);
    addProp(layout, 'bench', x + 1, 387, 0, 1);
  }
  // A line of shade trees, interspersed with waste bins and hydrants. The
  // turning paths at both ends and the loading doors are kept clear.
  for (const x of [-2835, -2818, -2758, -2716, -2692, -2624, -2580, -2524]) {
    const dz = x === -2835 || x === -2716 || x === -2580 ? -1 : 1;
    addProp(layout, 'tree', x, 406 + dz * 9.6, x, 0.87);
    addProp(layout, x < -2716 ? 'bin' : 'hydrant', x - 3, 406 + dz * 6.2, 0, 1);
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
