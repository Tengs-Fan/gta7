// Somebody of a job's who walks where the script says: told here, done where pedestrians move (a mission's own turn
// comes after everybody has moved, too late to steer anyone).

import type { Character } from '../entities';
import type { Sim } from '../sim';
import { registerSystem } from '../systems';

interface Walk {
  x: number;
  z: number;
  speed: number;
}
const walks = new WeakMap<Sim, Map<Character, Walk>>();
const THERE = 0.35;

/** Sends `c` to (x, z) at `speed` m/s, until told otherwise (stopWalk). He is to be on `stand`, or his own mind decides. */
export function walkTo(sim: Sim, c: Character, x: number, z: number, speed: number): void {
  let all = walks.get(sim);
  if (!all) walks.set(sim, (all = new Map()));
  all.set(c, { x, z, speed });
}

export function stopWalk(sim: Sim, c: Character): void {
  walks.get(sim)?.delete(c);
}

registerSystem({
  id: 'missionWalks',
  slot: 'afterTraffic',
  update(sim, dt) {
    const all = walks.get(sim);
    if (!all) return;
    for (const [c, w] of all) {
      if (c.removed || !c.alive || c.vehicle) all.delete(c);
      else if (c.state === 'normal' && c.brain?.mode === 'stand' && Math.hypot(w.x - c.pos.x, w.z - c.pos.z) > THERE) sim.peds.steerTo(c, w.x, w.z, w.speed, dt);
    }
  },
});
