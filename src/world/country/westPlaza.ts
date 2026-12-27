// Southbank Public Market and the little grove above the western shore.
// All coordinates are in world metres, including the passages through the hall.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { addProp, mkRect, type CityLayout } from '../layout';
import { WEST_BLOCKS } from './westCity';

const X = -3496, Z = 804;
export const MARKET = {
  x: X, z: Z, rect: WEST_BLOCKS[2]!.build,
  clock: { x: X, y: 16.65, z: Z - 22 },
  photo: { x: X, z: 762, heading: 0 },
  job: { x: X - 8, z: 776, heading: 0 },
} as const;
export const MARKET_PARK = WEST_BLOCKS[15]!.build;
const sides = [-1, 1] as const;

export const MARKET_ROOFS = [
  { ...mkRect(X - 12.5, Z - 23, X + 12.5, Z + 23), x: X, eave: 9.1, ridge: 14.2 },
  ...sides.map(side => {
    const x = X + side * 22;
    return { ...mkRect(x - 11.5, Z - 18, x + 11.5, Z + 18), x, eave: 5.9, ridge: 9.3 };
  }),
];
export const MARKET_POSTS = sides.flatMap(side => [
  ...[-20, -12, -4, 4, 12, 20].map(d => ({ x: X + side * 10.7, z: Z + d, top: 9.45 })),
  ...[-16, -6, 6, 16].map(d => ({ x: X + side * 31.5, z: Z + d, top: 6.25 })),
]);

// A pair of open aisles under the side roofs and one broad central crossing.
// The four narrow pitches outside the hall are cut flowers.
export const AWNING_HALF = 2.02;
export const MARKET_STALLS = sides.flatMap(side => sides.flatMap(end => [
  { x: X + 16 * side, z: Z + 10.4 * end, dir: -end, half: 3.25, stock: side < 0 ? 'fruit' : 'fish' },
  { x: X + 27 * side, z: Z + 10.4 * end, dir: end, half: 3.25, stock: side === end ? 'books' : 'flowers' },
  { x: X + 16 * side, z: Z + 20.6 * end, dir: end, half: 2.7, stock: 'flowers' },
] as const));
/** Walk-up side of the orchard cart. Its painted price and the offer stay together. */
export const SUNWARD = { x: MARKET_STALLS[0]!.x - 1.35, z: MARKET_STALLS[0]!.z + 2.1, price: 4 } as const;

/** Straight through routes, clear of displays, posts and benches. */
export const MARKET_WALKS = [
  ...[-22, 0, 22].map(d => ({ ax: X + d, az: 763, bx: X + d, bz: 843 })),
  ...[777, Z, 831].map(z => ({ ax: X - 57, az: z, bx: X + 57, bz: z })),
];

/** Two winding paths, crossing in the glade. The endpoints meet the perimeter pavement squarely. */
export const PARK_PATHS = [true, false].map(ns => Array.from({ length: 41 }, (_, i) => {
  const t = (i - 20) / 20;
  const bend = Math.sin(Math.PI * t) * (1 - t * t);
  return { x: -3661 + (ns ? 6.2 * bend : 22 * t), z: 982.5 + (ns ? 25.5 * t : -5.15 * bend) };
}));

export const PLAZA_TREES = [
  ...sides.flatMap(s => ([
    [-48, -17, 1.26], [-43, -11, 0.88], [-46, 12, 1.34], [-41, 18, 0.86],
    [-37, 34, 0.95], [-13, 33, 0.94], [-27, -34, 0.91],
  ] as const).map(([u, d, size], i) => ({ x: X + s * u, z: Z + d, size, pine: i === 0 || i === 2 }))),
  ...([
    [-16, -18, 1.47], [-8, -21, 0.9], [7, -17, 1.16], [16, -20, 1.44],
    [16, -12, 0.88], [2, -10, 1], [-17, -8, 1.68], [14, 3, 1.49],
    [-16, 11, 1.06], [-5, 9, 1.18], [15, 11, 0.93],
    [-14, 19, 1.43], [-3, 20, 0.82], [14, 20, 1.58],
    [-11.3, -12.7, 0.81], [-15, -5.5, 0.68], [1.4, -19.5, 0.94], [11.6, -13.8, 0.75],
    [17, -5.3, 1.06], [10.7, 7.1, 0.72], [-8, 15.5, 0.91], [-0.75, 11.6, 0.82],
  ] as const).map(([u, d, size]) => ({ x: -3661 + u, z: 982.5 + d, size, pine: size > 1 })),
];

export function addPlazaProps(layout: CityLayout): void {
  for (const { x, z, size, pine } of PLAZA_TREES) addProp(layout, pine ? 'pine' : 'tree', x, z, x + z * 0.57, size, CURB_H);
  for (const s of sides) {
    for (const d of [-12, 13]) addProp(layout, 'bench', X + 39 * s, Z + d, -s * Math.PI / 2, 1, CURB_H);
    addProp(layout, 'bench', X + 26 * s, Z - 31, 0, 1, CURB_H);
  }
  for (const d of sides) {
    addProp(layout, 'lamp', -3661 + d * 10.8, 982.5 + d * 1.2, Math.PI / 2 * -d, 0.71, CURB_H);
    addProp(layout, 'lamp', -3661 + d * 0.28, 982.5 + d * 15, Math.PI / 2 * d, 0.71, CURB_H);
  }
  addProp(layout, 'bench', -3670, 978.6, 0, 1, CURB_H);
  addProp(layout, 'bench', -3652, 986.4, Math.PI, 1, CURB_H);
}

export function addPlazaColliders(grid: StaticGrid): void {
  for (const { x, z, top } of MARKET_POSTS) grid.addBox(x - 0.4, z - 0.4, x + 0.4, z + 0.4, CURB_H, top, 'pillar');
  for (const { x, minX, minZ, maxX, maxZ, eave, ridge } of MARKET_ROOFS) {
    grid.addBox(minX, minZ, maxX, maxZ, eave - 0.6, ridge, 'wall');
    const half = x === X ? 8.85 : 5.25;
    for (const z of [minZ, maxZ]) grid.addBox(x - half, z - 0.2, x + half, z + 0.2, x === X ? 6.18 : 4.02, eave - 0.6, 'wall');
  }
  grid.addBox(X - 2.55, Z - 22, X + 2.55, Z - 16.9, 13, 21, 'wall');
  for (const { x, z, half, stock } of MARKET_STALLS) {
    grid.addBox(x - half, z - 1.16, x + half, z + 1.16, CURB_H, 1.38, 'wall');
    if (stock === 'books') grid.addBox(x - half + 0.17, z - 0.38, x + half - 1.92, z + 0.38, 1.38, 2.25, 'wall');
    for (const side of sides) grid.addCircle(x + (half - 0.13) * side, z, 0.085, CURB_H, 3.53, 'pillar');
    grid.addBox(x - half - 0.29, z - AWNING_HALF, x + half + 0.29, z + AWNING_HALF, 2.75, 3.73, 'wall');
  }
}
