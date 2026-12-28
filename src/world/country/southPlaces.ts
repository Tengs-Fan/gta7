// Civic and working waterfronts. Keep the roofline, ground contact, chart
// and walkable space on one survey. Positive local z faces a building's doors.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt, planRect } from '../frame';
import { addProp, mkRect, type CityLayout } from '../layout';
import { ALDER_POOL } from './westCoast';

export const ALDER_BATHS = 'Alder Baths';
export const BREAKER_POINT = 'Breaker Point';
export const BATH_HOUSE = { ...mkRect(-3634, 707, -3616, 715), h: 3.95 };
export const POOL_FLAGS = [ALDER_POOL.minX + 5, ALDER_POOL.maxX - 5];
export const POOL_LADDERS = [ALDER_POOL.minX + 1.8, ALDER_POOL.maxX - 1.8];
export const POOL_SEATS = [-3707, -3698, -3663, -3654];

// East Wharf's steel letter mast stands at the end of the Kingsway sightline.
// The stairs and viewing path pass behind its twin footings.
export const EAST_WHARF = {
  name: 'East Wharf', x: -2831, z: 939, base: 9, pitch: 3.72,
  frame: frameAt(0, 0, -2831, 939, -Math.PI / 2),
};
export const DRY_DOCK = {
  ...planRect(frameAt(0, 0, -2815, 731, -Math.PI / 2), mkRect(-12, -18, 12, 18)),
  bays: 2, eaves: 10.6, h: 13.6,
};
export const CANNERY = {
  ...planRect(frameAt(0, 0, -2905, 861, Math.PI), mkRect(-27, -12.5, 27, 12.5)),
  bays: 4, eaves: 11.8, h: 14.6,
};
export const WHARF_HALLS = [DRY_DOCK, CANNERY];
export const CRANE = { x: -2802, z: 839, foot: 3.5, platform: 13.75, boomAngle: 0.56 };
export const LOADING_YARDS = [
  mkRect(-2840, 712, -2794, 755), mkRect(-2934, 844, -2875, 876),
  mkRect(-2818, 831.5, -2784, 846.5), mkRect(-2841, 890, -2803, 910),
];
export const FREIGHT = [
  { x: -2929, z: 723, count: 2 }, { x: -2916.25, z: 723, count: 1 },
  { x: -2929, z: 726, count: 1 }, { x: -2916.25, z: 726, count: 1 },
  { x: -2831, z: 709, count: 2 }, { x: -2818.25, z: 709, count: 2 },
  { x: -2825, z: 752, count: 1 }, { x: -2812.25, z: 752, count: 1 },
  { x: -2823, z: 900, count: 1 }, { x: -2810.25, z: 900, count: 2 },
  { x: -2810.25, z: 903, count: 1 },
].map(({ x, z, count }) => ({ ...mkRect(x - 6, z - 1.22, x + 6, z + 1.22), count, h: CURB_H + count * 2.6 }));

export function addSouthPlaces(grid: StaticGrid): void {
  const { frame, base, pitch } = EAST_WHARF;
  for (const side of [-1, 1]) {
    const a = 1.04 * side;
    grid.addPlanBox(frame, mkRect(a - 0.47, -0.59, a + 0.47, 0.59), CURB_H, base, 'pillar');
  }
  grid.addPlanBox(frame, mkRect(-pitch / 2, -0.38, pitch / 2, 0.38), base, base + 4 * pitch, 'wall');
  grid.addPlanBox(frame, mkRect(-2.5 * pitch, -0.38, 2.5 * pitch, 0.38), base + 2 * pitch, base + 3 * pitch, 'wall');
  for (const r of WHARF_HALLS) grid.addPlanBox(r.frame, r, 0, r.h, 'building');
  for (const { minX, minZ, maxX, maxZ, h } of [...FREIGHT, BATH_HOUSE]) {
    grid.addBox(minX, minZ, maxX, maxZ, CURB_H, h, 'building');
  }
  const { x, z, foot: d, platform } = CRANE;
  for (const a of [x - d, x + d]) for (const b of [z - d, z + d]) {
    grid.addBox(a - 0.62, b - 0.62, a + 0.62, b + 0.62, CURB_H, platform, 'pillar');
  }
  grid.addBox(x - 5, z - 5, x + 5, z + 5, platform, platform + 2.8, 'wall');
  for (const x of POOL_FLAGS) for (const z of [ALDER_POOL.minZ - 0.7, ALDER_POOL.maxZ + 0.7]) {
    grid.addCircle(x, z, 0.095, CURB_H, 4.2, 'pillar');
  }
}

