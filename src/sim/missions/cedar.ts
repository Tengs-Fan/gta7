// What the missions of the third chapter share (Ansel Whitlock's, in Cedar Harbour and the mountains behind it): who
// rides, who was left where, and the small turns of staging each of them needs.

import type { Character, Vehicle } from '../entities';
import { registerSaveCodec } from '../saveExt';
import type { Sim } from '../sim';
import type { Objective } from '../activities';
import { secureCar } from './helpers';
import type { MissionCtx, Script } from './runner';

/** Whether Whitlock came down Mount Kestrel in the player's car, and who Isolde Finch was given to. */
export interface Scales {
  down?: 'with' | 'without';
  finch?: 'vera' | 'whitlock';
}
const weighed = new WeakMap<Sim, Scales>();
export const scales = (sim: Sim): Readonly<Scales> => weighed.get(sim) ?? {};
export function weigh(sim: Sim, on: Scales): void {
  weighed.set(sim, { ...scales(sim), ...on });
}

registerSaveCodec<Scales>({
  key: 'scales',
  serialize: (sim) => weighed.get(sim),
  parse: (raw) => {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const { down, finch } = raw as Record<string, unknown>;
    const out: Scales = {};
    if (down === 'with' || down === 'without') out.down = down;
    if (finch === 'vera' || finch === 'whitlock') out.finch = finch;
    return out;
  },
  apply: (sim, on) => weighed.set(sim, on),
});

/** Isolde Finch's people wear a guard's uniform and drive white. */
export const WHITE = 0xf1f3f2;
export function uniform(c: Character): Character {
  c.appearance.wear = 'guard';
  c.appearance.shirt = c.appearance.hat = 0x3f4a57;
  c.appearance.pants = 0x22272e;
  return c;
}

/** One of them, armed. */
export function warden(m: MissionCtx, x: number, z: number, heading: number, weapon: 'pistol' | 'smg' | 'rifle' = 'pistol'): Character {
  const at = m.sim.world.findFreeSpot(x, z, 0.45, 5) ?? { x, z };
  const c = m.spawnCharacter('gang', at.x, at.z, 'stand', weapon);
  c.heading = heading;
  return uniform(c);
}

/** From now on they are after the player. */
export function rouse(m: MissionCtx, people: readonly Character[]): void {
  for (const c of people) if (c.alive && !c.removed && !c.vehicle) m.sim.peds.fight(c, m.sim.player);
}

export const standing = (people: readonly Character[]): Character[] => people.filter((c) => c.alive && !c.removed);

/** Red marks on whoever of them still stands; those who lose the player come after him again. */
export function foes(m: MissionCtx, people: Character[], label = "Finch's people"): () => void {
  const marks = new Map<Character, Objective>();
  const id = m.watch(() => {
    for (const c of people) {
      const up = c.alive && !c.removed;
      const mk = marks.get(c);
      if (up && !mk) marks.set(c, m.markEnemy(c, label));
      else if (!up && mk) {
        m.unmark(mk);
        marks.delete(c);
      }
      if (up && !c.vehicle && c.state === 'normal' && c.brain!.mode === 'guard') m.sim.peds.fight(c, m.sim.player);
    }
  });
  return () => {
    m.unwatch(id);
    for (const mk of marks.values()) m.unmark(mk);
  };
}

/** The screen goes black, `change` happens behind it, and it is light again. */
export function* behindBlack(m: MissionCtx, change: () => void, seconds = 1.2): Script {
  const { sim } = m;
  sim.controlLock = Math.max(sim.controlLock, seconds);
  sim.events.emit('fade', { duration: seconds });
  yield* m.wait(seconds / 2);
  change();
}

/** Puts the player on his feet at a spot, out of whatever he was in. */
export function standHim(sim: Sim, at: { x: number; z: number; heading?: number }): void {
  const p = sim.player;
  if (p.vehicle) {
    secureCar(p.vehicle);
    sim.playerCtl.ejectPlayer(true);
  }
  p.state = 'normal';
  p.onGround = true;
  p.swimTime = 0;
  p.pos.x = at.x;
  p.pos.z = at.z;
  p.pos.y = sim.world.groundHeight(at.x, at.z);
  p.vel.x = p.vel.y = p.vel.z = 0;
  if (at.heading !== undefined) p.heading = at.heading;
}

/** Sets the clock to `to` unless it is between `from` and `until` already, behind black where he would see the sky change. */
export function* atHour(m: MissionCtx, from: number, until: number, to: number): Script {
  const { hours } = m.sim.clock;
  const fits = from < until ? hours >= from && hours < until : hours >= from || hours < until;
  if (fits) return;
  if (m.retrying) m.sim.clock.set(to);
  else yield* behindBlack(m, () => m.sim.clock.set(to));
}

/** What he sits in takes this much of what hits it: two cars with a gun each had a van on fire in nine seconds. */
const TAKES = 0.22;
export function sturdy(m: MissionCtx): void {
  let v: Vehicle | null = null;
  let health = 0;
  m.watch(() => {
    const now = m.sim.player.vehicle;
    if (now && now === v && now.health < health) now.health = health - (health - now.health) * TAKES;
    v = now;
    health = now?.health ?? 0;
  });
}

/** What he did better than he had to is paid for on top. */
export function bonus(m: MissionCtx, name: string, amount: number): void {
  m.reward += amount;
  m.sim.events.emit('message', { text: `Bonus: ${name} +$${amount.toLocaleString('en-US')}`, duration: 4 });
}

/** Says what is to be done as long as the job has it so; whatever `text` says now. */
export function aims(m: MissionCtx, text: () => string): () => void {
  const show = () => {
    const now = text();
    if (!m.won && m.objectiveText !== now) m.objective(now);
  };
  show();
  const id = m.watch(show);
  return () => m.unwatch(id);
}

/** Sends the crew of `car` after the player. */
export function pursue(sim: Sim, car: Vehicle): void {
  if (!car.ai) return;
  car.ai.hold = false;
  car.ai.dest = null;
  car.ai.setPolicy('chase');
  car.ai.target = sim.player;
}
