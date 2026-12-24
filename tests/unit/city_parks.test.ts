import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { LodMesh } from '../../src/render/city/kitLod';
import { groundPlan, lineDist, offLawn, parkAt, parkMapData, parkPlan, PARK_STEP, PIT } from '../../src/render/city/parkMap';
import { promenadePlan } from '../../src/render/city/promenade';
import { louYardRect, louYardThings } from '../../src/render/city/louYard';
import { DressingRules, footprint } from '../../src/render/dressing';
import { localX, localZ } from '../../src/world/frame';
import { rectContains } from '../../src/world/layout';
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
  it('lays out the three parks, Civic Plaza and the cemetery side by side in one map', () => {
    expect(plan.map((a) => a.zone).sort()).toEqual(['Azura Park', 'Civic Plaza', 'Hillcrest Green', 'Southgate Square']);
    expect(groundPlan(L).slice(0, plan.length)).toMatchObject(plan);
    const { w, h } = groundPlan(L)[0]!.map;
    const boxes = groundPlan(L).map((a) => ({ x0: a.u, z0: a.v, x1: a.u + Math.ceil((a.box.maxX - a.box.minX + 2) / PARK_STEP), z1: a.v + Math.ceil((a.box.maxZ - a.box.minZ + 2) / PARK_STEP) }));
    for (const [i, a] of boxes.entries()) {
      expect(a.x1).toBeLessThanOrEqual(w);
      expect(a.z1).toBeLessThanOrEqual(h);
      for (const b of boxes.slice(i + 1)) expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0).toBe(true);
    }
    expect(parkMapData(L).length).toBe(w * h * 4);
  });

  it('lays gravel down the cemetery\'s paths and to its vaults, none on a grave or a trunk', () => {
    const cem = groundPlan(L).at(-1)!;
    expect(cem.zone).toBe('Eternal Palms Cemetery');
    for (const p of cem.paths) expect(parkAt(L, (p[0]![0] + p[1]![0]) / 2, (p[0]![1] + p[1]![1]) / 2)![1]).toBeGreaterThan(200);
    for (const q of [...cem.graves!, ...cem.trees]) expect(parkAt(L, q.x, q.z)![1], `${q.x.toFixed(1)}, ${q.z.toFixed(1)}`).toBeLessThan(128);
    expect(cem.graves!.length).toBe(140);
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

  it('draws only the flowers near the camera whole, none of them twice, and none out of sight', () => {
    const of = (name: string) => {
      const out: THREE.Mesh[] = [];
      view.group.traverse((o) => void (o.name === name && out.push(o as THREE.Mesh)));
      return out;
    };
    const flowers = of('park-flowers');
    expect(flowers.length).toBe(1);
    const geo = flowers[0]!.geometry;
    const plants = () => of('park-plants') as THREE.InstancedMesh[];
    const near = () => plants().reduce((n, m) => n + m.count, 0);
    const cost = () => plants().reduce((n, m) => n + (m.count * (m.geometry.index?.count ?? m.geometry.getAttribute('position').count)) / 3, 0);
    view.detail(1e5, 1e5);
    expect(near()).toBe(0);
    expect(geo.drawRange.count).toBe(0);
    const spots = [
      ...plan.map((a) => ({ name: a.zone, x: (a.beds[0]!.line[0]![0] + a.beds[0]!.line[1]![0]) / 2, z: (a.beds[0]!.line[0]![1] + a.beds[0]!.line[1]![1]) / 2 })),
      ...[...new Set(promenadePlan(W).panels.map((p) => p.strip))].filter((s) => promenadePlan(W).panels.filter((q) => q.strip === s && q.kind === 'tree').length > 3).map((s, k) => {
        const p = promenadePlan(W).panels.filter((q) => q.strip === s && q.kind === 'tree')[3]!;
        return { name: `promenade ${k}`, ...p.band.at((p.band.to - p.band.from) / 2, (p.band.near + p.band.far) / 2) };
      }),
    ];
    const pos = geo.getAttribute('position');
    const m = new THREE.Matrix4();
    for (const a of spots) {
      view.detail(a.x, a.z);
      const far = geo.drawRange.count / 3;
      console.log(a.name, 'far', far, 'plants near', near(), 'their triangles', cost());
      expect(near(), a.name).toBeGreaterThan(20);
      expect(far, a.name).toBeGreaterThan(0);
      expect(far, a.name).toBeLessThan(130000);
      expect(cost(), a.name).toBeLessThan(260000);
      // A plant's far version has its tip straight over its root.
      const drawn = new Set<string>();
      for (let i = 0; i < geo.drawRange.count; i++) drawn.add(`${pos.getX(geo.index!.getX(i)).toFixed(3)},${pos.getZ(geo.index!.getX(i)).toFixed(3)}`);
      let twice = 0;
      for (const q of plants().slice(0, -1)) for (let i = 0; i < q.count; i++) {
        q.getMatrixAt(i, m);
        if (drawn.has(`${m.elements[12]!.toFixed(3)},${m.elements[14]!.toFixed(3)}`)) twice++;
      }
      expect(twice, a.name).toBe(0);
    }
  });
});

