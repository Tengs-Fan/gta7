// A story mission against the clock, driven through the real streets by a bot that keeps to 80 km/h: Lou's Hot
// Delivery, the package from a Midtown lot to a buyer in Hillcrest on a 64 s clock set for the streets before round 8
// filled them. Round 8 as it first landed left the fuller traffic in place as the clock started, and over 24 seeds the
// bot reached the buyer's street with a median of 26.2 s left where it had 38.0 s. Now a clock sends the streets back to
// what it was set on at once (TrafficSystem.onTheClock: the old numbers of cars and people, those over them out of
// view let go, nobody jumping clear), and the 24 seeds had a median of 37.7 s again. (Those medians are a lucky lot's: see
// HOT_SEEDS for what the drive is held to.)
// Vera's Rush Hour, three runners in trouble and the way back, is driven the same way: set down at the kerb by each of
// them, the bot gets out and does what they need (rush_hour_bot.ts).

import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { dinerStop } from '../../src/sim/missions/runners';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { type Lane, laneAlong, laneHeading, laneX, laneZ, type Turn } from '../../src/world/roads';
import { input, makeSim, step, teleport } from './helpers';
import { fleeBot } from './r2_police_helpers';
import { helpTeo, payForThePie, rushStops, stopTheBus } from './rush_hour_bot';
import { CHAPTER1, parkAt } from './story2_helpers';

/** Rush Hour's seeds. */
const RUSH_SEEDS = Array.from({ length: 16 }, (_, k) => k + 1);
/**
 * Hot Delivery's seeds: three times as many. What a seed leaves on the clock has two humps, about 25 s and about 40 s
 * (caught by a light or not), and the median jumps from one to the other with a handful of seeds: over the twelve lots
 * of 24 in seeds 1 to 288 it runs from 24.5 to 37.7 s on one and the same build, and 19 to 23 of a lot make it.
 */
const HOT_SEEDS = Array.from({ length: 72 }, (_, k) => k + 1);
const DT = 1 / 60;
/** The bot's top speed (m/s): a player in no great hurry, not the racer the street runs are tuned on. */
const CRUISE = 22;

/** Of the seconds left on the clock per seed (-1: never made it): how many made it, the median and least of those, and how many of them had under 15 s left. */
function stats(spare: readonly number[]): { made: number; median: number; least: number; tight: number } {
  const made = spare.filter((x) => x >= 0).sort((a, b) => a - b);
  const mid = made.length >> 1;
  const median = made.length === 0 ? -1 : made.length % 2 ? made[mid]! : (made[mid - 1]! + made[mid]!) / 2;
  return { made: made.length, median, least: made[0] ?? -1, tight: made.filter((x) => x < 15).length };
}

function summary(spare: readonly number[]): string {
  const s = stats(spare);
  return `${s.made} of ${spare.length} made it; of those median ${s.median.toFixed(1)} s left, least ${s.least.toFixed(1)} s, under 15 s left: ${s.tight}`;
}

function setup(seed: number, done: string[]): Sim {
  const sim = makeSim({ ambient: true, police: true, seed, startHour: 17.5 });
  for (const d of done) sim.progress.markDone(d);
  // The clock is what is measured: no stars for whoever the bot clips on the way.
  sim.cheats.neverWanted = true;
  step(sim, 0.1);
  return sim;
}

function startMission(sim: Sim, id: string): void {
  const marker = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === id);
  expect(marker, `marker for ${id}`).toBeDefined();
  teleport(sim, marker!.x, marker!.z);
  step(sim, 0.1);
  sim.update(DT, input({ interact: true }));
  expect(sim.missions.active?.def.id).toBe(id);
}

function stepUntil(sim: Sim, pred: () => boolean, max: number, inp = input()): void {
  for (let t = 0; t < max && !pred(); t += DT) sim.update(DT, inp);
  expect(pred(), 'condition not reached in time').toBe(true);
}

function getIn(sim: Sim, v: Vehicle): void {
  // (From the kerb: the traffic goes by close on the other side.)
  teleport(sim, v.pos.x - Math.cos(v.heading) * (v.halfW + 0.8), v.pos.z + Math.sin(v.heading) * (v.halfW + 0.8));
  sim.update(DT, input({ enterExit: true }));
  stepUntil(sim, () => sim.player.vehicle === v, 3);
}

/** How long (s) he stands before he backs off: longer than most queues at a light. */
const NOSE_TO_NOSE = 8;

