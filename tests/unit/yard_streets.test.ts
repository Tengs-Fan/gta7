import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../../src/core/math';
import { Rng } from '../../src/core/rng';
import { inletSurfaces } from '../../src/render/country/inlet';
import { westSurfaces } from '../../src/render/country/westCity';
import { harbourWater } from '../../src/world/country/harbour';
import { CameraController } from '../../src/render/camera';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { Sim } from '../../src/sim/sim';
import { CURB_H, WATER_Y } from '../../src/world/constants';
import { INLET_ROADS, KILN_POINT } from '../../src/world/country/inlet';
import { YARD_LINE } from '../../src/world/country/inletRoads';
import { lineLength, nearestOnLine, offsetLine, pointsOn, reversed } from '../../src/world/outline';
import { RIVET_AVE, RIVET_Z, SOUTHBANK, WEST_ROADS, YARD_STREETS } from '../../src/world/country/westCity';
import { placeInCar, world } from './helpers';
import { behind, DT } from './mp_helpers';

const w = world();

function camera(sim: Sim) {
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  return cam;
}

describe('Rivet Yard · one continuous city south of Kiln Point', () => {
  it('carries level roads and both sidewalks past the old waterline, with real openings at the new junctions', () => {
    const cover = buildCoverMap(w);
    for (const { x, z: north, road } of YARD_STREETS) {
      const old = INLET_ROADS.find(r => r.name === road.name)!;
      expect(old.pts.slice(-2)).toEqual(road.pts.slice(0, 2));
      const reefZ = road.pts[5]!;
      for (let z = Math.ceil(north) + 10; z <= reefZ + 9; z++) {
        expect(w.zoneName(x, z)).toBe(z < YARD_LINE.z ? KILN_POINT : SOUTHBANK);
        expect(w.groundHeight(x, z)).toBe(0);
        expect(w.isFree(x, z, 1.5)).toBe(true);
        expect(w.waterDepth(x, z, WATER_Y)).toBeLessThan(0);
        expect(coverAt(cover, x, z)).toBeLessThan(0.5);
        for (const dx of [-7.5, 7.5]) {
          const through = (Math.abs(z - RIVET_Z) < 5 && (x !== RIVET_AVE.pts[0] || dx > 0)) || Math.abs(z - reefZ) < 5;
          if (Math.abs(z - RIVET_Z) !== 5 && Math.abs(z - reefZ) !== 5) expect(w.groundHeight(x + dx, z)).toBe(through ? 0 : CURB_H);
        }
      }
    }
    for (let x = RIVET_AVE.pts[0]!; x <= RIVET_AVE.pts.at(-2)!; x++) {
      expect(w.groundHeight(x, RIVET_Z)).toBe(0);
      expect(w.isFree(x, RIVET_Z, 1.5)).toBe(true);
    }
  });

  it('joins every kerb beside the through roads without closing either carriageway or crossing', () => {
    const surfaces = [inletSurfaces(), westSurfaces()];
    const paint = new THREE.MeshBasicMaterial();
    const ground = surfaces.flatMap(({ base, pavement, kerbs }) => [base, pavement, kerbs].map((g) => new THREE.Mesh(g, paint)));
    function hit(x: number, z: number, dx: number, dz: number, reach: number) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, CURB_H / 2, z), new THREE.Vector3(dx, 0, dz), 0, reach);
      return ray.intersectObjects(ground)[0]?.distance;
    }
    for (const { x } of YARD_STREETS) {
      for (const side of [-1, 1]) {
        for (const z of [539, 549.98, 550.02, 585, 615, 635, 700, 740]) {
          expect(hit(x, z, side, 0, 6), [x, z, side].join()).toBeCloseTo(5, 4);
        }
        const opening = x > RIVET_AVE.pts[0]! || side > 0;
        expect(hit(x, RIVET_Z, side, 0, 6)).toBe(opening ? undefined : 5);
      }
      for (const dx of [-7, -2, 2, 7]) for (const dir of [-1, 1]) {
        expect(hit(x + dx, YARD_LINE.z - dir, 0, dir, 2)).toBeUndefined();
      }
    }
    for (const m of ground) m.geometry.dispose();
    paint.dispose();
  });

  it('lets locals walk and spawn across the district line in either direction', () => {
    const r = new Rng(1007);
    for (const { x } of YARD_STREETS) for (const z of [545, 555]) {
      const districts = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const point = w.walk.randomPointNear(r, x, z, 22, 100)!;
        districts.add(w.zoneName(point.x, point.z));
      }
      expect(districts).toEqual(new Set([KILN_POINT, SOUTHBANK]));
    }
    expect(harbourWater(-3297, 631)).toBe(SOUTHBANK);
    expect(harbourWater(-3654, 631)).toBe(SOUTHBANK);
  });

  it.each(['Kingsway', 'Cordage Ave'])('drives the bends of %s in both directions without touching the kerb', name => {
    const road = WEST_ROADS.find(r => r.name === name)!;
    const speed = 18;
    for (const centre of [Float64Array.from(road.pts), reversed(road.pts)]) {
      const line = offsetLine(centre, 2.17), at = pointsOn(line);
      const start = at(9), end = lineLength(line) - 8;
      const sim = new Sim({ world: w, ambient: false, police: false, seed: 22 });
      const car = sim.spawnVehicle('sports', start.x, start.z, Math.atan2(start.dx, start.dz));
      placeInCar(sim, car);
      const health = car.health;
      car.vel.x = start.dx * speed;
      car.vel.z = start.dz * speed;
      let drift = 0, off = 0;
      for (let n = 0; n < 2 * end / speed / DT; n++) {
        const { x, z } = car.pos;
        const { s, d } = nearestOnLine(line, x, z);
        if (s >= end) break;
        const target = at(Math.min(s + 10.44, end + 7.6));
        const turn = wrapAngle(Math.atan2(target.x - x, target.z - z) - car.heading);
        sim.update(DT, behind(sim.player, { steer: clamp(-turn * 2.9, -1, 1), throttle: car.speed < speed ? 0.47 : 0 }));
        drift = Math.max(drift, d);
        if (car.airborne || !w.isOnRoad(x, z) || w.groundHeight(x, z) !== 0) off++;
      }
      expect(nearestOnLine(line, car.pos.x, car.pos.z).s).toBeGreaterThanOrEqual(end);
      expect(car.health).toBe(health);
      expect(drift).toBeLessThan(0.65);
      expect(off).toBe(0);
    }
  });

  it('takes a sports car across all three through streets at 137 km/h in both directions without launching or snapping the chase view', () => {
    for (const b of YARD_STREETS) for (const dir of [-1, 1]) {
      const sim = new Sim({ world: w, ambient: false, police: false });
      const start = dir > 0 ? b.z - 37 : 799;
      const finish = dir > 0 ? 782 : b.z - 30;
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
});
