// The first three jobs' drives (src/sim/missions/onTheWay.ts), driven through the streets by a bot at a player's pace:
// something is said or happens all the way, the things met on the road are there, and none of it stops the job.
import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import type { Lane, Turn } from '../../src/world/roads';
import { input, teleport } from './helpers';
import { boardCar, gameSim, routeBot } from './story2_bots';

const DT = 1 / 60;
const PACE = 19;
/** Nothing said and nothing happening for longer than this (s) on a drive is too long. */
const LONGEST = 40;
const SEEDS = [1, 2, 3, 4, 5, 6];

class Listener {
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

/** Drives `car` to the road abreast of `to` (within `r` m of it, or of `to`), or gives up after `max` s; whether it got there. */
function driveTo(sim: Sim, car: Vehicle, to: { x: number; z: number }, r: number, ear: Listener, max = 260): boolean {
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
  const at = { x: on.lane.sx + on.lane.dx * on.s, z: on.lane.sz + on.lane.dz * on.s };
  for (let t = 0; t < max; t += DT) {
    if (Math.min(Math.hypot(car.pos.x - to.x, car.pos.z - to.z), Math.hypot(car.pos.x - at.x, car.pos.z - at.z)) < r) return true;
    if (!car.drivable || sim.playerDown) return false;
    bot.ai.maxSpeed = PACE;
    sim.update(DT, bot());
    ear.tick();
  }
  return false;
}

/** Until `pred`, going on to the next line when there is one, as a player who has heard enough does. */
function idle(sim: Sim, pred: () => boolean, max: number, ear?: Listener): void {
  for (let t = 0; t < max && !pred(); t += DT) {
    sim.update(DT, input());
    ear?.tick();
  }
  expect(pred(), `not reached: ${sim.missions.active?.objectiveText}`).toBe(true);
}

function car(sim: Sim, x: number, z: number): Vehicle {
  const near = sim.roads.nearestLane(x, z);
  const l = near.lane;
  const s = Math.min(Math.max(near.s, 8), l.length - 8);
  const v = sim.spawnVehicle('sedan', l.sx + l.dx * s, l.sz + l.dz * s, l.heading);
  v.persistent = true;
  boardCar(sim, v);
  return v;
}

function park(v: Vehicle, at: { x: number; z: number }): void {
  v.pos.x = at.x;
  v.pos.z = at.z;
  v.vel.x = v.vel.z = 0;
}

describe("the first three jobs' drives", () => {
  it('Wheels: Lou calls all the way across town, two cars have crashed on it, and he gets there', () => {
    let met = 0;
    let there = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('wheels', seed);
      sim.cheats.neverWanted = true;
      const spots = missionSpots(sim.world);
      sim.missions.start('wheels');
      idle(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
      const v = car(sim, sim.player.pos.x, sim.player.pos.z);
      const ear = new Listener(sim);
      if (driveTo(sim, v, spots.louBay, 22, ear)) there++;
      console.log(`[drives] wheels ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      if (ear.lines.some((l) => l.includes('Two fools'))) met++;
      if (v.drivable) {
        park(v, spots.louBay);
        idle(sim, () => sim.missions.active === null, 30);
        expect(sim.progress.hasDone('wheels')).toBe(true);
      }
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(4);
  }, 240_000);

  it('Hot Delivery: from Lou to the lot and on to the buyer', () => {
    let there = 0;
    let met = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('delivery', seed);
      sim.cheats.neverWanted = true;
      const spots = missionSpots(sim.world);
      teleport(sim, spots.lou.x, spots.lou.z);
      sim.missions.start('delivery');
      idle(sim, () => sim.missions.active!.objectiveText === 'Collect the package', 30);
      const v = car(sim, spots.lou.x, spots.lou.z);
      const ear = new Listener(sim);
      if (driveTo(sim, v, spots.packagePickup, 55, ear)) there++;
      if (ear.lines.some((l) => l.includes('patrol car'))) met++;
      console.log(`[drives] delivery ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      sim.playerCtl.ejectPlayer(true);
      teleport(sim, spots.packagePickup.x, spots.packagePickup.z);
      idle(sim, () => sim.missions.active!.timer !== null, 3);
      const w = car(sim, spots.packagePickup.x, spots.packagePickup.z);
      const on = new Listener(sim);
      driveTo(sim, w, spots.packageDrop, 50, on, 80);
      console.log(`[drives] delivery ${seed} on: longest ${on.longest.toFixed(0)} s, ${on.where}\n  ${on.lines.join('\n  ')}`);
      expect(on.longest, on.where).toBeLessThan(LONGEST);
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(3);
  }, 240_000);

  it('Repo Man: there past one of theirs, and back with the car', () => {
    let there = 0;
    let met = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('repo', seed);
      sim.cheats.neverWanted = true;
      sim.cheats.godMode = true;
      const spots = missionSpots(sim.world);
      teleport(sim, spots.lou.x, spots.lou.z);
      sim.missions.start('repo');
      idle(sim, () => sim.missions.active!.objectiveText === 'Steal the Nightjar GT', 30);
      const v = car(sim, spots.lou.x, spots.lou.z);
      const ear = new Listener(sim);
      if (driveTo(sim, v, spots.repoCar, 50, ear)) there++;
      if (ear.lines.some((l) => l.includes('painted teal'))) met++;
      console.log(`[drives] repo ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      sim.playerCtl.ejectPlayer(true);
      const m = sim.missions.active!;
      const nightjar = m.vehicles.find((c) => c.kind === 'sports')!;
      for (const c of m.characters) if (c.role === 'gang') sim.removeCharacter(c);
      const l = sim.roads.nearestLane(nightjar.pos.x, nightjar.pos.z).lane;
      nightjar.pos.x = l.sx + l.dx * (l.length / 2);
      nightjar.pos.z = l.sz + l.dz * (l.length / 2);
      nightjar.heading = l.heading;
      boardCar(sim, nightjar);
      const on = new Listener(sim);
      driveTo(sim, nightjar, spots.louBay, 22, on);
      console.log(`[drives] repo ${seed} back: longest ${on.longest.toFixed(0)} s, ${on.where}\n  ${on.lines.join('\n  ')}`);
      expect(on.longest, on.where).toBeLessThan(LONGEST);
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(3);
  }, 240_000);
});

describe('calls on the way', () => {
  it('give way to the police and say each thing once', () => {
    const sim = gameSim('wheels', 9);
    const lines: string[] = [];
    sim.events.on('subtitle', (e) => e.text && lines.push(e.text));
    sim.missions.start('wheels');
    idle(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
    car(sim, sim.player.pos.x, sim.player.pos.z);
    sim.wanted.setLevel(1);
    sim.wanted.floor = 1;
    for (let t = 0; t < 60; t += DT) sim.update(DT, input({ handbrake: true }));
    const calls = lines.slice(2);
    expect(calls.filter((l) => l.startsWith('Sirens?')).length).toBe(1);
    expect(new Set(calls).size).toBe(calls.length);
    // No small talk with the police after him.
    expect(calls.length).toBeLessThanOrEqual(3);
  });
});
