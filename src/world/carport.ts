// The four parking bays across Maple from the player's flat. The carport opens to -x in its lot.
// Share its footprint with the sales marker, the renderer and the solid wall at the head of the bays.
import type { StaticGrid } from './colliders';
import { CURB_H } from './constants';
import { localX, localZ, planRect, toWorld, worldHeading } from './frame';
import { mkRect, type CityLayout } from './layout';

export const CARPORT = { slots: 4, bayLength: 5.4, spacing: 3.4, wallDepth: 0.14, height: 3.1 } as const;

export function addCarport(layout: CityLayout, grid: StaticGrid) {
  const lot = layout.sites?.garage;
  const home = layout.pois.find(p => p.id === 'safehouse')!;
  const frame = lot?.frame ?? home.frame;
  // The original straight grid locates the bays off the front door. Leave a 1.6 m half-width
  // by the lamp at (-52, -242) so the longest vehicles can back out of the fourth bay.
  const x = lot ? lot.maxX - 3.6 : localX(frame, home.x, home.z) + 1.4;
  const z = lot ? lot.minZ + 2.2 : localZ(frame, home.x, home.z) + 24.4;
  const { slots, spacing, wallDepth, height } = CARPORT;
  const area = planRect(frame, mkRect(x - 3.4, z - 2.2, x + 3.4, z + (slots - 1) * spacing + 2.2));
  const marker = { ...toWorld(frame, x - 5.9, z - (lot ? 4.6 : 3.8)), heading: frame.rot };
  const bays = Array.from({ length: slots }, (_, i) => ({
    ...toWorld(frame, x, z + i * spacing), heading: worldHeading(frame, Math.PI / 2),
  }));
  const back = mkRect(area.maxX - wallDepth, area.minZ, area.maxX, area.maxZ);
  const wall = grid.addPlanBox(frame, back, CURB_H, CURB_H + height - 0.05, 'wall');
  return { area, marker, bays, wall };
}
