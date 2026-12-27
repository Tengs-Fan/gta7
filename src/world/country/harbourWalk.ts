// A self-guided circuit. The two enamel guides stand where people arrive,
// at the floatplane wharf and the foot of the market pier. The brass arrows
// use this same survey, so a turn on the board matches the one underfoot.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';

export const GUIDES = [
  { x: -3761.3, y: 0.38, z: 113.66 },
  { x: -3651, y: CURB_H + 0.004, z: 114.1 },
];

export const PIER_WALK = [[-3768, 114], [-3768, 121], [-3650, 121]] as const;
export const HARBOUR_WALK = [
  [-3650, 121], [-3650, 61], [-3715, 61], [-3715, 32], [-3673, 32], [-3673, 16],
  [-3620, 16], [-3615.5, 23.5], [-3515.5, 23.5], [-3515.5, 8.5], [-3500.5, 8.5],
  [-3500.5, 108.5], [-3615.5, 108.5], [-3620, 116], [-3640, 121], [-3650, 121],
] as const;

export function addHarbourGuides(grid: StaticGrid): void {
  for (const { x, y, z } of GUIDES) grid.addBox(x - 0.18, z - 1.72, x + 0.18, z + 1.72, y, y + 2.84, 'wall');
}
