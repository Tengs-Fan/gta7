// The map pin stays put through the trip. On shore the line takes you to a
// boat, out on the water it picks out the free berth, and on the island it
// follows the shorter branch of each loop to the light or the bluff.
import { dist2, type V2 } from '../core/math';
import type { CoastalFerryJob } from '../sim/activities/coastalFerry';
import { FERRY_RAMP } from '../world/coastalFerry';
import { HOP_LEGS, HOP_STOPS, hopCrossing } from '../world/harbourHop';
import { CEDAR_LANDING } from '../world/country/harbour';
import { onPilotRock, PILOT_DINGHY, PILOT_LANDING, PILOT_TRAILS, PILOT_WALK } from '../world/country/pilotRock';

const metres = (a: V2, b: V2) => dist2(a.x, a.z, b.x, b.z);
type Junction = V2 & { neighbours: Junction[] };

function network() {
  const nodes = new Map<string, Junction>();
  for (const trail of [PILOT_WALK, ...PILOT_TRAILS]) {
    let prev: Junction | undefined;
    for (let i = 0; i < trail.length; i += 2) {
      const x = trail[i]!, z = trail[i + 1]!, id = x + ',' + z;
      let node = nodes.get(id);
      if (!node) {
        node = { x, z, neighbours: [] };
        nodes.set(id, node);
      }
      if (prev) {
        prev.neighbours.push(node);
        node.neighbours.push(prev);
      }
      prev = node;
    }
  }
  return [...nodes.values()];
}

let junctions: Junction[] | undefined;
function nearest(p: V2): Junction {
  junctions ??= network();
  return junctions.reduce((a, b) => metres(a, p) < metres(b, p) ? a : b);
}

export function pilotTrail(from: V2, to: V2): V2[] {
  if (metres(from, to) < 7) return [from, to];
  const a = nearest(from), b = nearest(to);
  const distance = new Map([[a, 0]]), parent = new Map<Junction, Junction>();
  const queue = new Set([a]);
  while (queue.size) {
    let u = queue.values().next().value!;
    for (const v of queue) if (distance.get(v)! < distance.get(u)!) u = v;
    if (u === b) break;
    queue.delete(u);
    for (const v of u.neighbours) {
      const cost = distance.get(u)! + metres(u, v);
      if (cost >= (distance.get(v) ?? Infinity)) continue;
      distance.set(v, cost);
      parent.set(v, u);
      queue.add(v);
    }
  }
  const path = [to];
  for (let p: Junction | undefined = b; p; p = parent.get(p)) {
    if (metres(p, to) > 0.1 && metres(p, from) > 0.1) path.push({ x: p.x, z: p.z });
  }
  path.push(from);
  return path.reverse();
}

// The line under a passenger follows the same turns as the hull. Sample
// once per second and keep the rest of the route when changing at Cedar.
const sailings = HOP_LEGS.map(({ duration }, i) =>
  Array.from({ length: duration - 2 * FERRY_RAMP + 1 }, (_, t) => {
    const { x, z } = hopCrossing(i, t + FERRY_RAMP);
    return { x, z };
  }));
const [cedar, pilot, yard] = HOP_STOPS;

type Route = (from: V2, to: V2) => V2[];
export function pilotDirections(from: V2, to: V2, mainland: Route, ferry: boolean, ride?: CoastalFerryJob): V2[] | null {
  if (ride?.hop) {
    const exit = HOP_STOPS[ride.to]!.exit;
    const rest = pilotDirections(exit, to, mainland, true) ?? mainland(exit, to);
    const next = Math.max(0, Math.ceil(ride.elapsed - FERRY_RAMP));
    return [from, ...sailings[ride.index]!.slice(next), ...rest];
  }
  const start = onPilotRock(from.x, from.z), end = onPilotRock(to.x, to.z);
  if (!start && !end) return null;
  if (start && end) return pilotTrail(from, to);
  if (start) {
    if (ferry && metres(yard.exit, to) < metres(CEDAR_LANDING, to)) {
      return [...pilotTrail(from, pilot.board), ...sailings[1]!, ...mainland(yard.exit, to)];
    }
    return [...pilotTrail(from, PILOT_DINGHY), ...mainland(CEDAR_LANDING, to)];
  }
  // At the western gates it is a shorter walk to the free passenger boat.
  // Keep the Muskie route for drivers, jobs and the outer end of the pier.
  if (ferry && metres(from, yard.board) <= 150) {
    return [...mainland(from, yard.board), ...sailings[2]!, cedar.board, ...sailings[0]!, ...pilotTrail(pilot.exit, to)];
  }
  if (ferry && metres(from, cedar.board) <= 150 && metres(from, cedar.board) < metres(from, CEDAR_LANDING)) {
    return [...mainland(from, cedar.board), ...sailings[0]!, ...pilotTrail(pilot.exit, to)];
  }
  return [...mainland(from, CEDAR_LANDING), ...pilotTrail(PILOT_LANDING, to)];
}
