// The waterside path is a pedestrian link and a painted cycleway, never a car lane.
// There are no new hazards in the channel: all timber lookouts are inset in the quays.
import { EAST_WHARF } from './southPlaces';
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
  // Cambie to the dry dock. The wall follows the inside of the mooring posts.
  [-3204, YARD_WALK_Z], [-3186, YARD_WALK_Z], [-3168, 548], [-3159, 559],
  [-3158, 580], [-3147, 591], [-3129, 604], [-3129, 635], [-3135, 650], [-3135, 675],
  [-3128, 687], [-3103, 688], [-3060, 688], [-3024, 688], [-3018, 697], [-3018, 715],
  [-3010, 723], [-2969, 723], [-2959, 714], [-2959, 692], [-2954, 685],
  // Breaker Point, the two wharves and the long east-facing deck.
  [-2925, 687], [-2886, 703], [-2841, 690], [-2806, 705], [-2788, 719],
  [-2788, 750], [-2794, 759], [-2817, 759], [-2828.4, 769], [-2828.4, 798],
  [-2828.4, 839], [-2828.4, 866], [-2822, 874], [-2797, 891],
  [-2796.6, 905], [-2796.6, 939], [-2796.6, 962], [-2829, 1022], [-2884, 1029],
  [-2965, 1039], [-3056, 1067], [-3133, 1050], [-3196, 1060],
  // Curve inland along the cove below Douglas and back to the old promenade.
  [-3237, 1048], [-3246, 1022], [-3250, 990], [-3282, 958], [-3333, 946],
  [-3376, 964], [-3406, 1012], [-3410, 1046], [-3425, 1064.8], [-3454, 1065.4],
  [-3500, 1065.4], [-3514, 1064.8],
  [-3563.2, 1051.8], [-3607, 1054.3],
  [-3658, 1066.7], [-3711, 1047], [-3735.5, 1006.1], [-3730.3, 967], [-3713.8, 926],
  [-3722, 881], [-3737.6, 847], [-3732.5, 814], [-3724.6, 786], [-3731, 744],
  [-3725, 706], [-3696, 693], [-3651, 693], [-3622, 684], [-3616, 672], [-3618, 655], [-3626, 644], [-3627, 624], [-3619, 605],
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
export const FORGE_WALK = Float64Array.of(-3420.5, YARD_WALK_Z, -3324, YARD_WALK_Z, -3227.5, YARD_WALK_Z);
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

// Every ramp meets a real junction corner. The western ferry apron must face
// the landing directly, since the shortest diagonal would cut through a mill.
export const SEAWALL_ACCESS = ([
  [-3212.5, YARD_WALK_Z], [-3148.5, 616.5], [-3148.5, 705.5], [-3042.5, 727.5],
  [-2941.5, 739.5], [-2861.5, 747.5, -2861, 692], [-2846.5, 826.5], [-2846.5, 931.5],
  [-2846.5, 1005.5], [-3057.5, 1035.5], [-3127.5, 1035.5], [-3227.5, 1033.5],
  [-3316.5, 931.5], [-3420.5, 1033.5], [-3503.5, 1041.5],
  [-3701.5, 1026.5], [-3701.5, 938.5], [-3713.5, 861.5], [-3713.5, 762.5],
  [-3571.5, 616.5, -3627, 624], [-3571.5, YARD_WALK_Z],
] as const).map(([ax, az, quay, quayZ], n, list) => {
  const path = SEAWALL_WALK;
  let i = quay ? closest(path, quay, quayZ) : closest(path, ax, az);
  if (n === 0) i = 0;
  if (n === list.length - 1) i = path.length - 2;
  return { ax, az, bx: path[i]!, bz: path[i + 1]!, crossing: n !== 0 && n < list.length - 1 };
});

