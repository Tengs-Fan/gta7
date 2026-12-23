// Buses at the bus stops (sim/buses.ts).

import { describe, expect, it } from 'vitest';
import { kerbRoom } from '../../src/sim/buses';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { BUS_DOOR } from '../../src/sim/streetLife';
import { input, makeSim, step } from './helpers';

const DT = 1 / 60;

/** A bus 55 m short of a stop on a long lane, the player on the pavement by the sign (or `far` m from it). */
function coming(far = 0): { sim: Sim; bus: Vehicle; stop: number } {
  const sim = makeSim({ ambient: false, police: false, seed: 1, streetCrime: true });
  sim.traffic.density = 0;
  const stop = sim.buses.stops.findIndex((p) => p.s > 62);
  const p = sim.buses.stops[stop]!;
  const me = sim.player;
  me.pos.x = p.x - Math.sin(p.rot) * 2 + p.lane.dx * far;
  me.pos.z = p.z - Math.cos(p.rot) * 2 + p.lane.dz * far;
  me.pos.y = sim.world.groundHeight(me.pos.x, me.pos.z);
  const s = p.s - 55;
  const bus = sim.spawnVehicle('bus', p.lane.sx + p.lane.dx * s, p.lane.sz + p.lane.dz * s, p.lane.heading);
  bus.owner = 'traffic';
  sim.addDriver(bus, 'civilian', 'traffic').owner = 'traffic';
  bus.ai!.setLane(p.lane, s);
  bus.vel.x = p.lane.dx * 11;
  bus.vel.z = p.lane.dz * 11;
  return { sim, bus, stop };
}

/** Steps until the bus stands at its stop; the time it took, or -1. */
function stands(sim: Sim, bus: Vehicle, secs = 25): number {
  for (let t = 0; t < secs; t += DT) {
    sim.update(DT, input());
    if (bus.atStop >= 0) return t;
  }
  return -1;
}

it('the room to the kerb is known on every lane, in the country too', () => {
  const { sim, bus } = coming();
  for (const lane of sim.roads.lanes) expect(kerbRoom(lane, bus), `lane ${lane.id}`).toBeGreaterThan(0.5);
});

describe('a bus with a stop ahead', () => {
  it('draws up by the sign, its front door just short of it, stays on the road, and drives on after a while', () => {
    const { sim, bus, stop } = coming();
    expect(stands(sim, bus)).toBeGreaterThan(0);
    expect(bus.atStop).toBe(stop);
    const p = sim.buses.stops[stop]!;
    const door = (bus.pos.x - p.x) * p.lane.dx + (bus.pos.z - p.z) * p.lane.dz + BUS_DOOR.z;
    expect(door).toBeLessThan(-0.4);
    expect(door).toBeGreaterThan(-2);
    // Nearer the kerb than the middle of its lane has it, and not over it.
    const rx = -p.lane.dz;
    const rz = p.lane.dx;
    expect((bus.pos.x - p.lane.sx) * rx + (bus.pos.z - p.lane.sz) * rz).toBeGreaterThan(0.15);
    for (const l of [-1, 1]) expect(sim.world.isOnRoad(bus.pos.x + rx * bus.halfW + p.lane.dx * bus.halfL * l, bus.pos.z + rz * bus.halfW + p.lane.dz * bus.halfL * l)).toBe(true);
    let t = 0;
    for (; t < 20 && bus.atStop >= 0; t += DT) sim.update(DT, input());
    expect(t).toBeGreaterThan(5);
    expect(t).toBeLessThan(13);
    step(sim, 5);
    expect(bus.speed).toBeGreaterThan(3);
  });

  it('drives by with nobody near to see it, and while a clock runs', () => {
    const a = coming(200);
    expect(stands(a.sim, a.bus, 15)).toBe(-1);
    const b = coming();
    Object.defineProperty(b.sim.traffic, 'onTheClock', { get: () => true });
    expect(stands(b.sim, b.bus, 15)).toBe(-1);
  });

  it('leaves at once when there is shooting by it', () => {
    const { sim, bus } = coming();
    stands(sim, bus);
    sim.events.emit('weaponFired', { shooter: sim.player, weapon: 'pistol', x: bus.pos.x + 5, y: 1.4, z: bus.pos.z + 5, dx: 0, dy: 0, dz: 1, pellets: 1 });
    step(sim, 0.5);
    expect(bus.atStop).toBe(-1);
  });

  it('one is sent to a stop he waits by', () => {
    const { sim, bus } = coming();
    sim.removeVehicle(bus);
    sim.traffic.density = 1;
    let came = false;
    for (let t = 0; t < 200 && !came; t += DT) {
      sim.update(DT, input());
      came = sim.vehicles.some((v) => v.atStop >= 0);
    }
    expect(came).toBe(true);
  });
});
