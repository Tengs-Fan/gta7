// Equipment on the dry shelf. The winch faces south, overlooking the pool.
// Keep the aisle from the shallows to the far wall open.
import type { StaticGrid } from '../colliders';
import { mkRect } from '../layout';

export const STILL = {
  boiler: { x: -2434.1, z: -87.8, radius: 1.39 },
  tub: { x: -2431.65, z: -88.55, radius: 0.74 },
  valve: { x: -2434.4, z: -85.28 },
  till: { x: -2426.55, z: -85.39 },
  bench: mkRect(-2428.17, -86.16, -2424.7, -85.22),
  pump: mkRect(-2435.28, -86.35, -2433.67, -85.36),
  casks: mkRect(-2428.78, -90.12, -2423.48, -88.53),
  plinth: 0.74,
} as const;

export const LANTERNS = [
  [-2435.3, 1.6, -82.8],
  [-2430.8, 3.8, -86.5],
  [-2424.3, 2.1, -83.5],
] as const;

export function addStillhouse(grid: StaticGrid): void {
  const { plinth: y, boiler, tub, bench, pump, casks } = STILL;
  grid.addCircle(boiler.x, boiler.z, boiler.radius, y, 4.28, 'pillar');
  grid.addCircle(tub.x, tub.z, tub.radius, y, 2.65, 'pillar');
  grid.addBox(bench.minX, bench.minZ, bench.maxX, bench.maxZ, y, 1.81, 'wall');
  grid.addBox(pump.minX, pump.minZ, pump.maxX, pump.maxZ, y, 2.08, 'wall');
  grid.addBox(casks.minX, casks.minZ, casks.maxX, casks.maxZ, y, 3.42, 'wall');
  for (const [x, , z] of LANTERNS) grid.addCircle(x, z, 0.09, -0.6, 4.75, 'pillar');
}
