// What a player hears on a job's drives, and the bot that drives them at his pace (story_drives and story_middle).
import { expect } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { type Lane, laneHeading, laneX, laneZ, type Turn } from '../../src/world/roads';
import { input } from './helpers';
import { boardCar, routeBot } from './story2_bots';

export const DT = 1 / 60;
export const PACE = 19;
/** Nothing said and nothing happening for longer than this (s) on a drive is too long. */
export const LONGEST = 40;

export class Listener {
  /** Seconds since something was last up, and the longest that ever got. */
  private until = 0;
  longest = 0;
  where = '';
  lines: string[] = [];
  constructor(private readonly sim: Sim) {
    const on = (s: number) => (this.until = Math.max(this.until, sim.time + s));
    this.until = sim.time;
    sim.events.on('subtitle', (e) => {
      if (!e.text) return;
      this.lines.push(`${sim.time.toFixed(0)} ${e.speaker}: ${e.text}`);
      on(e.duration);
    });
    sim.events.on('big', (e) => on(e.duration));
    sim.events.on('objective', (e) => e.text && on(2));
  }
  tick(): void {
    const gap = this.sim.time - this.until;
    if (gap > this.longest) {
      this.longest = gap;
      this.where = `${this.sim.missions.active?.def.id ?? '-'} "${this.sim.missions.active?.objectiveText ?? ''}" at ${this.sim.time.toFixed(0)} s`;
    }
  }
}

/** Standing about in traffic for longer than this (s), the bot is stuck in it. */
const JAMMED = 12;
/** So long (s) behind a car whose driver has left it, and he goes round it, as a player does at once: the bot would push it down the street. */
const ROUND = 4;

/** Takes the traffic within `r` m of `car` off the road. */
export function clearRoad(sim: Sim, car: Vehicle, r: number): void {
  for (const o of [...sim.vehicles]) if (o !== car && !o.persistent && Math.hypot(o.pos.x - car.pos.x, o.pos.z - car.pos.z) < r) sim.removeVehicle(o);
}

/** Drives `car` to the road abreast of `to` (within `r` m of it, or of `to`), or gives up after `max` s; whether it got there. */
export function driveTo(sim: Sim, car: Vehicle, to: { x: number; z: number }, r: number, ear: Listener, max = 260): boolean {
  const bot = routeBot(sim, car, () => to);
  // On to the lane the place lies on, where routeBot itself is content with the junction nearest to it.
  const priv = bot.ai as unknown as { chooseTurn(l: Lane): Turn | null };
  priv.chooseTurn = (lane) => {
    const goal = sim.roads.nearestLane(to.x, to.z).lane;
    if (lane.to === goal.from) return sim.roads.turnTowards(lane, goal.to) ?? lane.turns[0] ?? null;
    const route = sim.roads.findRoute(lane.to, goal.from, lane.from) ?? sim.roads.findRoute(lane.to, goal.from);
    const next = route && route.length > 1 ? sim.roads.turnTowards(lane, route[1]!) : null;
    return next ?? lane.turns.find((t) => t.kind === 'straight') ?? lane.turns[0] ?? null;
  };
  bot.ai.resetPath();
  const on = sim.roads.nearestLane(to.x, to.z);
  const at = { x: laneX(on.lane, on.s), z: laneZ(on.lane, on.s) };
  let mark = { x: car.pos.x, z: car.pos.z, t: 0 };
  let behind = 0;
  /** The way he was last going at a drive's pace. */
  let way = car.heading;
  for (let t = 0; t < max; t += DT) {
    if (Math.hypot(car.pos.x - mark.x, car.pos.z - mark.z) > 8) mark = { x: car.pos.x, z: car.pos.z, t };
    // Nose to nose with traffic, or against a wall beside the road: a player backs out, and this bot does not. The others
    // are let go, and he is back on his lane.
    const [sn, cs] = [Math.sin(car.heading), Math.cos(car.heading)];
    const left = sim.vehicles.find((o) => {
      if (o === car || o.driver || o.persistent || o.missionTag !== '') return false;
      const [dx, dz] = [o.pos.x - car.pos.x, o.pos.z - car.pos.z];
      const on = dx * sn + dz * cs;
      return on > 0 && on < 9 && Math.abs(dx * cs - dz * sn) < 2.2;
    });
    behind = left ? behind + DT : 0;
    if (left && behind > ROUND) {
      sim.removeVehicle(left);
      behind = 0;
    }
    if (car.speed > 8) way = car.heading;
    if (t - mark.t > JAMMED) {
      clearRoad(sim, car, 16);
      // (On the side of the road he was going down, not on the other, where he would be sent back the way he came.)
      const { lane, s } = sim.roads.nearestLane(car.pos.x, car.pos.z, way);
      park(car, { x: laneX(lane, s), z: laneZ(lane, s) });
      car.heading = laneHeading(lane, s);
      bot.ai.resetPath();
      mark.t = t;
    }
    if (Math.min(Math.hypot(car.pos.x - to.x, car.pos.z - to.z), Math.hypot(car.pos.x - at.x, car.pos.z - at.z)) < r) return true;
    if (!car.drivable || sim.playerDown) return false;
    bot.ai.maxSpeed = PACE;
    sim.update(DT, bot());
    ear.tick();
  }
  return false;
}

/** Until `pred`, going on to the next line when there is one, as a player who has heard enough does. */
export function idle(sim: Sim, pred: () => boolean, max: number, ear?: Listener): void {
  for (let t = 0; t < max && !pred(); t += DT) {
    sim.update(DT, input());
    ear?.tick();
  }
  expect(pred(), `not reached: ${sim.missions.active?.objectiveText}`).toBe(true);
}

export function car(sim: Sim, x: number, z: number): Vehicle {
  const near = sim.roads.nearestLane(x, z);
  const l = near.lane;
  const s = Math.min(Math.max(near.s, 8), l.length - 8);
  const v = sim.spawnVehicle('sedan', laneX(l, s), laneZ(l, s), laneHeading(l, s));
  v.persistent = true;
  // (Nobody driving by stands in the same place.)
  clearRoad(sim, v, 8);
  boardCar(sim, v);
  return v;
}

export function park(v: Vehicle, at: { x: number; z: number }): void {
  v.pos.x = at.x;
  v.pos.z = at.z;
  v.vel.x = v.vel.z = 0;
}

