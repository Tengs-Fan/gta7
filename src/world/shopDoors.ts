// The street doors people go in and out by (sim/streetLife.ts): one in every shop front, one in every tower's lobby.
// Where the renderer draws them follows from which shop it puts on which front (render/city/storefronts.ts), which the
// simulation cannot ask; so they are kept here as metres along their walls, in the plan of their building. The test
// tests/unit/shop_doors.test.ts holds them against the drawn ones, and writes them again with UPDATE_DOORS=1.

import type { Building, Side } from './layout';
import type { StaticWorld } from './staticWorld';
import DOORS from './shopDoors.json' with { type: 'json' };

export interface ShopDoor {
  /** Its middle, on the face of the wall, and the way out. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  lobby: boolean;
}

/** By building id: each door's side, its metres along the wall and whether it is a lobby's. */
export type DoorTable = Record<string, Array<[string, number, number]>>;

/** Where wall `side` of a building starts, which way it runs and which way it faces, as the renderer walks it. */
export function wallOf(b: Building, side: Side): { x: number; z: number; ux: number; uz: number; nx: number; nz: number } {
  const t = b.tiers[0]!;
  switch (side) {
    case 'S': return { x: t.minX, z: t.maxZ, ux: 1, uz: 0, nx: 0, nz: 1 };
    case 'E': return { x: t.maxX, z: t.maxZ, ux: 0, uz: -1, nx: 1, nz: 0 };
    case 'N': return { x: t.maxX, z: t.minZ, ux: -1, uz: 0, nx: 0, nz: -1 };
    case 'W': return { x: t.minX, z: t.minZ, ux: 0, uz: 1, nx: -1, nz: 0 };
  }
}

/** Every door, in the world. (A building's plan is the world yet: with frames, this is the place to turn them.) */
export function shopDoors(world: StaticWorld): ShopDoor[] {
  const out: ShopDoor[] = [];
  for (const b of world.layout.buildings) {
    for (const [side, s, lobby] of (DOORS as unknown as DoorTable)[b.id] ?? []) {
      const w = wallOf(b, side as Side);
      out.push({ x: w.x + w.ux * s, z: w.z + w.uz * s, nx: w.nx, nz: w.nz, lobby: lobby === 1 });
    }
  }
  return out;
}
