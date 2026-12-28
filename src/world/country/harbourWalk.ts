// A self-guided circuit. The two enamel guides stand where people arrive,
// at the floatplane wharf and the foot of the market pier. The brass arrows
// use this same survey, so a turn on the board matches the one underfoot.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { INLET_WALK, PACIFIC_WALK } from './downtown';
import { lineLength } from '../outline';

export const GUIDES = [
  { x: -3941.3, y: 0.38, z: 53.66 },
  { x: -3831, y: CURB_H + 0.004, z: 54.1 },
];

export const PIER_WALK = [[-3948, 54], [-3948, 61], [-3830, 61]] as const;
export const HARBOUR_WALK = [
  [-3830, 61], [-3830, 1], [-3895, 1], [-3895, -28], [-3853, -28], [-3853, -44],
  [-3810, -44], [-3805.5, -36.5], ...INLET_WALK, [-3515.5, 23.5], [-3515.5, 8.5], [-3500.5, 8.5],
  [-3500.5, 108.5], ...PACIFIC_WALK.slice().reverse(), [-3805.5, 48.5], [-3810, 56], [-3820, 61], [-3830, 61],
] as const;
export const LOOP_METRES = Math.round(lineLength(HARBOUR_WALK.flat()) / 10) * 10;

export function addHarbourGuides(grid: StaticGrid): void {
  for (const { x, y, z } of GUIDES) grid.addBox(x - 0.18, z - 1.72, x + 0.18, z + 1.72, y, y + 2.84, 'wall');
}
