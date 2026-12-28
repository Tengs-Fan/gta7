import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { places } from '../../src/sim/activities/places';
import { SEAWALL_GATES, SEAWALL_PATH, SEAWALL_REWARD, SEAWALL_START, SEAWALL_TIMES } from '../../src/sim/activities/seawall';
import { depotVehicles } from '../../src/sim/activities/serviceVehicles';
import { completionRows, statRows } from '../../src/sim/completion';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import type { Sim } from '../../src/sim/sim';
import { mapPlaces, streetRuns } from '../../src/ui/cityMap';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { DECK_Y, HALL_X, PASSAGE_Z, ROOF_Y, WINDWARD, WINDWARD_DECK } from '../../src/world/country/windward';
import { blipKind, collectBlips, gpsRoute } from '../../src/ui/mapRender';
import { isRavenHead, trailEdge } from '../../src/world/country/raven';
import { CURB_H } from '../../src/world/constants';
import { HARBOUR, harbourBuildings, harbourZone, MARKET_BAY, NARROWS, QUAY, SPAN } from '../../src/world/country/harbour';
import { LANE, NOODLES } from '../../src/world/country/lanternLane';
import { crownGradeHeight, crownProjection } from '../../src/world/country/crownRoute';
import { narrowsRise } from '../../src/world/country/narrows';
import { activityRecords } from '../../src/sim/activities/records';
import { aimAt, input, makeSim, placeInCar, step, teleport, world } from './helpers';

