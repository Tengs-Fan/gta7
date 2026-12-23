// The lanterns that light the parks' paths, Civic Plaza and the promenade: where they stand, from the layout alone. They are
// solid (staticWorld.ts gives each a thin collider after every other, so no older one changes its number) but are not props:
// nothing breaks them, and no prop's number depends on them.

import { hashInts } from './layout';
import type { StaticWorld } from './staticWorld';

export interface ParkLamp {
  x: number;
  y: number;
  z: number;
  /** What it stands on, for the light it lays there: a park's paving and grass, the plaza's slabs, the promenade's. */
  on: 'park' | 'square' | 'quay';
}

/** The lantern: the height (m) of its light and of its tip, and the post's radius. */
export const PARK_LAMP = { light: 3.4, top: 3.95, radius: 0.12 } as const;

/** From a park's middle to the first lantern of an arm of its paved cross, and on to the next: the flower beds (render/city/parkMap.ts) leave gaps there. */
const FIRST = 26.4;
const NEXT = 14;
/** The one by the ring round the fountain. */
const RING = 13;
/** Beside the cross, whose half width is 2.5 m. */
const BESIDE = 3.1;
/**
 * Out from the ring road, between the trees' beds and the cycle path: a car off a stunt ramp comes down along the middle of the
 * promenade (15 m out, 4.75 m to either side). And from the city's corner: in the gaps between the trees, whose crowns
 * would hide it, across from the tall lamps along the water.
 */
const QUAY_OUT = 9.7;
const QUAY_FROM = 26;
const QUAY_GAP = 30;

/** Whether people walk within 1.4 m of (x, z). */
function onWalk({ walk }: StaticWorld, x: number, z: number): boolean {
  return walk.nodes.some((n) => n.edges.some((e) => {
    const m = walk.nodes[e.to]!;
    const [dx, dz] = [m.x - n.x, m.z - n.z];
    const t = Math.max(0, Math.min(1, ((x - n.x) * dx + (z - n.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - n.x - dx * t, z - n.z - dz * t) < 1.4;
  }));
}

/** Whether a car may come down on (x, z) or roll out over it from a ramp, wherever that stands. */
const inRunOut = ({ layout }: StaticWorld, x: number, z: number): boolean => layout.ramps.some((r) => {
  const [fx, fz, dx, dz] = [Math.sin(r.heading), Math.cos(r.heading), x - r.x, z - r.z];
  const along = dx * fx + dz * fz;
  return along > 0 && along < 300 && Math.abs(dx * fz - dz * fx) < r.width / 2 + 1.7;
});

/** Every lantern, where nothing solid stands and no road runs. The world's older colliders must be in its grid. */
export function parkLamps(world: StaticWorld): ParkLamp[] {
  const L = world.layout;
  const out: ParkLamp[] = [];
  const put = (x: number, z: number, on: ParkLamp['on']): boolean => {
    if (world.isOnRoad(x, z) || !world.isFree(x, z, 0.7) || onWalk(world, x, z) || inRunOut(world, x, z) || L.openSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.5)) return false;
    out.push({ x, y: world.groundHeight(x, z), z, on });
    return true;
  };
  for (const block of L.blocks) {
    const { lot } = block;
    const [cx, cz] = [(lot.minX + lot.maxX) / 2, (lot.minZ + lot.maxZ) / 2];
    if (block.zone === 'Civic Plaza') {
      // Behind the benches round the fountain.
      for (let k = 0; k < 6; k++) put(cx + Math.cos(k * (Math.PI / 3)) * 13.2, cz + Math.sin(k * (Math.PI / 3)) * 13.2, 'square');
      for (const s of [-1, 1]) for (const x of [-16, 0, 16]) put(cx + x, s < 0 ? lot.minZ + 7.2 : lot.maxZ - 7.2, 'square');
      continue;
    }
    if (block.district !== 'park') continue;
    for (const [dx, dz, reach] of [[1, 0, lot.maxX - cx], [0, 1, lot.maxZ - cz], [-1, 0, lot.maxX - cx], [0, -1, lot.maxZ - cz]] as const) {
      // Past the beds round the fountain's ring, then on alternate sides.
      const side = hashInts(Math.round(cx), Math.round(cz)) & 1 ? 1 : -1;
      put(cx + dx * RING - dz * side * BESIDE, cz + dz * RING + dx * side * BESIDE, 'park');
      for (let k = 0, d = FIRST; d < reach - 3; k++, d += NEXT) {
        const o = (k % 2 ? 1 : -1) * side * BESIDE;
        put(cx + dx * d - dz * o, cz + dz * d + dx * o, 'park');
      }
    }
  }
  const b = L.bounds;
  const [w, n, s] = [b.cityMinX - QUAY_OUT, b.cityMinZ - QUAY_OUT, b.cityMaxZ + QUAY_OUT];
  // Where a footway or something solid has the place, a few steps to one side.
  for (let z = b.cityMinZ + QUAY_FROM; z < b.cityMaxZ; z += QUAY_GAP) [0, 3, -3].some((o) => put(w, z + o, 'quay'));
  for (let x = b.cityMinX + QUAY_FROM; x < b.beachStartX - 12; x += QUAY_GAP) for (const z of [n, s]) [0, 3, -3].some((o) => put(x + o, z, 'quay'));
  return out;
}
