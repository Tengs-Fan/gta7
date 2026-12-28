// Glass Inlet. The old yards and public market share a peninsula between two
// bridges. At the head of the creek, Fir and Expo wrap around Tideglass.
import { PACIFIC_OFFSET } from './coastalSurvey';
import { IDENTITY } from '../frame';
import { CURB_H, WATER_Y } from '../constants';
import type { StaticGrid } from '../colliders';
import { Rng } from '../../core/rng';
import { addProp, mkRect, rectContains, type CityLayout, type ParkingSpot, type Rect } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, pointsOn, lineLength, reversed, shoreCurve, type Shore } from '../outline';
import { creekHeight, creekRise, layCreekBridges } from './creekBridges';
import {
  CREEK_BRIDGE, CREEK_CHANNEL, CREEK_NORTH, CREEK_X, GULL_X, ORCA_X,
  INLET_CYCLE, INLET_JUNCTIONS, INLET_ROADS, INLET_SECTIONS, YARD_APPROACHES, YARD_LINE,
} from './inletRoads';
import { blockFaces } from './blockFaces';

export { INLET_CYCLE, INLET_JUNCTIONS, INLET_ROADS };

export const KILN_POINT = 'Kiln Point';
export const GLASS_INLET = CREEK_BRIDGE;
export const TIDEGLASS = { x: -3230, z: 298, r: 25 };
export { INLET_TOWERS, INLET_BRICKS } from './inletLots';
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
  mkRect(gapX + 5.9, 448.1, -3427, 457.9),
  mkRect(-3697, 401.6, GULL_X - 5, 410.4),
];
export const GANTRY = { x: GLASS_GAP.x, z: 243, half: 5.8, post: 0.34, clearance: 6.5, top: 9.8 };
// Kiln Point's stacks of timber packing cases share their footprints with the renderer.
export const FREIGHT = [
  [-3584, 360.7, 2], [-3584, 362.45, 1], [-3580, 360.7, 1], [-3559, 380, 2], [-3557, 380, 2],
  [-3527, 377, 1], [-3525, 377, 1], [-3525, 378.75, 2], [-3495, 359, 2], [-3493, 359, 1],
  [-3440, 382, 1], [-3438, 382, 2], [-3428, 359, 1], [-3426, 359, 1], [-3426, 360.75, 2],
  [-3547, 449.25, 1], [-3545, 449.25, 2], [-3525, 456.7, 1], [-3498, 449.25, 2], [-3496, 449.25, 1],
  [-3461, 456.75, 2], [-3459, 456.75, 1], [-3457, 456.75, 1], [-3455, 456.75, 1],
].map(([x, z, n]) => ({ ...mkRect(x - 0.95, z - 0.8, x + 0.95, z + 0.8), layers: n, height: 1.32 * n }));

export const INLET_BOX = mkRect(-3768, 144, -3128, YARD_LINE.z);

