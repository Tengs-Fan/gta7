// Buses at the bus stops (sim/buses.ts).

import { describe, expect, it } from 'vitest';
import { kerbRoom } from '../../src/sim/buses';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { LANE_W } from '../../src/world/constants';
import { laneDX, laneDZ, laneHeading, laneRight, laneX, laneZ } from '../../src/world/roads';
import { BUS_DOOR } from '../../src/sim/streetLife';
import { input, makeSim, step, teleport, world } from './helpers';

const DT = 1 / 60;

/** A bus 55 m short of a stop on a long lane, the player on the pavement by the sign (or `far` m from it). */
function coming(far = 0): { sim: Sim; bus: Vehicle; stop: number } {
  const sim = makeSim({ ambient: false, police: false, seed: 1, streetCrime: true });
  sim.traffic.density = 0;
  const stop = sim.buses.stops.findIndex((p) => p.s > 62);
  const p = sim.buses.stops[stop]!;
  const me = sim.player;
  me.pos.x = p.x - Math.sin(p.rot) * 2 + laneDX(p.lane, p.s) * far;
  me.pos.z = p.z - Math.cos(p.rot) * 2 + laneDZ(p.lane, p.s) * far;
  me.pos.y = sim.world.groundHeight(me.pos.x, me.pos.z);
  const s = p.s - 55;
  const bus = sim.spawnVehicle('bus', laneX(p.lane, s), laneZ(p.lane, s), laneHeading(p.lane, s));
  bus.owner = 'traffic';
  sim.addDriver(bus, 'civilian', 'traffic').owner = 'traffic';
  bus.ai!.setLane(p.lane, s);
  bus.vel.x = laneDX(p.lane, s) * 11;
  bus.vel.z = laneDZ(p.lane, s) * 11;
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

it('leaves braking room when traffic streams in behind another bus', () => {
  const sim = makeSim({ world: world(), seed: 7, police: false, streetCrime: true });
  const p = sim.buses.stops.find(p => !p.streetcarOnly)!;
  teleport(sim, p.x, p.z);
  const buses: Vehicle[] = [];
  for (let i = 0; i < 80; i++) {
    const v = sim.traffic.trySpawnTraffic(undefined, undefined, 'bus');
    if (v?.kind !== 'bus') continue;
    for (const other of buses) {
      const gap = Math.hypot(v.pos.x - other.pos.x, v.pos.z - other.pos.z);
      expect(gap).toBeGreaterThanOrEqual(Math.hypot(v.spec.length, v.spec.width));
      if (other.ai!.currentLane() === v.ai!.currentLane()) {
        const speed = Math.hypot(v.vel.x, v.vel.z);
        expect(gap - other.halfL - v.halfL).toBeGreaterThan(speed ** 2 / (2 * v.spec.brake));
      }
    }
    buses.push(v);
  }
  expect(buses.length).toBeGreaterThan(4);
});

it('keeps the adjacent lane open beside a queue at a bus stop', () => {
  const sim = makeSim({ world: world() });
  const { lane, s } = sim.buses.stops.find(p => !p.streetcarOnly && p.s > 25)!;
  const bus = sim.spawnVehicle('bus', laneX(lane, s), laneZ(lane, s), laneHeading(lane, s));
  const x = laneX(lane, s - 13), z = laneZ(lane, s - 13);
  expect(sim.traffic.hasBusGap(lane, x, z)).toBe(false);
  bus.pos.x += LANE_W * Math.cos(bus.heading);
  bus.pos.z -= LANE_W * Math.sin(bus.heading);
  expect(sim.traffic.hasBusGap(lane, x, z)).toBe(true);
});

describe('a bus with a stop ahead', () => {
  it('draws up by the sign, its front door just short of it, stays on the road, and drives on after a while', () => {
    const { sim, bus, stop } = coming();
    expect(stands(sim, bus)).toBeGreaterThan(0);
    expect(bus.atStop).toBe(stop);
    const p = sim.buses.stops[stop]!;
    const door = (bus.pos.x - p.x) * laneDX(p.lane, p.s) + (bus.pos.z - p.z) * laneDZ(p.lane, p.s) + BUS_DOOR.z;
    expect(door).toBeLessThan(-0.4);
    expect(door).toBeGreaterThan(-2);
    // Nearer the kerb than the middle of its lane has it, and not over it.
    const [fx, fz] = [Math.sin(bus.heading), Math.cos(bus.heading)];
    expect(laneRight(p.lane, bus.pos.x, bus.pos.z)).toBeGreaterThan(0.15);
    for (const l of [-1, 1]) expect(sim.world.isOnRoad(bus.pos.x - fz * bus.halfW + fx * bus.halfL * l, bus.pos.z + fx * bus.halfW + fz * bus.halfL * l)).toBe(true);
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
