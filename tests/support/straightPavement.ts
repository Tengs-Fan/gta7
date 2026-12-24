// A straight stretch of pavement with a place across the road from its middle, taken from the city itself: for tests that
// need a man to run up and down and another to stand by, on whichever plan the city has.

import { gangAt } from '../../src/sim/gangs';
import { PED_INSET } from '../../src/world/constants';
import { laneDX, laneDZ, laneX, laneZ } from '../../src/world/roads';
import type { StaticWorld } from '../../src/world/staticWorld';

export interface Pavement {
  /** Its two ends, on the pavement's walking line. */
  from: { x: number; z: number };
  to: { x: number; z: number };
  length: number;
  /** The way from `from` to `to` (a unit). */
  dx: number;
  dz: number;
  /** On the pavement over the road, opposite the middle. */
  across: { x: number; z: number };
  /** How far that is from the line, and the farthest (m) the pavement strays from the straight line between its ends. */
  gap: number;
  bow: number;
  street: string;
}

/**
 * The straightest stretch of `length` m, of those along two-lane streets (one lane each way), where nothing stands in a
 * man's way on the straight line between its ends, or between it and the place across. Off the gangs' turf, whose crews
 * would join in. Of equally straight ones the one nearest the city's middle.
 */
export function straightPavement(world: StaticWorld, length: number): Pavement {
  const { roads, layout, walk } = world;
  const STEP = 3;
  const onWalk = (x: number, z: number) =>
    walk.walkEdges.some(([a, b]) => {
      const [p, q] = [walk.nodes[a]!, walk.nodes[b]!];
      const [ux, uz] = [q.x - p.x, q.z - p.z];
      const t = Math.max(0, Math.min(1, ((x - p.x) * ux + (z - p.z) * uz) / (ux * ux + uz * uz || 1)));
      return Math.hypot(x - p.x - ux * t, z - p.z - uz * t) < 0.5;
    });
  let best: { p: Pavement; score: number } | null = null;
  for (const lane of roads.gridLanes) {
    if (lane.lanesInDir !== 1) continue;
    const back = roads.gridLanes.find((l) => l.from === lane.to && l.to === lane.from);
    if (!back) continue;
    const half = lane.line.width / 2;
    // The lane's middle to the road's.
    const out = Math.hypot(laneX(lane, 0) - laneX(back, back.length), laneZ(lane, 0) - laneZ(back, back.length)) / 2;
    /** `right` m to the right of the road's middle, s along the lane. */
    const at = (s: number, right: number) => ({ x: laneX(lane, s) - laneDZ(lane, s) * (right - out), z: laneZ(lane, s) + laneDX(lane, s) * (right - out) });
    for (let s0 = 0; s0 + length <= lane.length; s0 += STEP) {
      const from = at(s0, half + PED_INSET);
      const to = at(s0 + length, half + PED_INSET);
      const long = Math.hypot(to.x - from.x, to.z - from.z);
      const [dx, dz] = [(to.x - from.x) / long, (to.z - from.z) / long];
      let bow = 0;
      for (let s = 0; s <= length; s += STEP) {
        const p = at(s0 + s, half + PED_INSET);
        bow = Math.max(bow, Math.abs((p.x - from.x) * dz - (p.z - from.z) * dx));
      }
      const score = Math.round(bow * 10) * 1e4 + Math.hypot(from.x, from.z);
      if (bow > 1 || (best && score >= best.score)) continue;
      const across = at(s0 + length / 2, -half - PED_INSET);
      const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
      if (gangAt(layout, from.x, from.z) || gangAt(layout, to.x, to.z) || gangAt(layout, across.x, across.z)) continue;
      if (![from, to, middle, across].every((p) => onWalk(p.x, p.z)) || !world.isFree(across.x, across.z, 0.6)) continue;
      let free = true;
      for (let d = 0; d <= long && free; d += 0.5) free = world.isFree(from.x + dx * d, from.z + dz * d, 0.45);
      const eye = (p: { x: number; z: number }) => world.groundHeight(p.x, p.z) + 1.5;
      if (!free || !world.lineOfSight(middle.x, eye(middle), middle.z, across.x, eye(across), across.z)) continue;
      best = { score, p: { from, to, length: long, dx, dz, across, gap: Math.abs((across.x - from.x) * dz - (across.z - from.z) * dx), bow, street: lane.line.name } };
    }
  }
  if (!best) throw new Error(`no straight, free pavement of ${length} m in the city`);
  return best.p;
}