// Follow the water from the west end of the timber promenade, into the inlet and
// out again, round the point to the east. Straight cuts are the old cargo berths.
const wharf: Shore[] = [
  [-3658, 162, 'quay', 'cut'], [-3689, 166, 'rock'], [-3712, 185, 'rock'], [-3725, 213, 'rock'],
  [-3704, 243, 'rock'], [-3657, 269, 'quay'],
  // Small stone abutments on dry land leave room beneath each span for the seawall.
  [-3621, 297, 'quay', 'cut'], [-3595, 297, 'quay', 'cut'], [-3564, 276, 'quay'], [-3546, 279, 'quay'],
  [-3528, 299, 'quay', 'cut'], [-3484, 296, 'quay', 'cut'], [-3454, 273, 'quay'], [-3440, 275, 'quay'],
  [-3421, 297, 'quay', 'cut'], [-3395, 297, 'quay', 'cut'], [-3375, 276, 'quay'], [-3343, 266, 'quay'],
  [-3320, 277, 'quay'], [-3307, 300, 'quay'], [-3312, 325, 'quay'], [-3332, 343, 'quay'],
  [-3351, 351, 'quay', 'cut'], [-3421, 351, 'quay', 'cut'], [-3467, 351, 'quay', 'cut'],
  [-3493, 343, 'quay', 'cut'], [-3522, 343, 'quay', 'cut'], [-3541, 354, 'quay', 'cut'],
  [-3595, 354, 'quay', 'cut'], [-3621, 354, 'quay', 'cut'],
  // Kiln Point's blunt loading faces and the little basin behind the market.
  [-3654, 338, 'quay', 'cut'], [-3685, 338, 'quay', 'cut'], [-3718, 357, 'quay', 'cut'],
  [-3718, 388, 'quay', 'cut'], [-3706, 429, 'quay', 'cut'],
  [-3637, 429, 'quay', 'cut'], [-3627, 438, 'quay'], [-3639, 452, 'quay'], [-3689, 464, 'rock'],
  [-3705, 478, 'rock'], [-3698, 497, 'rock'], [-3655, 516, 'rock'], [-3635, 532, 'rock'],
  [YARD_LINE.west, YARD_LINE.z, 'quay', 'cut'], [YARD_LINE.east, YARD_LINE.z, 'rock', 'cut'],
  // The point pulls back to leave a fairway for the ferries turning for Tideglass.
  [-3157, 509, 'rock'], [-3162, 480, 'rock'], [-3173, 447, 'quay'], [-3176, 407, 'quay'],
  [-3186, 379, 'rock'], [-3183, 351, 'quay'], [-3163, 326, 'quay'],
  [-3157, 307, 'quay', 'cut'], [-3157, 287, 'quay', 'cut'], [-3160, 250, 'quay'],
  [-3174, 204, 'rock'], [-3175, 176, 'rock'], [-3202, 161, 'rock'], [-3238, 157, 'rock'],
  [-3268, 150, 'quay', 'cut'],
];
const edge = shoreCurve([...wharf, [-3268, 256, 'quay', 'cut']], 5);
export const INLET_EDGE = Float64Array.from(edge.pts);
export const INLET_BANK = edge.edge;
// Keep the common edge for the land polygon, but never trace it as water.
const join = INLET_EDGE.indexOf(YARD_LINE.z) + 1;
export const INLET_SHORES = [INLET_EDGE.subarray(0, join), INLET_EDGE.subarray(join)];
// Follow the west, south and east seams of the downtown quay without
// overlapping its paving, including the land wrapped round both corners.
export const INLET_LAND = Float64Array.from([...INLET_EDGE, -3268, 256, -3658, 256]);
const ground = new OutlineIndex([INLET_LAND], true);
export const onInlet = (x: number, z: number) => rectContains(INLET_BOX, x, z) && ground.contains(x, z);
export const inletShore = new LineIndex(INLET_SHORES, 30);

const streets = new LineIndex([...INLET_SECTIONS, ...YARD_APPROACHES], 20);
export const inletRoadDistance = (x: number, z: number) => streets.dist(x, z);

