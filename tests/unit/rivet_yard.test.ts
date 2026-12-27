import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildRivetYard } from '../../src/render/country/rivetYard';
import { Overhangs } from '../../src/render/overhangs';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { WetGround } from '../../src/render/wetGround';
import { Sim } from '../../src/sim/sim';
import { CURB_H } from '../../src/world/constants';
import { RIVET_GANTRIES, RIVET_POST_X, RIVET_RUNS, RIVET_X as X } from '../../src/world/country/rivetYard';
import { RIVET_Z } from '../../src/world/country/westCity';
import { MARKET } from '../../src/world/country/westPlaza';
import { installCanvasStubs } from '../support/canvasStub';
import { placeInCar, world } from './helpers';
import { behind, DT } from './mp_helpers';

installCanvasStubs();
const w = world();
const meshes: THREE.Mesh[] = [];
const overhangs = new Overhangs();
const wet = new WetGround();
buildRivetYard({
  city: { overhangs, wet, kitTextures: [], materials: { signs: [] }, detailed() {} } as unknown as CountryView['city'],
  add: (g, mat, options) => {
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = options!.name!;
    mesh.castShadow = !!options!.shadow;
    meshes.push(mesh);
  },
} as CountryView);

describe('Rivet Yard · shipworks passage', () => {
  it('keeps a two-way path through the rails, with the footpaths and active street between runs clear', () => {
    for (const run of RIVET_RUNS) for (let z = run.minZ; z <= run.maxZ; z++) {
      for (const dx of [-3, 0, 3]) {
        expect(w.groundHeight(X + dx, z)).toBe(CURB_H);
        expect(w.isFree(X + dx, z, 1.5), [dx, z].join()).toBe(true);
      }
    }
    for (let dx = -8; dx <= 8; dx += 0.5) for (const dz of [-7.5, 0, 7.5]) {
      expect(w.isFree(X + dx, RIVET_Z + dz, 0.5)).toBe(true);
    }
    for (const dir of [-1, 1]) {
      const sim = new Sim({ world: w, ambient: false, police: false });
      const start = dir > 0 ? 552 : 706, end = dir > 0 ? 706 : 552;
      const car = sim.spawnVehicle('sports', X - dir * 2, start, dir > 0 ? 0 : Math.PI);
      placeInCar(sim, car);
      const health = car.health;
      car.vel.z = dir * 28;
      for (let i = 0; i < 9 / DT && dir * (end - car.pos.z) > 0; i++) {
        sim.update(DT, behind(sim.player, { throttle: car.speed < 28 ? 1 : 0 }));
      }
      expect(dir * (car.pos.z - end)).toBeGreaterThanOrEqual(0);
      expect(car.health).toBe(health);
    }
  });

  it('aligns the travelling feet with their collision hulls and the overhead shelter with both crane bridges', () => {
    const cover = buildCoverMap(w, undefined, overhangs);
    expect(coverAt(cover, X, RIVET_Z)).toBeLessThan(0.5);
    for (const { z, beam } of RIVET_GANTRIES) {
      expect(coverAt(cover, X, z)).toBeCloseTo(beam, 2);
      expect(coverAt(cover, X, z + 3)).toBeLessThan(0.5);
      for (const side of [-1, 1]) {
        const x = X + side * RIVET_POST_X;
        expect(w.isFree(x, z, 0.1)).toBe(false);
        expect(w.isFree(x + side * 1.5, z, 0.5)).toBe(true);
        const from = new THREE.Vector3(x, 0.8, z - 3);
        const to = new THREE.Vector3(0, 0, 1);
        const hit = new THREE.Raycaster(from, to, 0, 3).intersectObjects(meshes)[0]!;
        expect(hit.point.z).toBeCloseTo(z - 1.48, 2);
        from.y = 2.64;
        const plate = new THREE.Raycaster(from, to, 0, 3).intersectObjects(meshes)[0]!;
        expect(plate.point.z).toBeCloseTo(z - 1.01, 2);
      }
    }
    const eye = new THREE.Vector3(X, 1.7, 550);
    const { x, y, z } = MARKET.clock;
    // Through both portals, the postcard view includes the outer numerals
    // as well as the clock's spindle. Check the drawn steel too.
    for (const [dx, dy] of [[0, 0], [-2, 0], [2, 0], [0, 2], [0, -2]] as const) {
      const sight = new THREE.Vector3(x + dx, y + dy, z - 0.05).sub(eye);
      expect(w.lineOfSight(eye.x, eye.y, eye.z, x + dx, y + dy, z - 0.05)).toBe(true);
      const ray = new THREE.Raycaster(eye, sight.clone().normalize(), 0, sight.length());
      expect(ray.intersectObjects(meshes)).toHaveLength(0);
    }
  });

  it('batches both runs with one shadow caster and no draws spilling onto the crossing', () => {
    let triangles = 0;
    for (const m of meshes) {
      const g = m.geometry;
      const p = g.getAttribute('position');
      for (const attr of Object.values(g.attributes)) expect(attr.count).toBe(p.count);
      // An accidental strip joining the two runs could have every vertex
      // clear of the street but still pave across the entire junction.
      const index = g.getIndex()!;
      let cuts = 0;
      for (let i = 0; i < index.count; i += 3) {
        const a = p.getZ(index.getX(i)), b = p.getZ(index.getX(i + 1)), c = p.getZ(index.getX(i + 2));
        if (Math.max(a, b, c) > RIVET_Z - 12 && Math.min(a, b, c) < RIVET_Z + 12) cuts++;
      }
      expect(cuts, m.name).toBe(0);
      triangles += index.count / 3;
    }
    expect(wet.fixtures).toHaveLength(4);
    expect(triangles).toBeLessThan(8000);
    expect(meshes.filter(m => m.castShadow)).toHaveLength(1);
    expect(meshes.length).toBeLessThanOrEqual(3);
  });
});
