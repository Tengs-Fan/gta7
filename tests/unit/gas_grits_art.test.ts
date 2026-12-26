import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { gasGrits, serviceMarkings, serviceSpill } from '../../src/render/country/gasGrits';
import { DIRT_Y, PlacesKit } from '../../src/render/country/kit';
import { pumpGeometry, SIGN_GLOW } from '../../src/render/country/town';
import { GeoBuilder } from '../../src/render/geo';
import { SERVICE_PAD } from '../../src/world/country/gasGrits';
import { rectCX, rectCZ } from '../../src/world/layout';
import { world } from './helpers';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const w = world();
const { town } = w.layout.country.places;
const x = rectCX(SERVICE_PAD), z = rectCZ(SERVICE_PAD);
const kit = new PlacesKit();
const p = kit.place('dry-creek');
const bands = vi.spyOn(kit.atlas, 'band');
gasGrits(kit, p, town, SIGN_GLOW);
const rows = bands.mock.calls.map(([height, , lit]) => ({ height, lit }));
bands.mockRestore();
const signs = new THREE.Mesh(p.painted.build());
const canopy = [signs, new THREE.Mesh(kit.plainGeometry(p.plain))];
const yellow = new GeoBuilder(false);
serviceMarkings(yellow);
const paint = new THREE.Mesh(yellow.build());

const hit = (x: number, y: number, z: number, dx: number, dy: number, dz: number, meshes = canopy) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz)).intersectObjects(meshes)[0];
const mark = (x: number, z: number) => hit(x, 1, z, 0, -1, 0, [paint]);

describe('Gas & Grits service bay', () => {
  it('paints the actual service rectangle on the forecourt, with a clear mouth and two inward chevrons each way', () => {
    const { minX, maxX, minZ, maxZ } = SERVICE_PAD;
    paint.geometry.computeBoundingBox();
    const { min, max } = paint.geometry.boundingBox!;
    expect(min.x).toBeCloseTo(minX);
    expect(max.x).toBeCloseTo(maxX);
    expect(min.z).toBeGreaterThan(town.lots[0].minZ);
    expect(max.z).toBeLessThan(town.lots[0].maxZ);
    expect(min.y).toBeGreaterThan(DIRT_Y);
    expect(max.y).toBeLessThan(DIRT_Y + 0.01);
    const n = paint.geometry.getAttribute('normal');
    expect(Array.from({ length: n.count }, (_, i) => n.getY(i)).every((ny) => ny > 0.99)).toBe(true);
    expect(mark(x, z)).toBeDefined();
    for (const s of [-1, 1]) {
      const edge = s < 0 ? minZ : maxZ;
      for (const u of [minX + 0.12, maxX - 0.12]) {
        expect(mark(u, edge - s * 0.12)).toBeDefined();
        expect(mark(u, edge + s * 0.12)).toBeUndefined();
      }
      expect(mark(x, edge)).toBeUndefined();
      const starts = (u: number) => {
        const samples = Array.from({ length: 80 }, (_, i) => !!mark(u, edge + s * i / 20));
        return samples.flatMap((on, i) => on && !samples[i - 1] ? [i] : []);
      };
      const tips = starts(x);
      expect(tips).toHaveLength(2);
      for (const u of [x - 1.2, x + 1.2]) {
        const ends = starts(u);
        expect(ends).toHaveLength(2);
        for (let i = 0; i < 2; i++) expect(ends[i]).toBeGreaterThan(tips[i]);
      }
    }
  });

  it('faces the same lettering out to both approaches and both ends of the lane within the old lit atlas space', () => {
    expect(rows.reduce((sum, row) => sum + row.height, 0)).toBeLessThanOrEqual(96 + 48);
    expect(rows.some((r) => r.lit)).toBe(true);
    const mid = hit(x, 5.68, z + 20, 0, 0, -1)!.uv!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const line = dz ? z : town.canopy.maxZ - 2.8;
      const at = (right: number) => hit(x + dx * 20 + dz * right, 5.68, line + dz * 20 - dx * right, -dx, 0, -dz)!;
      expect(at(0).object).toBe(signs);
      expect(at(0).uv!.distanceTo(mid)).toBeLessThan(1e-5);
      expect(at(-1).uv!.x).toBeLessThan(mid.x);
      expect(at(1).uv!.x).toBeGreaterThan(mid.x);
      if (dz) expect(hit(x, 7.1, z + dz * 20, 0, 0, -dz)?.object).toBe(signs);
      if (dx) {
        // From a driver's eye on Maple, beside the diner or on the opposite approach.
        // A lightbox halfway along the end of the canopy disappeared behind the diner here.
        const target = at(0).point;
        expect(w.lineOfSight(x + dx * 35, 1.35, -268 - dx * 2, target.x, target.y, target.z)).toBe(true);
      }
    }
  });

  it('leaves a clear approach from the kiosk and the street, including room to walk around a stopped car', () => {
    for (let u = SERVICE_PAD.minX - 1; u <= SERVICE_PAD.maxX + 1; u += 0.5) {
      for (const h of [0.2, 1.65, 3.7, 4.65]) expect(hit(u, h, z - 14, 0, 0, 1)).toBeUndefined();
      expect(hit(u, 0, z, 0, 1, 0)?.point.y).toBeGreaterThan(4.65);
    }
  });

  it('lights the stencil only on nearby nights, fading to zero at the edges without a texture or a depth write', () => {
    const add = vi.fn<CountryView['add']>();
    const update = serviceSpill({ add });
    expect(add).toHaveBeenCalledOnce();
    const [floor, light] = add.mock.calls[0];
    expect(light).toMatchObject({ map: null, transparent: true, depthWrite: false, depthTest: true, visible: false });
    const pos = floor.getAttribute('position'), rgb = floor.getAttribute('color');
    const centre: number[] = [], rim: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const dx = Math.abs(x - pos.getX(i)), dz = Math.abs(z - pos.getZ(i));
      if (dx <= 3 && dz <= 4) centre.push(rgb.getX(i));
      if (dx >= 16 || dz >= 11) rim.push(rgb.getX(i));
    }
    expect(centre.length).toBeGreaterThan(0);
    expect(Math.min(...centre)).toBeGreaterThan(0.6);
    expect(Math.max(...rim)).toBeCloseTo(0);
    const car = { x, y: 2, z };
    update(1, car);
    expect(light.visible).toBe(true);
    update(0, car);
    expect(light.visible).toBe(false);
    update(1, { ...car, x: x + 110 });
    expect(light.visible).toBe(false);
  });

  it('keeps the working pump in its breakable collider with no daylight between its cabinet, meter and head', () => {
    const pump = new THREE.Mesh(pumpGeometry());
    const bounds = pump.geometry.boundingBox!;
    for (const id of town.pumps) {
      const prop = w.layout.props[id];
      const c = w.grid.colliders[w.propColliders[id]];
      const box = bounds.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(prop.rot).setPosition(prop.x, prop.y, prop.z));
      const collider = new THREE.Box3(new THREE.Vector3(c.minX, c.y0, c.minZ), new THREE.Vector3(c.maxX, c.y1, c.maxZ));
      expect(c.breakable && collider.expandByScalar(1e-6).containsBox(box)).toBe(true);
    }
    for (const s of [-1, 1]) for (let y = 0.17; y < 1.86; y += 0.02) {
      expect(hit(0, y, s, 0, 0, -s, [pump])?.distance).toBeLessThan(0.81);
    }
  });
});
