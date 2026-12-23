// Pieces of mission scripts that more than one contact's missions share.

import type { Vehicle } from '../entities';
import type { Sim } from '../sim';
import type { VehicleKind } from '../specs';
import type { MissionCtx, Script } from './runner';
import { chapter2Spots, type LaneSpot } from './spots';

/** Tiburones teal: their vans and cars. */
export const TIBURONES = 0x0e7c7b;

/**
 * The car a mission ends in, the moment it is accepted, with the player about to be locked inside it: its fire
 * is put out (it would blow up with him in it) and it is stopped dead (the lock leaves him only the handbrake).
 */
export function secureCar(v: Vehicle | null): void {
  if (!v || v.removed || v.destroyed) return;
  v.burning = false;
  v.burnTimer = 0;
  // At <= 0 HP any stray hit would set it alight again.
  v.health = Math.max(v.health, 1);
  v.vel.x = 0;
  v.vel.z = 0;
  v.angVel = 0;
  v.controls.handbrake = true;
}

/** Explain a foot-only objective when a driver reaches it, then restore the route instruction on leaving. */
export function guideOnFoot(m: MissionCtx, target: { x: number; z: number }, travel: string, arrive: string): number {
  const show = () => {
    const text = m.sim.player.vehicle && m.sim.distToPlayer(target.x, target.z) < 18 ? arrive : travel;
    if (m.objectiveText !== text) m.objective(text);
  };
  show();
  return m.watch(show);
}

/** The attempt of each mission that last ran in a Sim: its entities are cleared when it is started again. */
const lastAttempt = new WeakMap<Sim, Map<string, MissionCtx>>();

/**
 * Removes what the previous attempt of this mission left in the world (cleanup only releases it): on a retry, behind
 * its fade, everything, so the step starts with fresh entities and no duplicates; on a fresh start, what the player
 * cannot see, and never a car he has driven since.
 */
export function clearLeftovers(m: MissionCtx): void {
  const sim = m.sim;
  let per = lastAttempt.get(sim);
  if (!per) lastAttempt.set(sim, (per = new Map()));
  const prev = per.get(m.def.id);
  per.set(m.def.id, m);
  if (!prev || prev === m) return;
  const unseen = (x: number, z: number) => !sim.isVisible(x, 1, z);
  for (const v of prev.vehicles) {
    if (v.removed || v.occupants().some((c) => c.isPlayer)) continue;
    if (m.retrying || (!v.usedByPlayer && unseen(v.pos.x, v.pos.z))) sim.removeVehicle(v);
  }
  for (const c of prev.characters) {
    if (c.removed || c.isPlayer || c.vehicle) continue;
    if (m.retrying || unseen(c.pos.x, c.pos.z)) sim.removeCharacter(c);
  }
}

/** The wanted level rises to `n` stars and is held there (see The Big Score's alarm). */
export function pinWanted(sim: Sim, n: number): void {
  const w = sim.wanted;
  w.floor = n;
  const heat = w.heat;
  w.setLevel(Math.max(w.level, n));
  w.heat = Math.max(w.heat, heat);
}

/** The car Vera leaves on the lane in front of the hotel (or at `at`) for a job. */
export function curbCar(m: MissionCtx, kind: VehicleKind, color: number, at?: LaneSpot): Vehicle {
  const p = at ?? chapter2Spots(m.sim.world).curb;
  return m.spawnVehicle(kind, p.x, p.z, p.heading, color);
}

/** Waits until the player drives a car (Vera's `car` or any other), pointing at hers meanwhile. */
export function* getIn(m: MissionCtx, car: Vehicle, name: string, objective = `Get in the ${name}`): Script {
  const sim = m.sim;
  const driving = () => !!sim.player.vehicle && sim.player.vehicle.drivable && sim.player.vehicle.driver === sim.player;
  if (driving()) return;
  const mk = m.mark(car, name, 0x3dd9ff);
  m.objective(objective);
  yield m.until(driving);
  m.unmark(mk);
}
