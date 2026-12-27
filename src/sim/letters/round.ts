import { localZ } from '../../world/frame';
import { CURB_H } from '../../world/constants';
import { MAILBOXES, MAIL_ROUND } from '../../world/country/mailRound';
import { MARKET } from '../../world/country/westPlaza';
import type { Vehicle } from '../entities';
import type { Sim } from '../sim';
import { vehicleFits } from '../vehicleRoom';

export { MAIL_ROUND };

export function canPost(sim: Sim, index: number): boolean {
  const stop = MAIL_ROUND[index];
  const c = sim.player, bike = c.vehicle;
  if (!stop || sim.multiplayer || !c.alive || sim.playerDown) return false;
  if (bike ? c.state !== 'inVehicle' || bike.driver !== c || bike.spec.class !== 'bike' || !bike.drivable || bike.speed > 1.25
    : c.state !== 'normal' || !c.onGround) return false;
  const { x, y, z } = (bike ?? c).pos;
  return Math.abs(y - CURB_H) < 0.7 && Math.hypot(x - stop.x, z - stop.z) <= 1.88 &&
    localZ(MAILBOXES[index]!.face, x, z) > 0;
}

const loans = new WeakMap<Sim, Vehicle>();

/** Face straight through the timber hall. If the player left a car in the
 * loading space, try its neighbours. The round is also playable on foot. */
export function offerMailBike(sim: Sim): Vehicle | undefined {
  if (sim.multiplayer) return;
  const held = loans.get(sim);
  if (held && !held.removed) return held;
  const z = MARKET.job.z;
  for (const offset of [3.6, 5.4, 7.2]) {
    const x = MARKET.job.x + offset;
    if (!vehicleFits(sim, 'scooter', x, z, 0)) continue;
    const bike = sim.spawnVehicle('scooter', x, z, 0, 0xe74c3c);
    bike.persistent = true;
    bike.controls.handbrake = true;
    loans.set(sim, bike);
    return bike;
  }
  return undefined;
}

/** Even after the last letter the player can ride on. Retire an abandoned
 * scooter through normal traffic streaming rather than deleting it in view. */
export function releaseMailBike(sim: Sim): void {
  const bike = loans.get(sim);
  if (!bike) return;
  bike.persistent = false;
  loans.delete(sim);
}
