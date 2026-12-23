// Each driver of the ordinary traffic in his own way (sim/temper.ts): softly for what he sees coming, one after the
// other off the green, and as hard as ever for what turns up in front of him.

import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { temperOf } from '../../src/sim/temper';
import { axisOf } from '../../src/world/roads';
import { input, makeSim, teleport } from './helpers';

const DT = 1 / 60;

/** A long lane up to a signal, the player out of the way beside it, and `n` cars driven down it, the first `first` m along. */
function lane(sim: Sim, n: number, first = 50, apart = 16, speed = 11): { cars: Vehicle[]; lane: Sim['roads']['lanes'][number] } {
  const l = sim.roads.gridLanes.find((k) => k.length > first + 18 && k.length < 130 && sim.roads.nodes[k.to]!.signal && k.turns.some((t) => t.kind === 'straight'))!;
  teleport(sim, l.sx - l.dz * 60, l.sz + l.dx * 60);
  const cars: Vehicle[] = [];
  for (let i = 0; i < n; i++) {
    const s = first - i * apart;
    const v = sim.spawnVehicle('sedan', l.sx + l.dx * s, l.sz + l.dz * s, l.heading);
    v.vel.x = l.dx * speed;
    v.vel.z = l.dz * speed;
    sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
    v.owner = 'traffic';
    cars.push(v);
  }
  return { cars, lane: l };
}
const make = (tempers: boolean, seed = 1) => {
  const sim = makeSim({ ambient: false, police: false, seed, streetCrime: true });
  sim.streetCrime.tempers = tempers;
  return sim;
};

describe('the drivers temperaments', () => {
  it('belong to the driver, most within the usual and a few beyond', () => {
    const all = Array.from({ length: 2000 }, (_, i) => temperOf(i));
    expect(temperOf(77)).toEqual(temperOf(77));
    const usual = all.filter((t) => t.react >= 0.2 && t.react <= 1.5 && t.brake >= 2.5 && t.brake <= 4 && t.pull >= 2.4 && t.pull <= 3.6);
    expect(usual.length / all.length).toBeGreaterThan(0.8);
    expect(all.filter((t) => t.pull > 4).length).toBeGreaterThan(40);
    expect(all.filter((t) => t.react > 1.9).length).toBeGreaterThan(40);
    for (const t of all) expect(t.gap).toBeGreaterThan(1.1);
  });

  it('pull up softly at the red, each with his own room, and go off one after the other at the green', () => {
    const gaps: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const sim = make(true, seed);
      // Cars with other drivers each time.
      for (let i = 0; i < seed * 7; i++) sim.removeCharacter(sim.spawnCharacter('civilian', 0, 0));
      const { cars, lane: l } = lane(sim, 3, 58, 24);
      const state = () => sim.roads.signalState(l.to, axisOf(l.dir), sim.time);
      // To the middle of the red's beginning, the cars held at their places and speeds meanwhile by coming later.
      const from = cars.map((v) => ({ x: v.pos.x, z: v.pos.z }));
      while (state() !== 'yellow') sim.time += DT;
      while (state() !== 'red') sim.time += DT;
      let peak = 0;
      let last = cars.map(() => 11);
      cars.forEach((v, i) => Object.assign(v.pos, from[i]!));
      for (let t = 0; t < 9; t += DT) {
        sim.update(DT, input());
        const now = cars.map((v) => v.speed);
        now.forEach((u, i) => (u > 0.6 ? (peak = Math.max(peak, (last[i]! - u) / DT)) : 0));
        last = now;
      }
      expect(peak).toBeLessThan(6);
      for (const v of cars) expect(v.speed).toBeLessThan(0.2);
      for (let i = 1; i < 3; i++) gaps.push(Math.hypot(cars[i]!.pos.x - cars[i - 1]!.pos.x, cars[i]!.pos.z - cars[i - 1]!.pos.z) - 2 * cars[i]!.halfL);
      while (state() !== 'green') sim.update(DT, input());
      const t0 = sim.time;
      const off = cars.map(() => Infinity);
      for (let t = 0; t < 12; t += DT) {
        sim.update(DT, input());
        cars.forEach((v, i) => v.speed > 0.7 && (off[i] = Math.min(off[i]!, sim.time - t0)));
      }
      // The first when he has seen it, which is his own time.
      const { react } = temperOf(cars[0]!.driver!.id);
      expect(off[0]!).toBeGreaterThan(react);
      expect(off[0]!).toBeLessThan(react + 0.7);
      expect(off[1]!).toBeGreaterThan(off[0]! + 0.2);
      expect(off[2]!).toBeGreaterThan(off[1]! + 0.2);
      expect(off[2]!).toBeLessThan(11);
    }
    for (const g of gaps) {
      expect(g).toBeGreaterThan(1);
      expect(g).toBeLessThan(5.6);
    }
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.6);
  });

  it('brake as hard as ever for a car that is suddenly there', () => {
    const room = (tempers: boolean, ahead: number): number => {
      const sim = make(tempers);
      const { cars, lane: l } = lane(sim, 1, 30, 16, 13);
      const v = cars[0]!;
      for (let t = 0; t < 0.3; t += DT) sim.update(DT, input());
      const at = { x: v.pos.x + l.dx * (ahead + 2 * v.halfL), z: v.pos.z + l.dz * (ahead + 2 * v.halfL) };
      sim.spawnVehicle('sedan', at.x, at.z, l.heading + Math.PI / 2);
      const from = { x: v.pos.x, z: v.pos.z };
      for (let t = 0; t < 4; t += DT) sim.update(DT, input());
      return Math.hypot(v.pos.x - from.x, v.pos.z - from.z);
    };
    for (const ahead of [9, 12, 16]) expect(room(true, ahead)).toBeLessThan(room(false, ahead) + 0.5);
  });
});
