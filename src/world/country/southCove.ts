// South Cove. The old car ferry steamed south out of this notch in the
// Valley Loop, then west round the headland to Kiln Point in Cedar Harbour.
// The ramp is gone. The remaining apron is on dry, level ground.
import type { StaticGrid } from '../colliders';
import { mkRect } from '../layout';

/** A pull-through parallel to the road, then the old loading lanes and ticket house. */
export const COVE_GRAVEL = [
  mkRect(-2052, 473.4, -2044, 484),
  mkRect(-2004, 472.2, -1996, 484),
  mkRect(-2052, 481, -1996, 498),
  mkRect(-2034, 498, -2001, 508),
];

export const FERRY_OFFICE = mkRect(-2013, 493, -2001.5, 500);
export const FERRY_EAVES = mkRect(-2013.5, 491.6, -2001, 500.6);
export const FERRY_CLOCK = { x: -2011.04, y: 4.83, z: 491.89 };
export const FERRY_SLIP = { x: -2024, z: 512, half: 6.1, gateZ: 506.2 };
export const FERRY_APRON = mkRect(FERRY_SLIP.x - 6.96, 492, FERRY_SLIP.x + 6.96, 522);
export const COVE_CLEAR = [...COVE_GRAVEL, FERRY_APRON];
/** Centre of the bronze bell. Its pull hangs just north of it over the gravel. */
export const FERRY_BELL = { x: -2015.5, y: 1.94, z: 492 };
/** A last pair of dolphins in the shallows beyond the stumps on the beach. */
export const FERRY_PILES = [530, 546] as const;
export const FERRY_BUMPERS = [-2048, -2044, -2040, -2036];

export function addSouthCove(grid: StaticGrid): void {
  const r = FERRY_OFFICE;
  grid.addBox(r.minX, r.minZ, r.maxX, r.maxZ, 0, 3.65, 'building');
  const roof = FERRY_EAVES;
  grid.addBox(roof.minX, roof.minZ, roof.maxX, roof.maxZ, 3.17, 3.65, 'wall');
  const clock = FERRY_CLOCK;
  grid.addBox(clock.x - 1.12, clock.z - 0.24, clock.x + 1.12, clock.z + 0.24, 3.65, 5.95, 'wall');
  // The shuttered ticket counter and the waiting-room bench.
  grid.addBox(-2012.4, 492.68, -2009.68, 493, 0, 1.05, 'wall');
  grid.addBox(-2004.65, 492.4, -2002.2, 493, 0, 0.85, 'wall');
  const b = FERRY_BELL;
  grid.addBox(b.x - 0.85, b.z - 0.25, b.x + 0.85, b.z + 0.25, 0, 2.47, 'wall');
  for (const x of FERRY_BUMPERS) grid.addBox(x - 1.4, 496.6, x + 1.4, 497, 0, 0.32, 'wall');
  const { x, z, half, gateZ } = FERRY_SLIP;
  for (const s of [-1, 1]) {
    const u = x + s * half;
    // A continuous plinth, with open space between the uprights. Leave
    // sight lines through the truss above the drum and counterweight.
    grid.addBox(u - 0.85, z - 4.5, u + 0.85, z + 4.5, 0, 0.78, 'wall');
    for (const d of [-1, 1]) {
      const postZ = z + 4 * d;
      grid.addBox(u - 0.39, postZ - 0.45, u + 0.39, postZ + 0.45, 0.78, 12.5, 'pillar');
      const wheelZ = z + 3.04 * d;
      grid.addBox(u - 0.28, wheelZ - 1.14, u + 0.28, wheelZ + 1.14, 12.48, 14.95, 'wall');
    }
    grid.addBox(u - 0.56, z - 0.64, u + 0.56, z + 0.64, 0.78, 2.55, 'wall');
    const drum = z - s * 2.03;
    grid.addBox(u - 0.57, drum - 0.5, u + 0.57, drum + 0.5, 0.78, 1.84, 'wall');
    grid.addBox(u - 0.74, z - 4.2, u + 0.74, z + 4.2, 8, 12.48, 'wall');
    for (const v of FERRY_PILES) grid.addCircle(u, v, 0.62, -4, v === 530 ? 1.8 : 2.65, 'pillar');
  }
  grid.addBox(x - half, z - 4.4, x + half, z - 3.8, 7.32, 10.18, 'wall');
  grid.addBox(x - half, z + 3.8, x + half, z + 4.4, 8.3, 10.18, 'wall');
  grid.addBox(x - half, gateZ - 0.18, x + half, gateZ + 0.18, 0, 1.42, 'wall');
}