/** A bot at the wheel of `car` that makes for the lane `at` lies on and drives down it, slowing to `near` m/s within 45 m of it. */
function driver(sim: Sim, car: Vehicle, at: () => { x: number; z: number; heading?: number }, near: number) {
  const bot = fleeBot(sim, car, CRUISE);
  const priv = bot.ai as unknown as { chooseTurn(l: Lane): Turn | null };
  priv.chooseTurn = (lane: Lane) => {
    const p = at();
    const goal = sim.roads.nearestLane(p.x, p.z, p.heading).lane;
    if (lane.to === goal.from) return sim.roads.turnTowards(lane, goal.to) ?? lane.turns[0] ?? null;
    const route = sim.roads.findRoute(lane.to, goal.from, lane.from) ?? sim.roads.findRoute(lane.to, goal.from);
    const next = route && route.length > 1 ? sim.roads.turnTowards(lane, route[1]!) : null;
    return next ?? lane.turns.find((t) => t.kind === 'straight') ?? lane.turns[0] ?? null;
  };
  bot.ai.resetPath();
  let stood = 0;
  let lock = 1;
  return (dt: number) => {
    const p = at();
    bot.ai.maxSpeed = Math.hypot(car.pos.x - p.x, car.pos.z - p.z) < 45 ? near : CRUISE;
    const cmd = bot(dt);
    // Nose to nose with somebody between two rows of parked cars: he backs off after a while, wheels turned, and tries again.
    stood = car.speed < 1 || stood > NOSE_TO_NOSE ? stood + dt : 0;
    if (stood < NOSE_TO_NOSE) return cmd;
    if (stood > NOSE_TO_NOSE + 1.5) {
      stood = 0;
      lock = -lock;
      bot.ai.resetPath();
    }
    return { ...cmd, throttle: 0, brake: 1, steer: lock * 0.5, handbrake: false };
  };
}

