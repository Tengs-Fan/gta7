// Lamps on walls, from the layout alone: the work lamp over the yard beside Lou's garage, where its owner talks to people,
// those along the old distillery's lane, and the one in each yard that has a use (courts.ts), on a post where it has no wall.
// Out of reach and no collider: nothing breaks them.

import { CURB_H } from './constants';
import { courtLamp } from './courts';
import { toWorld, worldX, worldZ } from './frame';
import type { CityLayout } from './layout';
import { wedgesOf } from './wedges';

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

export function wallLamps(layout: CityLayout): WallLamp[] {
  const { garages, distillery: d } = layout;
  const lane = (d?.lamps ?? []).map(({ x, z, out }) => {
    const p = toWorld(d!.frame, x + out * WALL_LAMP.out, z);
    return { ...p, y: CURB_H + WALL_LAMP.y, ground: CURB_H, dx: out * d!.frame.cos, dz: 0 - out * d!.frame.sin };
  });
  const yards = wedgesOf(layout).courts.map((c): WallLamp => {
    const l = courtLamp(c);
    const p = toWorld(c.frame, l.x, l.z + WALL_LAMP.out);
    return { ...p, y: CURB_H + WALL_LAMP.y, ground: CURB_H, dx: c.frame.sin, dz: c.frame.cos };
  });
  const lou = garages.find((g) => g.poi === 'lou');
  if (!lou) return [...lane, ...yards];
  const f = lou.frame;
  const x = lou.rect.maxX + WALL_LAMP.out;
  const z = lou.rect.minZ + 1.5;
  return [{ x: worldX(f, x, z), y: CURB_H + WALL_LAMP.y, z: worldZ(f, x, z), ground: CURB_H, dx: f.cos, dz: 0 - f.sin }, ...lane, ...yards];
}
