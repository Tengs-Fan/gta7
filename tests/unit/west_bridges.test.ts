import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { Sim } from '../../src/sim/sim';
import { CURB_H, WATER_Y } from '../../src/world/constants';
import { WEST_SLAB, westRise } from '../../src/world/country/westBridges';
import { KILN_BRIDGE, SOUTHBANK, WEST_BRIDGES } from '../../src/world/country/westCity';
import { rectContains } from '../../src/world/layout';
import { placeInCar, world } from './helpers';
import { behind, DT } from './mp_helpers';

const w = world();

function camera(sim: Sim) {
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  return cam;
}

describe('Kiln Lane and Keel Street · over and under the Southbank crossings', () => {
  it('keeps rising pavement, rain cover and overhead collisions separate from the deep channel', () => {
    const cover = buildCoverMap(w);
    for (const b of WEST_BRIDGES) {
      const { x, rect: { minZ, maxZ } } = b;
      const crest = (minZ + maxZ) / 2;
      expect(w.zoneName(x, crest)).toBe(SOUTHBANK);
      expect(w.groundHeight(x, minZ)).toBe(0);
      expect(w.groundHeight(x, maxZ)).toBe(0);
      expect(coverAt(cover, x, crest)).toBeCloseTo(westRise(b, crest), 1);
      for (let z = minZ; z < maxZ; z++) {
        const y = westRise(b, z);
        expect(w.groundHeight(x, z)).toBeCloseTo(y, 5);
        expect(Math.abs(westRise(b, z + 1) - y)).toBeLessThan(0.078);
        for (const dx of [-7.5, 7.5]) expect(w.groundHeight(x + dx, z)).toBeCloseTo(y + CURB_H, 5);
        if (z <= b.north || z >= b.south) {
          expect(w.waterDepth(x, z, WATER_Y)).toBeLessThan(0);
        } else {
          expect(w.waterDepth(x, z, WATER_Y)).toBeGreaterThan(4);
          expect(w.lineOfSight(x, WATER_Y, z, x, y + 1, z)).toBe(false);
          expect(w.lineOfSight(x - 16, 0.4, z, x + 16, 0.4, z)).toBe(true);
        }
      }
    }
  });

  it('takes a sports car across both summits at 137 km/h in both directions without launching or snapping the chase view', () => {
    for (const b of WEST_BRIDGES) for (const dir of [-1, 1]) {
      const sim = new Sim({ world: w, ambient: false, police: false });
      const start = dir > 0 ? b.rect.minZ - 47 : b.rect.maxZ + 57;
      const finish = dir > 0 ? b.rect.maxZ + 40 : b.rect.minZ - 40;
      const car = sim.spawnVehicle('sports', b.x - dir * 2, start, dir > 0 ? 0 : Math.PI);
      placeInCar(sim, car);
      const health = car.health;
      car.vel.z = dir * 38;
      const cam = camera(sim);
      let gap = Infinity, step = 0, last = 0, error = 0, air = 0;
      for (let frame = 0; frame < 12 / DT && dir * (finish - car.pos.z) > 0; frame++) {
        sim.update(DT, behind(sim.player, { throttle: car.speed < 38 ? 1 : 0 }));
        cam.update(DT, sim, false);
        const c = cam.camera.position;
        gap = Math.min(gap, c.y - w.groundHeight(c.x, c.z, car.pos.y));
        error = Math.max(error, Math.abs(car.pos.y - w.groundHeight(car.pos.x, car.pos.z, car.pos.y)));
        if (car.airborne) air++;
        if (frame > 1) step = Math.max(step, Math.abs(c.y - last));
        last = c.y;
      }
      expect(dir * (car.pos.z - finish)).toBeGreaterThanOrEqual(0);
      expect(car.health).toBe(health);
      expect(air).toBe(0);
      expect(error).toBeLessThan(0.015);
      expect(gap).toBeGreaterThan(1.8);
      expect(step).toBeLessThan(0.12);
    }
  });

  it('takes the launch beneath the race line and along the low edges without its camera punching through the deck', () => {
    for (const b of WEST_BRIDGES) for (const dir of [-1, 1]) {
      for (const z of [b === KILN_BRIDGE ? 577 : 634, dir < 0 ? b.south - 5 : b.north + 5]) {
        const sim = new Sim({ world: w, ambient: false, police: false });
        const boat = sim.spawnVehicle('speedboat', b.x - dir * 44, z, dir * Math.PI / 2);
        placeInCar(sim, boat);
        boat.vel.x = dir * 19;
        const hp = boat.health, cam = camera(sim);
        let gap = Infinity, arm = Infinity;
        for (let frame = 0; frame < 7 / DT && (boat.pos.x - b.x) * dir < 40; frame++) {
          sim.update(DT, behind(sim.player, { throttle: 1 }));
          cam.update(DT, sim, false);
          const c = cam.camera.position;
          if (!rectContains(b.rect, c.x, c.z)) continue;
          gap = Math.min(gap, westRise(b, c.z) - WEST_SLAB - c.y);
          arm = Math.min(arm, Math.hypot(c.x - boat.pos.x, c.z - boat.pos.z));
        }
        expect((boat.pos.x - b.x) * dir).toBeGreaterThanOrEqual(40);
        expect(boat.health).toBe(hp);
        expect(Number.isFinite(gap)).toBe(true);
        expect(gap).toBeGreaterThan(0.65);
        expect(arm).toBeGreaterThan(6);
      }
    }
  });
});
