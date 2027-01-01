// The cars parked along the kerbs: where they stand (src/world/kerbParking.ts), and that the traffic goes by them (src/sim/driver.ts).
import { describe, expect, it } from 'vitest';
import { obbVsObb, makeContact } from '../../src/core/collision';
import type { Vehicle } from '../../src/sim/entities';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { chapter2Spots } from '../../src/sim/missions/spots';
import { KERB_NEAR } from '../../src/sim/traffic';
import { busStops } from '../../src/world/busStops';
import { cedarLoop } from '../../src/world/cedarLoop';
import { energyStations } from '../../src/world/energy';
import { toWorld } from '../../src/world/frame';
import { kerbParking, KERB_PLACE, type KerbCar } from '../../src/world/kerbParking';
import { laneAlong, laneHeading, laneRight, type Lane } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';
import { input, makeSim, placeInCar, teleport } from './helpers';

const W = new StaticWorld();
const { cars, runs } = kerbParking(W);
const START = { x: -21, z: -279 };

/** The kerbside lane a parked car stands beside. */
const laneOf = new Map<KerbCar, Lane>();
for (const c of cars) {
  let best = Infinity;
  for (const r of runs) {
    const s = laneAlong(r.lane, c.x, c.z);
    const right = laneRight(r.lane, c.x, c.z);
    if (s < r.s - 0.5 || s > r.s + r.places * KERB_PLACE + 0.5 || right < 0 || right >= best) continue;
    best = right;
    laneOf.set(c, r.lane);
  }
}

const box = (c: KerbCar, grow = 0) => ({ x: c.x, z: c.z, h: c.heading, hw: VEHICLE_SPECS[c.kind].width / 2 + grow, hl: VEHICLE_SPECS[c.kind].length / 2 + grow });
const around = (x: number, z: number, r: number) => cars.filter((c) => Math.hypot(c.x - x, c.z - z) < r).length;