// Join the open kerbs round each bank. The arms at the two southern
// abutments end early so pedestrians can pass underneath on level ground.
export function inletKerbs(d: number) {
  const { minZ: north, maxZ: south } = CREEK_CHANNEL;
  const sections = INLET_SECTIONS.map(p => p[1] === CREEK_NORTH && CREEK_X.some(x => x === p[0])
    ? Float64Array.of(p[0]!, south, p[2]!, p[3]!) : p);
  const { blocks, open } = blockFaces([...sections, ...YARD_APPROACHES], d);
  const from = (x: number, z: number) => open.find(p => p[0] === x && p[1] === z)!;
  const west = [
    ...from(-3308 - d, CREEK_NORTH), ...from(ORCA_X - d, south), ...from(GULL_X - d, south),
  ];
  const east = from(-3220 + d, YARD_LINE.z);
  const expo = from(-3268, 216 + d);
  const feet = CREEK_X.map(x => [x - d, CREEK_NORTH, x - d, north, x + d, north, x + d, CREEK_NORTH]);
  const paving = [
    ...blocks,
    Float64Array.from([...west, ...reversed(INLET_SHORES[0]!), -3658, CREEK_NORTH, ...feet.flat()]),
    Float64Array.from([...east, ...reversed(INLET_SHORES[1]!)]),
    Float64Array.from([...expo, -3268, CREEK_NORTH]),
    from(-3564 + d, YARD_LINE.z), from(-3428 + d, YARD_LINE.z),
  ];
  return { blocks, paving, walls: [...open, ...feet, ...blocks.map(p => [...p, p[0]!, p[1]!])] };
}
export const INLET_KERBS = inletKerbs(5);
const raised = new OutlineIndex(INLET_KERBS.paving, true);
export const inletPavement = (x: number, z: number) => raised.contains(x, z);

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
  shed(-3647, 362, 24, 31, 10, 2, 'KILN 04', true),
  shed(-3550, 419, 36, 29, 8.6, 3, 'HOT GLASS'),
  shed(-3502, 419, 60, 29, 11, 4, 'INK & PAPER'),
  shed(-3550, 458, 36, 25, 7, 3, 'WHEELHOUSE', true),
  shed(-3502, 458, 62, 32, 10, 5, 'NIGHT SHIFT', true),
  shed(-3699, 360, 42, 33, 10.4, 4, 'HULL NO. 6', true),
  shed(-3596, 364, 34, 29, 8, 3, 'SAIL LOFT', true),
  shed(-3395, 361, 22, 32, 11, 2, 'MARINE WORKS', true),
  shed(-3371, 361, 20, 29, 8, 2, 'OAR HOUSE'),
];
/** The last two workshops have slipways on their north sides. */
export const INLET_SLIPS = [mkRect(-3386, 318, -3380, 352), mkRect(-3365, 311, -3359, 352)];
export const SLIPWAY = 'Marine Works';
export const WORKBOAT_PIER = mkRect(-3344, 262, -3340, 298);
export const WORKBOATS = [{ x: -3347, z: 288 }, { x: -3337, z: 284 }];
export const INLET_PROMENADE = [
  mkRect(-3652, 256, -3618, 266), mkRect(-3598, 256, -3514, 266),
  mkRect(-3502, 256, -3418, 266), mkRect(-3398, 256, -3345, 264),
  mkRect(-3697, 414, -3641, 429), mkRect(-3718, 361, -3708, 386),
];

const cycleTrack = new LineIndex(INLET_CYCLE, 8);

// Two parking courts sit behind the last row of shops before the old rail yard.
export const INLET_PARKING: ParkingSpot[] = [];
export const INLET_LOTS: Rect[] = [];
for (const [x, sign] of [[-3596, -1], [-3184, 1]] as const) {
  for (let i = 0; i < 5; i++) INLET_PARKING.push({ x, z: 517 + 4 * i, heading: sign * Math.PI / 2 });
  INLET_LOTS.push(sign < 0 ? mkRect(x - 3.7, 514, x + 12, 536) : mkRect(-3215, 514, x + 3.7, 536));
}

export const INLET_TABLES = [
  [-3693, 396.8], [-3687, 396.8], [-3673, 396.8], [-3667, 396.8], [-3643, 396.8],
  [-3252, 346], [-3246, 346], [-3240, 346],
] as const;
export const KILN_GATE = { x: -3633, z: 406, half: 8.5, clearance: 5.9 };
// From the lighthouse end to the market gate. These locations also set
// the order of the food and flower offers in sim/cedarMarket.ts.
export const KILN_STALLS = ([
  [-3689, '#ad3023', 'SOCKEYE', 'GLASS INLET', 'HOOK & LINE'],
  [-3677, '#137269', 'ORCHARD', 'PIPPIN HOLLOW', 'PICKED TODAY'],
  [-3665, '#bd6521', 'BUNS', 'MARBLE & RYE', 'OVEN WARM'],
  [-3653, '#426692', 'CUT STEMS', 'SUNSET', 'FRESH FLOWERS'],
  [-3641, '#8c3544', 'BERRIES', 'LAZY Q', 'WILD BERRIES'],
] as const).map(([x, colour, sign, supplier, line]) => ({
  ...mkRect(x - 3.4, 415, x + 3.4, 419.4), colour, sign, supplier, line,
}));