describe('Cedar Harbour', () => {
  const w = world();

  it('connects both sides of Windward Hall to the water by an open, covered passage', () => {
    expect(mapPlaces(w).find(p => p.text === WINDWARD)).toMatchObject({ x: HALL_X, z: PASSAGE_Z });
    const cover = buildCoverMap(w);
    for (let x = WINDWARD_DECK.maxX + 1; x > WINDWARD_DECK.minX + 2; x--) {
      expect(w.isFree(x, PASSAGE_Z, 1.4)).toBe(true);
      expect(w.zoneName(x, PASSAGE_Z)).toBe(HARBOUR);
    }
    for (const z of [PASSAGE_Z - 17, PASSAGE_Z + 17]) expect(w.isFree(HALL_X, z, 0.4)).toBe(false);
    expect(w.groundHeight(HALL_X, PASSAGE_Z)).toBe(DECK_Y);
    expect(coverAt(cover, HALL_X, PASSAGE_Z)).toBeCloseTo(ROOF_Y);
    expect(coverAt(cover, HALL_X - 23, PASSAGE_Z)).toBeCloseTo(DECK_Y);
    expect(w.isFree(WINDWARD_DECK.minX + 0.5, PASSAGE_Z, 0.35)).toBe(false);
  });

  it('keeps a navigable channel along the north face of Cedar Pier and out to Westwind', () => {
    for (let x = -3950; x < -3842; x += 2) for (const z of [9, 17, 25]) {
      expect(w.waterDepth(x, z)).toBeGreaterThan(2);
      expect(w.isFree(x, z, 2.5, true)).toBe(true);
    }
  });

  it('carries both lanes and a sidewalk across the Narrows, with water either side', () => {
    expect(harbourZone(w.layout, -3148, 116)).toBe(NARROWS);
    expect(harbourZone(w.layout, -3348, 116)).toBe(HARBOUR);
    for (let x = SPAN.minX; x <= SPAN.maxX; x++) {
      for (const z of [114, 118]) {
        expect(w.groundHeight(x, z)).toBe(narrowsRise(x));
        expect(w.isFree(x, z, 1.2)).toBe(true);
      }
      expect(w.groundHeight(x, 109.8)).toBe(CURB_H + narrowsRise(x));
    }
    expect(w.waterDepth(-3168, 136)).toBeGreaterThan(2);
    for (const b of harbourBuildings) expect(w.isFree((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 0.2)).toBe(false);
  });

  it('leaves Lantern Lane open between Pacific Way and Inlet Street, past solid counters', () => {
    const { cook, customer, counter } = NOODLES;
    for (const p of [cook, customer]) expect(w.groundHeight(p.x, p.z)).toBe(CURB_H);
    for (let z = counter.minZ - 0.5; z <= counter.maxZ + 0.5; z += 0.25) {
      expect(w.isFree(cook.x, z, 0.42)).toBe(true);
      expect(w.isFree(customer.x, z, 0.42)).toBe(true);
    }
    expect(w.isFree(counter.minX + 0.2, cook.z, 0.1)).toBe(false);
    expect(w.isFree(LANE.loft.minX + 0.4, LANE.loft.minZ + 1, 0.1)).toBe(false);
    for (let z = LANE.inlet.z; z <= LANE.pacific.z; z += 0.5) {
      const t = Math.min(1, Math.max(0, (z - 54) / (72 - 54)));
      const x = LANE.inlet.x * (1 - t) + LANE.pacific.x * t;
      expect(w.isFree(x, z, 2)).toBe(true);
      expect(w.groundHeight(x, z)).toBe(CURB_H);
    }
  });

  it('prints the walking route at street scale with room to pass either side of it', () => {
    const run = streetRuns(w).find(r => r.name === LANE.name)!;
    expect(run.from).toBeGreaterThan(1);
    expect(run.pts.slice(0, 2)).toEqual([LANE.pacific.x, LANE.pacific.z]);
    expect(run.pts.slice(-2)).toEqual([LANE.inlet.x, LANE.inlet.z]);
    for (let i = 2; i < run.pts.length; i += 2) {
      const x = run.pts[i - 2]!, z = run.pts[i - 1]!;
      const dx = run.pts[i]! - x, dz = run.pts[i + 1]! - z;
      const steps = Math.ceil(2 * Math.hypot(dx, dz));
      for (let j = 0; j <= steps; j++) expect(w.isFree(x + dx * (j / steps), z + dz * (j / steps), 2)).toBe(true);
    }
  });

  it('can drive between every harbour lane and Coyote Pass in both directions', () => {
    const lanes = w.roads.lanes;
    const start = lanes.find((l) => l.line.name === 'Coyote Pass Road')!;
    const reach = (id: number) => {
      const seen = new Set([id]);
      for (const k of seen) for (const t of lanes[k]!.turns) if (t.legal) seen.add(t.to.id);
      return seen;
    };
    const from = reach(start.id);
    const harbour = lanes.filter((l) => l.line.name === 'Pender St' ||
      (l.sz <= QUAY.maxZ && l.ez <= QUAY.maxZ && (l.sx < QUAY.maxX || l.ex < QUAY.maxX)));
    expect(harbour.length).toBe(274);
    for (const l of harbour) {
      expect(from.has(l.id)).toBe(true);
      expect(reach(l.id).has(start.id)).toBe(true);
      for (let i = 0; i <= l.length; i += 2) {
        const x = l.sx + l.dx * i,
          z = l.sz + l.dz * i;
        expect(w.isFree(x, z, 1.2)).toBe(true);
        const grade = l.line.name !== 'Pacific Way' ? 0 : x > SPAN.maxX ? crownGradeHeight(crownProjection(x, z).s) : narrowsRise(x);
        expect(Math.abs(w.groundHeight(x, z) - grade)).toBeLessThan(0.012);
      }
    }
  });

  it('drives a sports car flat out from the last rock cut across the bridge and onto Pacific Way', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sports', -2978, 118, -Math.PI / 2);
    placeInCar(sim, v);
    step(sim, 12, input({ throttle: 1 }));
    expect(v.pos.x).toBeLessThan(-3308);
    expect(v.pos.z).toBeCloseTo(118, 0);
    expect(v.drivable).toBe(true);
  });

  it('keeps traffic from appearing on a visible stretch of the rising bridge', () => {
    const sim = makeSim({ ambient: false, police: false });
    const x = -3058, z = 114;
    teleport(sim, x, z);
    Object.assign(sim.cam, { x, y: w.groundHeight(x, z) + 1.26, z });
    Object.assign(sim.camDir, { x: -1, y: 0, z: 0 });
    expect(sim.isVisible(-3140, 1, z)).toBe(false);
    expect(sim.isVisible(-3140, w.groundHeight(-3140, z) + 1, z)).toBe(true);
    let spawned = 0;
    for (let i = 0; i < 100; i++) {
      const v = sim.traffic.trySpawnTraffic(45, 135, 'sedan');
      if (!v) continue;
      spawned++;
      expect(sim.isVisible(v.pos.x, v.pos.y + 1, v.pos.z)).toBe(false);
      sim.removeVehicle(v);
    }
    expect(spawned).toBeGreaterThan(0);
  });

  it('supports pedestrian crossings, people and traffic in the new blocks', () => {
    for (const p of w.layout.country.walks.filter((p) => p.ax < QUAY.maxX)) {
      for (let k = 0; k <= 100; k++) expect(w.isFree(p.ax + ((p.bx - p.ax) * k) / 100, p.az + ((p.bz - p.az) * k) / 100, 0.33)).toBe(true);
    }
    const sim = makeSim({ ambient: true, streetCrime: true });
    teleport(sim, -3418, 116);
    sim.populate();
    expect(sim.characters.filter((c) => c.pos.x < QUAY.maxX && c.owner === 'ped' && !c.vehicle).length).toBeGreaterThan(4);
    expect(sim.vehicles.filter((v) => v.pos.x < QUAY.maxX).length).toBeGreaterThan(3);
  });

  it('starts the market run from a vehicle at the hall and pays for all three stops', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sedan', MARKET_BAY.x, MARKET_BAY.z, Math.PI / 2);
    placeInCar(sim, v);
    expect(sim.activities.jobPrompt()).toContain('East Elm');
    sim.activities.toggleJob();
    for (const name of ['Les Collines Valley', 'Dry Creek', 'East Elm Kitchen']) {
      const d = sim.activities.objectives()[0]!;
      expect(d.label).toBe(name);
      expect(w.isOnRoad(d.x, d.z)).toBe(true);
      const cash = sim.progress.money;
      Object.assign(v.pos, { x: d.x, z: d.z, y: 0 });
      step(sim, 1 / 60);
      expect(sim.progress.money).toBeGreaterThan(cash);
    }
    expect(sim.activities.job).toBeNull();
    expect(activityRecords(sim.progress).courierRuns).toBe(1);
  });
});

