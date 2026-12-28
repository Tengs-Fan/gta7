import { expect, it } from 'vitest';
import { multiplayerInteractions } from '../../src/net/mpPlaces';
import { completionPercent, completionRows } from '../../src/sim/completion';
import { HeadToHead } from '../../src/sim/headToHead';
import { parseSave, serialize } from '../../src/sim/progress';
import { Sim } from '../../src/sim/sim';
import { allStreetRunCourses } from '../../src/sim/streetRuns';
import { GATE } from '../../src/world/country/pender';
import { coursePath, KeyboardBot } from '../e2e/keyboardBot';
import { input, placeInCar, world } from './helpers';

const lap = () => allStreetRunCourses(world().roads).find(c => c.id === 'harbour')!;

it('links Pender, the pier, Orca Bridge and Kingsway without doubling back or directing the car into the inlet', () => {
  const w = world(), { nodes, checkpoints, distance, start } = lap();
  expect(distance).toBe(3570);
  expect(nodes.at(-1)).toBe(nodes[0]);
  expect(new Set(nodes).size).toBe(nodes.length - 1);
  expect(start.x).toBeLessThan(GATE.x);
  expect(checkpoints[0]!.x).toBeGreaterThan(GATE.x);
  expect(checkpoints[0]!.label).toBe('Hairpin left · Pender St');
  expect(checkpoints[1]!.x).toBeGreaterThan(checkpoints[0]!.x);
  expect(checkpoints).toHaveLength(38);
  for (const name of ['Marine Pde', 'Orca Bridge', 'Keel St', 'Kingsway', 'Expo Blvd']) {
    expect(checkpoints.some(g => g.label.endsWith(name))).toBe(true);
  }
  for (let k = 0; k < nodes.length - 1; k++) {
    const lane = w.roads.lanesBetween(nodes[k]!, nodes[k + 1]!)[0]!;
    expect(w.roads.turnTowards(lane, nodes[k + 2] ?? nodes[1]!)?.legal).toBe(true);
  }
  const outside = coursePath(w.roads, lap()).filter(p => !w.isOnRoad(p.x, p.z) || !w.isFree(p.x, p.z, 1.15));
  expect(outside).toEqual([]);
});

it('can be driven to gold on the keyboard, pays once and saves a bonus record outside the four original medals', () => {
  const sim = new Sim({ world: world(), seed: 1, police: false, ambient: false, startHour: 19.25 });
  const c = lap();
  const me = sim.players[0]!, money = sim.progress.money;
  const car = sim.spawnVehicle('sports', c.start.x, c.start.z, c.start.heading);
  car.energy = 1;
  placeInCar(sim, car);
  const row = () => completionRows(sim, me).find(r => r.id === 'streetRuns');
  const before = completionPercent(sim, me);
  expect(row()).toMatchObject({ done: 0, total: 4 });
  const gates: number[] = [];
  sim.events.on('streetRunCheckpoint', e => gates.push(e.index));
  expect(sim.activities.startStreetRun()).toBe(true);
  expect(sim.activities.job).toMatchObject({ kind: 'streetRun', stage: 'countdown', course: { id: c.id } });
  const driver = new KeyboardBot(coursePath(sim.roads, c));
  let keys = input();
  for (let f = 0; sim.activities.busy && f < (c.gold + 4) * 60; f++) {
    if (sim.activities.job?.kind === 'streetRun' && sim.activities.job.stage === 'racing' && f % 3 === 0) {
      const { KeyD, KeyA, KeyS, KeyW, Space } = driver.decide({
        x: car.pos.x, z: car.pos.z, heading: car.heading, speed: car.forwardSpeed, wheel: car.steer,
        halfL: car.halfL, halfW: car.halfW, length: car.spec.length, steer: car.spec.steer,
      }, []);
      const steer = Number(KeyD) - Number(KeyA);
      keys = input({ steer, steerDigital: !!steer, throttle: Number(KeyW), brake: Number(KeyS), handbrake: Space });
    }
    sim.update(1 / 60, keys);
  }
  expect(gates).toEqual(c.checkpoints.map((_, i) => i + 1));
  expect(sim.progress.streetRuns.harbour).toMatchObject({ medal: 'gold', finishes: 1 });
  expect(car.health).toBe(car.spec.health);
  expect(car.energy).toBeGreaterThan(.95);
  expect(car.energy).toBeLessThan(.97);
  expect(sim.progress.money).toBe(money + c.reward);
  expect(sim.roads.heldSignals.size).toBe(0);
  const loaded = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 19, 1))))!;
  expect(loaded.streetRuns?.harbour).toEqual(sim.progress.streetRuns.harbour);
  expect(row()).toMatchObject({ done: 0, total: 4 });
  expect(completionPercent(sim, me)).toBe(before);
});

it.each([2, 5, 8])('lines up %i cars clear of the gate, oncoming lane and first checkpoint', n => {
  const sim = new Sim({ world: world(), multiplayer: true, ambient: false, police: false });
  const c = lap();
  const spot = multiplayerInteractions(sim.world, () => null).markers.find(m => m.id === 'race:harbour');
  expect(spot).toMatchObject({ x: c.start.x, z: c.start.z });
  const race = new HeadToHead(sim, c);
  for (let i = 0; i < n; i++) expect(race.join(i ? sim.addPlayer(c.start.x, c.start.z) : sim.players[0]!)).toBeNull();
  race.begin(0);
  const gate = c.checkpoints[0]!;
  if (n === 2) expect(race.gridSpot(0).x).toBe(c.start.x);
  for (const r of race.racers) {
    const car = r.car!, { x, z } = car.pos;
    expect(z - car.halfW).toBeGreaterThan(GATE.z);
    expect(z + car.halfW).toBeLessThan(GATE.z + 5);
    expect(x + car.halfL).toBeLessThan(gate.x - gate.radius);
    for (const d of [-car.halfL, 0, car.halfL]) expect(sim.world.isFree(x + d, z, car.halfW)).toBe(true);
    for (const other of race.racers) {
      if (other === r) continue;
      const p = other.car!.pos;
      expect(Math.abs(x - p.x) > 2 * car.halfL || Math.abs(z - p.z) > 2 * car.halfW).toBe(true);
    }
  }
  for (let i = 1; i <= race.goTick + 2; i++) race.update(i);
  expect(race.racers.every(r => !r.gate && r.status === 'racing')).toBe(true);
});
