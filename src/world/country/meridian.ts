// The old south lobby of Orca House opens onto Pacific Way. Its glass car runs straight up the outside of the building.
import { TAU, type V3 } from '../../core/math';
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt } from '../frame';

export const MERIDIAN = {
  name: 'Meridian Lookout', x: -3483.85, z: 95, y: 148, ceiling: 153, radius: 20, core: 6.2,
  eave: 22, spire: 180, bays: 40,
};
export const MERIDIAN_DOOR = { x: MERIDIAN.x, z: 107.5 };
export const LIFT = { front: 106.25, centre: 105.13, back: 104, half: 2.06, reach: 1.65 };

/** A finite floor sample keeps passing cars, pedestrians, navigation and the map's street marker down on the pavement. */
export function onMeridianDeck(x: number, z: number, y: number): boolean {
  return y >= MERIDIAN.y - 0.35 && y < MERIDIAN.ceiling &&
    (x - MERIDIAN.x) ** 2 + (z - MERIDIAN.z) ** 2 <= MERIDIAN.radius ** 2;
}

export function atMeridianDoor(p: V3): boolean {
  return p.z >= LIFT.front && Math.hypot(p.x - MERIDIAN_DOOR.x, p.z - MERIDIAN_DOOR.z) <= LIFT.reach &&
    (Math.abs(p.y - CURB_H) < 0.3 || Math.abs(p.y - MERIDIAN.y) < 0.3);
}

export function addMeridianColliders(grid: StaticGrid): void {
  const { x, z, y, core, ceiling, radius, bays, eave, spire } = MERIDIAN;
  grid.addBox(x - LIFT.half, LIFT.back, x + LIFT.half, LIFT.front, CURB_H, y, 'building');
  grid.addCircle(x, z, core, 108, ceiling, 'building');
  grid.addBox(x - LIFT.half, z + core - 0.5, x + LIFT.half, LIFT.front, 108, ceiling, 'building');
  grid.addCircle(x, z, 14, 140, 143, 'building');
  grid.addCircle(x, z, radius, 143, y, 'building');
  grid.addCircle(x, z, eave, ceiling, ceiling + 1.4, 'building');
  grid.addCircle(x, z, 8, ceiling + 1.4, 159, 'building');
  grid.addCircle(x, z, 0.5, 159, spire, 'pillar');
  // Each chord follows a run of glass. The bronze handrail is directly on its inside face.
  const chord = radius * Math.tan(Math.PI / bays);
  for (let i = 0; i < bays; i++) {
    const frame = frameAt(0, 0, x, z, i * TAU / bays);
    grid.addPlanBox(frame, { minX: -chord, maxX: chord, minZ: radius - 0.12, maxZ: radius }, y, ceiling, 'glass');
  }
}