describe('Raven Head · Seawall Sprint', () => {
  const w = world();
  const { x, z, heading } = SEAWALL_START;
  const pressT = (sim: Sim) => step(sim, 1 / 60, input({ job: true }));
  const site = (sim: Sim) => collectBlips(sim, 0, 0, { map: true }).find((b) => b.kind === 'activity:seawall')!;

  function reload(sim: Sim): Sim {
    const data = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 12, 1, serializeExt(sim)))))!;
    const again = makeSim({ world: w, police: false });
    applySave(again.progress, data);
    applyExt(again, data.ext);
    return again;
  }

  // A/D taps and W/S, reconsidered every 150 ms. Look ~22 m up the path, slowing for the cove and downhill bends.
  function ride(sim: Sim, maxSpeed: number): void {
    const job = sim.activities.job;
    if (job?.kind !== 'seawall' || job.stage !== 'racing') throw new Error('Seawall Sprint did not launch');
    const v = job.vehicle;
    const path = [...SEAWALL_PATH, ...SEAWALL_PATH.slice(1, 10)];
    let nearest = 0;
    for (let t = 0; t < SEAWALL_TIMES.bronze && sim.activities.busy; t += 0.15) {
      let best = Infinity;
      for (let i = nearest; i < Math.min(path.length - 5, nearest + 8); i++) {
        const d = Math.hypot(v.pos.x - path[i].x, v.pos.z - path[i].z);
        if (d < best) {
          nearest = i;
          best = d;
        }
      }
      const aim = path[nearest + 5];
      const turn = wrapAngle(v.heading - Math.atan2(aim.x - v.pos.x, aim.z - v.pos.z));
      const steer = Math.abs(turn) > 0.065 ? Math.sign(turn) : 0;
      const bend = (job.gate >= 2 && job.gate < 5) || (job.gate >= 14 && job.gate < 17);
      const limit = bend ? Math.min(26, maxSpeed) : maxSpeed;
      step(sim, 0.15, input({ steer, steerDigital: !!steer, throttle: v.speed < limit - 0.7 ? 1 : 0, brake: v.speed > limit + 1 ? 1 : 0 }));
      expect(trailEdge(v.pos.x, v.pos.z)).toBeLessThan(0);
    }
    expect(job.gate).toBe(SEAWALL_GATES.length);
    expect(sim.activities.busy).toBe(false);
  }

  it('spaces hikers along the summit walk, leaves the start line clear and thins the trail after dark', () => {
    for (const hour of [14, 23]) {
      const sim = makeSim({ world: w, ambient: true, streetCrime: true, police: false });
      sim.clock.set(hour);
      teleport(sim, -3501, -50);
      sim.populate();
      const walkers = sim.characters.filter((c) => c.owner === 'ped' && !c.removed && isRavenHead(c.pos.x, c.pos.z));
      expect(walkers.length).toBeGreaterThan(0);
      expect(walkers.length).toBeLessThanOrEqual(hour === 14 ? 6 : 3);
      walkers.forEach(({ pos: p }, i) => {
        expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(7);
        for (const { pos: q } of walkers.slice(i + 1)) {
          expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(hour === 14 ? 17 : 40);
        }
      });
    }
  });

  it('mounts the parked Viper with F, lines up from the sign with W/S and earns gold using keyboard inputs', () => {
    const sim = makeSim({ world: w, serviceVehicles: true, police: false });
    const d = places(w).depots.find((p) => p.kind === 'sportbike')!;
    const money = sim.progress.money;
    const countdown: number[] = [];
    const gates: number[] = [];
    sim.events.on('streetRunCountdown', (e) => countdown.push(e.count));
    sim.events.on('streetRunCheckpoint', (e) => gates.push(e.index));
    // Facing the turnout the whole way used to prevent a service vehicle from appearing.
    teleport(sim, x, 85);
    step(sim, 0.1, aimAt(sim, { x: d.x, y: 1, z: d.z }));
    const bike = depotVehicles(sim).find((v) => v?.kind === 'sportbike')!;
    expect(bike).toBeDefined();
    teleport(sim, d.x - 1.6, d.z);
    step(sim, 1 / 60, input({ enterExit: true }));
    step(sim, 1.2);
    expect(sim.player.vehicle).toBe(bike);
    expect(sim.activities.jobPrompt()).toContain('Seawall Sprint');
    pressT(sim);
    expect(gpsRoute(sim, x, z)).toEqual([{ x: d.x, z: d.z }, { x, z }]);
    step(sim, 1.25, input({ throttle: 1 }));
    step(sim, 0.9, input({ brake: 1 }));
    expect(sim.activities.job).toMatchObject({ kind: 'seawall', stage: 'countdown' });
    // Once lined up, only the countdown card remains. There is no route back to the rider's feet.
    expect(sim.activities.objectives()).toEqual([]);
    expect(sim.activities.status()).toBeNull();
    expect(bike.heading).toBe(heading);
    step(sim, 2.84);
    expect(countdown).toEqual([3, 2, 1, 0]);
    const next = sim.activities.objectives()[0];
    const route = gpsRoute(sim, next.x, next.z);
    expect(route.length).toBeGreaterThan(3);
    expect(route.at(-1)).toEqual(SEAWALL_GATES[0]);
    for (const p of route) expect(trailEdge(p.x, p.z)).toBeLessThan(0);
    ride(sim, 35);
    expect(gates).toEqual(SEAWALL_GATES.map((_, i) => i + 1));
    expect(activityRecords(sim.progress).seawallBest).toBeLessThan(SEAWALL_TIMES.gold * 1000);
    expect(sim.progress.money).toBe(money + SEAWALL_REWARD);
    step(sim, 1, input({ brake: 1 }));
    expect(sim.vehicles.filter((v) => v.kind === 'sportbike')).toHaveLength(1);
  });

  it('preserves prior saves and 100% requirements, paying only medal improvements across reloads', () => {
    let sim = makeSim({ world: w, police: false });
    sim.progress.packages.push(2, 5);
    Object.assign(activityRecords(sim.progress), { scrambleBest: 124_000, ambulanceLevel: 5, courierRuns: 2 });
    const before = completionRows(sim, sim.players[0]);
    const money = sim.progress.money;
    sim = reload(sim);
    expect(activityRecords(sim.progress)).not.toHaveProperty('seawallBest');
    expect(site(sim)).toMatchObject({ x, z, label: 'flag' });
    expect(blipKind(site(sim).kind).name).toBe('Seawall Sprint');
    for (const [limit, fraction, best] of [[22, 0.45, 'bronze'], [35, 1, 'gold'], [22, 1, 'gold']] as const) {
      placeInCar(sim, sim.spawnVehicle('sportbike', x, z, heading));
      pressT(sim);
      step(sim, 3.05);
      ride(sim, limit);
      sim = reload(sim);
      expect(sim.progress.money).toBe(money + SEAWALL_REWARD * fraction);
      expect(sim.progress.packages).toEqual([2, 5]);
      expect(activityRecords(sim.progress)).toMatchObject({ scrambleBest: 124_000, ambulanceLevel: 5, courierRuns: 2 });
      expect(completionRows(sim, sim.players[0])).toEqual(before);
      const stat = statRows().find((r) => r.id === 'seawallBest')!.value({ sim, player: sim.players[0] });
      expect(stat).toContain(`(${best})`);
      expect(site(sim).detail).toContain(stat);
    }
  });

  it('blocks a wanted rider, then ends on dismount or timeout without paying', () => {
    const sim = makeSim({ world: w, police: false });
    const bike = sim.spawnVehicle('sportbike', x, z, heading);
    const money = sim.progress.money;
    placeInCar(sim, bike);
    sim.wanted.setLevel(1);
    pressT(sim);
    expect(sim.activities.busy).toBe(false);
    sim.wanted.setLevel(0);
    pressT(sim);
    step(sim, 3.1);
    expect(sim.activities.job).toMatchObject({ stage: 'racing' });
    sim.activities.update(SEAWALL_TIMES.bronze);
    expect(sim.activities.busy).toBe(false);
    pressT(sim);
    step(sim, 3.1);
    step(sim, 1 / 60, input({ enterExit: true }));
    expect(sim.player.vehicle).toBeNull();
    expect(sim.activities.busy).toBe(false);
    expect(sim.progress.money).toBe(money);
    expect(activityRecords(sim.progress)).not.toHaveProperty('seawallBest');
  });

  it('refuses a car and multiplayer, lets T release the countdown lock and rejects a skipped course', () => {
    const sim = makeSim({ world: w, police: false });
    const mp = makeSim({ world: w, police: false, multiplayer: true });
    placeInCar(mp, mp.spawnVehicle('sportbike', x, z, heading));
    pressT(mp);
    expect(mp.activities.busy).toBe(false);
    const car = makeSim({ world: w, police: false });
    placeInCar(car, car.spawnVehicle('sedan', x, z, heading));
    expect(car.activities.jobPrompt()).toContain('motorbike');
    pressT(car);
    expect(car.activities.busy).toBe(false);
    const scooter = sim.spawnVehicle('scooter', x, z, heading);
    placeInCar(sim, scooter);
    pressT(sim);
    step(sim, 0.5);
    expect(sim.controlLock).toBeGreaterThan(0);
    pressT(sim);
    expect(sim.controlLock).toBe(0);
    expect(scooter.controls.handbrake).toBe(false);
    expect(sim.activities.busy).toBe(false);
    pressT(sim);
    step(sim, 3.05);
    teleport(sim, SEAWALL_GATES[0].x, SEAWALL_GATES[0].z);
    step(sim, 1 / 60);
    expect(sim.activities.busy).toBe(false);
    expect(activityRecords(sim.progress)).not.toHaveProperty('seawallBest');
  });
});
