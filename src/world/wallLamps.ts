// Lamps on walls, from the layout alone: the work lamp over the yard beside Lou's garage, where its owner talks to people, and
// those along the old distillery's lane.
// Out of reach and no collider: nothing breaks them.

import { CURB_H } from './constants';
import { toWorld, worldX, worldZ } from './frame';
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

export function wallLamps({ garages, distillery: d }: Pick<CityLayout, 'garages' | 'distillery'>): WallLamp[] {
  const lane = (d?.lamps ?? []).map(({ x, z, out }) => {
    const p = toWorld(d!.frame, x + out * WALL_LAMP.out, z);
    return { ...p, y: CURB_H + WALL_LAMP.y, ground: CURB_H, dx: out * d!.frame.cos, dz: 0 - out * d!.frame.sin };
  });
  const lou = garages.find((g) => g.poi === 'lou');
  if (!lou) return lane;
  const f = lou.frame;
  const x = lou.rect.maxX + WALL_LAMP.out;
  const z = lou.rect.minZ + 1.5;
  return [{ x: worldX(f, x, z), y: CURB_H + WALL_LAMP.y, z: worldZ(f, x, z), ground: CURB_H, dx: f.cos, dz: 0 - f.sin }, ...lane];
}
