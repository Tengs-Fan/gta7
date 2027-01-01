// Route 99 uses the two inlet bridges as a loop. Each direction has its own
// boarding kerbs. The survey is built only on the first visit to the harbour.
import type { BusStop } from './busStops';
import { laneAlong, laneOffset, laneRight, type Lane } from './roads';
import type { StaticWorld } from './staticWorld';

/** The right window just behind the front wheel, in the Citybus frame. */
export const CEDAR_SEAT = { x: -0.86, z: 1.99, floor: 0.44, way: 1 } as const;

export const nearCedarLoop = (x: number, z: number) => x < -3220 && x > -4000 && z > -225 && z < 1050;

// The turn at each end of a street, in clockwise order. Follow the actual
// traffic lanes between them, including the short links round the point.
const CORNERS = [
  [-3798, 56], [-3798, -44], [-3408, 16], [-3408, 216], [-3408, 406], [-3428, 854],
  [-3564, 854], [-3564, 406], [-3608, 406], [-3608, 216], [-3608, 116],
] as const;

// Coordinates identify existing lamp posts to the nearest metre. Read the
// exact position from the prop, and the side facing traffic from its lane.
const FLAGS = [
  ['Cedar Pier', -3792, 6, -3804, 6],
  ['Inlet', -3530, 22, -3476, 10],
  ['Keel', -3434, 553, -3422, 553],
  ['Public Market', -3468, 848, -3524, 860],
  ['Rivet Yard', -3558, 581, -3570, 595],
  ['Seawall', -3602, 166, -3614, 166],
] as const;

export interface CedarStop extends BusStop {
  name: typeof FLAGS[number][0];
  way: 0 | 1;
}

export interface CedarLoop {
  stops: CedarStop[];
  ways: readonly [Set<Lane>, Set<Lane>];
}

const cache = new WeakMap<StaticWorld, CedarLoop>();

export function cedarLoop(world: StaticWorld): CedarLoop {
  const cached = cache.get(world);
  if (cached) return cached;
  const { roads, layout } = world;
  const clockwise: Lane[] = [];
  if (roads.lanes.some(l => l.line.name === 'Marine Pde')) {
    const corners = CORNERS.map(([x, z]) => roads.nearestNode(x, z).id);
    corners.forEach((node, i) => {
      const path = roads.findRoute(node, corners[(i + 1) % corners.length]!)!;
      for (let k = 1; k < path.length; k++) clockwise.push(roads.lanesBetween(path[k - 1]!, path[k]!)[0]!);
    });
  }
  const reverse = clockwise.map(l => roads.lanesBetween(l.to, l.from)[0]!).reverse();
  const loop: CedarLoop = { stops: [], ways: [new Set(clockwise), new Set(reverse)] };
  const lamps = new Map<string, number>();
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind === 'lamp' && nearCedarLoop(p.x, p.z)) lamps.set(Math.round(p.x) + ',' + Math.round(p.z), i);
  }
  for (const [name, x0, z0, x1, z1] of FLAGS) for (const way of [0, 1] as const) {
    const prop = lamps.get(way ? x1 + ',' + z1 : x0 + ',' + z0);
    if (prop === undefined) continue;
    const { x, y, z } = layout.props[prop]!;
    for (const lane of loop.ways[way]) {
      const s = laneAlong(lane, x, z);
      if (s < 25 || s > lane.length - 12 || Math.abs(laneRight(lane, x, z) + laneOffset(lane) - lane.line.width / 2 - 1) > 0.25) continue;
      loop.stops.push({ prop, x, y, z, rot: Math.atan2(lane.dz, -lane.dx), side: -1, lane, s, line: 99, name, way });
      break;
    }
  }
  cache.set(world, loop);
  return loop;
}
