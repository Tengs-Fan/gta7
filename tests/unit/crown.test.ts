import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { distantMountain, mountainMesh } from '../../src/render/country/alpine';
import { Slope } from '../../src/render/country/slope';
import { roadsideGeometry, roadsideReflectors } from '../../src/render/country/mountainSafety';
import { serializeExt } from '../../src/sim/saveExt';
import { WEST_END } from '../../src/sim/westEnd';
import { WATER_Y } from '../../src/world/constants';
import { CROWN, CROWN_BOX, CROWN_PEAK, CROWN_STEP, crownGround, crownTop, OPAL_BASIN, OPAL_LAKE, TALON_PEAK } from '../../src/world/country/crown';
import { CROWN_EAST, CROWN_LENGTH, crownPoint, OPAL_LOOKOUT, OPAL_STATION } from '../../src/world/country/crownRoute';
import { crownRoadside } from '../../src/world/country/crownSafety';
import { CROWN_WEST } from '../../src/world/country/crownSeam';
import { SPAN } from '../../src/world/country/harbour';
import { underfoot } from '../../src/world/country/kestrelBoots';
import { mountainSnow } from '../../src/world/country/mountainSnow';
import { toWorld } from '../../src/world/frame';
import { rectContains } from '../../src/world/layout';
import { makeSim, step, teleport, world } from './helpers';

const w = world();

