// Lamps on walls, from the layout alone: the work lamp over the yard beside Lou's garage, where its owner talks to people.
// Out of reach and no collider: nothing breaks them.

import { CURB_H } from './constants';
import type { CityLayout } from './layout';

export interface WallLamp {
  /** The bulb's place, and the ground's height under it. */
  x: number;
  y: number;
  z: number;
  ground: number;
  /** The way out from its wall, a unit. */
  dx: number;
  dz: number;
}

/** How far (m) the shade hangs out from the wall, and the bulb over the ground. */
export const WALL_LAMP = { out: 0.62, y: 3.15 } as const;

export function wallLamps({ garages }: Pick<CityLayout, 'garages'>): WallLamp[] {
  const lou = garages.find((g) => g.poi === 'lou')?.rect;
  return lou ? [{ x: lou.maxX + WALL_LAMP.out, y: CURB_H + WALL_LAMP.y, z: lou.minZ + 1.5, ground: CURB_H, dx: 1, dz: 0 }] : [];
}
