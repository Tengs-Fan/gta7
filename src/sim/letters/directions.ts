import type { V2 } from '../../core/math';
import { inLake } from '../../world/country';
import { crownPoint, OPAL_LOOKOUT, OPAL_STATION } from '../../world/country/crownRoute';
import { localX, localZ, toWorld } from '../../world/frame';
import type { ViewState } from '../viewState';
import { trackedMail } from './state';
import { CORN, GLASS, mailRoute } from './trail';

const farm = { x: -844, z: -398 };
// The hedge runs north to south and ends just short of the deputy's lay-by.
const east = { x: -881, z: -403 }, west = { x: -890, z: -403 };
const deck = OPAL_LOOKOUT.frame;
const apron = toWorld(deck, 0, -8.4), benches = toWorld(deck, 0, 1);
const shoulder = crownPoint(OPAL_STATION, -4);

/** The street graph ends at the public road. Join the private approaches in
 * either direction, leaving the rest of the trip to the ordinary GPS. */
export function letterDirections(
  view: ViewState, from: V2, target: V2,
  walk: (a: V2, b: V2) => V2[] | null, roads: (a: V2, b: V2) => V2[],
): V2[] | null {
  const stage = trackedMail(view)?.stage;
  if (stage !== 'corn' && stage !== 'launch' && stage !== 'lake' && stage !== 'scope' && stage !== 'market' && stage !== 'base') return null;
  const lead = mailRoute(view);
  if (!lead || target.x !== lead.x || target.z !== lead.z) return null;
  const { x, z } = from;
  const player = view.players[0]!.character;
  // The station driveway doubles as its drop-off. Walk around the parked
  // car before following the tram platform, even on the mountain network.
  if (stage === 'base') return !player.vehicle && Math.hypot(x - target.x, z - target.z) < 22 ? walk(from, target) : null;
  // On each replan, skip as far along the suggested line as the walker can
  // reach. This also takes the driver around the car they have just parked.
  const join = (...line: V2[]): V2[] => {
    for (let i = line.length - 1; i >= 0; i--) {
      const leg = walk(from, line[i]!);
      if (leg) return [...leg, ...line.slice(i + 1)];
    }
    return [from, ...line];
  };
  const leave = (path: V2[], to: V2) => [...path.slice(0, -1), ...roads(path.at(-1)!, to)];

  if (stage === 'corn') {
    if (Math.hypot(x - CORN.x, z - CORN.z) < 106) return join(east, west, target);
    return [...roads(from, farm), east, west, target];
  }
  if (stage === 'market') {
    // Walk back down the middle between the benches and through the one
    // wide gap in the wheel stops. A diagonal crosses the lookout's rail.
    const depth = localZ(deck, x, z);
    if (player.vehicle || depth <= -11 || depth > OPAL_LOOKOUT.rect.maxZ || Math.abs(localX(deck, x, z)) >= 6) return null;
    const out = depth > 0 ? join(benches, apron, shoulder) : depth > -8 ? join(apron, shoulder) : join(shoulder);
    return leave(out, target);
  }

  const { head, walk: pier } = view.world.layout.country.lakeland.dock;
  const mid = (pier.minZ + pier.maxZ) / 2;
  const foot = { x: pier.maxX, z: mid }, elbow = { x: pier.minX, z: mid };
  const gate = { x: -1827, z: mid };
  const pullout = x < gate.x + 4 && x >= head.minX && Math.abs(z - mid) < 12;
  if (stage === 'lake' && lead.bag !== undefined) return [from, target];
  if (stage === 'launch' || stage === 'lake') {
    if (pullout) return target.x < foot.x ? join(foot, elbow, target) : [from, target];
    const field = x < farm.x && x > CORN.x - 15 && z >= -449 && z <= -390;
    const path = field ? leave(join(west, east, farm), gate) : roads(from, gate);
    return [...path, target];
  }
  if (player.state === 'swimming' && inLake(x, z)) return [from, target];
  if (pullout) {
    const out = x < head.maxX ? join(elbow, foot, gate) : x < foot.x ? join(foot, gate) : join(gate);
    return leave(out, target);
  }
  if (target.x === GLASS.x && target.z === GLASS.z) return join(apron, benches, target);
  return null;
}