export const KILN_COUNTERS = KILN_STALLS.map(stall => ({
  x: (stall.minX + stall.maxX) / 2, z: stall.minZ + 2, front: stall.minZ,
}));

export function addKilnColliders(grid: StaticGrid): void {
  for (const [x, z] of INLET_TABLES) grid.addCircle(x, z, 1.24, CURB_H, 1.07, 'bench');
  const { x, z, half, clearance } = KILN_GATE;
  for (const a of [z - half, z + half]) grid.addBox(x - 0.5, a - 0.5, x + 0.5, a + 0.5, CURB_H, 8, 'pillar');
  grid.addBox(x - 0.48, z - half, x + 0.48, z + half, clearance, 8.6, 'wall');
  // The side aisles are open. A visitor can duck under the awnings
  // and walk the whole line behind the sales counters.
  for (const r of KILN_STALLS) {
    grid.addBox(r.minX, r.minZ, r.maxX, r.minZ + 1.38, CURB_H, 1.37, 'wall');
    grid.addBox(r.minX, r.maxZ - 0.18, r.maxX, r.maxZ, CURB_H, 2.65, 'wall');
    grid.addBox(r.minX - 0.34, r.minZ - 0.42, r.maxX + 0.34, r.maxZ + 0.42, 2.63, 3.48, 'wall');
  }
}

// Seafront groves stop at the broad walking and cycling paths along the quays.
// Use the same field for the grass triangles, the chart and tree placement.
export function inletLawn(x: number, z: number): number {
  const park = Math.min(
    Math.max(x + 3663, z - 249),
    Math.max(x + 3662, 459 - z),
    Math.max(x + 3612, 505 - z, z - 540),
    Math.max(-3363 - x, x + 3286, 509 - z, z - 538),
    Math.max(-3171 - x, 403 - z, z - 540),
    Math.max(-3255 - x, x + 3204, 224 - z, z - 251),
    Math.max(-3295 - x, x + 3261, 302 - z, z - 348),
    Math.max(-3199 - x, x + 3167, 365 - z, z - 411),
    Math.max(-3393 - x, x + 3324, 268 - z, z - 295),
  );
  if (park > 0) return park;
  const edge = inletShore.dist(x, z);
  return Math.max(park, 11 - streets.dist(x, z), 3 - cycleTrack.dist(x, z), 4 + (onInlet(x, z) ? -edge : edge),
    47 - Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z));
}

export const INLET_TREES: Array<{ x: number; z: number; size: number; pine: boolean }> = [];
const green = new Rng(47333);
const tree = (x: number, z: number, pine: boolean) => {
  if (!onInlet(x, z) || inletShore.dist(x, z) < 4 || streets.dist(x, z) < 12 ||
      Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z) < 47) return;
  INLET_TREES.push({ x, z, size: green.range(0.95, pine ? 1.68 : 1.19), pine });
};
for (let z = 149; z < YARD_LINE.z; z += 9) for (let x = -3735; x < -3150; x += 9) {
  const a = x + green.range(-3.8, 3.8);
  const b = z + green.range(-3.8, 3.8);
  const park = inletLawn(a, b) < -1.4;
  if (park && green.chance(0.58 + 0.19 * Math.sin((a + PACIFIC_OFFSET) / 11))) tree(a, b, green.chance(0.65));
}

