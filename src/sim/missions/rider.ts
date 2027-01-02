// Somebody who rides along on a job in the car the player steals, and has opinions about it. No harm comes to him (his
// `contact` is set, as a contact's is), he keeps his seat when the player takes the wheel, and he gets out by himself
// once the job is over and the car stands still, or when it goes up in flames.

import { makeBrain } from '../brains';
import type { Appearance, Character, Vehicle } from '../entities';
import { seatExit } from '../combat';
import type { Sim } from '../sim';
import { registerSystem } from '../systems';
import { standsIn } from '../vehicleRoom';
import type { Line } from './onTheWay';
import type { MissionCtx } from './runner';

const riders = new WeakMap<Sim, Map<Character, MissionCtx>>();

/** Seats somebody in `v` for the job: `who` picks his looks (render/avatars.ts CONTACT_CAST). */
export function rider(m: MissionCtx, v: Vehicle, who: string, look: Appearance, seat = 1): Character {
  const { sim } = m;
  const c = m.spawnCharacter('mission', v.pos.x, v.pos.z, 'stand');
  c.contact = who;
  c.appearance = look;
  sim.seat(c, v, seat);
  let all = riders.get(sim);
  if (!all) riders.set(sim, (all = new Map()));
  all.set(c, m);
  return c;
}

/** Whether `c` rides along with the player's job. */
export const ridesAlong = (sim: Sim, c: Character) => riders.get(sim)?.has(c) ?? false;

/** Stands him by his door, or on the other side where a car is parked against it or `to`, whom he wants, is over there. */
export function letOut(sim: Sim, c: Character, to?: { x: number; z: number }): void {
  const v = c.vehicle;
  if (!v) return;
  const sides = [1, -1].map((s) => seatExit(v, c.seat, s * (v.halfW + 0.7)));
  if (to) sides.sort((a, b) => Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z));
  const door = sides.find((d) => !standsIn(sim, d.x, d.z, 0.3, v)) ?? sides[0]!;
  sim.unseat(c);
  const at = sim.world.findFreeSpot(door.x, door.z, 0.4, 6) ?? door;
  c.pos.x = at.x;
  c.pos.z = at.z;
  c.pos.y = sim.world.groundHeight(at.x, at.z);
}

registerSystem({
  id: 'riders',
  slot: 'afterMissions',
  update(sim) {
    const all = riders.get(sim);
    if (!all) return;
    for (const [c, m] of all) {
      const over = sim.missions.active !== m;
      const v = c.vehicle;
      if (v && (v.destroyed || (over && v.speed < 2))) letOut(sim, c);
      if (c.removed) all.delete(c);
      else if (over && !c.vehicle) {
        // A passer-by like any other from here on.
        all.delete(c);
        const home = m.won && c.contact === 'kit';
        c.contact = '';
        c.surrendered = false;
        c.owner = 'ped';
        c.persistent = false;
        c.brain = makeBrain('wander');
        if (home) {
          c.regard = null;
          c.role = 'civilian';
          sim.peds.elm?.returnToWindow(c, m.vehicles.find(v => v.kind === 'van' && !v.removed));
        }
      }
    }
  },
});

/** What he says about the driving. Each list is used up from the front: nothing is said twice on a job. */
export interface Critic {
  /** Said first, in turn, whatever happens. */
  first: readonly Line[];
  /** At a knock that cost the car something, at a hard one, and with the car driving well for STEADY s. */
  knock: readonly Line[];
  crash: readonly Line[];
  steady: readonly Line[];
  /** Said once each, as soon as it is so. */
  when: ReadonlyArray<readonly [() => boolean, Line]>;
}

/** One remark starts at least this long (s) after the last, and this long after anybody's last word. */
const REMARK_EVERY = 9;
const BREATH = 1.2;
/** Shares of the car's condition: from KNOCK on he notices, from CRASH on it is a crash. */
const KNOCK = 0.008;
const CRASH = 0.06;
/** He is still about to complain this long (s) after a knock. */
const SORE = 3;
const STEADY = 20;

/** Has a rider judge the player's driving while he drives `v`. Silent while anyone else speaks. */
export function critic(m: MissionCtx, v: Vehicle, c: Character, lines: Critic): void {
  const { sim } = m;
  const first = [...lines.first];
  const when = [...lines.when];
  const left = { knock: [...lines.knock], crash: [...lines.crash], steady: [...lines.steady] };
  let last = -Infinity;
  let quiet = 0;
  let whole = v.condition;
  let cost = 0;
  let sore = 0;
  let steady = 0;
  m.watch((dt) => {
    const lost = whole - v.condition;
    whole = v.condition;
    if (lost > 0) {
      cost += lost;
      sore = SORE;
    } else if ((sore -= dt) <= 0) cost = 0;
    if (cost >= KNOCK) steady = 0;
    else if (v.speed > 6) steady += dt;
    quiet = m.speaking ? 0 : quiet + dt;
    const driven = sim.player.vehicle === v;
    if (quiet < BREATH || sim.time - last < REMARK_EVERY || c.vehicle !== v || v.burning || sim.playerDown) return;
    const say = (line: Line | undefined): boolean => {
      if (!line) return false;
      m.call(...line);
      last = sim.time;
      return true;
    };
    // What has just happened to the car comes before what he was going to say.
    if (driven && first.length < lines.first.length && cost >= KNOCK) {
      const hard = cost >= CRASH;
      cost = 0;
      if (say(hard ? (left.crash.shift() ?? left.knock.shift()) : left.knock.shift())) return;
    }
    // Asleep, until the car moves with the player at the wheel.
    if (first.length === lines.first.length && !(driven && v.speed > 4)) return;
    if (driven && first.length > 0) {
      say(first.shift());
      return;
    }
    const due = when.findIndex(([so]) => so());
    if (due >= 0) say(when.splice(due, 1)[0]![1]);
    else if (driven && steady >= STEADY && say(left.steady.shift())) steady = 0;
  });
}
