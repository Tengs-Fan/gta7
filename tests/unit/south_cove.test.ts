import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mapPlaces } from '../../src/ui/cityMap';
import { bellSwing } from '../../src/sim/lastSailing';
import { wrapAngle } from '../../src/core/math';
import type { CountryView } from '../../src/render/country';
import { PlacesKit } from '../../src/render/country/kit';
import { reflectorPosts } from '../../src/render/country/reflectors';
import { buildSouthCove, hangJuniperBell } from '../../src/render/country/southCove';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { countyBrush } from '../../src/world/country/brush';
import { COVE_CLEAR, COVE_GRAVEL, FERRY_BELL, FERRY_BUMPERS, FERRY_OFFICE, FERRY_PILES, FERRY_SLIP } from '../../src/world/country/southCove';
import { LANE_W } from '../../src/world/constants';
import { rectContains } from '../../src/world/layout';
import { pointAt } from '../../src/world/outline';
import { installCanvasStubs } from '../support/canvasStub';
import { input, makeSim, placeInCar, step, world } from './helpers';

installCanvasStubs();
const w = world();
const loop = w.layout.country.roads.find(r => r.name === 'Valley Loop')!.pts;

function lane(s: number, dir: number) {
  const p = pointAt(loop, s);
  return {
    x: p.x - dir * (LANE_W / 2) * p.dz, z: p.z + dir * (LANE_W / 2) * p.dx,
    heading: Math.atan2(dir * p.dx, dir * p.dz),
  };
}