// Narrow rows of maples and pocket plantings soften the old loading squares.
// Keep the crane tracks, street corners and the doors of the globe unobstructed.
export const INLET_STREET_TREES = [
  [-3634, 272], [-3592, 278], [-3572, 269], [-3540, 271], [-3531, 276],
  [-3478, 271], [-3433, 269], [-3425, 278], [-3384, 268], [-3356, 258],
  [-3703, 360], [-3702, 391], [-3680, 355], [-3656, 356], [-3657, 395.7], [-3638, 396.3],
  [-3623, 421], [-3619, 440], [-3624, 467], [-3628, 470], [-3659, 477], [-3659, 490],
  [-3606, 512], [-3606, 525], [-3606, 533], [-3579, 516], [-3579, 531],
  [-3550, 390], [-3523, 389], [-3468, 390], [-3456, 390], [-3444, 390], [-3432, 390],
  [-3370, 455], [-3359, 455], [-3333, 354], [-3323, 354], [-3296, 468], [-3296, 481],
  [-3266, 344], [-3260, 346], [-3234, 346], [-3205, 372], [-3210, 385], [-3210, 398],
  [-3209, 418], [-3196, 418], [-3185, 418], [-3182, 505], [-3195, 505], [-3206, 505],
  [-3217, 233], [-3210, 239], [-3204, 246], [-3167, 268], [-3167, 280], [-3167, 295], [-3167, 310],
] as const;

// At the Point the pavements open onto the market aisles and the timber
// apron. Walk round the painted silos or follow the slipways to the creek head.
export const QUAY_WALKS = [
  [-3615.5, 398.5, -3625, 400, -3652, 400, -3692, 400, -3705, 390, -3712, 377, -3709, 358,
    -3684, 348, -3652, 349, -3652, 400, -3652, 412, -3625, 412, -3615.5, 413.5],
  [-3692, 400, -3692, 412, -3652, 412],
  [-3615.5, 413.5, -3618, 447, -3618, 478, -3612, 494, -3601, 503.5, -3571.5, 503.5],
  [-3415.5, 398.5, -3421, 398.5, -3421, 381, -3421, 355, -3483, 355, -3491, 366, -3491, 379, -3421, 381],
  [-3400.5, 398.5, -3397.5, 398.5, -3397.5, 359.5, -3360, 359.5, -3319, 350, -3315.5, 370, -3315.5, 398.5],
];

