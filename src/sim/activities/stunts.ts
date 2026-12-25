import { formatMoney } from '../../core/math';
import type { Vehicle } from '../entities';
import type { Sim } from '../sim';

/** Pays the stunt bonus for a jump the player's vehicle has just landed. */
export function onVehicleLanded(sim: Sim, v: Vehicle): void {
  // A dirt track's whoops and tabletops (Gravel Gulch) throw a car too, but they are no stunt.
  if (!v.driver || !v.driver.isPlayer || v.launchRamp < 0 || !sim.world.layout.ramps[v.launchRamp]!.stunt) {
    v.launchRamp = -1;
    return;
  }
  const ramp = v.launchRamp;
  v.launchRamp = -1;
  const air = v.airTime;
  const dist = Math.hypot(v.pos.x - v.launchX, v.pos.z - v.launchZ);
  if (air < 0.8 || dist < 12 || v.destroyed) return;
  const site = sim.world.layout.ramps[ramp]!;
  if (site.gap) {
    const along = (v.pos.x - site.x) * Math.sin(site.heading) + (v.pos.z - site.z) * Math.cos(site.heading);
    if (along < site.length / 2 + site.gap.distance || sim.world.waterDepth(v.pos.x, v.pos.z) > 0) return;
  }
  // A ramp pays once, its first clean jump, double the jump's worth; jumped again it pays nothing. Paid every time, a
  // sports car's repeat off a coast ramp ($650 a jump, 5.4 s from a standing start 90 m back) was up to $2,300 a minute.
  const unique = !sim.progress.stunts.includes(ramp);
  const bonus = unique ? Math.round((air * 120 + dist * 8) / 10) * 10 * 2 : 0;
  if (unique) sim.progress.stunts.push(ramp);
  sim.progress.stats.bestStuntAir = Math.max(sim.progress.stats.bestStuntAir, air);
  if (bonus > 0) {
    sim.progress.addMoney(bonus);
    sim.progress.stats.stuntBonuses++;
    sim.events.emit('money', { amount: bonus });
  }
  sim.events.emit('stunt', { airTime: air, distance: dist, bonus, unique });
  sim.events.emit('big', { text: site.gap ? site.gap.name.toUpperCase() + ' CLEARED!' : unique ? 'UNIQUE STUNT BONUS!' : 'STUNT', sub: `${dist.toFixed(0)} m  ·  ${air.toFixed(1)} s  ·  ${unique ? formatMoney(bonus) : 'bonus already won'}`, style: 'stunt', duration: 3.5 });
}
