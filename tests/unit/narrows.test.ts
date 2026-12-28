import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { vergeGeometry } from '../../src/render/country/verges';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { Sim } from '../../src/sim/sim';
import { WATER_Y } from '../../src/world/constants';
import { CHANNEL, CREST, NARROWS, narrowsRise, SLAB, SPAN } from '../../src/world/country/narrows';
import { rectContains } from '../../src/world/layout';
import { input, placeInCar, step, world } from './helpers';
import { behind, DT } from './mp_helpers';

const w = world();
const mid = (SPAN.minX + SPAN.maxX) / 2;
const centre = (SPAN.minZ + SPAN.maxZ) / 2;
const fresh = () => new Sim({ world: w, ambient: false, police: false });

function camera(sim: Sim) {
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  return cam;
}

describe('Cedar Narrows Bridge', () => {
  it('keeps grass on the approaches clear of both raised walks', () => {
    const verge = vergeGeometry({ world: w });
    const pos = verge.getAttribute('position');
    let onDeck = 0;
    for (let i = 0; i < pos.count; i++) if (rectContains(SPAN, pos.getX(i), pos.getZ(i))) onDeck++;
    expect(pos.count).toBeGreaterThan(0);
    expect(onDeck).toBe(0);
    verge.dispose();
  });

  it('has continuous, gently graded approaches, solid banks, deep water under the span and overhead rain cover', () => {
    expect(w.zoneName(mid, centre)).toBe(NARROWS);
    expect(w.groundHeight(mid, centre)).toBeCloseTo(6.6);
    expect(w.groundHeight(SPAN.minX, centre)).toBe(0);
    expect(w.groundHeight(SPAN.maxX, centre)).toBe(0);
    for (let x = SPAN.minX; x < SPAN.maxX; x++) {
      const rise = w.groundHeight(x, centre);
      expect(Math.abs(w.groundHeight(x + 1, centre) - rise)).toBeLessThan(0.076);
      expect(w.waterDepth(x, centre)).toBeLessThan(0);
      if (x > CHANNEL.minX && x < CHANNEL.maxX) {
        expect(w.waterDepth(x, centre, WATER_Y)).toBeGreaterThan(4);
        expect(rise - SLAB - WATER_Y).toBeGreaterThan(3);
      } else expect(w.waterDepth(x, centre, WATER_Y)).toBeLessThan(0);
    }
    expect(coverAt(buildCoverMap(w), mid, centre)).toBeCloseTo(CREST, 1);
    expect(w.lineOfSight(mid, WATER_Y, centre, mid, CREST + 1, centre)).toBe(false);
    expect(w.lineOfSight(mid, 0, SPAN.minZ - 5, mid, 0, SPAN.maxZ + 5)).toBe(true);
  });

  it.each(['sports', 'bus'] as const)('drives the %s across both ways without launching off the crest', (kind) => {
    for (const dir of [-1, 1]) {
      const sim = fresh();
      const car = sim.spawnVehicle(kind, mid - dir * 190, centre - dir * 2, dir * Math.PI / 2);
      placeInCar(sim, car);
      const cam = camera(sim);
      const health = car.health;
      let airborne = false, summit = 0, clearance = Infinity;
      for (let i = 0; i < 22 / DT && (car.pos.x - mid) * dir < 130; i++) {
        step(sim, DT, input({ throttle: 1 }));
        cam.update(DT, sim, false);
        const p = cam.camera.position;
        if (p.x > SPAN.minX && p.x < SPAN.maxX) clearance = Math.min(clearance, p.y - narrowsRise(p.x));
        summit = Math.max(summit, car.pos.y);
        airborne ||= car.airborne;
      }
      expect((car.pos.x - mid) * dir).toBeGreaterThanOrEqual(130);
      expect(summit).toBeCloseTo(CREST, 2);
      expect(clearance).toBeGreaterThan(1);
      expect(airborne).toBe(false);
      expect(car.health).toBe(health);
    }
  });

  it('carries speed across the steep bank under the east approach, including the centre line', () => {
    for (let z = SPAN.minZ; z <= SPAN.maxZ; z += 0.5) {
      for (let x = SPAN.maxX - 14; x <= SPAN.maxX; x += 0.5) {
        expect(w.slideAt(x, z)).toBeNull();
      }
    }
    const sim = fresh();
    const car = sim.spawnVehicle('sedan', SPAN.maxX - 28, centre, Math.PI / 2);
    placeInCar(sim, car);
    car.vel.x = 23;
    step(sim, 2, input({ throttle: 0.15 }), 1 / 40);
    expect(car.pos.x).toBeGreaterThan(SPAN.maxX + 10);
    expect(car.speed).toBeGreaterThan(20);
  });

  it.each(['speedboat', 'dinghy'] as const)('keeps the %s and the chase camera below the road in either direction', (kind) => {
    for (const dir of [-1, 1]) {
      const sim = fresh();
      const x = mid - dir * 55; // near the lower end of the span, where headroom is tightest
      const boat = sim.spawnVehicle(kind, x, centre - dir * 68, dir === 1 ? 0 : Math.PI);
      placeInCar(sim, boat);
      const cam = camera(sim);
      const health = boat.health;
      let clearance = Infinity, jump = 0, y = NaN;
      for (let i = 0; i < 14 / DT && (boat.pos.z - centre) * dir < 36; i++) {
        step(sim, DT, behind(sim.player, { throttle: 1 }));
        cam.update(DT, sim, false);
        const p = cam.camera.position;
        if (p.z >= SPAN.minZ && p.z <= SPAN.maxZ) clearance = Math.min(clearance, narrowsRise(p.x) - SLAB - p.y);
        if (Math.abs(p.z - centre) < 18) jump = Math.max(jump, Math.abs(y - p.y));
        y = p.y;
      }
      expect((boat.pos.z - centre) * dir).toBeGreaterThanOrEqual(36);
      expect(boat.pos.y).toBe(WATER_Y);
      expect(boat.health).toBe(health);
      expect(clearance).toBeGreaterThan(0.25);
      expect(clearance).toBeLessThan(2);
      expect(jump).toBeLessThan(0.12);
    }
  });

  it('supports disembarking, swimming and climbing back aboard beneath traffic on Pacific Way', () => {
    const sim = fresh();
    const boat = sim.spawnVehicle('speedboat', mid, centre, 0);
    const car = sim.spawnVehicle('bus', mid, centre, Math.PI / 2);
    placeInCar(sim, boat);
    const boardOrExit = () => {
      step(sim, DT, input({ enterExit: true }));
      step(sim, 1);
    };
    boardOrExit();
    expect(sim.player.state).toBe('swimming');
    expect(sim.player.pos.y).toBeLessThanOrEqual(WATER_Y);
    expect(car.pos.y).toBeCloseTo(CREST);
    boardOrExit();
    expect(sim.player.vehicle).toBe(boat);
    boardOrExit();
    const cam = camera(sim);
    let highest = -Infinity;
    for (let i = 0; i < 9 / DT; i++) {
      step(sim, DT, behind(sim.player, { moveZ: 1, sprint: true }, 0));
      cam.update(DT, sim, false);
      highest = Math.max(highest, cam.camera.position.y);
    }
    expect(sim.player.pos.z).toBeGreaterThan(SPAN.maxZ + 3);
    expect(sim.player.state).toBe('swimming');
    expect(highest).toBeLessThan(CREST - SLAB);
  });
});
