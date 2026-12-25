// The street doors people go in and out by (sim/streetLife.ts): one in every shop front, one in every tower's lobby. They
// follow from the layout as the drawn ones do (shopFronts.ts), whichever plan the streets have; the test
// tests/unit/shop_doors.test.ts holds them against what the renderer draws, on both plans.

import { toWorld } from './frame';
import { blockOf, type Building, type Side } from './layout';
import { frontageSplit, frontKey, shopDoorU, storefrontPlan } from './shopFronts';
import type { StaticWorld } from './staticWorld';

export interface ShopDoor {
  /** Its middle, on the face of the wall, and the way out. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  lobby: boolean;
  building: number;
}

/** Where wall `side` of a building starts in its plan, which way it runs, which way it faces and how long it is, as the renderer walks it. */
export function wallOf(b: Building, side: Side): { x: number; z: number; ux: number; uz: number; nx: number; nz: number; len: number } {
  const t = b.tiers[0]!;
  const [w, d] = [t.maxX - t.minX, t.maxZ - t.minZ];
  switch (side) {
    case 'S': return { x: t.minX, z: t.maxZ, ux: 1, uz: 0, nx: 0, nz: 1, len: w };
    case 'E': return { x: t.maxX, z: t.maxZ, ux: 0, uz: -1, nx: 1, nz: 0, len: d };
    case 'N': return { x: t.maxX, z: t.minZ, ux: -1, uz: 0, nx: 0, nz: -1, len: w };
    case 'W': return { x: t.minX, z: t.minZ, ux: 0, uz: 1, nx: -1, nz: 0, len: d };
  }
}

/** The street wall that has a lobby's door: the one nearest the edge of its lot, then the longest. */
function lobbySide(world: StaticWorld, b: Building): Side | null {
  const lot = b.parcel?.rect ?? blockOf(world.layout, b)?.lot;
  if (!lot) return null;
  const t = b.tiers[0]!;
  const gap: Record<Side, number> = { S: lot.maxZ - t.maxZ, E: lot.maxX - t.maxX, N: t.minZ - lot.minZ, W: t.minX - lot.minX };
  let best: Side | null = null;
  for (const side of ['S', 'E', 'N', 'W'] as Side[]) {
    if (!b.groundSides.includes(side)) continue;
    if (!best || gap[side] < gap[best] - 0.01 || (Math.abs(gap[side] - gap[best]) <= 0.01 && wallOf(b, side).len > wallOf(b, best).len)) best = side;
  }
  return best;
}

/** Every door, in the world. */
export function shopDoors(world: StaticWorld): ShopDoor[] {
  const out: ShopDoor[] = [];
  const { layout } = world;
  const add = (b: Building, side: Side, s: number, lobby: boolean) => {
    const w = wallOf(b, side);
    const f = b.frame;
    // (Not one that would lead into a room behind another wall of the house: a corner shop's.)
    const inside = toWorld(f, w.x + w.ux * s - w.nx, w.z + w.uz * s - w.nz);
    if (world.places.containing(inside.x, inside.z, 0.5)) return;
    out.push({ ...toWorld(f, w.x + w.ux * s, w.z + w.uz * s), nx: f.cos * w.nx + f.sin * w.nz, nz: f.cos * w.nz - f.sin * w.nx, lobby, building: b.id });
  };
  const byId = new Map(layout.buildings.map((b) => [b.id, b]));
  for (const front of storefrontPlan(layout, world.places)) {
    const b = byId.get(front.building)!;
    // (A shop one can walk into has a door of its own, world/shops.ts.)
    const key = frontKey(b.id, front.side, front.index);
    if (b.special || world.eastElm.has(key) || world.places.behind(key)) continue;
    const { edges } = frontageSplit(wallOf(b, front.side).len, null);
    const [from, to] = [edges[front.index]!, edges[front.index + 1]!];
    add(b, front.side, from + (to - from) * shopDoorU(front.shop), false);
  }
  for (const b of layout.buildings) {
    if (b.ground !== 'lobby' || b.special || !b.tiers[0]) continue;
    const side = lobbySide(world, b);
    if (!side) continue;
    const len = wallOf(b, side).len;
    const { edges, door } = frontageSplit(len, { at: len / 2, u: 0.5, pull: 0.3 });
    add(b, side, (edges[door]! + edges[door + 1]!) / 2, true);
  }
  return out;
}
