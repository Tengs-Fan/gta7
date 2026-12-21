// The simulation's per-frame waste, removed without changing a result: collideVehicles and the roadblocks' spike
// check allocate next to nothing in the steady state, a strip laid in a car's path still sees the car's previous pose, and the
// mission spot finder returns what the exhaustive scan returns.
import v8 from 'node:v8';
import { describe, expect, it } from 'vitest';
import type { ParkingSpot } from '../../src/world/layout';
import { collideVehicles } from '../../src/sim/vehiclePhysics';
import { nearestParking } from '../../src/sim/missions/spots';
import { input, makeSim, step, world } from './helpers';

/**
 * The fewest bytes of heap `fn` allocated over a window of calls, taken over several windows: a scavenge inside a window
 * only lowers its figure, so the minimum is as low as the loop's own garbage and never higher.
 */
function minBytesPerWindow(fn: () => void, calls: number, windows = 6): number {
  // Warmed up first: unoptimised code boxes its numbers, and the steady state is what a frame pays.
  for (let i = 0; i < 300; i++) fn();
  let least = Infinity;
  for (let w = 0; w < windows; w++) {
    const before = v8.getHeapStatistics().used_heap_size;
    for (let i = 0; i < calls; i++) fn();
    const after = v8.getHeapStatistics().used_heap_size;
    least = Math.min(least, after - before);
  }
  return least;
}

/** A small seeded generator of the test's own (mulberry32), not the simulation's stream. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the vehicle pair loop and the spike check allocate next to nothing in the steady state', () => {
  it('collideVehicles over 60 vehicles that touch nothing: one radius each, not one per pair', () => {
    const sim = makeSim({ ambient: false, police: false });
    const lane = sim.roads.lanes.find((l) => l.length > 100)!;
    for (let k = 0; k < 60; k++) sim.spawnVehicle('sedan', lane.sx + lane.dx * (3 + k * 1.5) + (k % 2) * 40, lane.sz + lane.dz * (3 + k * 1.5), lane.heading);
    collideVehicles(sim.vehicles, sim);
    // A Math.hypot in the pair loop is about 90 KB a call; the radii are about 4 KB.
    const bytes = minBytesPerWindow(() => collideVehicles(sim.vehicles, sim), 8);
    expect(bytes).toBeLessThan(160 * 1024);
  });

  it('the spike check with no strips', () => {
    const sim = makeSim({ ambient: true, police: true });
    sim.populate();
    step(sim, 1);
    expect(sim.vehicles.length).toBeGreaterThan(10);
    expect(sim.roadblocks.strips.length).toBe(0);
    const check = (sim.roadblocks as unknown as { checkStrips(): void }).checkStrips.bind(sim.roadblocks);
    check();
    // A typed array and a closure for every vehicle are about 40 KB a call.
    const bytes = minBytesPerWindow(check, 12);
    expect(bytes).toBeLessThan(100 * 1024);
  });
});

describe('a strip laid in the path of a car that has met none', () => {
  it('bursts the front tyres on the first frame the strip stands', () => {
    const sim = makeSim({ ambient: false, police: true });
    sim.cheats.godMode = true;
    const lane = sim.roads.lanes.find((l) => l.length > 70)!;
    const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
    sim.addDriver(car, 'civilian', 'traffic');
    car.ai = null;
    car.vel.x = lane.dx * 12;
    car.vel.z = lane.dz * 12;
    for (let i = 0; i < 20; i++) {
      car.controls.throttle = 0.5;
      sim.update(1 / 60, input({}));
    }
    expect(car.flat.some(Boolean)).toBe(false);
    // Centred a little ahead of the front wheels, so they cross it within a frame or two of its laying.
    const ahead = car.halfL * 0.62 + 0.3;
    const sx = car.pos.x + Math.sin(car.heading) * ahead;
    const sz = car.pos.z + Math.cos(car.heading) * ahead;
    sim.roadblocks.strips.push({ id: 99, x: sx, y: car.pos.y, z: sz, ux: -lane.dx, uz: -lane.dz, halfLen: 6, createdAt: sim.time, removed: false, bursts: 0 });
    const bursts: number[] = [];
    sim.events.on('tyreBurst', (e) => bursts.push(e.wheel));
    for (let i = 0; i < 12 && bursts.length === 0; i++) {
      car.controls.throttle = 0.5;
      sim.update(1 / 60, input({}));
    }
    expect(bursts.sort()).toEqual([0, 1]);
  });
});

describe('nearestParking', () => {
  /** The scan the finder replaces: every filter on every spot, the distance last. */
  function exhaustive(w: ReturnType<typeof world>, x: number, z: number, opts: { exclude?: ParkingSpot[]; zone?: string; street?: boolean }): ParkingSpot | null {
    let best: ParkingSpot | null = null;
    let bd = Infinity;
    for (const s of w.layout.parking) {
      if (opts.exclude?.some((e) => Math.hypot(e.x - s.x, e.z - s.z) < 30)) continue;
      if (!w.isFree(s.x, s.z, 1.6)) continue;
      if (opts.zone && w.zoneName(s.x, s.z) !== opts.zone) continue;
      if (opts.street && w.roads.nearestLane(s.x, s.z).dist > 15) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  it('returns the spot the exhaustive scan returns, over seeded random queries', () => {
    const w = world();
    const spots = w.layout.parking;
    const b = w.layout.bounds;
    const rnd = seeded(20241127);
    const zones = [...new Set(spots.map((s) => w.zoneName(s.x, s.z)))];
    expect(spots.length).toBeGreaterThan(50);
    let picked = 0;
    for (let q = 0; q < 300; q++) {
      const x = b.worldMinX + rnd() * (b.worldMaxX - b.worldMinX);
      const z = b.worldMinZ + rnd() * (b.worldMaxZ - b.worldMinZ);
      const opts: { exclude?: ParkingSpot[]; zone?: string; street?: boolean } = {};
      if (rnd() < 0.3) opts.zone = zones[Math.floor(rnd() * zones.length)]!;
      if (rnd() < 0.3) opts.street = true;
      if (rnd() < 0.4) opts.exclude = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => spots[Math.floor(rnd() * spots.length)]!);
      const got = nearestParking(w, x, z, opts);
      expect(got).toBe(exhaustive(w, x, z, opts));
      if (got) picked++;
    }
    expect(picked).toBeGreaterThan(100);
  });

  it('returns the spot a query stands on, and nothing when every spot is excluded', () => {
    const w = world();
    const s0 = w.layout.parking.find((s) => w.isFree(s.x, s.z, 1.6))!;
    expect(nearestParking(w, s0.x, s0.z)).toBe(s0);
    expect(nearestParking(w, 0, 0, { exclude: w.layout.parking })).toBeNull();
  });
});
