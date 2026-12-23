import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { LodMesh } from '../../src/render/city/kitLod';
import { offLawn, parkAt, parkMapData, parkPlan, PARK_MAP, PARK_STEP, PIT } from '../../src/render/city/parkMap';
import { DressingRules } from '../../src/render/dressing';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const W = world();
const L = W.layout;
const plan = parkPlan(L);
const view = new CityView(W, 256);

describe('the parks', () => {
  it('lays out the three parks and Civic Plaza side by side in one map', () => {
    expect(plan.map((a) => a.zone).sort()).toEqual(['Azura Park', 'Civic Plaza', 'Hillcrest Green', 'Southgate Square']);
    const boxes = plan.map((a) => ({ x0: a.u, z0: a.v, x1: a.u + Math.ceil((a.box.maxX - a.box.minX + 2) / PARK_STEP), z1: a.v + Math.ceil((a.box.maxZ - a.box.minZ + 2) / PARK_STEP) }));
    for (const [i, a] of boxes.entries()) {
      expect(Math.max(a.x1, a.z1)).toBeLessThanOrEqual(PARK_MAP);
      for (const b of boxes.slice(i + 1)) expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0).toBe(true);
    }
    expect(parkMapData(L).length).toBe(PARK_MAP * PARK_MAP * 4);
  });

  it('keeps the paving where the layout has it, and the gravel off every trunk', () => {
    for (const a of plan.filter((q) => !q.square)) {
      for (const g of L.ground.filter((q) => q.kind === 'plaza' && q.rect.minX >= a.box.minX && q.rect.maxX <= a.box.maxX && q.rect.minZ >= a.box.minZ && q.rect.maxZ <= a.box.maxZ)) {
        expect(parkAt(L, (g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2)![0]).toBe(255);
      }
      expect(a.paths.length).toBeGreaterThanOrEqual(2);
      for (const t of a.trees) expect(parkAt(L, t.x, t.z)![1], `${a.zone} tree ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`).toBeLessThan(128);
      expect(a.pit).not.toBeNull();
      expect(offLawn(L, a.pit!.x, a.pit!.z)).toBe(true);
    }
  });

  it('furnishes each park, clear of the walks, the spawns and every prop', () => {
    const rules = new DressingRules(W);
    for (const it of view.parkThings) expect(rules.violation(it)).toBeNull();
    for (const a of plan) {
      const own = view.parkThings.filter((q) => q.x > a.box.minX && q.x < a.box.maxX && q.z > a.box.minZ && q.z < a.box.maxZ);
      console.log(a.zone, own.length, a.pit ? own.filter((q) => Math.hypot(q.x - a.pit!.x, q.z - a.pit!.z) < PIT).length : '');
      expect(own.length, a.zone).toBeGreaterThanOrEqual(6);
      if (a.pit) expect(own.filter((q) => Math.hypot(q.x - a.pit!.x, q.z - a.pit!.z) < PIT).length, `${a.zone} playground`).toBeGreaterThanOrEqual(4);
    }
  });

  it('draws the playgrounds and tables far off for a fraction of what they cost close by', () => {
    const meshes: LodMesh[] = [];
    view.group.traverse((o) => void (o.name === 'park-things' && meshes.push(o as LodMesh)));
    expect(meshes.length).toBeGreaterThan(0);
    const count = () => meshes.reduce((n, m) => n + Math.min(m.geometry.drawRange.count, m.geometry.index!.count) / 3, 0);
    const whole = count();
    for (const m of meshes) m.update(1e5, 1e5, 100);
    expect(count()).toBeLessThan(whole * 0.55);
  });

  it('draws only the flowers near the camera whole, and none of them twice', () => {
    const of = (name: string) => {
      const out: THREE.Mesh[] = [];
      view.group.traverse((o) => void (o.name === name && out.push(o as THREE.Mesh)));
      return out;
    };
    // Nine triangles stand for a plant far off, twelve at most for a stretch of hedge.
    const far = () => of('park-flowers').reduce((n, m) => n + Math.min(m.geometry.drawRange.count, m.geometry.index!.count) / 3, 0);
    const near = () => (of('park-plants') as THREE.InstancedMesh[]).reduce((n, m) => n + m.count, 0);
    const cost = () => (of('park-plants') as THREE.InstancedMesh[]).reduce((n, m) => n + (m.count * (m.geometry.index?.count ?? m.geometry.getAttribute('position').count)) / 3, 0);
    view.detail(1e5, 1e5);
    const all = far();
    expect(near()).toBe(0);
    expect(all).toBeLessThan(130000);
    for (const a of plan) {
      const [[x0, z0], [x1, z1]] = [a.beds[0]!.line[0]!, a.beds[0]!.line[1]!];
      view.detail((x0 + x1) / 2, (z0 + z1) / 2);
      console.log(a.zone, all, 'far', far(), 'plants near', near(), 'their triangles', cost());
      expect(near(), a.zone).toBeGreaterThan(20);
      expect(far(), a.zone).toBeLessThan(all);
      expect(far() + near() * 9, a.zone).toBeLessThanOrEqual(all + near());
      expect(cost(), a.zone).toBeLessThan(260000);
    }
  });
});
