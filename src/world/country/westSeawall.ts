// The waterside path is a pedestrian link and a painted cycleway, never a car lane.
// There are no new hazards in the channel: all timber lookouts are inset in the quays.
import { COURT_WALKS } from './rivetYard';
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt, localX, localZ, worldX, worldZ } from '../frame';
import { addProp, mkRect, type CityLayout } from '../layout';
import { closedCurve, lineLength, offsetLine, shoreCurve } from '../outline';

// Follow both sides of the old shipyards all the way around Southbank.
// The walking lane stays on the water side, including around the coves.
export const YARD_WALK_Z = 546;
const control: Array<[number, number]> = [
  [-3411, YARD_WALK_Z], [-3357, YARD_WALK_Z], [-3336, 554], [-3334, 571], [-3337, 592],
  [-3336, 611], [-3324, 624], [-3312, 637], [-3313, 656], [-3325, 676], [-3323, 701], [-3316, 722],
  [-3281, 722.6], [-3220, 722.7], [-3208, 724.4], [-3193, 740.3], [-3165, 741.1], [-3148, 731],
  [-3090, 721.3], [-3052, 735], [-3035.2, 773], [-3045.6, 811], [-3034.6, 852], [-3034.6, 873],
  [-3034.6, 900], [-3034.6, 919.5], [-3046.4, 952.2], [-3041, 991.1], [-3055.8, 1037], [-3093, 1056.3],
  [-3138, 1052.3], [-3175, 1040.1], [-3190, 1044.5], [-3218, 1056.1], [-3314, 1063.7], [-3340, 1053.7],
  [-3393, 1053.2], [-3424, 1064.8], [-3454, 1065.4], [-3500, 1065.4], [-3514, 1064.8],
  [-3563.2, 1051.8], [-3607, 1054.3],
  [-3658, 1066.7], [-3711, 1047], [-3735.5, 1006.1], [-3730.3, 967], [-3713.8, 926],
  [-3722, 881], [-3737.6, 847], [-3725.7, 790], [-3716.3, 766.5], [-3705.3, 754.1], [-3684.3, 746.2], [-3662, 739.1],
  [-3629, 724], [-3617, 705], [-3616, 678], [-3618, 655], [-3626, 644], [-3627, 624], [-3619, 605],
  [-3618, 568], [-3610, 550], [-3581, YARD_WALK_Z],
];
const route = shoreCurve(control.map(([x, z]) => [x, z, 'quay']), 5);
export const SEAWALL_LINE = Float64Array.from([...route.pts, ...control.at(-1)!]);
export const SEAWALL_WALK = offsetLine(SEAWALL_LINE, -1.67);
export const SEAWALL_LENGTH = lineLength(SEAWALL_LINE);

export const SEAWALL_CYCLE = offsetLine(SEAWALL_LINE, 1.6);
// The former rail yard connects to both streets and the market cut-through.
const [left, right] = COURT_WALKS;
export const COURT_SOUTH_Z = 726.6;
export const MILL_WALK = Float64Array.of(-3556.5, YARD_WALK_Z, left, YARD_WALK_Z, right, YARD_WALK_Z, -3435.5, YARD_WALK_Z);
export const BASIN_WALK = Float64Array.of(
  -3556.5, 744.5, -3548, 744.5, -3546, 725, -3541, 716.5, -3521, 716.5,
  -3505, COURT_SOUTH_Z, left, COURT_SOUTH_Z, right, COURT_SOUTH_Z, -3473, COURT_SOUTH_Z, -3460, 716.5, -3443, 716.5, -3440, 724,
  -3441, 744.5, -3435.5, 744.5,
);

function closest(path: Float64Array, x: number, z: number): number {
  const distance = (i: number) => (x - path[i]!) ** 2 + (z - path[i + 1]!) ** 2;
  let i = 0;
  for (let k = 2; k < path.length; k += 2) if (distance(k) < distance(i)) i = k;
  return i;
}