describe('South Cove ferry landing', () => {
  it.each([1, -1])('drives the full gravel pull-through from Valley Loop in direction %i without contact', dir => {
    const sim = makeSim({ world: w, police: false });
    const a = lane(dir > 0 ? 432 : 566, dir);
    const car = sim.spawnVehicle('sedan', a.x, a.z, a.heading);
    const health = car.health;
    placeInCar(sim, car);
    const route: [number, number][] = [
      [-1989, 465], [-1996, 469], [-2000, 479], [-2005, 485], [-2011, 486],
      [-2038, 486], [-2045, 483], [-2048, 476], [-2052, 471], [-2059, 467],
    ];
    if (dir < 0) route.reverse();
    // Follow the bends with a gamepad at parking speed. Each stick position lasts three ticks.
    for (const [x, z] of route) {
      const d = () => Math.hypot(x - car.pos.x, z - car.pos.z);
      for (let i = 0; i < 175 && d() > 3.65; i++) {
        const delta = wrapAngle(car.heading + car.angVel * 0.12 - Math.atan2(x - car.pos.x, z - car.pos.z));
        step(sim, 0.05, input({ steer: Math.max(-1, Math.min(1, delta * 3)), throttle: car.speed < 5 ? 1 : 0, brake: car.speed > 6.5 ? 1 : 0 }));
      }
      expect(d()).toBeLessThan(3.66);
    }
    expect(w.isOnRoad(car.pos.x, car.pos.z)).toBe(true);
    expect(car.health).toBe(health);
    expect(sim.player.vehicle).toBe(car);
  });

  it('names the cove out on the water without marking the bell or the last sailing', () => {
    const names = mapPlaces(w);
    const place = names.find(p => p.text === 'South Cove')!;
    expect(place.kind).toBe('water');
    expect(place.from).toBeGreaterThan(0.5);
    expect(w.waterDepth(place.x, place.z)).toBeGreaterThan(2);
    expect(names.some(p => /Juniper|ferry bell/i.test(p.text))).toBe(false);
  });

  it('keeps the apron and bell approaches open, the closed gate, piers and office solid and the bay open', () => {
    expect(reflectorPosts(w).filter(p => COVE_GRAVEL.some(r => rectContains(r, p.x, p.z, 1.5)))).toEqual([]);
    expect(countyBrush(w.layout).filter(p => COVE_CLEAR.some(r => rectContains(r, p.x, p.z, p.wide)))).toEqual([]);
    for (const x of FERRY_BUMPERS) {
      expect(w.isFree(x, 493.3, 2)).toBe(true);
      expect(w.isFree(x, 496.8, 0.2)).toBe(false);
    }
    const { x, z } = FERRY_BELL;
    expect(w.isFree(x, z, 0.2)).toBe(false);
    for (let dx = -3; dx <= 3; dx += 0.25) expect(w.freeGround(x + dx, z - 1.1, 0.45)).toBe(0);
    expect(w.isFree(FERRY_OFFICE.minX + 1, FERRY_OFFICE.minZ + 1, 0.3)).toBe(false);
    expect(coverAt(buildCoverMap(w), -2008, 495)).toBeCloseTo(3.65);
    const s = FERRY_SLIP;
    for (const side of [-1, 1]) {
      expect(w.isFree(s.x + side * 2, s.gateZ - 3, 2)).toBe(true);
      expect(w.isFree(s.x + side * 2, s.gateZ, 0.2)).toBe(false);
      expect(w.isFree(s.x + side * s.half, s.z, 0.2)).toBe(false);
      const u = s.x + side * s.half;
      expect(w.lineOfSight(u - 2, 1.62, s.z + side * 2.6, u + 2, 1.62, s.z + side * 2.6)).toBe(true);
      expect(w.lineOfSight(u - 2, 1.62, s.z, u + 2, 1.62, s.z)).toBe(false);
      for (const z of FERRY_PILES) expect(w.isFree(s.x + side * s.half, z, 0.3, true)).toBe(false);
    }
    // The closed gate stops a car but leaves a standing view to sea.
    expect(w.lineOfSight(s.x, 1.62, 500, s.x, 4, 575)).toBe(true);
    for (let z = 508; z < 580; z++) expect(w.isFree(s.x, z, 1, true)).toBe(true);
    expect(w.waterDepth(s.x, 565)).toBeGreaterThan(2);
  });

  const kit = new PlacesKit();
  const view = { world: w, city: { software: true }, moving: new THREE.Group() } as CountryView;

  it('puts both painted side signs in the windshield with no obscuring beams, bolts or ticket-house roof', () => {
    const staticBatch = vi.spyOn(kit, 'place');
    buildSouthCove(view, kit);
    expect(staticBatch).toHaveBeenCalledTimes(1);
    const { plain, painted } = staticBatch.mock.results[0]!.value;
    const steel = new THREE.Mesh(kit.plainGeometry(plain)), signs = new THREE.Mesh(painted.build());
    expect((steel.geometry.index!.count + signs.geometry.index!.count) / 3).toBeLessThan(7000);
    const { x, z, half } = FERRY_SLIP;
    for (const dir of [1, -1]) for (const s of dir === 1 ? [350, 380, 410, 440] : [555, 580, 610, 640]) {
      const a = lane(s, dir), eye = new THREE.Vector3(a.x, 1.3, a.z);
      const forward = new THREE.Vector3(Math.sin(a.heading), 0, Math.cos(a.heading));
      for (const dy of [-1.4, 0, 1.4]) for (const dz of [-3.55, 0, 3.55]) {
        const to = new THREE.Vector3(x + dir * (half + 0.62), 9.8 + dy, z + dz);
        const direction = to.clone().sub(eye).normalize();
        expect(direction.dot(forward)).toBeGreaterThan(0.78);
        const ray = new THREE.Raycaster(eye, direction);
        const hit = ray.intersectObjects([signs, steel])[0]!;
        expect(hit.object === signs).toBe(true);
        expect(hit.distance).toBeCloseTo(to.distanceTo(eye), 2);
        expect(hit.face!.normal.x).toBeCloseTo(dir);
      }
    }
  });

  it('keeps the gate lettering on two separate high-resolution leaves clear of the central latch', () => {
    const plates = new PlacesKit();
    const place = vi.spyOn(plates, 'place');
    buildSouthCove(view, plates);
    const { plain, painted } = place.mock.results[0]!.value;
    const steel = new THREE.Mesh(plates.plainGeometry(plain)), signs = new THREE.Mesh(painted.build());
    const { x, gateZ } = FERRY_SLIP;
    const eye = new THREE.Vector3(x, 1.8, gateZ - 4);
    const read = (offset: number) => {
      const aim = new THREE.Vector3(x + offset, 1.04, gateZ - 0.16);
      const ray = new THREE.Raycaster(eye, aim.sub(eye).normalize());
      return ray.intersectObjects([signs, steel])[0]!;
    };
    expect(read(0).object === steel).toBe(true);
    for (const offset of [-1.625, 1.625]) {
      const left = read(offset + 1.05), right = read(offset - 1.05);
      expect(left.object === signs && right.object === signs).toBe(true);
      expect((right.uv!.x - left.uv!.x) * plates.atlas.canvas.width).toBeGreaterThan(850);
    }
  });

  it('leaves the pull clear of the plaque throughout its swing and culls the moving piece away from the site', () => {
    const mat = new THREE.MeshStandardMaterial();
    const update = hangJuniperBell(view, kit, mat);
    const bell = view.moving.getObjectByName('juniper-bell') as THREE.Mesh;
    const { x, y, z } = FERRY_BELL;
    expect(bell.position.toArray()).toEqual([x, y + 0.34, z]);
    expect(bell.material).toBe(mat);
    update(1, 0, null, { x, y, z: z - 100 });
    expect(bell.visible).toBe(false);
    for (const t of [0, 0.19, 0.65, 1.05, 6.2, undefined]) {
      update(1, 1, { interactions: { lastSailing: t } }, { x, y, z: z - 3 });
      expect(bell.visible).toBe(true);
      expect(bell.rotation.x).toBe(bellSwing(t));
      expect(new THREE.Box3().setFromObject(bell, true).min.y).toBeGreaterThan(0.74);
    }
  });
});
