// Somebody of the story a job puts out in the world away from their own place: at the wheel of a bus, by a crate, on the
// pavement with an envelope. No harm comes to them (their `contact` is set, as a contact's is), they stay as they are, and
// they go when nobody can see it.

import { makeBrain } from '../brains';
import type { Appearance, Character } from '../entities';
import type { Sim } from '../sim';
import { registerSystem } from '../systems';
import type { MissionCtx } from './runner';

interface Placed {
  c: Character;
  m: MissionCtx;
  /** He has been near them. */
  met: boolean;
}
const placed = new WeakMap<Sim, Placed[]>();
/** Gone once he is this far (m) from them and cannot see them: after the job, and while it is on, once he has been within MET m. */
const GONE_AFTER = 90;
const GONE_DURING = 380;
const MET = 150;

/** `who` picks the looks (render/avatars.ts CONTACT_CAST), `look` the plain figure's. */
export function putSomebody(m: MissionCtx, who: string, look: Appearance, at: { x: number; z: number; heading: number }, woman = false): Character {
  const { sim } = m;
  const c = sim.spawnCharacter('mission', at.x, at.z, look);
  c.contact = who;
  c.woman = woman;
  c.heading = at.heading;
  c.owner = 'mission';
  c.persistent = true;
  c.brain = makeBrain('stand');
  c.brain.homeX = at.x;
  c.brain.homeZ = at.z;
  place(m, c);
  return c;
}

/** Sees to somebody the job has put out (his `contact` is set) as putSomebody's are seen to: he stands where he is told, and goes when nobody can see it. */
export function place(m: MissionCtx, c: Character): void {
  let all = placed.get(m.sim);
  if (!all) placed.set(m.sim, (all = []));
  all.push({ c, m, met: false });
}

/** Takes away whoever an earlier attempt or job left standing. */
export function clearPlaced(m: MissionCtx): void {
  for (const { c, m: of } of placed.get(m.sim) ?? []) if (of !== m && !c.removed) m.sim.removeCharacter(c);
}

registerSystem({
  id: 'placedPeople',
  slot: 'afterMissions',
  update(sim) {
    const all = placed.get(sim);
    if (!all) return;
    for (let i = all.length - 1; i >= 0; i--) {
      const o = all[i]!;
      const { c } = o;
      const d = sim.distToPlayer(c.pos.x, c.pos.z);
      o.met ||= d < MET;
      if (!c.removed && d > (sim.missions.active === o.m ? (o.met ? GONE_DURING : Infinity) : GONE_AFTER) && !sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z)) sim.removeCharacter(c);
      if (c.removed) all.splice(i, 1);
      else if (!c.vehicle && c.brain && c.state === 'normal') c.brain.mode = 'stand';
    }
  },
});
