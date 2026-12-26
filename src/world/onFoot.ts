// Whether one can walk from a place to a street. The rows of a bent block can close a yard on all sides (rows.ts leaves a way in
// only where the yard is worth one), and nothing the player is to fetch may lie in such a yard.

import { WATER_Y } from './constants';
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
  // Nearest the goal first. Stack r holds i, j pairs at least r but less than r + 1 metres away.
  const rings: number[][] = [];
  const add = (i: number, j: number) => {
    const ring = Math.floor(Math.hypot(goal.x - x - i * STEP, goal.z - z - j * STEP));
    (rings[ring] ??= []).push(i, j);
    return ring;
  };
  let r = add(0, 0);
  const visit = (i: number, j: number) => {
    const k = key(i, j);
    if (seen.has(k)) return;
    seen.add(k);
    const ground = world.freeGround(x + i * STEP, z + j * STEP, HALF);
    if (ground === null || ground <= WATER_Y) return;
    r = Math.min(r, add(i, j));
  };
  for (let tried = 1; r < rings.length; ) {
    const at = rings[r];
    if (!at?.length) {
      r++;
      continue;
    }
    const j = at.pop()!;
    const i = at.pop()!;
    if (r === 0 || world.isOnRoad(x + i * STEP, z + j * STEP) || ++tried * STEP * STEP > OPEN) return true;
    visit(i + 1, j);
    visit(i - 1, j);
    visit(i, j + 1);
    visit(i, j - 1);
  }
  return false;
}