describe('where cars park along the kerbs', () => {
  it('stands each beside the lane on its side of the road, facing the way it drives, clear of it and of the kerb', () => {
    expect(cars.length).toBeGreaterThan(2000);
    for (const c of cars) {
      const lane = laneOf.get(c)!;
      expect(lane, `${c.x},${c.z}`).toBeDefined();
      const right = laneRight(lane, c.x, c.z);
      const w = VEHICLE_SPECS[c.kind].width / 2;
      const turn = c.heading - laneHeading(lane, laneAlong(lane, c.x, c.z));
      expect(Math.cos(turn)).toBeGreaterThan(0.995);
      expect(right - w, 'over the edge of the lane').toBeGreaterThan(lane.width / 2 - 0.1);
      const kerb = lane.line.width / 2 - lane.width * (lane.index + 0.5);
      expect(kerb - right - w, 'on the pavement').toBeGreaterThan(0.05);
      for (const d of [-0.45, 0, 0.45]) {
        const l = VEHICLE_SPECS[c.kind].length * d;
        expect(W.isOnRoad(c.x + Math.sin(c.heading) * l, c.z + Math.cos(c.heading) * l)).toBe(true);
      }
    }
  });

  it('lets none touch another', () => {
    const contact = makeContact();
    cars.forEach((c, i) => kerbParking(W).near(c.x, c.z, 9, (j) => j > i && expect(obbVsObb(box(c, 0.1), box(cars[j]!, 0.1), contact), `${i} ${j}`).toBe(false)));
  });

  it('keeps junctions, crosswalks, hydrants, stops, doors and petrol stations clear', () => {
    for (const c of cars) {
      const lane = laneOf.get(c)!;
      const half = VEHICLE_SPECS[c.kind].length / 2;
      const s = laneAlong(lane, c.x, c.z);
      if (!W.roads.isBend(W.roads.nodes[lane.to]!)) expect(lane.length - s - half).toBeGreaterThan(8.5);
      if (!W.roads.isBend(W.roads.nodes[lane.from]!)) expect(s - half).toBeGreaterThan(7.5);
    }
    const off = (p: { x: number; z: number }, r: number) => cars.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > r);
    for (const p of W.layout.props) if (p.kind === 'hydrant') expect(off(p, 2.9)).toBe(true);
    for (const p of W.layout.pois) expect(off(p, 5), p.id).toBe(true);
    for (const p of energyStations()) expect(off(p, 20), p.id).toBe(true);
    for (const n of W.walk.nodes) for (const e of n.edges) {
      const m = W.walk.nodes[e.to]!;
      if (e.crosswalk) expect(off({ x: (n.x + m.x) / 2, z: (n.z + m.z) / 2 }, 5)).toBe(true);
    }
    for (const b of [...busStops(W), ...cedarLoop(W).stops]) for (const c of cars) {
      if (laneOf.get(c) !== b.lane) continue;
      const s = laneAlong(b.lane, c.x, c.z);
      expect(s < b.s - (b.streetcarOnly ? 14 : 20) || s > b.s + 3).toBe(true);
    }
  });

  it('leaves alleys, the places the stories use and the street before the safehouse free', () => {
    const { frame, tiers } = W.layout.buildings.find((b) => b.id === W.places.bank!.spec.building)!;
    // The alley the getaway comes out of, at the kerb of the street it opens on.
    const mouth = toWorld(frame, tiers[0]!.maxX + 1.5, tiers[0]!.minZ - 15);
    expect(around(mouth.x, mouth.z, 4)).toBe(0);
    for (const s of chapter2Spots(W).pickupStops) expect(around(s.x, s.z, 7)).toBe(0);
    const home = W.layout.pois.find((p) => p.kind === 'safehouse')!;
    for (const s of busStops(W)) expect(Math.hypot(s.x - home.x, s.z - home.z)).toBeGreaterThan(45);
  });

  it('fills the streets of every quarter in rows with gaps, and none of the bridges or the country roads', () => {
    for (const [x, z, least] of [[START.x, START.z, 25], [3, -184, 30], [120, -60, 30], [-3600, 100, 25], [-3317, 398, 20], [-3324, 860, 20]] as const) expect(around(x, z, 80), `${x},${z}`).toBeGreaterThan(least);
    const places = runs.reduce((n, r) => n + r.places, 0);
    expect(cars.length / places).toBeGreaterThan(0.5);
    expect(cars.length / places).toBeLessThan(0.85);
    expect(runs.some((r) => /Bridge|Hwy|Coyote/.test(r.lane.line.name))).toBe(false);
  });

  it('leaves the streetcar its stops, shelters and wires', () => {
    expect(busStops(W).some((b) => b.streetcarOnly)).toBe(true);
    expect(W.layout.props.filter((p) => p.kind === 'tramShelter').length).toBeGreaterThan(9);
  });

  it('is the same on every machine, and leaves the straight city alone', () => {
    expect(kerbParking(new StaticWorld()).cars).toEqual(cars);
    const grid = new StaticWorld(undefined, GRID_PLAN);
    expect(kerbParking(grid).cars).toHaveLength(0);
    expect(grid.roads.lanes.every((l) => l.width === 4)).toBe(true);
  });
});

