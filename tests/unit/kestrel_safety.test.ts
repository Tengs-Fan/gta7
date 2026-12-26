import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { roadsideReflectors, roadsideGeometry } from '../../src/render/country/mountainSafety';
import { Sim } from '../../src/sim/sim';
import { collideVehicleStatic, stepVehicle } from '../../src/sim/vehiclePhysics';
import { colliderDist, makeRayHit, StaticGrid } from '../../src/world/colliders';
import { kestrelGround, kestrelPoint, kestrelProjection } from '../../src/world/country/kestrel';
import {
  addKestrelSafetyColliders, KESTREL_VIEWPOINTS, kestrelRails, kestrelSigns, kestrelRoadside,
} from '../../src/world/country/kestrelSafety';
import { RAIL_TOP, SIGN_SIZES } from '../../src/world/country/mountainSafety';
import { seawallPoint } from '../../src/world/country/raven';
import { placeInCar, world } from './helpers';

const w = world();
const grid = new StaticGrid(-3776, -1024, -3188, -300, 20);
addKestrelSafetyColliders(grid);
const { hardware, film } = roadsideGeometry(kestrelRoadside());

describe('Switchback Road', () => {
  it('keeps both approaches, sightlines across the parking bays and the lower tram drive clear', () => {
    const clearance = (x: number, z: number) => Math.min(...grid.colliders.map(c => colliderDist(c, x, z)));
    let sprint = Infinity;
    for (let i = 0; i < 1200; i++) {
      const { x, z } = seawallPoint(i / 1200);
      sprint = Math.min(sprint, clearance(x, z));
    }
    expect(sprint).toBeGreaterThan(6.5);
    for (const bay of KESTREL_VIEWPOINTS) expect(clearance(bay.x, bay.z)).toBeGreaterThan(6.8);
    for (let x = -3485; x <= -3464; x++) expect(clearance(x, -649)).toBeGreaterThan(4);
  });

  it('stops the tyres at each log bumper and leaves a central opening to the view', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    for (const [i, bay] of KESTREL_VIEWPOINTS.entries()) {
      const side = i ? 1 : -1;
      expect(grid.raycast(bay.x, bay.y + 0.3, bay.z, side, 0, 0, 8, makeRayHit())).toBe(false);
      for (const offset of [-3.9, 3.9]) {
        const car = sim.spawnVehicle('sports', bay.x + side, bay.z + offset, side * Math.PI / 2);
        placeInCar(sim, car);
        car.vel.x = side * 6;
        let touched = false;
        for (let tick = 0; tick < 60; tick++) {
          stepVehicle(car, 1 / 60, sim);
          if (collideVehicleStatic(car, sim)) { touched = true; break; }
        }
        expect(touched, bay.name).toBe(true);
        expect((car.pos.x - bay.x) * side).toBeLessThan(4.5);
      }
    }
  });

  it('joins the folded steel spans on the actual terrain and carries their collision through every joint', () => {
    const hit = makeRayHit();
    const mesh = new THREE.Mesh(hardware);
    let worst = 0;
    for (const { side, posts } of kestrelRails()) {
      for (const [i, p] of posts.entries()) {
        expect(p.y).toBe(kestrelGround(p.x, p.z));
        const dx = side * Math.cos(p.heading), dz = -side * Math.sin(p.heading);
        expect(w.grid.raycast(p.x + dx, p.y + 0.54, p.z + dz, -dx, 0, -dz, 1, hit)).toBe(true);
        expect(hit.collider?.tag).toBe('wall');
        if (i === 0 || i % 4) continue;
        const a = posts[i - 1]!;
        const eye = new THREE.Vector3((a.x + p.x) / 2 + dx, (a.y + p.y) / 2 + 0.54, (a.z + p.z) / 2 + dz);
        const ray = new THREE.Raycaster(eye, new THREE.Vector3(-dx, 0, -dz), 0, 1);
        const steel = ray.intersectObject(mesh)[0]!;
        expect(grid.raycast(eye.x, eye.y, eye.z, -dx, 0, -dz, 1, hit)).toBe(true);
        worst = Math.max(worst, Math.abs(hit.t - steel.distance));
      }
    }
    expect(worst).toBeLessThan(0.025);
  });

  it('catches a car overshooting the high hairpin without throwing it through the barrier', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const p = kestrelPoint(1192);
    const h = p.heading + Math.PI / 2;
    const car = sim.spawnVehicle('sports', p.x, p.z, h);
    placeInCar(sim, car);
    car.vel.x = Math.sin(h) * 36; car.vel.z = Math.cos(h) * 36;
    let impact = false;
    for (let i = 0; i < 36; i++) {
      stepVehicle(car, 1 / 60, sim);
      if (collideVehicleStatic(car, sim)) impact = true;
    }
    expect(impact).toBe(true);
    expect(kestrelProjection(car.pos.x, car.pos.z).side).toBeGreaterThan(-4.5);
  });

  it.each([[508, 1, 0.342], [1300, -1, 0.405]])('leaves the signed jump at %i m clear through landing', (s, dir, angle) => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const p = kestrelPoint(s);
    const h = p.heading + (dir > 0 ? 0 : Math.PI) - dir * angle;
    const dx = Math.sin(h), dz = Math.cos(h);
    const x = p.x - 5.3 * Math.cos(p.heading) - 10 * dx;
    const z = p.z + 5.3 * Math.sin(p.heading) - 10 * dz;
    const car = sim.spawnVehicle('sports', x, z, h);
    placeInCar(sim, car);
    car.vel.x = dx * 34; car.vel.z = dz * 34; car.controls.throttle = 1;
    let lift = 0, land = 0, distance = 0;
    for (let i = 0; i < 180; i++) {
      stepVehicle(car, 1 / 60, sim);
      expect(collideVehicleStatic(car, sim)).toBe(false);
      distance = Math.hypot(car.pos.x - x, car.pos.z - z);
      if (car.airborne && !lift) lift = distance;
      if (!car.airborne && lift && !land) land = distance;
      if (land && distance >= land + 12) break;
    }
    expect(land - lift).toBeGreaterThan(12);
    expect(distance).toBeGreaterThanOrEqual(land + 12);
    expect(car.health).toBeGreaterThan(car.spec.health * 0.85);
  });

  it('renders legible front faces in both directions, with the amber tab at the headlight anchor', () => {
    const ink = new THREE.Mesh(film);
    for (const { face, back, frame: f, y } of kestrelSigns()) {
      const { bottom, height } = SIGN_SIZES[face];
      for (const dir of back ? [1, -1] : [1]) {
        const start = new THREE.Vector3(f.x + dir * f.sin * 2, y + bottom + height * 0.6, f.z + dir * f.cos * 2);
        const ray = new THREE.Raycaster(start, new THREE.Vector3(-dir * f.sin, 0, -dir * f.cos), 0, 2);
        expect(ray.intersectObject(ink)[0]?.distance).toBeCloseTo(1.885, 2);
      }
    }
    const tabs = roadsideReflectors(kestrelRoadside());
    expect(tabs.length).toBeGreaterThan(100);
    for (const { x, y, z, dx, dz } of tabs) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x + dx, y + RAIL_TOP + 0.06, z + dz), new THREE.Vector3(-dx, 0, -dz), 0, 1);
      expect(ray.intersectObject(ink)[0]?.distance).toBeCloseTo(0.958, 2);
    }
  });

  it('keeps two finite, indexed batches inside their atlas and triangle budgets', () => {
    for (const geo of [hardware, film]) {
      expect(geo.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      expect(geo.getAttribute('uv').array.every(n => n >= 0 && n <= 1)).toBe(true);
      const normals = geo.getAttribute('normal');
      let error = 0;
      for (let i = 0; i < normals.count; i++) {
        error = Math.max(error, Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1));
      }
      expect(error).toBeLessThan(0.00001);
    }
    expect((hardware.index!.count + film.index!.count) / 3).toBeLessThan(16_000);
  });
});
