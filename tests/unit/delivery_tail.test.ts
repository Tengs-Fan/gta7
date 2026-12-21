// Hot Delivery's tail: over many seeds it gets on the player's back and never costs him the job by itself. The driver
// keeps to 80 km/h and takes no notice of it, the worst a player does: he pulls up at the kerb with it behind him.

import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import type { Lane, Turn } from '../../src/world/roads';
import { input, makeSim, step, teleport } from './helpers';
import { fleeBot } from './r2_police_helpers';

const DT = 1 / 60;
const CRUISE = 22;
const SEEDS = 24;

function stepUntil(sim: Sim, pred: () => boolean, max: number): void {
  for (let t = 0; t < max && !pred(); t += DT) sim.update(DT, input());
  expect(pred(), 'condition not reached in time').toBe(true);
}

/** Hot Delivery with the package in hand, a car of the player's on the road by the lot. */
function pickedUp(seed: number): { sim: Sim; car: Vehicle } {
  const sim = makeSim({ ambient: true, police: true, seed, startHour: 17.5 });
  sim.progress.markDone('wheels');
  sim.cheats.neverWanted = true;
  step(sim, 0.1);
  const spots = missionSpots(sim.world);
  const mk = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'delivery')!;
  teleport(sim, mk.x, mk.z);
  step(sim, 0.1);
  sim.update(DT, input({ interact: true }));
  stepUntil(sim, () => sim.missions.active?.objectiveText === 'Collect the package', 30);
  const pick = spots.packagePickup;
  const { lane, s } = sim.roads.nearestLane(pick.x, pick.z);
  const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * s, lane.sz + lane.dz * s, lane.heading);
  // The streets round the lot fill up as he walks to it.
  teleport(sim, pick.x + 6, pick.z + 6);
  step(sim, 8);
  teleport(sim, pick.x, pick.z);
  stepUntil(sim, () => !!sim.missions.active?.timer, 3);
  return { sim, car };
}

/** The flee bot at CRUISE, by the shortest way to the road abreast of the buyer, slowing for it. */
function driver(sim: Sim, car: Vehicle, to: { x: number; z: number; heading: number }): (dt: number) => ReturnType<typeof input> {
  const bot = fleeBot(sim, car, CRUISE);
  const goal = sim.roads.nearestLane(to.x, to.z, to.heading).lane;
  (bot.ai as unknown as { chooseTurn(l: Lane): Turn | null }).chooseTurn = (lane) => {
    if (lane.to === goal.from) return sim.roads.turnTowards(lane, goal.to) ?? lane.turns[0] ?? null;
    const route = sim.roads.findRoute(lane.to, goal.from, lane.from) ?? sim.roads.findRoute(lane.to, goal.from);
    const next = route && route.length > 1 ? sim.roads.turnTowards(lane, route[1]!) : null;
    return next ?? lane.turns.find((t) => t.kind === 'straight') ?? lane.turns[0] ?? null;
  };
  bot.ai.resetPath();
  return (dt) => {
    bot.ai.maxSpeed = Math.hypot(car.pos.x - to.x, car.pos.z - to.z) < 45 ? 9 : CRUISE;
    return bot(dt);
  };
}

describe("Hot Delivery's tail", () => {
  it(`gets on his back in most of ${SEEDS} seeds, and costs him the job in next to none`, () => {
    const rows: string[] = [];
    const left: number[] = [];
    let engaged = 0;
    let passed = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { sim, car } = pickedUp(seed);
      const m = sim.missions.active!;
      const { packageDrop: drop } = missionSpots(sim.world);
      teleport(sim, car.pos.x + Math.cos(car.heading) * (car.halfW + 0.8), car.pos.z - Math.sin(car.heading) * (car.halfW + 0.8));
      sim.update(DT, input({ enterExit: true }));
      stepUntil(sim, () => sim.player.vehicle === car, 3);
      const end = sim.roads.nearestLane(drop.x, drop.z);
      const abreast = { x: end.lane.sx + end.lane.dx * end.s, z: end.lane.sz + end.lane.dz * end.s, heading: end.lane.heading };
      const drive = driver(sim, car, abreast);
      let near = 0;
      let back = -1;
      let clock = -1;
      let kerb = false;
      for (let t = 0; t < 120 && sim.missions.active === m && !m.won; t += DT) {
        const tail = m.vehicles[0];
        const d = tail && !tail.removed ? Math.hypot(tail.pos.x - car.pos.x, tail.pos.z - car.pos.z) : Infinity;
        if (tail && back < 0) back = d;
        if (d < 60) near += DT;
        if (m.timer) clock = m.timer.endsAt - sim.time;
        kerb ||= Math.hypot(car.pos.x - abreast.x, car.pos.z - abreast.z) < 10;
        if (!kerb) {
          step(sim, DT, drive(DT));
          continue;
        }
        // Pulled up at the kerb. The clock stopped for him, he is put down by the buyer: the lawn is not measured here.
        if (!m.timer && m.objectiveText !== 'Lose the tail') {
          car.pos.x = drop.x;
          car.pos.z = drop.z;
          car.pos.y = sim.world.groundHeight(drop.x, drop.z);
          car.vel.x = 0;
          car.vel.z = 0;
        }
        sim.update(DT, input({ brake: car.forwardSpeed > 0.3 ? 1 : 0, handbrake: true }));
      }
      // Behind him on his own road.
      if (back >= 0) {
        expect(back, `seed ${seed}`).toBeGreaterThan(35);
        expect(back, `seed ${seed}`).toBeLessThan(75);
      }
      if (near > 2) engaged++;
      if (m.won) {
        passed++;
        left.push(clock);
      }
      rows.push(`seed ${seed}: ${back < 0 ? 'no tail' : `${back.toFixed(0)} m back`}, within 60 m for ${near.toFixed(1)} s, ${m.won ? `passed with ${clock.toFixed(1)} s left` : `failed: ${m.failedReason}`}`);
    }
    left.sort((a, b) => a - b);
    const median = left[left.length >> 1]!;
    console.log(`${rows.join('\n')}\nengaged ${engaged}, passed ${passed} of ${SEEDS}; median ${median.toFixed(1)} s left`);
    // Over 72 seeds: engaged in 62, passed 71; median 37.5 s left (with the car it was before, sent from round a corner: 50, 48 and 34.2).
    expect(engaged).toBeGreaterThanOrEqual(18);
    expect(passed).toBeGreaterThanOrEqual(22);
    expect(median).toBeGreaterThan(25);
  }, 240_000);

  it('sends nobody after a player on foot', () => {
    const { sim } = pickedUp(1);
    step(sim, 25);
    expect(sim.missions.active!.vehicles).toEqual([]);
    expect(sim.missions.active!.objectiveText).toBe('Deliver the package to Hillcrest');
  });
});
