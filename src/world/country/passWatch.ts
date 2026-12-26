// The maintenance light above the north cut and its cutoff beside the fire road.
// The cable runs up the back of the ridge. Neither end lies on the track.
import type { StaticWorld } from '../staticWorld';

export const MAST = { x: -1484, z: 54, height: 4.8 };
export const GENERATOR = { x: -1466, z: 40, width: 2.45, depth: 1.32, height: 1.6 };
export const CUTOFF = { x: GENERATOR.x, z: GENERATOR.z - 1.53 };

export function addPassWatch(world: StaticWorld): void {
  const { grid } = world;
  const { x, z, width, height, depth } = GENERATOR;
  const base = world.groundHeight(x, z);
  grid.addBox(x - width / 2, z - depth / 2, x + width / 2, z + depth / 2, base - 0.32, base + height, 'wall');
  const at = world.groundHeight(MAST.x, MAST.z);
  grid.addBox(MAST.x - 0.36, MAST.z - 0.36, MAST.x + 0.36, MAST.z + 0.36, at - 0.5, at + MAST.height, 'wall');
}
