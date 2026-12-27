// The fishing dock's T-head. Stand between the two fishing rods, looking west
// through the gap between the moored Puffins, with a clear walk back to shore.
import type { Sim } from '../sim';

export const LAKE_START = { x: -1897.4, z: -276.5, heading: -Math.PI / 2 };

// Inside the ducks' circuit, off the campground inlet, then across the lake by
// the western reeds. The direct lines between every pair are deep enough to swim.
const stations = [
  { x: -1947, z: -270.5 },
  { x: -1988, z: -232 },
  { x: -2110, z: -284 },
];

/** Each bag stays in its own small eddy. Sim time drives both the HUD and the
 * physical pickup so that neither drifts away from a paused bag. */
export function salvageTargets(time: number, mask: number) {
  const targets: Array<{ id: number; x: number; z: number }> = [];
  for (const [id, p] of stations.entries()) {
    if (mask & (1 << id)) continue;
    const phase = id * 2.17;
    targets.push({
      id, x: p.x + 1.14 * Math.sin(time * 0.21 + phase),
      z: p.z + 0.87 * Math.cos(time * 0.17 + phase),
    });
  }
  return targets;
}

/** Pass close enough to scoop one up. The boat gets extra reach for its bow. */
export function takeSatchel(sim: Sim, mask: number): number {
  const p = sim.player, boat = p.vehicle;
  const afloat = p.state === 'inVehicle' && boat?.spec.class === 'boat' && boat.driver === p && boat.drivable;
  if (!afloat && p.state !== 'swimming') return mask;
  const pos = afloat ? boat.pos : p.pos;
  for (const { id, x, z } of salvageTargets(sim.time, mask)) {
    if (Math.hypot(x - pos.x, z - pos.z) <= (afloat ? 3.65 : 2.3)) return mask | (1 << id);
  }
  return mask;
}
