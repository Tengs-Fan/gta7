import type { StaticGrid } from './colliders';
import { CURB_H } from './constants';
import { CANOPY, CANOPY_Y, ENERGY_STATIONS, ISLAND_X, PUMP_ISLANDS, STATION_SIGN } from './energy';
import { frameAt } from './frame';

// Gas & Grits has its own working pumps, breakage and roof.
const courts = ENERGY_STATIONS.filter(s => s.id !== 'grits').map(s => ({
  station: s,
  frame: frameAt(0, 0, s.x, s.z, s.yaw),
  ground: s.id === 'pass' ? 0 : CURB_H,
}));
const pass = courts.filter(b => b.station.id === 'pass');
export const stationsWithDecks = (planName: string) => planName === 'lakefront' ? courts : pass;

export function addEnergyColliders(grid: StaticGrid, planName: string): void {
  for (const { frame, ground: y } of stationsWithDecks(planName)) {
    grid.addPlanBox(frame, CANOPY, y + CANOPY_Y, y + CANOPY_Y + 0.94, 'wall');
    grid.addPlanBox(frame, STATION_SIGN, y, y + 4.36, 'wall');
    for (const base of PUMP_ISLANDS) grid.addPlanBox(frame, base, y, y + 0.25, 'wall');
    for (const x of [-ISLAND_X, ISLAND_X]) {
      grid.addPlanBox(frame, { minX: x - 0.32, maxX: x + 0.32, minZ: -0.32, maxZ: 0.32 }, y, y + CANOPY_Y, 'pillar');
      for (const z of [-2.38, 2.38]) grid.addPlanBox(frame, { minX: x - 0.47, maxX: x + 0.47, minZ: z - 0.75, maxZ: z + 0.75 }, y, y + 2.48, 'wall');
      for (const z of [-4.38, 4.38]) grid.addPlanBox(frame, { minX: x - 0.16, maxX: x + 0.16, minZ: z - 0.16, maxZ: z + 0.16 }, y, y + 1.15, 'pillar');
    }
  }
}
