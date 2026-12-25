import { describe, expect, it } from 'vitest';
import { CURB_H } from '../../src/world/constants';
import { HARBOUR, harbourBuildings, harbourZone, MARKET_BAY, NARROWS, QUAY, SPAN } from '../../src/world/country/harbour';
import { activityRecords } from '../../src/sim/activities/records';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

describe('Cedar Harbour', () => {
  const w = world();
  it('carries both lanes and a sidewalk across the Narrows, with water either side', () => {
    expect(harbourZone(w.layout, -2380, 116)).toBe(NARROWS);
    expect(harbourZone(w.layout, -2580, 116)).toBe(HARBOUR);
    for (let x = SPAN.minX; x <= SPAN.maxX; x++) {
      for (const z of [114, 118]) {
        expect(w.groundHeight(x, z)).toBe(0);
        expect(w.isFree(x, z, 1.2)).toBe(true);
      }
      expect(w.groundHeight(x, 109.8)).toBe(CURB_H);
    }
    expect(w.waterDepth(-2400, 136)).toBeGreaterThan(2);
    for (const b of harbourBuildings) expect(w.isFree((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 0.2)).toBe(false);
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
    const harbour = lanes.filter((l) => l.sx < QUAY.maxX || l.ex < QUAY.maxX);
    expect(harbour.length).toBe(36);
    for (const l of harbour) {
      expect(from.has(l.id)).toBe(true);
      expect(reach(l.id).has(start.id)).toBe(true);
      for (let i = 0; i <= l.length; i += 2) {
        const x = l.sx + l.dx * i,
          z = l.sz + l.dz * i;
        expect(w.isFree(x, z, 1.2)).toBe(true);
        expect(w.groundHeight(x, z)).toBe(0);
      }
    }
  });

  it('drives a sports car off Valley Loop across the bridge and onto Pacific Way', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sports', -2178, 118, -Math.PI / 2);
    placeInCar(sim, v);
    step(sim, 12, input({ throttle: 1 }));
    expect(v.pos.x).toBeLessThan(-2540);
    expect(v.pos.z).toBeCloseTo(118, 0);
    expect(v.drivable).toBe(true);
  });

  it('supports pedestrian crossings, people and traffic in the new blocks', () => {
    for (const p of w.layout.country.walks.filter((p) => p.ax < QUAY.maxX)) {
      for (let k = 0; k <= 100; k++) expect(w.isFree(p.ax + ((p.bx - p.ax) * k) / 100, p.az + ((p.bz - p.az) * k) / 100, 0.33)).toBe(true);
    }
    const sim = makeSim({ ambient: true, streetCrime: true });
    teleport(sim, -2650, 116);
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
