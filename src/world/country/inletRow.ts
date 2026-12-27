// The narrow lots between Inlet Street and the park. The cut between shops
// carries on from Lantern Lane, all the way through to the row of pines.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import type { Rect } from '../layout';

// West edge, east edge, south edge. The gap is the Raven Head road.
export const INLET_LAWNS = [[-3636, -3601, 3], [-3601, -3513, -16], [-3503, -3412, -16], [-3412, -3271, 3]] as const;

export const MARINER = { minX: -3495, minZ: -12, maxX: -3471, maxZ: 5, h: 15.8 };
export const BOX_OFFICE = { x: (MARINER.minX + MARINER.maxX) / 2, z: MARINER.maxZ + 1, price: 7 };
export const CAPSTAN = {
  minX: -3542.4, minZ: -12, maxX: -3518.4, maxZ: 5.4, h: 21.6,
  // The corner is a quarter of a circle, tangent to both streets.
  x: -3524.4, z: -0.6, radius: 6,
};

export type InletTrade = 'outfitter' | 'print' | 'books' | 'records' | 'bakery' | 'vintage';
const lot = (name: string, trade: InletTrade, minX: number, maxX: number, maxZ: number, h: number) =>
  ({ name, trade, minX, minZ: -11.5, maxX, maxZ, h, kind: 'brick' as const });
export const INLET_SHOPS = [
  lot('Sloop & Anchor', 'outfitter', -3596, -3579.5, 5.25, 14),
  lot('Mason Street Press', 'print', -3579.25, -3563.5, 5, 20.5),
  lot('Gull Antiquarian', 'books', -3557.5, -3542.5, 5.25, 12.5),
  lot('Night Owl Records', 'records', -3470.75, -3453.5, 5.25, 19.5),
  lot('Marble & Rye', 'bakery', -3453.25, -3438.75, 5.125, 13.25),
  lot('Compass Rose', 'vintage', -3433.25, -3420, 5.5, 18.25),
];

// The brass doors are in the middle of the rounded corner.
export function capstanDoor(offset: number) {
  const d = (CAPSTAN.radius + offset) * Math.SQRT1_2;
  return { x: CAPSTAN.x + d, z: CAPSTAN.z + d };
}

// Two rectangles and the round corner together make the exact footprint.
const b = CAPSTAN;
export const CAPSTAN_WINGS: Rect[] = [
  { minX: b.minX, minZ: b.minZ, maxX: b.x, maxZ: b.maxZ },
  { minX: b.x, minZ: b.minZ, maxX: b.maxX, maxZ: b.z },
];

export function addInletRow(grid: StaticGrid): void {
  for (const r of CAPSTAN_WINGS) grid.addBox(r.minX, r.minZ, r.maxX, r.maxZ, CURB_H, b.h, 'building');
  grid.addCircle(b.x, b.z, b.radius, CURB_H, b.h, 'building');
  const m = MARINER;
  grid.addBox(m.minX, m.minZ, m.maxX, m.maxZ, CURB_H, m.h, 'building');
}