// Tie each access to a real corner of the outer pavement. All four corners by
// the old yards have direct access from the waterside path.
export const SEAWALL_ACCESS = ([
  [-3420.5, YARD_WALK_Z], [-3420.5, 616.5, -3324], [-3343.5, 738.5], [-3240.5, 738.5], [-3142.5, 748.5],
  [-3052.5, 852.5], [-3052.5, 940.5], [-3081.5, 1034.5], [-3234.5, 1048.5],
  [-3343.5, 1048.5], [-3420.5, 1038.5], [-3503.5, 1038.5], [-3571.5, 1034.5],
  [-3701.5, 1026.5], [-3701.5, 938.5], [-3713.5, 861.5], [-3698.5, 764.5],
  [-3571.5, 616.5, -3627], [-3571.5, YARD_WALK_Z],
] as const).map(([ax, az, quay], n, list) => {
  const path = SEAWALL_WALK;
  // At the two T-junctions the closest point is around a corner of a mill.
  // Cross straight down the open apron to the quay instead.
  let i = quay ? closest(path, quay, 624) : closest(path, ax, az);
  if (n === 0) i = 0;
  if (n === list.length - 1) i = path.length - 2;
  return { ax, az, bx: path[i]!, bz: path[i + 1]!, crossing: n !== 0 && n < list.length - 1 };
});

export function laySeawall(layout: CityLayout): void {
  for (const p of [SEAWALL_WALK, MILL_WALK, BASIN_WALK, ...SOUTH_LOOKOUTS.map(d => d.aisle)]) {
    for (let i = 2; i < p.length; i += 2) layout.country.walks.push({
      ax: p[i - 2]!, az: p[i - 1]!, bx: p[i]!, bz: p[i + 1]!, spawn: true,
    });
  }
  for (const w of SEAWALL_ACCESS) layout.country.walks.push({ ...w, spawn: false });
}

// Local positive z looks over the water. Keep a walking gap between the rail and seats.
function lookout(path: Float64Array, x: number, z: number, rot: number, half: number, depth: number, seats: number[]) {
  const f = frameAt(0, 0, x, z, rot);
  // Walk around the ends to reach the seats from the water side. A connection
  // behind a seat would require a pedestrian to walk through its backrest.
  const gap = (u: number) => {
    const i = closest(path, worldX(f, u, 0), worldZ(f, u, 0));
    return [path[i]!, path[i + 1]!];
  };
  const aisle = gap(-half);
  const cuts = [seats[0]! - 2.1, ...seats.slice(1).map((v, i) => (v + seats[i]!) / 2), seats.at(-1)! + 2.1];
  for (const u of cuts) aisle.push(worldX(f, u, 2.6 - depth), worldZ(f, u, 2.6 - depth));
  aisle.push(...gap(half));
  return { f, half, depth, seats, aisle };
}
export const SOUTH_LOOKOUTS = [
  lookout(BASIN_WALK, -3534, 708, Math.PI, 14, 6.4, [-9, -3, 5]),
  lookout(BASIN_WALK, -3450, 708, Math.PI, 10, 6.4, [-5, 3]),
  lookout(SEAWALL_WALK, -3026, 881, Math.PI / 2, 17, 4, [-12, -6, 3, 9]),
  lookout(SEAWALL_WALK, -3486, 1074, 0, 19, 4.3, [-14, -8, 2, 11]),
];
export const SEAWALL_DECK_Y = CURB_H + 0.031;

export function onSouthLookout(x: number, z: number): boolean {
  return SOUTH_LOOKOUTS.some(({ f, half, depth }) => Math.abs(localX(f, x, z)) <= half && localZ(f, x, z) >= -depth && localZ(f, x, z) <= 0);
}

