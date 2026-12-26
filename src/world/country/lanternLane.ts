// Lantern Lane runs through the gap on the east side of Cedar Public Market.
// The cook faces west. Both ends of the aisle behind her counter open onto the lane.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { mkRect } from '../layout';

// Jo's notice on East Elm Kitchen's frontage and its matching photograph at Night Tide.
export const NOTICE_X = 2.34;
export const FOUR_OCLOCK_ID = 'four_oclock';

export const LANE = {
  name: 'Lantern Lane',
  pacific: { x: -2787.5, z: 108.5 },
  inlet: { x: -2792.5, z: 23.5 },
  loft: mkRect(-2786, 39, -2785, 47),
  loftRoof: mkRect(-2786.47, 38.76, -2785, 47.24),
};

/** Centre line of the pedestrian lane. The back of the market is set in
 * from the inlet, then steps out around the covered stalls. */
export const lanternWalk = [
  LANE.pacific.x, LANE.pacific.z, -2788.8, 98, -2788.8, 66,
  -2791.8, 61, -2791.8, 32, LANE.inlet.x, LANE.inlet.z,
];

export const NOODLES = {
  name: 'Night Tide Noodles',
  price: 8, opens: 19, closes: 3,
  cook: { x: -2783.91, z: 92, heading: -Math.PI / 2 },
  customer: { x: -2786.15, z: 92, heading: Math.PI / 2 },
  kettle: { x: -2784.68, z: 91.42, broth: 0.19 },
  counter: mkRect(-2785.15, 90.45, -2784.43, 93.55),
  // The eave shelters the whole customer cell on the 2 m rain grid.
  canopy: mkRect(-2787.08, 89.4, -2783, 94.6),
  top: CURB_H + 1.06,
  clearance: CURB_H + 2.82,
  // Centre of the clear space on the ledge beside the till, flat on the wood.
  photo: { x: -2784.91, y: CURB_H + 1.06, z: 92.94, width: 0.5 },
};

export function noodlesOpen(hour: number): boolean {
  return hour >= NOODLES.opens || hour < NOODLES.closes;
}

export function addLanternColliders(grid: StaticGrid): void {
  const { counter, canopy, top, clearance } = NOODLES;
  grid.addBox(counter.minX, counter.minZ, counter.maxX, counter.maxZ, CURB_H, top, 'wall');
  grid.addBox(canopy.minX, canopy.minZ, canopy.maxX, canopy.maxZ, clearance, clearance + 0.55, 'wall');
  const bins = LANE.loft;
  grid.addBox(bins.minX, bins.minZ, bins.maxX, bins.maxZ, CURB_H, CURB_H + 0.86, 'wall');
}