describe('Crown Range', () => {
  it('joins Raven Head to the prairies on dry ground above a navigable passage', () => {
    let low = Infinity;
    for (const z of [-198, -190, -182]) for (let x = -3500; x < -2156; x++) {
      low = Math.min(low, w.groundHeight(x, z));
    }
    expect(low).toBeGreaterThan(WATER_Y);
    expect(w.groundHeight(-3193, -190)).toBeGreaterThan(55);
    expect(w.waterDepth(-3193, -190, WATER_Y)).toBeGreaterThan(3);
  });

  it('blocks a line of sight at the surveyed summit and clears it immediately above', () => {
    for (const [peak, altitude] of [[CROWN_PEAK, 257], [TALON_PEAK, 236]] as const) {
      const { x, z } = peak, y = crownGround(x, z);
      expect(Math.round(y)).toBe(altitude);
      expect(w.groundHeight(x, z)).toBe(y);
      expect(crownTop(x, z, 80)).toBe(y);
      expect(w.riseRay(x, 325, z, 0, -1, 0, 0, 325)).toBeCloseTo(325 - y, 4);
      expect(w.lineOfSight(x - 65, y - 0.1, z, x + 65, y - 0.1, z)).toBe(false);
      expect(w.lineOfSight(x - 65, y + 0.1, z, x + 65, y + 0.1, z)).toBe(true);
      expect(mountainSnow(x, y, z)).toBe(1);
      expect(underfoot(x, y, z)).toBe('snow');
    }
    expect(mountainSnow(0, 210, 0)).toBe(0);
  });

  it('keeps Opal inland, deep at the centre and in the same district as the shore', () => {
    const { minX, maxX, minZ, maxZ } = OPAL_BASIN;
    let low = Infinity;
    for (let x = minX; x <= maxX; x += CROWN_STEP) for (const z of [minZ, maxZ]) low = Math.min(low, crownGround(x, z));
    for (let z = minZ; z <= maxZ; z += CROWN_STEP) for (const x of [minX, maxX]) low = Math.min(low, crownGround(x, z));
    expect(low).toBeGreaterThan(WATER_Y);
    expect(w.waterDepth(OPAL_LAKE.x, OPAL_LAKE.z)).toBeGreaterThan(6);
    expect(w.zoneName(OPAL_LAKE.x, OPAL_LAKE.z)).toBe(CROWN);
    const sim = makeSim({ world: w });
    teleport(sim, OPAL_LOOKOUT.x, OPAL_LOOKOUT.z);
    expect(serializeExt(sim)?.lodging).toBe(WEST_END.id);
    teleport(sim, -2050, 115);
    expect(serializeExt(sim)?.lodging).toBeUndefined();
  });

  it('matches both tyres and the paint within a centimetre and has no hidden seams or bumps at the joins', () => {
    expect(crownPoint(0)).toMatchObject({ x: SPAN.maxX, z: 116, y: 0 });
    const end = crownPoint(CROWN_LENGTH);
    expect(end.x).toBeCloseTo(CROWN_EAST, 8);
    expect(end).toMatchObject({ z: 116, y: 0 });
    let worst = 0, blocked = 0, offRoad = 0;
    for (let s = 0; s < CROWN_LENGTH; s += 0.5) for (const offset of [-4.7, -2.4, 0, 2.4, 4.7]) {
      const { x, y, z } = crownPoint(s, offset);
      worst = Math.max(worst, Math.abs(w.groundHeight(x, z) - y));
      if (!w.isFree(x, z, 0.45) || w.slideAt(x, z)) blocked++;
      if (!w.isOnRoad(x, z)) offRoad++;
    }
    expect(worst).toBeLessThan(0.01);
    expect([blocked, offRoad]).toEqual([0, 0]);
    for (let x = CROWN_EAST; x < -2168; x++) expect(w.groundHeight(x, 116)).toBe(0);
  });

  it('keeps the detailed and distant surveys on the same grid at tile boundaries', () => {
    const left = CROWN_WEST + 216;
    const bounds = { minX: left, maxX: left + 216, minZ: -96, maxZ: 160 };
    expect(rectContains(CROWN_BOX, left, bounds.minZ)).toBe(true);
    const near = mountainMesh(CROWN_STEP, 8, bounds);
    const far = distantMountain(near, w.layout, bounds);
    const pos = near.getAttribute('position');
    const normal = near.getAttribute('normal');
    expect(far.getAttribute('position')).toBe(pos);
    expect(far.index!.count).toBeLessThan(near.index!.count);
    const used = new Set<number>(far.index!.array);
    let missing = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) === left || pos.getX(i) === bounds.maxX || pos.getZ(i) === bounds.minZ || pos.getZ(i) === bounds.maxZ) {
        if (!used.has(i)) missing++;
      }
    }
    expect(missing).toBe(0);
    expect(pos.array.every(Number.isFinite)).toBe(true);
    expect(normal.array.every(Number.isFinite)).toBe(true);
    near.dispose();
    far.dispose();
  });

  it('draws every triangle in the road and shadow views without resending either terrain index', () => {
    const x = CROWN_WEST + 216;
    const bounds = { minX: x, maxX: x + 216, minZ: -96, maxZ: 160 };
    const near = mountainMesh(CROWN_STEP, 8, bounds);
    const far = distantMountain(near, w.layout, bounds);
    const material = new THREE.MeshBasicMaterial();
    const road = new THREE.PerspectiveCamera(55, 1.5, 0.1, 1600);
    road.position.set(x + 108, 114, 32);
    road.lookAt(x + 108, 78, -92);
    const light = new THREE.OrthographicCamera(-32, 32, 32, -32, 0.1, 800);
    light.position.set(x + 108, 340, 110);
    light.lookAt(x + 108, 0, 110);
    for (const g of [near, far]) {
      const slope = new Slope(g, material);
      const idx = g.index!;
      const version = idx.version;
      const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i);
      const points = Array.from({ length: g.getAttribute('position').count }, (_, i) => vertex(i));
      const box = new THREE.Box3();
      for (const camera of [road, light]) {
        camera.updateMatrixWorld();
        const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        expect(slope.selectRange(camera)).toBe(true);
        const { start, count } = g.drawRange;
        expect(count).toBeLessThan(idx.count * 0.8);
        expect(start % 3).toBe(0);
        expect(count % 3).toBe(0);
        let lost = 0;
        for (let k = 0; k < idx.count; k += 3) {
          if (k >= start && k < start + count) continue;
          box.makeEmpty();
          for (let i = k; i < k + 3; i++) box.expandByPoint(points[idx.getX(i)]!);
          if (view.intersectsBox(box)) lost++;
        }
        expect(lost).toBe(0);
        slope.restoreRange();
        expect(g.drawRange).toEqual({ start: 0, count: Infinity });
        expect(idx.version).toBe(version);
      }
      g.dispose();
    }
    material.dispose();
  });

  it('supports a walk from the pull-off through the bumper gap onto the level deck, even at its outer edge', () => {
    const { frame, y } = OPAL_LOOKOUT;
    for (let d = 4; d <= 25; d += 0.25) {
      const p = crownPoint(OPAL_STATION, -d);
      expect(w.isFree(p.x, p.z, 0.36)).toBe(true);
    }
    const sim = makeSim({ world: w, police: false });
    for (const x of [-2.1, 2.1]) {
      const p = toWorld(frame, x, 3.39);
      teleport(sim, p.x, p.z);
      step(sim, 1);
      expect(sim.player.pos.y).toBeCloseTo(y, 4);
      expect(sim.player.pos.x).toBeCloseTo(p.x, 4);
      expect(sim.player.pos.z).toBeCloseTo(p.z, 4);
      expect(underfoot(p.x, y, p.z)).toBe('boards');
      const rail = toWorld(frame, x, 4.1);
      expect(w.isFree(rail.x, rail.z, 0.2)).toBe(false);
    }
  });

  it('matches the deck and guardrails to the collision model and keeps both directions signed', () => {
    const road = crownRoadside();
    const { hardware, film } = roadsideGeometry(road, true);
    const deck = new THREE.Mesh(hardware);
    // Cast into the middle of a plank. A 6 mm drainage slot runs along local z = 0.
    const { x, z } = toWorld(OPAL_LOOKOUT.frame, 0, 0.1);
    const y = OPAL_LOOKOUT.y;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y + 2, z), new THREE.Vector3(0, -1, 0), 0, 4);
    expect(ray.intersectObject(deck)[0]?.distance).toBeCloseTo(2, 2);
    for (const { posts } of road.rails) for (const p of posts) {
      expect(w.isFree(p.x, p.z, 0.22)).toBe(false);
      expect(w.groundHeight(p.x, p.z)).toBeCloseTo(p.y, 3);
    }
    expect(road.signs.filter(s => s.face === 'crown')).toHaveLength(2);
    expect(road.signs.filter(s => s.face === 'grade13')).toHaveLength(2);
    expect(roadsideReflectors(road).length).toBeGreaterThan(80);
    for (const geo of [hardware, film]) {
      expect(geo.getAttribute('uv').array.every(v => v >= 0 && v <= 1)).toBe(true);
      expect(geo.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  });
});