type Plant = [x: number, z: number, kind: 'tree' | 'pine' | 'bush', size: number];
const grove: Plant[] = [
  [-0.7, -0.18, 'tree', 1], [-0.42, 0.38, 'pine', 1.08], [-0.05, -0.33, 'tree', 0.8],
  [0.32, -0.19, 'tree', 0.97], [0.46, 0.39, 'pine', 0.84], [0.72, 0, 'tree', 1.07],
  [-0.7, 0.38, 'bush', 0.91], [-0.6, 0.31, 'bush', 0.95], [-0.41, -0.67, 'bush', 1.06],
  [-0.18, 0.48, 'bush', 1.14], [0.41, -0.43, 'bush', 0.78], [0.66, 0.47, 'bush', 0.84],
];
const verge: Plant[] = [
  [-0.48, -0.1, 'pine', 0.84], [0.26, 0.21, 'tree', 0.97], [-0.32, 0.53, 'bush', 1.06],
  [0.34, -0.49, 'bush', 0.78], [0.53, -0.33, 'bush', 1.11],
];

function pocket(x: number, z: number, sx: number, sz: number, group = verge) {
  const outline = closedCurve([
    [x - sx, z - 0.31 * sz], [x - sx * 0.62, z - sz], [x + 0.41 * sx, z - sz * 0.73],
    [x + sx, z - 0.32 * sz], [x + 0.85 * sx, z + sz * 0.65], [x + 0.16 * sx, z + sz],
    [x - sx * 0.4, z + sz * 0.82], [x - sx * 0.93, z + sz * 0.56],
  ], 2);
  const plants = group.map(([a, b, kind, size]) => {
    const dx = sx > sz ? a : -b, dz = sx > sz ? b : a;
    return { x: x + dx * sx, z: z + dz * sz, kind, size, rot: kind === 'bush' ? z + dx * 2 : x + dz * 5 };
  });
  return { x, z, outline, plants };
}
// Two banks of trees in the rocky bays. Narrower windbreaks follow the street in
// the widest parts of its sweep, with clear openings at every crossing and slip.
export const COAST_GARDENS = [
  pocket(-3074, 746, 15.4, 7.6, grove), pocket(-3647, 1049, 16.2, 7.1, grove),
  pocket(-3393, 730, 10.7, 6.1), pocket(-3044.6, 886, 4.25, 18.1), pocket(-3054.6, 1004, 4.6, 10.7),
  pocket(-3487, 1051, 10.4, 5.9), pocket(-3536, 1045, 13.8, 5.2),
  pocket(-3720, 804.5, 4.45, 10.2), pocket(-3720.8, 829.7, 3.44, 11.3, []),
  pocket(-3711.8, 899, 1.55, 4.1), pocket(-3706, 960, 3.15, 8.4),
  pocket(-3713.1, 1006, 5.9, 10.7, []), pocket(-3706.5, 1021.5, 4.8, 4.1),
  pocket(-3718, 982, 6.5, 14.6), pocket(-3606, 733, 12, 6.6),
  pocket(-3335, 651, 7.8, 12.4), pocket(-3337, 687, 5.9, 11.7),
  pocket(-3323, 566, 4.5, 9), pocket(-3392, 716, 12.5, 5.4),
  pocket(-3518, 727, 6.1, 4.1), pocket(-3467.5, 737, 5.2, 4.8),
  pocket(-3610, 586, 2.4, 9.2), pocket(-3614, 638, 3, 6.1),
];

export function addSeawallProps(layout: CityLayout): void {
  for (const { f, half, depth, seats } of SOUTH_LOOKOUTS) {
    for (const u of seats) addProp(layout, 'bench', worldX(f, u, 1.05 - depth), worldZ(f, u, 1.05 - depth), f.rot, 1, SEAWALL_DECK_Y);
    for (const u of [0.69 - half, half - 0.69]) addProp(layout, 'lamp', worldX(f, u, 1 - depth), worldZ(f, u, 1 - depth), f.rot, 1, SEAWALL_DECK_Y);
  }
  for (const { plants } of COAST_GARDENS) for (const p of plants) addProp(layout, p.kind, p.x, p.z, p.rot, p.size);
}

export function addSeawallRails(grid: StaticGrid): void {
  for (const { f, half } of SOUTH_LOOKOUTS) grid.addPlanBox(f, mkRect(-half, -0.58, half, -0.31), CURB_H, SEAWALL_DECK_Y + 1.07, 'wall');
}
