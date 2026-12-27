// The two runs of the shipyard railway stop short of the crossings on Rivet Avenue.
// Both travelling cranes are parked on the southern run. Their beams step up
// towards the market, framing the high clock from the Foundry Crescent end.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';

export const RIVET_X = -3496;
export const COURT_WALKS = [RIVET_X - 4, RIVET_X + 4] as const;
export const RIVET_POST_X = 5.625;
export const RIVET_RUNS = [{ minZ: 550, maxZ: 612 }, { minZ: 636, maxZ: 708 }];
export const RIVET_GANTRIES = [
  { z: 644, number: 7, beam: 13.6, face: -1, lift: RIVET_X + 3.35, cab: RIVET_X - 4.18 },
  { z: 700, number: 8, beam: 16, face: 1, lift: RIVET_X - 3.35, cab: RIVET_X + 4.18 },
] as const;

export function addRivetYard(grid: StaticGrid): void {
  for (const { z, beam, lift, cab } of RIVET_GANTRIES) {
    for (const side of [-1, 1]) {
      const x = RIVET_X + side * RIVET_POST_X;
      grid.addBox(x - 0.5, z - 1.48, x + 0.5, z + 1.48, CURB_H, 1.43, 'pillar');
      grid.addBox(x - 0.36, z - 0.98, x + 0.36, z + 0.98, 1.43, beam, 'pillar');
      const lamp = x - side * 0.94;
      grid.addBox(lamp - 0.36, z - 0.32, lamp + 0.36, z + 0.32, 4.86, 5.32, 'lamp');
    }
    grid.addBox(RIVET_X - 6.19, z - 1.16, RIVET_X + 6.19, z + 1.16, beam, beam + 2.56, 'wall');
    grid.addBox(cab - 0.95, z - 1.02, cab + 0.95, z + 1.02, beam - 2.24, beam, 'wall');
    grid.addBox(lift - 1, z - 1.04, lift + 1, z + 1.04, beam - 0.8, beam, 'wall');
    grid.addBox(lift - 0.4, z - 0.25, lift + 0.4, z + 0.25, beam - 4.35, beam - 0.8, 'wall');
  }
}
