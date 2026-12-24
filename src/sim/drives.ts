// How far it is to somewhere by road, for the few streets round it: what a car sent there has to drive, turns and
// one-way lanes and all. (A car's own way to a destination is driver.ts's; it plans over the whole map.)

import { clamp } from '../core/math';
import { laneAlong, laneDist, type Lane, type RoadNetwork } from '../world/roads';

const into = new WeakMap<RoadNetwork, Array<Array<{ lane: Lane; length: number }>>>();

/** The lanes that lead into each lane, and how long the turn is. */
function leadingInto(roads: RoadNetwork): Array<Array<{ lane: Lane; length: number }>> {
  let of = into.get(roads);
  if (!of) {
    of = roads.lanes.map(() => []);
    for (const lane of roads.lanes) for (const t of lane.turns) of[t.to.id]!.push({ lane, length: t.length });
    into.set(roads, of);
  }
  return of;
}

export interface Drives {
  /** The lanes from which it is at most `limit` m, at least from their ends. */
  lanes: Lane[];
  /** The metres to drive from `s` m along `lane`: Infinity where it is further than the limit. */
  from(lane: Lane, s: number): number;
}

/** The drives of at most `limit` m to the road by (x, z), any lane of it within `beside` m more than the nearest. */
export function drivesTo(roads: RoadNetwork, x: number, z: number, limit: number, beside = 14): Drives {
  const reach = roads.nearestLane(x, z).dist + beside;
  const goal = new Map<number, number>();
  /** From the end of a lane. */
  const left = new Map<number, number>();
  const open: Array<{ lane: Lane; d: number }> = [];
  const arrive = (to: Lane, d: number) => {
    for (const p of leadingInto(roads)[to.id]!) {
      const all = d + p.length;
      if (all > limit || all >= (left.get(p.lane.id) ?? Infinity)) continue;
      left.set(p.lane.id, all);
      open.push({ lane: p.lane, d: all });
    }
  };
  for (const l of roads.lanes) {
    if (laneDist(l, x, z) > reach) continue;
    const s = clamp(laneAlong(l, x, z), 0, l.length);
    goal.set(l.id, s);
    arrive(l, s);
  }
  while (open.length > 0) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.d < open[k]!.d) k = i;
    const { lane, d } = open[k]!;
    open[k] = open[open.length - 1]!;
    open.pop();
    if (d > left.get(lane.id)!) continue;
    arrive(lane, d + lane.length);
  }
  const from = (lane: Lane, s: number) => {
    const g = goal.get(lane.id);
    if (g !== undefined && s <= g) return g - s;
    const d = lane.length - s + (left.get(lane.id) ?? Infinity);
    return d > limit ? Infinity : d;
  };
  return { lanes: roads.lanes.filter((l) => goal.has(l.id) || left.has(l.id)), from };
}

const last = new WeakMap<RoadNetwork, { x: number; z: number; limit: number; drives: Drives }>();

/** As `drivesTo`, to within 2 m of (x, z): what several cars after one who stands about ask for again and again. */
export function drivesNear(roads: RoadNetwork, x: number, z: number, limit: number): Drives {
  const [rx, rz] = [Math.round(x / 3) * 3, Math.round(z / 3) * 3];
  const was = last.get(roads);
  if (was && was.x === rx && was.z === rz && was.limit === limit) return was.drives;
  const drives = drivesTo(roads, rx, rz, limit);
  last.set(roads, { x: rx, z: rz, limit, drives });
  return drives;
}
