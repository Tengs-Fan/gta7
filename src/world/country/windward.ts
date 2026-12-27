// Windward Hall. The timber promenade is flush with the existing boardwalk.
// A public passage under the second floor opens straight onto the water.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { IDENTITY } from '../frame';
import { addProp, mkRect, type CityLayout } from '../layout';

export const WINDWARD = 'Windward Hall';
export const WINDWARD_DECK = mkRect(-3724, 0, -3658, 64);
export const DECK_Y = CURB_H + 0.004;
export const HALL_X = -3694;
export const PASSAGE_Z = 32;
export const WINGS = [mkRect(-3707, 7, -3681, 28), mkRect(-3707, 36, -3681, 57)];
export const CANOPY = mkRect(-3710.5, 4, -3677.5, 60);
export const CLEARANCE = 5.1;
export const ROOF_Y = 10.4;
export const COLONNADE = [-3709, -3679];
export const COLUMNS_Z = [10, 21, 26.5, 37.5, 43, 54];
export const RAILS = [
  mkRect(-3723.8, 0.2, -3723.6, 63.8),
  mkRect(-3723.6, 0.2, -3658, 0.4),
  mkRect(-3723.6, 63.6, -3658, 63.8),
];
export const DIRECTORY = mkRect(-3661.4, 18.3, -3661, 20.1);
export const PLANTERS = [-3718, -3666].flatMap(x => [6.5, 20.5, 43.5, 57.5].map(z => ({
  x, z, rect: mkRect(x - 0.81, z - 1.48, x + 0.81, z + 1.48),
})));

export function layWindward(layout: CityLayout, harbour: string): void {
  layout.decks.push({ name: harbour, rect: WINDWARD_DECK, frame: IDENTITY, y: DECK_Y, bridge: false });
  const walk = (...line: [number, number][]) => {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
      layout.country.walks.push({ ax, az, bx, bz, spawn: true });
    }
  };
  // Join the kerb by the opening in the gardens opposite Inlet Street.
  const west = -3715, east = -3673, quay = -3651;
  walk([-3615.5, 23.5], [-3620, 16], [quay, 16], [east, 16]);
  walk([quay, 16], [quay, 61], [east, 61]);
  walk([east, 16], [east, 3], [west, 3], [west, PASSAGE_Z], [west, 61], [east, 61], [east, PASSAGE_Z], [east, 16]);
  walk([west, PASSAGE_Z], [east, PASSAGE_Z]);
}

export function addWindwardProps(layout: CityLayout): void {
  for (const z of [5, 20, 44, 59]) addProp(layout, 'lamp', -3722, z, Math.PI / 2, 1, DECK_Y);
  for (const z of [10, 24, 40, 54]) {
    for (const x of [-3718, -3666]) addProp(layout, 'bench', x, z, -Math.PI / 2, 1, DECK_Y);
  }
  for (const { x, z } of PLANTERS) {
    addProp(layout, 'bush', x, z - 0.62, z, 0.88, DECK_Y + 0.56);
    addProp(layout, 'bush', x, z + 0.62, x, 1.04, DECK_Y + 0.56);
  }
}

export function addWindwardColliders(grid: StaticGrid): void {
  for (const wing of WINGS) grid.addPlanBox(IDENTITY, wing, DECK_Y, CLEARANCE, 'building');
  grid.addPlanBox(IDENTITY, CANOPY, CLEARANCE, ROOF_Y, 'building');
  for (const x of COLONNADE) for (const z of COLUMNS_Z) grid.addCircle(x, z, 0.41, DECK_Y, CLEARANCE, 'pillar');
  for (const rail of RAILS) grid.addPlanBox(IDENTITY, rail, DECK_Y, DECK_Y + 1.1, 'wall');
  for (const { rect } of PLANTERS) grid.addPlanBox(IDENTITY, rect, DECK_Y, DECK_Y + 0.68, 'wall');
  grid.addPlanBox(IDENTITY, DIRECTORY, DECK_Y, DECK_Y + 2.9, 'wall');
}
