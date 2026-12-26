// Shared by the pedestrian GPS, the night-shift walk into the lane and the Dry Creek mechanic.
import { rayObb3 } from '../core/collision';
import type { V2 } from '../core/math';
import { WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';
import { MAX_STEP } from './characterPhysics';
import type { Vehicle } from './entities';
import { entryWorld } from './entry';

const WALK_CLEARANCE = 0.5;

/** First obstruction at walking width. Sample close enough to catch posts and keep each step on a slope small. */
export function blockedWalk(world: StaticWorld, a: V2, b: V2): V2 | null {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 3);
  let height = world.groundHeight(a.x, a.z);
  for (let i = 1; i <= steps; i++) {
    const x = a.x + (b.x - a.x) * i / steps, z = a.z + (b.z - a.z) * i / steps;
    const next = world.groundHeight(x, z);
    if (next < WATER_Y || Math.abs(next - height) > MAX_STEP || world.slideAt(x, z) || !world.isFree(x, z, WALK_CLEARANCE)) return { x, z };
    height = next;
  }
  return null;
}

/** A clear walk, or a short detour round a parked car or an obstacle. Longer trips use the street graph. */
export function walkAround(world: StaticWorld, a: V2, b: V2, parked?: Vehicle | Vehicle[]): V2[] | null {
  const r = WALK_CLEARANCE, margin = 2 * r;
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const cars = Array.isArray(parked) ? parked : parked ? [parked] : [];
  const boxes = cars.map(v => ({ x: v.pos.x, z: v.pos.z, h: v.heading, hw: v.halfW + r, hl: v.halfL + r }));
  const clipsCar = (p: V2, q: V2) => boxes.some(car => rayObb3(p.x, 0, p.z, q.x - p.x, 0, q.z - p.z, car, -1, 1, 1) >= 0);
  const corners: V2[] = [];
  if (clipsCar(a, b)) {
    for (const v of cars) for (const side of [-1, 1]) for (const end of [-1, 1]) {
      corners.push(entryWorld(v, { x: (v.halfW + margin) * side, z: (v.halfL + margin) * end }));
    }
  } else {
    const at = blockedWalk(world, a, b);
    if (!at) return [a, b];
    world.grid.query(at.x - r, at.z - r, at.x + r, at.z + r, c => {
      for (const x of [c.minX - margin, c.maxX + margin]) for (const z of [c.minZ - margin, c.maxZ + margin]) corners.push({ x, z });
    });
  }
  // Test the shortest first. Crossing the same long slope for every corner is expensive.
  const via = (p: V2) => Math.hypot(a.x - p.x, a.z - p.z) + Math.hypot(b.x - p.x, b.z - p.z);
  corners.sort((u, v) => via(u) - via(v));
  for (const p of corners) {
    if (via(p) > distance + 8) break;
    if (clipsCar(a, p) || clipsCar(p, b) || blockedWalk(world, a, p) || blockedWalk(world, p, b)) continue;
    return [a, p, b];
  }
  // A passenger getting out facing away from the kerb can need both corners
  // of one end of the vehicle. A single diagonal would cut through the bumper.
  if (cars.length) {
    for (const p of corners) {
      if (clipsCar(a, p) || blockedWalk(world, a, p)) continue;
      for (const q of corners) {
        if (q === p || clipsCar(p, q) || clipsCar(q, b)) continue;
        if (!blockedWalk(world, p, q) && !blockedWalk(world, q, b)) return [a, p, q, b];
      }
    }
  }
  return null;
}