describe('a mission against the clock leaves room on the fuller streets', () => {
  it("Hot Delivery: the drive from the package to the buyer's street is done with the clock to spare", () => {
    const rows: string[] = [];
    const spare: number[] = [];
    for (const seed of HOT_SEEDS) {
      const sim = setup(seed, ['wheels']);
      const spots = missionSpots(sim.world);
      startMission(sim, 'delivery');
      stepUntil(sim, () => sim.missions.active!.objectiveText === 'Collect the package', 20);
      // He has driven to the lot: his car waits on the road beside it, the streets round it as they are by then.
      const lane = sim.roads.nearestLane(spots.packagePickup.x, spots.packagePickup.z);
      const car = sim.spawnVehicle('sedan', laneX(lane.lane, lane.s), laneZ(lane.lane, lane.s), laneHeading(lane.lane, lane.s));
      teleport(sim, spots.packagePickup.x + 6, spots.packagePickup.z + 6);
      step(sim, 8);
      teleport(sim, spots.packagePickup.x, spots.packagePickup.z);
      stepUntil(sim, () => sim.missions.active!.objectiveText.startsWith('Deliver') || sim.missions.active!.objectiveText.startsWith('Lose'), 2);
      const clock = sim.missions.active!.timer!;
      const allowed = clock.endsAt - sim.time;
      getIn(sim, car);
      // The buyer stands on a lawn 38 m off the road: the drive ends on the road abreast of him, the clock then has
      // to cover those 38 m (eight seconds over the grass, or a sprint).
      // (Midway between two streets, to within a metre: the drive is by Sunset Avenue, the clear run.)
      const off = (at: { lane: Lane; s: number }) => Math.hypot(laneX(at.lane, at.s) - spots.packageDrop.x, laneZ(at.lane, at.s) - spots.packageDrop.z);
      const end = sim.roads.lanes
        .filter((l) => l.line.name === 'Sunset Ave')
        .map((lane) => ({ lane, s: Math.min(lane.length, Math.max(0, laneAlong(lane, spots.packageDrop.x, spots.packageDrop.z))) }))
        .reduce((a, b) => (off(b) < off(a) ? b : a));
      const abreast = { x: laneX(end.lane, end.s), z: laneZ(end.lane, end.s), heading: laneHeading(end.lane, end.s) };
      const drive = driver(sim, car, () => abreast, 9);
      // (From either side of his street: he gets out and crosses it.)
      const near = () => {
        const d = Math.hypot(car.pos.x - abreast.x, car.pos.z - abreast.z);
        if (d < 10 || d > 17) return d < 10;
        const { lane } = sim.roads.nearestLane(car.pos.x, car.pos.z, car.heading);
        return lane.from === end.lane.to && lane.to === end.lane.from;
      };
      // What the clock had left when it was last seen running: slowed down within sight of the buyer, it has stopped.
      let left = -1;
      for (let t = 0; t < allowed + 30 && !near() && sim.missions.active; t += DT) {
        step(sim, DT, drive(DT));
        const running = sim.missions.active?.timer;
        if (running) left = running.endsAt - sim.time;
      }
      rows.push(`seed ${seed}: clock ${allowed.toFixed(0)} s, abreast of the buyer with ${left.toFixed(1)} s left${near() ? '' : ` (NOT THERE: ${Math.hypot(car.pos.x - abreast.x, car.pos.z - abreast.z).toFixed(0)} m off, mission ${sim.missions.active?.objectiveText ?? 'over'}, car ${car.health.toFixed(0)}, in car ${sim.player.vehicle === car})`}`);
      spare.push(near() ? left : -1);
    }
    console.log(`[timed] Hot Delivery, bot at ${CRUISE} m/s at most:\n${rows.join('\n')}\n[timed] Hot Delivery summary: ${summary(spare)}`);
    // Two numbers that tell the streets apart, over four lots of 72 seeds (1 to 288) each: the mean left, a seed that
    // did not make it counting 0, and how many have 35 s or more left.
    //                                            mean left (s)             35 s or more left     made it
    //   main before people sat and stood about    26.1 24.8 27.7 25.2       29 25 31 25           63 60 64 65
    //   with them (round 10)                      23.0 26.3 27.1 24.9       21 26 28 21           59 63 63 67
    //   the fuller streets left as they are as    19.5 20.1 19.9 19.9       14 12 14 8            52 58 56 56
    //   the clock starts (onTheClock false)
    // The bot wrecks its car or is held up past the clock in one seed in eight on any of them.
    const s = stats(spare);
    const mean = spare.reduce((a, x) => a + Math.max(0, x), 0) / spare.length;
    expect(s.made).toBeGreaterThanOrEqual(54);
    expect(mean).toBeGreaterThanOrEqual(21.5);
    expect(spare.filter((x) => x >= 35).length).toBeGreaterThanOrEqual(17);
  }, 600_000);

  it("Rush Hour: the bot drives to each runner and is as quick as an ordinary player about what they need", () => {
    const rows: string[] = [];
    const spare: number[] = [];
    for (const seed of RUSH_SEEDS) {
      const sim = setup(seed, [...CHAPTER1, 'shadow_play', 'room_service', 'showroom', 'off_the_road']);
      sim.cheats.godMode = true;
      startMission(sim, 'rush_hour');
      stepUntil(sim, () => sim.missions.active!.objectiveText === 'Get in the Thunderhoof', 30);
      const car = sim.missions.active!.vehicles[0]!;
      getIn(sim, car);
      stepUntil(sim, () => sim.missions.active!.objectiveText === 'Find Teo', 3);
      const allowed = sim.missions.active!.timer!.endsAt - sim.time;
      const { teo, home } = rushStops(sim);
      const kerb = dinerStop(sim.world);
      const running = () => sim.missions.active?.def.id === 'rush_hour' && !!sim.missions.active.timer;
      const legs: string[] = [];
      /** Drives to `at` (which may be moving), to within `r` m of it. */
      const drive = (at: () => { x: number; z: number; heading?: number }, r: number): boolean => {
        const from = sim.time;
        const go = driver(sim, car, at, 7);
        const there = () => Math.hypot(car.pos.x - at().x, car.pos.z - at().z) < r;
        while (!there() && running()) step(sim, DT, go(DT));
        legs.push((sim.time - from).toFixed(0));
        return running();
      };
      const set = (p: { x: number; z: number; heading: number }) => parkAt(sim, p.x, p.z, p.heading);
      let lost = 'to Teo';
      let left = -1;
      if (drive(() => teo, 12)) {
        set(teo);
        legs.push(`(${helpTeo(sim).toFixed(0)})`);
        lost = 'to the diner';
        if (drive(() => kerb, 12)) {
          set(kerb);
          // (Getting out, the pavement, the door and the way back are 15 s the bot does not walk.)
          step(sim, 15);
          legs.push(`(${(15 + payForThePie(sim)).toFixed(0)})`);
          lost = 'to the bus';
          stepUntil(sim, () => sim.missions.active!.vehicles.some((v) => v.kind === 'bus'), 3);
          const bus = sim.missions.active!.vehicles.find((v) => v.kind === 'bus')!;
          if (drive(() => ({ x: bus.pos.x, z: bus.pos.z, heading: bus.heading }), 14)) {
            legs.push(`(${stopTheBus(sim).toFixed(0)})`);
            lost = 'home';
            if (drive(() => home, 10)) {
              lost = '';
              left = sim.missions.active!.timer!.endsAt - sim.time;
            }
          }
        }
      }
      rows.push(`seed ${seed}: clock ${allowed.toFixed(0)} s, ${legs.join(' ')} s, ${lost ? `out of time on the way ${lost}` : `home with ${left.toFixed(1)} s left`}`);
      console.log(rows.at(-1));
      spare.push(left);
    }
    console.log(`[timed] Rush Hour, bot at ${CRUISE} m/s at most:\n${rows.join('\n')}\n[timed] Rush Hour summary: ${summary(spare)}`);
    const s = stats(spare);
    // (10 of 16. It loses a minute or more behind something in the rest, as it did over the old three stops: 28 of 48 were asked of it.)
    expect(s.made).toBeGreaterThanOrEqual(13);
  }, 900_000);
});
