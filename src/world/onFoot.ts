// Whether one can walk from a place to a street. The rows of a bent block can close a yard on all sides (rows.ts leaves a way in
// only where the yard is worth one), and nothing the player is to fetch may lie in such a yard.

import type { StaticWorld } from './staticWorld';

/** The step (m) and half a walker's width (m) it is tried with, and the ground (m2) past which a place counts as open. */
const STEP = 0.5;
const HALF = 0.35;
const OPEN = 9000;

/** Whether a walk from (x, z) comes to a street or its pavement, or to more open ground than any yard has. */
export function reachesStreet(world: StaticWorld, x: number, z: number): boolean {
  const goal = world.walk.nodes[world.walk.nearestNode(x, z)]!;
  const key = (i: number, j: number) => i * 4096 + j;
  const seen = new Set([key(0, 0)]);
  // Nearest the goal first: what is still to try, by whole metres from it.
  const rings: Array<Array<readonly [number, number]>> = [];
  const off = (i: number, j: number) => Math.hypot(goal.x - x - i * STEP, goal.z - z - j * STEP);
  const add = (i: number, j: number) => (rings[Math.floor(off(i, j))] ??= []).push([i, j]);
  add(0, 0);
  for (let r = 0, tried = 1; r < rings.length; ) {
    const at = rings[r]?.pop();
    if (!at) {
      r++;
      continue;
    }
    const [i, j] = at;
    if (off(i, j) < 1 || world.isOnRoad(x + i * STEP, z + j * STEP) || ++tried * STEP * STEP > OPEN) return true;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
      if (seen.has(key(a, b))) continue;
      seen.add(key(a, b));
      const [px, pz] = [x + a * STEP, z + b * STEP];
      if (!world.isFree(px, pz, HALF) || world.waterDepth(px, pz) >= 0) continue;
      add(a, b);
      r = Math.min(r, Math.floor(off(a, b)));
    }
  }
  return false;
}
