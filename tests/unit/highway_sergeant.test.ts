// Off the Road: the sergeant is in the back of the second car. Run off the road, he is out of it with his hands up and
// his money blows over the highway. Nothing hangs on him: the job is passed by then, no shot harms him or fails it, and
// hitting him only gets the player told off.

import { describe, expect, it } from 'vitest';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { chapter2Spots } from '../../src/sim/missions/spots';
import { gameSim } from './story2_bots';
import { driveTo, idle, Listener } from './drive_listener';
import { input, step } from './helpers';
import { enterVehicle } from './story2_helpers';

function toSecondCar(seed = 2): { sim: Sim; car: Vehicle; sergeant: Character; said: string[]; cash: () => number } {
  const sim = gameSim('off_the_road', seed);
  sim.cheats.godMode = true;
  const said: string[] = [];
  let notes = 0;
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  sim.events.on('cash', (e) => (notes += e.notes));
  step(sim, 0.5);
  sim.missions.start('off_the_road');
  idle(sim, () => sim.missions.active?.objectiveText === 'Get in the Dustrunner', 40);
  const m = sim.missions.active!;
  const truck = m.vehicles[0]!;
  enterVehicle(sim, truck);
  const { highwayMeet: meet } = chapter2Spots(sim.world);
  const target = () => m.markers.find((o) => o.vehicle && o.vehicle !== truck && o.color === 0xff3b3b)?.vehicle ?? null;
  const put = () => {
    truck.pos.x = meet.x;
    truck.pos.z = meet.z;
    truck.vel.x = truck.vel.z = 0;
    truck.heading = meet.heading;
  };
  put();
  for (let t = 0; t < 8 && !target(); t += 0.1) step(sim, 0.1);
  const first = target()!;
  expect(first.passengers.every((p) => !p)).toBe(true);
  first.health = first.spec.health * 0.4;
  for (let t = 0; t < 8 && (!target() || target() === first); t += 0.1) step(sim, 0.1);
  const car = target()!;
  const sergeant = car.passengers.find((p) => p)!;
  return { sim, car, sergeant, said, cash: () => notes };
}

/** Beside the car, on foot, as it is run off the road. */
function runOff(sim: Sim, car: Vehicle): void {
  const p = sim.player;
  if (p.vehicle) sim.unseat(p);
  car.vel.x = car.vel.z = 0;
  p.pos.x = car.pos.x + 7;
  p.pos.z = car.pos.z;
  car.health = car.spec.health * 0.45;
  step(sim, 0.2);
}

describe('Off the Road: the sergeant', () => {
  it('gets out of the second car with his hands up, over his money', () => {
    const { sim, car, sergeant, said, cash } = toSecondCar();
    expect(sergeant.contact).toBe('sergeant');
    runOff(sim, car);
    expect(sim.progress.missionsDone).toContain('off_the_road');
    step(sim, 4);
    expect(sergeant.vehicle).toBeNull();
    expect(sergeant.surrendered).toBe(true);
    expect(sergeant.brain!.mode).toBe('cower');
    step(sim, 8);
    expect(cash()).toBeGreaterThan(80);
    idle(sim, () => !sim.missions.active, 60);
    console.log(said.join('\n'));
    expect(said.some((l) => l.startsWith('The Sergeant: Do not shoot!'))).toBe(true);
    expect(said.some((l) => l.includes('That is my pension'))).toBe(true);
    expect(said.some((l) => l.includes('There are rules!'))).toBe(false);
    expect(said.at(-1)).toMatch(/^Vera Salgado \(phone\): Both envelopes/);
    step(sim, 0.5);
    expect(sergeant.surrendered).toBe(false);
  });

  it('shot by the player he lives, the job stays passed, and he and Vera have something to say about it', () => {
    const { sim, car, sergeant, said } = toSecondCar();
    const money = sim.progress.money;
    runOff(sim, car);
    step(sim, 4);
    sim.combat.damageCharacter(sergeant, 200, sim.player, 'bullet', 1, 0, 0);
    expect(sergeant.alive).toBe(true);
    idle(sim, () => !sim.missions.active, 60);
    expect(said.some((l) => l.includes('You hit a man with his hands up!'))).toBe(true);
    expect(said.some((l) => l.includes('Leave him in one piece'))).toBe(true);
    expect(sim.progress.missionsDone).toContain('off_the_road');
    expect(sim.progress.money).toBeGreaterThanOrEqual(money + 10000);
  });

  it('burnt in the car or sunk with it, the job is passed all the same', () => {
    for (const how of ['blast', 'water'] as const) {
      const { sim, car, sergeant } = toSecondCar();
      if (how === 'blast') sim.combat.explodeVehicle(car);
      else {
        const { x, z } = sim.world.layout.pois.find((p) => p.id === 'marina')!;
        car.pos.x = x + 400;
        car.pos.z = z;
      }
      for (let t = 0; t < 12 && !sim.progress.missionsDone.includes('off_the_road'); t += 0.1) step(sim, 0.1);
      expect(sim.progress.missionsDone, how).toContain('off_the_road');
      idle(sim, () => !sim.missions.active, 60);
      if (how === 'blast') expect(sergeant.alive).toBe(true);
    }
  });

  it('Vera rings on the way out: no long silence', () => {
    const sim = gameSim('off_the_road', 4);
    sim.cheats.godMode = true;
    step(sim, 0.5);
    const ear = new Listener(sim);
    sim.missions.start('off_the_road');
    idle(sim, () => sim.missions.active?.objectiveText === 'Get in the Dustrunner', 40);
    const truck = sim.missions.active!.vehicles[0]!;
    enterVehicle(sim, truck);
    step(sim, 0.2, input());
    ear.longest = 0;
    const { highwayMeet: meet } = chapter2Spots(sim.world);
    expect(driveTo(sim, truck, meet, 24, ear)).toBe(true);
    console.log(`longest silence ${ear.longest.toFixed(0)} s\n${ear.lines.join('\n')}`);
    expect(ear.longest).toBeLessThan(40);
  }, 60_000);
});