// Put an unbroken footpath down each side of a street. Split its straight
// stretches at crossing ends, so a pedestrian waits on the kerb for the light.
export function layInlet(layout: CityLayout): void {
  layout.ramps.push({ id: layout.ramps.length, ...GLASS_GAP });
  const walks = layout.country.walks;
  const first = walks.length;
  const walk = (ax: number, az: number, bx: number, bz: number) => walks.push({ ax, az, bx, bz, spawn: true });
  const d = 7.5;
  layCreekBridges(layout);
  for (const line of INLET_SECTIONS) for (const side of [-d, d]) {
    const p = offsetLine(line, side);
    const end = p.length - 2;
    if (line[1]! > CREEK_NORTH) {
      const k = p[0] === p[2] ? 1 : 0;
      p[k]! += d * Math.sign(p[k + 2]! - p[k]!);
    }
    const k = p[end] === p[end - 2] ? end + 1 : end;
    p[k]! -= d * Math.sign(p[k]! - p[k - 2]!);
    for (let j = 2; j < p.length; j += 2) walk(p[j - 2]!, p[j - 1]!, p[j]!, p[j + 1]!);
  }
  for (const { x, z } of INLET_JUNCTIONS) for (const sign of [-1, 1]) {
    walk(x + d * sign, z - d, x + d * sign, z + d);
    walk(x - d, z + d * sign, x + d, z + d * sign);
  }
  // The tide clock doubles as a public walk. Link the ring to the actual
  // mitred corners of Fir and Expo so walkers can cross the plaza in either direction.
  const streetNodes = walks.slice(first);
  const clock = Array.from({ length: 24 }, (_, i) => ({
    x: TIDEGLASS.x + 35.5 * Math.cos(i * Math.PI / 12),
    z: TIDEGLASS.z + 35.5 * Math.sin(i * Math.PI / 12),
  }));
  for (const [j, p] of clock.entries()) {
    const q = clock[(j + 1) % clock.length]!;
    walk(p.x, p.z, q.x, q.z);
    if (![1, 11, 13, 23].includes(j)) continue;
    const distance = (s: { ax: number; az: number }) => (s.ax - p.x) ** 2 + (s.az - p.z) ** 2;
    const a = streetNodes.reduce((near, s) => distance(s) < distance(near) ? s : near);
    walk(p.x, p.z, a.ax, a.az);
  }
  for (const path of QUAY_WALKS) for (let j = 2; j < path.length; j += 2) {
    walk(path[j - 2]!, path[j - 1]!, path[j]!, path[j + 1]!);
  }
  for (const rect of [...INLET_SLIPS, WORKBOAT_PIER]) layout.decks.push({ rect, name: SLIPWAY, frame: IDENTITY, bridge: false, y: CURB_H + 0.01 });
  // A pair of workboats at the sheltered end of the basin. The active
  // Marine Works berth is on the opposite bank, next to Orca Bridge.
  for (const { x, z } of WORKBOATS) addProp(layout, 'boat', x, z, 0, 1, WATER_Y);
  for (const x of [-3641, -3588, -3558, -3528, -3494, -3467, -3438, -3392]) {
    addProp(layout, 'lamp', x, 265, Math.PI, 1, CURB_H);
    addProp(layout, 'bench', x + 4, 264, 0, 1, CURB_H);
  }
  for (const [x, z] of [[-3698, 397], [-3705, 367], [-3684, 353], [-3655, 351], [-3630, 393.9], [-3698, 416], [-3636, 421], [-3625, 455], [-3633, 507]] as const) {
    addProp(layout, 'lamp', x, z, 0, 1);
  }
  for (const x of [-3683, -3671, -3659, -3647]) addProp(layout, 'bench', x, 421, Math.PI, 1);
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
  for (const x of [-3557, -3528, -3488, -3420]) {
    addProp(layout, 'lamp', x, 390, Math.PI * 0.5, 1);
    addProp(layout, 'bench', x + 1, 387, 0, 1);
  }
  // A line of shade trees, interspersed with waste bins and hydrants. The
  // turning paths at both ends and the loading doors are kept clear.
  for (const x of [-3586, -3526, -3484, -3460, -3392, -3348, -3292, -3268, -3241]) {
    const dz = x === -3484 || x === -3348 ? -1 : 1;
    addProp(layout, 'tree', x, 406 + dz * 9.6, x, 0.87);
    addProp(layout, x < -3484 ? 'bin' : 'hydrant', x - 3, 406 + dz * 6.2, 0, 1);
  }
  for (const [x, z] of INLET_STREET_TREES) addProp(layout, 'tree', x, z, x * 3, 0.73 + 0.13 * Math.sin(x));
  for (const p of INLET_TREES) addProp(layout, p.pine ? 'pine' : 'tree', p.x, p.z, p.x * 2, p.size, CURB_H);
  for (const x of CREEK_X) for (const side of [-1, 1]) {
    for (const z of [268, 304, 348, 384]) addProp(layout, 'lamp', x + side * 8.7, z, -side * Math.PI / 2, 1, CURB_H + creekHeight(z));
  }
  for (const route of INLET_SECTIONS) {
    const at = pointsOn(route);
    const length = lineLength(route);
    for (let i = 18, side = 1; i < length - 10; i += 24, side *= -1) {
      const { x, z, dx, dz } = at(i);
      const px = x - 6.2 * dz * side, pz = z + 6.2 * dx * side;
      if (creekRise(px, pz) || inletRoadDistance(px, pz) < 5.9 || cycleTrack.dist(px, pz) < 2.3) continue;
      if (INLET_JUNCTIONS.some(q => Math.hypot(px - q.x, pz - q.z) < 14)) continue;
      if (YARD_LANES.some(lane => rectContains(lane, px, pz, 1.4))) continue;
      addProp(layout, 'lamp', px, pz, Math.atan2(dz * side, -dx * side), 1);
    }
  }
}
