// Outside Salt & Pine, on the paved corner between the Inlet and Cedar footpaths.
import { smoothstep } from '../../core/math';
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';

export const STEAM_CLOCK = {
  name: 'Saltworks Steam Clock', x: -3517.5, z: 25.5,
  plinth: 0.69, case: 0.51, head: 0.71, dial: 3.59, whistle: 5.46,
};

// The globes stand on the narrow strip between the kerb and the walkers.
export const INLET_LAMPS = [
  { x: -3545, z: 21.96 }, { x: -3523.8, z: 21.96 },
  { x: -3513.96, z: 31.7 }, { x: -3513.96, z: 46 },
];

export function addSteamClock(grid: StaticGrid): void {
  const { x, z, plinth, head, whistle } = STEAM_CLOCK;
  const tier = (r: number, bottom: number, top: number) =>
    grid.addBox(x - r, z - r, x + r, z + r, CURB_H + bottom, CURB_H + top, 'pillar');
  tier(plinth, 0, 0.3);
  tier(STEAM_CLOCK.case, 0.3, 2.69);
  tier(head, 2.69, 4.43);
  tier(0.37, 4.43, whistle);
  for (const lamp of INLET_LAMPS) grid.addCircle(lamp.x, lamp.z, 0.16, CURB_H, CURB_H + 4.05, 'pillar');
}

/** Minutes since the last quarter. At the usual clock rate each takes one real second. */
export const quarterAge = (hour: number) => (hour * 60) % 15;

/** A fast release and a soft tail. Steam is still drifting off after the whistle closes. */
export const jetPressure = (age: number) => 1 - smoothstep(0.82, 1.37, age);
