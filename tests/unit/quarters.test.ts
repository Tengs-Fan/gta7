// The Lakefront's rows of narrow brick houses (src/world/gables.ts) and its old distillery (src/world/distillery.ts).

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { CityView } from '../../src/render/city';
import { STREET_TEXTURES } from '../../src/render/city/streetFacade';
import { openEnds } from '../../src/render/city/ghostSigns';
import { partyWalls } from '../../src/world/backs';
import { CURB_H } from '../../src/world/constants';
import { BARREL, CHIMNEY } from '../../src/world/distillery';
import { toWorld } from '../../src/world/frame';
import { BOUND_HIGH, gardenOf } from '../../src/world/gables';
import { missionSpots } from '../../src/sim/missions/spots';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const W = new StaticWorld(undefined, lakePlan());
const L = W.layout;
const houses = L.buildings.filter((b) => b.gabled);

describe('the narrow houses', () => {
  it('are many, and no two neighbours the same', () => {
    expect(houses.length).toBeGreaterThan(120);
    for (const [i, b] of houses.entries()) {
      const a = houses[i - 1];
      if (!a || a.parcel!.block !== b.parcel!.block) continue;
      const look = (h: typeof b) => [h.gabled!.form, h.gabled!.wall, h.gabled!.painted].join();
      expect(look(a)).not.toBe(look(b));
      expect(a.gabled!.painted && b.gabled!.painted).toBe(false);
    }
  });

  it('are brick, but for one in six at most', () => {
    expect(houses.filter((b) => b.gabled!.painted).length).toBeLessThanOrEqual(houses.length / 6);
  });

  it('have shops on the market street alone', () => {
    const market = new Set(L.plan.quarters!.filter((q) => q.market).map((q) => L.cells[q.bj * L.n + q.bi]!.id));
    const shops = houses.filter((b) => b.gabled!.shop);
    expect(shops.length).toBeGreaterThan(15);
    for (const b of shops) expect(market.has(b.parcel!.block)).toBe(true);
  });

  it('let one in to every front door, whatever bounds the garden', () => {
    const bounds = new Set<string>();
    for (const b of houses) {
      const g = gardenOf(b);
      expect(g === null).toBe(b.gabled!.shop);
      if (!g || g.bound === 'open') continue;
      bounds.add(g.bound);
      // The two lines along the pavement leave a gap of a path's width.
      const [p, q] = [g.lines[0]!, g.lines[1]!];
      if (g.lines.length === 3) expect(Math.hypot(q[0] - p[2], q[1] - p[3])).toBeCloseTo(1.56, 2);
      expect(BOUND_HIGH[g.bound]).toBeLessThan(1);
    }
    expect([...bounds].sort()).toEqual(['brick', 'hedge', 'iron']);
  });

  it('leave Westside a car park between them, where the Nightjar stands', () => {
    const spot = missionSpots(W).repoCar;
    expect(W.zoneName(spot.x, spot.z)).toBe('Westside');
    const { x, z } = L.plan.quarters!.find((q) => q.lot)!.lot!;
    expect(Math.hypot(spot.x - x, spot.z - z)).toBeLessThan(15);
    expect(L.props.filter((p) => p.kind === 'lamp' && Math.hypot(p.x - x, p.z - z) < 14)).toHaveLength(1);
    // From its bay out to the street.
    expect(W.roads.nearestLane(x, z).dist).toBeLessThan(25);
  });

  it('carry two old advertisements, on free ends', () => {
    const ends = [...openEnds(L, partyWalls(L)).values()].flat();
    expect(ends.length).toBeGreaterThan(8);
    expect(ends.filter((e) => e.advert).length).toBe(2);
  });
});

describe('the old distillery', () => {
  const d = L.distillery!;

  it('keeps the solid chimney and barrels visible without the paving texture', async () => {
    await loadAssetsFromDisk({ filter: e => STREET_TEXTURES.includes(e.id) });
    try {
      const city = new CityView(W);
      const paving = city.group.getObjectByName('setts') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(paving.material.map).toBeNull();
      const chimney = toWorld(d.frame, d.chimney.x, d.chimney.z);
      const ray = new THREE.Raycaster(new THREE.Vector3(chimney.x - 4, 15, chimney.z), new THREE.Vector3(1, 0, 0), 1, 4);
      expect(ray.intersectObject(city.group).length).toBeGreaterThan(0);
      const [x, z] = d.barrels[0]!;
      const barrel = toWorld(d.frame, x, z);
      ray.ray.origin.set(barrel.x, 1.82, barrel.z);
      ray.ray.direction.set(0, -1, 0);
      ray.near = 0;
      const [lid] = ray.intersectObject(city.group);
      expect(lid!.point.y).toBeCloseTo(CURB_H + BARREL.h - 0.03, 2); // The lid sits inside the top hoop.
    } finally {
      unloadAssets();
    }
  });
  const free = (x: number, z: number, r: number) => {
    const p = toWorld(d.frame, x, z);
    return W.isFree(p.x, p.z, r);
  };

  it('can be walked from end to end, and out to the river', () => {
    const mid = (d.lane.minX + d.lane.maxX) / 2;
    const gap = mid + 0.725;
    for (let z = d.lane.minZ - 1; z <= d.lane.maxZ + 1; z += 0.25) expect(free(gap, z, 0.3), `lane at ${z}`).toBe(true);
    const yard = d.ways[0]!;
    const zs = d.bollards.slice(-2).map(([, z]) => z);
    for (let x = mid; x <= yard.maxX + 1; x += 0.25) expect(free(x, (zs[0]! + zs[1]!) / 2, 0.3), `yard at ${x}`).toBe(true);
  });

  it('lets no car in: no way past the bollards is 1.7 m wide', () => {
    const { lane, ways } = d;
    const rows = [d.bollards.filter(([, z]) => z < lane.minZ + 1).map(([x]) => x), d.bollards.filter(([x, z]) => x < lane.maxX && z > lane.maxZ - 1).map(([x]) => x), d.bollards.filter(([x]) => x > lane.maxX).map(([, z]) => z)];
    const walls = [[lane.minX, lane.maxX], [lane.minX, lane.maxX], [ways[0]!.minZ, ways[0]!.maxZ]] as const;
    for (const [i, row] of rows.entries()) {
      const at = [walls[i]![0], ...row.sort((a, b) => a - b), walls[i]![1]];
      for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]!).toBeLessThan(1.7);
    }
  });

  it('has five sheds and a chimney over them all', () => {
    const sheds = L.buildings.filter((b) => b.shed);
    expect(sheds.length).toBe(5);
    for (const b of sheds) expect(b.height + b.shed!.rise).toBeLessThan(CHIMNEY.high - 10);
  });
});
