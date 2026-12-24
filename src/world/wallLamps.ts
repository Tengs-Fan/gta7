// Lamps on walls, from the layout alone: the work lamp over the yard beside Lou's garage, where its owner talks to people.
// Out of reach and no collider: nothing breaks them.

import { CURB_H } from './constants';
import { worldX, worldZ } from './frame';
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
  const lou = garages.find((g) => g.poi === 'lou');
  if (!lou) return [];
  const f = lou.frame;
  const x = lou.rect.maxX + WALL_LAMP.out;
  const z = lou.rect.minZ + 1.5;
  return [{ x: worldX(f, x, z), y: CURB_H + WALL_LAMP.y, z: worldZ(f, x, z), ground: CURB_H, dx: f.cos, dz: 0 - f.sin }];
}