export function addSouthSeats(layout: CityLayout): void {
  for (const x of POOL_SEATS) addProp(layout, 'bench', x, ALDER_POOL.maxZ + 5.5, Math.PI, 1, CURB_H);
  for (const x of [-3711, -3649]) addProp(layout, 'lamp', x, 740.7, Math.PI, 0.9, CURB_H);
  for (const z of [755, 788, 810]) addProp(layout, 'bench', -3244, z, Math.PI / 2, 1, CURB_H);
  for (const z of [789, 823]) {
    addProp(layout, 'bench', -3642.8, z, Math.PI / 2, 1, CURB_H);
    addProp(layout, 'lamp', -3633.8, z, -Math.PI / 2, 0.85, CURB_H);
  }
  for (const [x, z] of [[-2924, 885], [-2917, 885.4], [-2889, 886], [-2882, 885.5]]) {
    addProp(layout, 'bench', x, z, Math.PI, 1, CURB_H);
  }
  for (const z of [928, 950]) addProp(layout, 'bench', EAST_WHARF.x + 10, z, Math.PI / 2, 1, CURB_H);
  for (const [x, z] of [[-2807, 798], [-2787, 798], [-2845, 725], [-2881, 894], [-2931, 888], [-2839, 924], [-2839, 952], [-3035, 925], [-3092, 894], [-3110, 693]]) {
    addProp(layout, 'lamp', x, z, 0, 1, CURB_H);
  }
}

// End passages on surveyed vertices of the walks, so pedestrians can use them
// without crossing an invisible gap at a curved kerb.
function entrance(path: Float64Array, x: number, z: number): [number, number] {
  let best = Infinity, k = 0;
  for (let i = 0; i < path.length; i += 2) {
    const d = (x - path[i]!) ** 2 + (z - path[i + 1]!) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return [path[k]!, path[k + 1]!];
}

export function publicPassages(reef: Float64Array, seawall: Float64Array) {
  const wharf = entrance(seawall, -2827, 798);
  return [
    // From the beach to the rail court, around both sides of the saltwater pool.
    Float64Array.of(-3713.5, 762.5, -3715, 747, -3722, 740, -3722, 707, -3716, 704,
      -3646, 704, -3639, 708, -3639, 737, -3634, 744, -3590, 744, -3571.5, 744.5),
    Float64Array.of(-3715, 747, -3710, 745, -3646, 745, -3634, 744),
    // Cooper and Cambie shopping walks.
    Float64Array.of(-3645.5, 846.5, -3638, 836, -3638, 782, ...entrance(reef, -3638, 769)),
    Float64Array.of(-3630.5, 846.5, -3638, 836),
    Float64Array.of(-3227.5, 723.5, -3238, 733, -3240, 751, -3238, 782,
      -3240, 812, -3238, 836, -3227.5, 846.5),
    // Around the mural on the cannery and out to the working pier.
    Float64Array.of(-2941.5, 841.5, -2939, 868, -2933, 880, -2901, 882, -2877, 880,
      -2867, 872, -2861.5, 841.5),
    Float64Array.of(...wharf, -2815, 795, -2784, 795, -2782, 798, -2784, 801, -2815, 801, ...wharf),
  ];
}
