// Windward Hall. The timber promenade is flush with the existing boardwalk.
// A public passage under the second floor opens straight onto the water.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { IDENTITY } from '../frame';
import { addProp, mkRect, type CityLayout } from '../layout';

export const WINDWARD = 'Windward Hall';
export const HALL_X = -3874;
export const PASSAGE_Z = -28;
const hall = (x: number, z: number, u: number, v: number) =>
  mkRect(HALL_X + x, PASSAGE_Z + z, HALL_X + u, PASSAGE_Z + v);
export const WINDWARD_DECK = hall(-30, -32, 36, 32);
export const DECK_Y = CURB_H + 0.004;
export const WINGS = [hall(-13, -25, 13, -4), hall(-13, 4, 13, 25)];
export const CANOPY = hall(-16.5, -28, 16.5, 28);
export const CLEARANCE = 5.1;
export const ROOF_Y = 10.4;
export const COLONNADE = [HALL_X - 15, HALL_X + 15];
export const COLUMNS_Z = [-22, -11, -5.5, 5.5, 11, 22].map(d => PASSAGE_Z + d);
export const RAILS = [
  hall(-29.8, -31.8, -29.6, 31.8),
  hall(-29.6, -31.8, 36, -31.6),
  hall(-29.6, 31.6, 36, 31.8),
];
export const DIRECTORY = hall(32.6, -13.7, 33, -11.9);
export const PLANTERS = [HALL_X - 24, HALL_X + 28].flatMap(x => [-25.5, -11.5, 11.5, 25.5].map(d => {
  const z = PASSAGE_Z + d;
  return {
  x, z, rect: mkRect(x - 0.81, z - 1.48, x + 0.81, z + 1.48),
  };
}));

export function layWindward(layout: CityLayout, harbour: string): void {
  layout.decks.push({ name: harbour, rect: WINDWARD_DECK, frame: IDENTITY, y: DECK_Y, bridge: false });
  const walk = (...line: [number, number][]) => {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
      layout.country.walks.push({ ax, az, bx, bz, spawn: true });
    }
  };
  // From Marine Parade, wind round the deck or take the open arcade.
  const west = HALL_X - 21, east = HALL_X + 21, quay = -3831;
  const north = PASSAGE_Z - 29, south = PASSAGE_Z + 29, entry = PASSAGE_Z - 16;
  walk([-3805.5, -36.5], [-3810, entry], [quay, entry], [east, entry]);
  walk([quay, entry], [quay, south], [east, south]);
  walk([east, entry], [east, north], [west, north], [west, PASSAGE_Z], [west, south], [east, south], [east, PASSAGE_Z], [east, entry]);
  walk([west, PASSAGE_Z], [east, PASSAGE_Z]);
}

export function addWindwardProps(layout: CityLayout): void {
  for (const d of [-27, -12, 12, 27]) addProp(layout, 'lamp', HALL_X - 28, PASSAGE_Z + d, Math.PI / 2, 1, DECK_Y);
  for (const d of [-22, -8, 8, 22]) {
    for (const x of [HALL_X - 24, HALL_X + 28]) addProp(layout, 'bench', x, PASSAGE_Z + d, -Math.PI / 2, 1, DECK_Y);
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