describe('the cars parked at the kerbs in the world', () => {
  const kerbed = (sim: ReturnType<typeof makeSim>) => sim.vehicles.filter((v) => !v.removed && v.kerb);

  it('stand round the player at once, and draw no random number', () => {
    const sim = makeSim({ ambient: true });
    teleport(sim, START.x, START.z);
    sim.traffic.density = 0;
    const before = JSON.stringify(sim.rng);
    sim.traffic['streamKerbs']();
    expect(JSON.stringify(sim.rng)).toBe(before);
    expect(kerbed(sim)).toHaveLength(around(sim.player.pos.x, sim.player.pos.z, KERB_NEAR));
    expect(kerbed(sim).every((v) => v.owner === 'parked' && v.atKerb)).toBe(true);
  });

  it('leave an empty place behind when one is taken, until the player has been far away', () => {
    const sim = makeSim({ ambient: true });
    teleport(sim, START.x, START.z);
    sim.traffic['streamKerbs']();
    const [i, v] = [...sim.traffic.kerbCars][0]!;
    v.usedByPlayer = true;
    v.pos.x += 30;
    sim.traffic['streamKerbs']();
    expect(sim.traffic.kerbCars.has(i)).toBe(false);
    expect(sim.traffic.kerbGone.has(i)).toBe(true);
    teleport(sim, 400, 300);
    sim.traffic['streamKerbs']();
    expect(kerbed(sim).filter((o) => o !== v).every((o) => Math.hypot(o.pos.x - 400, o.pos.z - 300) < 145)).toBe(true);
    teleport(sim, START.x, START.z);
    sim.traffic['streamKerbs']();
    expect(sim.traffic.kerbCars.has(i)).toBe(true);
  });

  it('leave the way a mission drives until it lets go', () => {
    const sim = makeSim({ world: W, ambient: true, police: false });
    teleport(sim, START.x, START.z);
    sim.update(1 / 60, input());
    const near = () => sim.vehicles.filter((v) => v.kerb && !v.removed && Math.hypot(v.pos.x - START.x, v.pos.z - START.z) < 40).length;
    expect(near()).toBeGreaterThan(4);
    const done = sim.traffic.clearWay(START, { x: 120, z: -60 });
    expect(near()).toBe(0);
    const away = () => {
      teleport(sim, -3600, 100);
      for (let i = 0; i < 60; i++) sim.update(1 / 60, input());
      teleport(sim, START.x, START.z);
      for (let i = 0; i < 60; i++) sim.update(1 / 60, input());
    };
    away();
    expect(near()).toBe(0);
    done();
    away();
    expect(near()).toBeGreaterThan(4);
  });

  it('give way to a car that pushes them, and stand still until one does', () => {
    const sim = makeSim({ world: W, ambient: true, police: false });
    teleport(sim, START.x, START.z);
    sim.update(1 / 60, input());
    const v = sim.vehicles.find((o) => o.kerb && !sim.vehicles.some((q) => q !== o && q.kerb && Math.hypot(q.pos.x - o.pos.x, q.pos.z - o.pos.z) < 9)) ?? sim.vehicles.find((o) => o.kerb)!;
    const was = { x: v.pos.x, z: v.pos.z };
    const [fx, fz] = [Math.sin(v.heading), Math.cos(v.heading)];
    for (let i = 0; i < 60; i++) sim.update(1 / 60, input());
    expect(v.rests).toBe(true);
    expect([v.pos.x, v.pos.z]).toEqual([was.x, was.z]);
    const back = v.halfL + 2.5;
    const mine = sim.spawnVehicle('sedan', v.pos.x - fx * back, v.pos.z - fz * back, v.heading);
    placeInCar(sim, mine);
    for (let i = 0; i < 150; i++) sim.update(1 / 60, input({ throttle: 1 }));
    expect((v.pos.x - was.x) * fx + (v.pos.z - was.z) * fz).toBeGreaterThan(2);
  });

  it('give their place to what is put there, and are towed when shoved into the road unseen', () => {
    const sim = makeSim({ ambient: true });
    teleport(sim, START.x, START.z);
    sim.traffic['streamKerbs']();
    const [[i, v], [k, o]] = [...sim.traffic.kerbCars].filter(([, c]) => sim.distToPlayer(c.pos.x, c.pos.z) > 60) as [[number, Vehicle], [number, Vehicle]];
    const cruiser = sim.spawnVehicle('police', v.pos.x, v.pos.z, v.heading + Math.PI / 2);
    expect(v.removed).toBe(true);
    expect(cruiser.removed).toBe(false);
    expect(sim.traffic.kerbGone.has(i)).toBe(true);
    o.pos.x += Math.cos(o.heading) * 2;
    o.pos.z -= Math.sin(o.heading) * 2;
    sim.isVisible = () => true;
    sim.traffic['streamKerbs']();
    expect(o.removed).toBe(false);
    sim.isVisible = () => false;
    sim.traffic['streamKerbs']();
    expect(o.removed).toBe(true);
    expect(sim.traffic.kerbGone.has(k)).toBe(true);
  });

  it.each([['the start', START.x, START.z], ['the avenue', 3, -184], ['Cedar Harbour', -3600, 100], ['Kiln Point', -3317, 398]] as const)('let the traffic by at %s', (_, x, z) => {
    const sim = makeSim({ ambient: true });
    sim.cheats.godMode = true;
    const at = W.findFreeSpot(x, z, 0.5, 12)!;
    teleport(sim, at.x, at.z);
    sim.populate();
    const hit = new Set<Vehicle>();
    sim.events.on('impact', (e) => e.vehicle?.kerb && hit.add(e.vehicle));
    let held = 0;
    let n = 0;
    let speed = 0;
    for (let i = 0; i < 90 * 60; i++) {
      sim.update(1 / 60, input());
      if (i % 30) continue;
      for (const v of sim.vehicles) {
        if (v.removed || v.owner !== 'traffic' || !v.ai) continue;
        n++;
        speed += v.speed;
        const o = v.ai.standsBehind;
        if (v.speed < 0.5 && v.ai.limiter === 'obstacle' && o && 'kind' in o && o.kerb) held++;
      }
    }
    expect(hit.size).toBeLessThanOrEqual(1);
    expect(held / n).toBeLessThan(0.01);
    expect(speed / n).toBeGreaterThan(2.5);
  });
});