export function laySeawall(layout: CityLayout): void {
  for (const p of [SEAWALL_WALK, MILL_WALK, FORGE_WALK, BASIN_WALK, ...SOUTH_LOOKOUTS.map(d => d.aisle)]) {
    for (let i = 2; i < p.length; i += 2) layout.country.walks.push({
      ax: p[i - 2]!, az: p[i - 1]!, bx: p[i]!, bz: p[i + 1]!, spawn: true,
    });
  }
  layout.country.walks.push({ ax: -3324, az: YARD_WALK_Z, bx: -3324, bz: 606, spawn: true });
  for (const bx of [-3331.5, -3316.5]) layout.country.walks.push({ ax: -3324, az: 606, bx, bz: 616.5, spawn: true });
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
  lookout(SEAWALL_WALK, -2788, 921, Math.PI / 2, 17, 4, [-12, -6, 3, 9]),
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
  pocket(-3647, 1049, 16.2, 7.1, grove), pocket(-3080, 700, 20, 5.5),
  pocket(-2914, 714, 18, 8, grove), pocket(-2837, 803, 4, 11),
  pocket(-2819, 977, 8, 14, grove), pocket(-3040, 1047, 14, 6),
  pocket(-3194, 1044, 13, 6), pocket(-3381, 953, 8, 3.4), pocket(-3253, 963, 9.5, 5.4),
  pocket(-3487, 1051, 10.4, 5.9), pocket(-3536, 1047, 13.8, 5.2),
  pocket(-3719.5, 805, 4.0, 9), pocket(-3720.8, 829.7, 3.44, 11.3, []),
  pocket(-3711.4, 899, 1.5, 3), pocket(-3706, 960, 3.15, 8.4),
  pocket(-3713.1, 1006, 5.9, 10.7, []), pocket(-3707.5, 1021.5, 4.3, 4.1),
  pocket(-3718, 982, 6.5, 14.6), pocket(-3606, 733, 12, 6.6),
  pocket(-3703, 702.5, 10, 2.3), pocket(-3621, 729, 7, 8.8),
  pocket(-3396, 724, 9.4, 3.4),
  pocket(-3518, 727, 6.1, 4.1), pocket(-3467.5, 737, 5.2, 4.8),
  // Greenways and the old streetcar medians on the south side.
  pocket(-3646.7, 796, 2.26, 11), pocket(-3646.7, 824, 2.18, 10),
  pocket(-3629.2, 795, 2.23, 11), pocket(-3629.2, 825, 2.22, 10),
  pocket(-3247.6, 745, 2.7, 10), pocket(-3247.4, 772, 2.81, 13),
  pocket(-3247.1, 800, 2.91, 10), pocket(-3247.5, 826, 2.52, 11),
  pocket(-3410, 974, 5.3, 13, grove), pocket(-3238, 993, 4.8, 11),
  pocket(-3200, 733, 8.5, 4.4), pocket(-3165, 764, 5, 11), pocket(-3137, 746, 7, 8.8, grove),
  pocket(-3080, 816, 15.1, 8.1, grove), pocket(-3078, 921, 11, 13, grove),
  pocket(-3139, 936, 6, 11), pocket(-3020, 941, 12.6, 7.8, grove),
  // A broad sight line to the mural between two islands of seating.
  pocket(-2921, 890, 8.4, 3.4, [[-0.7, 0.12, 'tree', 0.85], [0.24, 0, 'bush', 1.35], [0.52, 0.16, 'bush', 1.15]]),
  pocket(-2885, 891, 9.8, 3.9), pocket(-2947, 875, 4.5, 9.5),
  pocket(-3028, 866, 8, 4), pocket(-2967, 862, 8, 3.5), pocket(-2869, 909, 4.3, 7.6),
  pocket(EAST_WHARF.x, EAST_WHARF.z, 6.7, 5.1, [
    [-0.56, -0.3, 'bush', 0.91], [-0.64, 0.2, 'bush', 1.21],
    [0.11, 0.59, 'bush', 1], [0.1, -0.59, 'bush', 1], [0.57, 0.1, 'bush', 1.28],
  ]),
  pocket(-2824, 960, 11.2, 5.8, grove), pocket(-2825, 917, 9.1, 6.5), pocket(-2839, 781, 4.9, 6.7),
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