describe('the promenade', () => {
  it('is planted and railed on dry ground, clear of the walks, the ramps and every prop but its trees', () => {
    const { panels, racks, rails } = promenadePlan(W);
    const rules = new DressingRules(W);
    console.log('panels', panels.length, 'racks', racks.length, 'rails', rails.length);
    expect(panels.filter((p) => p.kind === 'tree').length).toBeGreaterThan(20);
    expect(panels.filter((p) => p.kind === 'lawn').length).toBeGreaterThan(20);
    expect(racks.length).toBeGreaterThan(5);
    expect(rails.length).toBeGreaterThan(200);
    for (const { band } of panels) for (const f of [0, 0.5, 1]) for (const d of [band.near, band.far]) {
      const { x, z } = band.at((band.to - band.from) * f, d);
      const why = rules.violation({ x, z, rot: 0, hx: 0.1, hz: 0.1, back: false });
      if (why) expect(why).toMatch(/^prop \d+ tree$/);
      expect(W.isOnRoad(x, z)).toBe(false);
      expect(W.waterDepth(x, z)).toBeLessThan(0);
    }
    for (const [a, b] of rails) {
      const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
      expect(W.waterDepth(x, z)).toBeLessThan(0);
      for (const r of L.ramps) expect(Math.hypot(r.x - x, r.z - z)).toBeGreaterThan(8);
    }
  });
});

describe('the lanterns', () => {
  it('stand by the paths of every park, on the plaza and along the promenade, solid, out of the way of walkers, spawns, beds and trees', () => {
    const rules = new DressingRules(W);
    for (const a of plan) {
      // A park's box, beds and paths are in its own frame, which a street plan may turn; the lamps are in the world's.
      const local = (p: { x: number; z: number }) => [localX(a.frame, p.x, p.z), localZ(a.frame, p.x, p.z)] as const;
      const own = W.parkLamps.filter((p) => rectContains(a.box, ...local(p)));
      expect(own.length, a.zone).toBeGreaterThanOrEqual(8);
      for (const p of own) {
        const [x, z] = local(p);
        for (const b of a.beds) expect(lineDist(b.line, x, z), `${a.zone} ${p.x}, ${p.z}`).toBeGreaterThan(b.half);
        for (const q of a.paths) expect(lineDist(q, x, z), `${a.zone} ${p.x}, ${p.z}`).toBeGreaterThan(1.05);
        for (const it of view.parkThings) expect(Math.hypot(it.x - p.x, it.z - p.z)).toBeGreaterThan(1.2);
      }
    }
    expect(W.parkLamps.filter((p) => p.on === 'quay').length).toBeGreaterThan(22);
    for (const p of W.parkLamps) {
      // Its own mark is the only thing the rules find where it stands.
      expect(rules.violation({ x: p.x, z: p.z, rot: 0, hx: 0.1, hz: 0.1, back: false }), `${p.x}, ${p.z}`).toBe('park lamp');
      expect(W.isFree(p.x, p.z, 0.05)).toBe(false);
    }
  });
});

describe("Lou's yard", () => {
  it('has its tyres, drums and pallets clear of the car bay, the marker, the walks and the garage itself', () => {
    const things = louYardThings(W);
    const lou = L.pois.find((p) => p.id === 'lou')!;
    const garage = L.garages.find((g) => g.poi === 'lou')!.rect;
    const yard = louYardRect(W);
    const rules = new DressingRules(W);
    console.log("Lou's yard", things.map((t) => t.kind).join(' '));
    for (const kind of ['tyres', 'tyrerack', 'drum', 'pallets']) expect(things.some((t) => t.kind === kind), kind).toBe(true);
    expect(things.length).toBeGreaterThan(14);
    for (const t of things) {
      expect([null, 'garage lou']).toContain(rules.violation(t));
      const pts = footprint(t);
      for (const [x, z] of pts) {
        expect(rectContains(garage, x, z, -0.02), `${t.kind} ${t.x}, ${t.z}`).toBe(false);
        expect(rectContains(yard, x, z, 0.2), `${t.kind} ${t.x}, ${t.z}`).toBe(true);
        // The way in to the bay, from the street, and room to talk by the marker.
        expect(x > lou.bay!.minX - 1 && x < lou.bay!.maxX + 1 && z < garage.maxZ).toBe(false);
        expect(Math.hypot(x - lou.x, z - lou.z)).toBeGreaterThan(6);
      }
    }
    // Nothing through anything else.
    things.forEach((a, i) => { for (const b of things.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.kind} ${b.kind}`).toBeGreaterThan(0.55); });
  });
});
