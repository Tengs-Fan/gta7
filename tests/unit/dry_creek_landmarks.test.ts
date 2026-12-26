import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tinBand } from '../../src/render/country/farms';
import { grainBands, grainElevator, waterTower } from '../../src/render/country/grain';
import { PlacesKit } from '../../src/render/country/kit';
import { SIGN_GLOW } from '../../src/render/country/town';
import { world } from './helpers';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const W = world();
const { elevator: e, tower: t } = W.layout.country.places.town;
const kit = new PlacesKit();
const p = kit.place('dry-creek');
const tin = tinBand(kit.atlas);
const bands = vi.spyOn(kit.atlas, 'band');
grainElevator(p, e, tin, grainBands(kit), kit, SIGN_GLOW);
waterTower(p, t, kit);
const rows = bands.mock.calls.map(([height, , lit]) => ({ height, lit }));
bands.mockRestore();
const painted = new THREE.Mesh(p.painted.build());
const plain = new THREE.Mesh(kit.plainGeometry(p.plain));

const hit = (x: number, y: number, z: number, dx: number, dy: number, dz: number, meshes = [painted, plain]) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize()).intersectObjects(meshes)[0];

describe('Dry Creek landmarks', () => {
  it('fits the old two-landmark budget, with only the co-op lettering in the glow atlas', () => {
    expect((p.plain.indexCount + p.painted.indexCount) / 3).toBeLessThanOrEqual(3914);
    expect(rows.reduce((sum, row) => sum + row.height, 0)).toBeLessThanOrEqual(264 + 176 + 128 + 256);
    expect(rows.filter((row) => row.lit).map((row) => row.height)).toEqual([128]);
  });

  it('grounds the four round silos, timber leg and tank posts on every side', () => {
    for (const s of e.silos) for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24;
      const dx = Math.cos(a), dz = Math.sin(a);
      const x = s.x + e.r * dx, z = s.z + e.r * dz;
      const foot = hit(x + dx * 0.2, W.baseGround(x, z) + 0.005, z + dz * 0.2, -dx, 0, -dz, [painted]);
      // The chord of the 24-sided wall is at most 2.83 cm inside the collision circle.
      expect(Math.abs(foot!.distance - 0.2)).toBeLessThan(0.029);
      expect(foot!.face!.normal.dot(new THREE.Vector3(dx, 0, dz))).toBeGreaterThan(0.98);
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (e.leg.maxX + e.leg.minX + (e.leg.maxX - e.leg.minX) * dx) / 2;
      const z = (e.leg.maxZ + e.leg.minZ + (e.leg.maxZ - e.leg.minZ) * dz) / 2;
      expect(hit(x + dx, W.baseGround(x, z) + 0.005, z + dz, -dx, 0, -dz)!.distance).toBeCloseTo(0.9, 1);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const px = t.x + sx * t.legs, pz = t.z + sz * t.legs;
        expect(hit(px + dx, W.baseGround(px, pz) + 0.005, pz + dz, -dx, 0, -dz)!.distance).toBeCloseTo(0.78, 2);
      }
    }
  });

  it('closes the water tank from below as well as from above, out past the central riser', () => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = t.x + 0.9 * t.r * dx, z = t.z + 0.9 * t.r * dz;
      const floor = hit(x, 0, z, 0, 1, 0);
      expect(floor?.point.y).toBeGreaterThan(t.y0 - 2);
      expect(floor?.point.y).toBeLessThan(t.y0);
      expect(hit(x, 40, z, 0, -1, 0)?.point.y).toBeGreaterThan(t.y1);
    }
  });

  it('leaves the truck lane, the path through the tower and the air above both unobstructed', () => {
    const z = e.silos[0]!.z + e.r + 1.86;
    const x = (e.silos[0]!.x + e.silos[1]!.x) / 2;
    expect(hit(x, 0, z, 0, 1, 0)!.distance).toBeGreaterThan(5);
    for (const side of [-1, 0, 1]) {
      expect(hit(t.x + side, 0, t.z, 0, 1, 0)!.distance).toBeGreaterThan(4);
      expect(hit(t.x, 1.6, t.z + side, 1, 0, 0)?.distance ?? Infinity).toBeGreaterThan(t.r);
    }
    for (const g of [plain.geometry, painted.geometry]) {
      const pos = g.getAttribute('position');
      let leg = 0, tank = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getX(i) < e.leg.maxX + 1) leg = Math.max(leg, pos.getY(i));
        else tank = Math.max(tank, pos.getY(i));
      }
      expect(leg).toBeLessThanOrEqual(e.top);
      expect(tank).toBeLessThanOrEqual(t.y1 + 2.4);
    }
  });

  it('turns the seal toward Maple Causeway and the slogan toward the crossroads, both right-reading', () => {
    for (const [x, z, centre] of [[-720, -272, 183 / 1024], [-840, -268, 499 / 1024]]) {
      const a = Math.atan2(z - t.z, x - t.x);
      const dx = Math.cos(a), dz = Math.sin(a);
      const sample = (side: number) => hit(x + side * dz, 22, z - side * dx, -dx, 0, -dz, [painted])!.uv!.x;
      expect(sample(0)).toBeCloseTo(centre, 1);
      expect(sample(1)).toBeGreaterThan(sample(-1));
    }
  });

  it('reads the vertical name from both highway approaches and the horizontal fascia from the street', () => {
    const z = e.silos[0]!.z;
    for (const side of [-1, 1]) {
      const x = side < 0 ? e.silos[0]!.x - e.r : e.leg.maxX;
      const paint = (y: number, right: number) => hit(x + side * 5, y, z - side * right, -side, 0, 0, [painted])!.uv!;
      // The vertical lettering is packed sideways. U goes up and V goes left.
      expect(paint(23, 0).x).toBeGreaterThan(paint(11, 0).x);
      expect(paint(16, 1).y).toBeLessThan(paint(16, -1).y);
    }
    const sign = (x: number) => hit(x, e.height + 1.9, z + 12, 0, 0, -1, [painted])!.uv!.x;
    expect(sign(e.head.minX + 2)).toBeLessThan(0.1);
    expect(sign(e.head.maxX - 2)).toBeGreaterThan(0.9);
  });
});
