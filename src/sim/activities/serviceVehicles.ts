// Keep the ambulance, fire truck and western bikes standing ready (places.ts depots). They stream out
// like any parked car (traffic.ts) and are replaced on the next approach. Multiplayer rooms
// have no tram service or traffic lanes on Kestrel, so both trailhead bikes are available there too.

import { KESTREL_BOX } from '../../world/country/kestrel';
import { rectContains } from '../../world/layout';
import type { Vehicle } from '../entities';
import type { Sim } from '../sim';
import { VEHICLE_SPECS } from '../specs';
import { registerSystem } from '../systems';
import { clearOfVehicles } from '../vehicleRoom';
import { places } from './places';

/** Minimum distance (m) for the two emergency vehicles. All depots stay inside traffic's 200 m streaming radius. */
const RESTOCK_DIST = 45;
const RESTOCK_FAR = 180;
/** A depot vehicle driven this far (m) from its depot is the player's to keep. */
const TAKEN_DIST = 30;
const CHECK_FRAMES = 30;

const parked = new WeakMap<Sim, Array<Vehicle | null>>();

/** The vehicles standing at the depots now (null for an empty depot), in places().depots order. */
export function depotVehicles(sim: Sim): ReadonlyArray<Vehicle | null> {
  return parked.get(sim) ?? [];
}

function restock(sim: Sim): void {
  const depots = places(sim.world).depots;
  let held = parked.get(sim);
  if (!held) {
    held = depots.map(() => null);
    parked.set(sim, held);
  }
  depots.forEach((d, i) => {
    if (!sim.serviceVehicles && (d.kind !== 'sportbike' || !rectContains(KESTREL_BOX, d.x, d.z))) return;
    const v = held![i];
    if (v) {
      // A rider in any slot keeps the bike checked out until they dismount.
      const riding = d.kind === 'sportbike' && v.driver?.isPlayer;
      const gone = v.removed || v.destroyed || (v.usedByPlayer && !riding && Math.hypot(v.pos.x - d.x, v.pos.z - d.z) > TAKEN_DIST);
      if (!gone) return;
      held![i] = null;
    }
    const dist = sim.distToPlayer(d.x, d.z);
    if (dist > RESTOCK_FAR) return;
    // Inlet Street looks directly down the access path. Put the bike out while it's still far away,
    // or behind the player after arrival.
    if (d.kind === 'sportbike') {
      if (dist < 12 || sim.isVisible(d.x, sim.world.groundHeight(d.x, d.z) + 1, d.z, 90)) return;
    } else if (dist < RESTOCK_DIST || sim.isVisible(d.x, 1, d.z)) return;
    if (!clearOfVehicles(sim, d.kind, d.x, d.z, d.heading)) return;
    held![i] = sim.spawnVehicle(d.kind, d.x, d.z, d.heading, VEHICLE_SPECS[d.kind].colors[0]);
  });
}

registerSystem({
  id: 'serviceVehicles',
  slot: 'late',
  update(sim) {
    if (sim.frame % CHECK_FRAMES !== 1) return;
    if (sim.serviceVehicles || (sim.multiplayer && sim.ambient && sim.world.layout.plan.name === 'lakefront')) restock(sim);
  },
  reset(sim) {
    parked.delete(sim);
  },
});
