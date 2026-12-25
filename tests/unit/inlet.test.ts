import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { inletSurfaces } from '../../src/render/country/inlet';
import { CURB_H } from '../../src/world/constants';
import { harbourBuildings, harbourZone, QUAY } from '../../src/world/country/harbour';
import {
  GLASS_INLET, INLET_BOX, INLET_JUNCTIONS, INLET_ROADS, INLET_SLIPS, INLET_TREES,
  inletRoadDistance, inletShore, KILN_POINT, onInlet, SILOS, TIDEGLASS, WORKSHOPS,
} from '../../src/world/country/inlet';
import { rectContains, rectCX, rectCZ } from '../../src/world/layout';
import { laneX, laneZ } from '../../src/world/roads';
import { world } from './helpers';

const w = world();

describe('Kiln Point and Glass Inlet', () => {
  it('connects every lane to Coyote Pass in both directions and keeps curves driveable', () => {
    const roads = w.roads;
    const start = roads.lanes.find(l => l.line.name === 'Coyote Pass Road')!;
    const reachable = (lane: number) => {
      const seen = new Set([lane]);
      for (const k of seen) for (const t of roads.lanes[k]!.turns) if (t.legal) seen.add(t.to.id);
      return seen;
    };
    const from = reachable(start.id);
    const lanes = roads.lanes.filter(l => l.sx < INLET_BOX.maxX && Math.max(l.sz, l.ez) > QUAY.maxZ);
    expect(lanes).toHaveLength(2 * INLET_ROADS.reduce((n, r) => n + r.radii.length, 0));
    for (const l of lanes) {
      expect(from.has(l.id) && reachable(l.id).has(start.id)).toBe(true);
      expect(l.length).toBeGreaterThan(6);
      for (let t = 0; t <= l.length; t++) {
        const x = laneX(l, t), z = laneZ(l, t);
        expect(w.isOnRoad(x, z)).toBe(true);
        expect(w.groundHeight(x, z)).toBe(0);
        expect(w.isFree(x, z, 1.5)).toBe(true);
      }
    }
  });

  it('links both footways to the older six blocks and their crossings to the nearest lights', () => {
    const { nodes } = w.walk;
    const seen = new Set([w.walk.nearestNode(-2547.5, 208.5)]);
    for (const k of seen) for (const e of nodes[k]!.edges) seen.add(e.to);
    const crossings = new Set<number>();
    for (const n of nodes) {
      if (n.x >= INLET_BOX.maxX || n.z <= QUAY.maxZ) continue;
      expect(seen.has(n.id)).toBe(true);
      expect(n.edges.length).toBeGreaterThanOrEqual(2);
      for (const e of n.edges) {
        if (n.id > e.to) continue;
        const q = nodes[e.to]!;
        for (let i = 0; i <= e.length; i++) {
          const x = n.x + (q.x - n.x) * i / e.length, z = n.z + (q.z - n.z) * i / e.length;
          expect(w.isFree(x, z, 0.35)).toBe(true);
          if (!e.crosswalk) expect(w.groundHeight(x, z)).toBe(CURB_H);
        }
        if (!e.crosswalk) continue;
        expect(e.length).toBeCloseTo(15);
        expect(w.roads.nodes[e.roadNode]!.signal).toBe(true);
        crossings.add(e.roadNode);
      }
    }
    expect(crossings.size).toBe(INLET_JUNCTIONS.length);
  });

  it('keeps every address on dry land and both slipways over water', () => {
    for (const r of [...WORKSHOPS, ...harbourBuildings.filter(b => b.minZ > QUAY.maxZ)]) {
      for (const x of [r.minX, r.maxX]) for (const z of [r.minZ, r.maxZ]) {
        expect(onInlet(x, z), [x, z].join()).toBe(true);
        expect(inletRoadDistance(x, z)).toBeGreaterThan(8.1);
        expect(inletShore.dist(x, z)).toBeGreaterThan(1);
      }
      expect(w.isFree(rectCX(r), rectCZ(r), 0.2)).toBe(false);
    }
    for (const p of INLET_TREES) expect(w.groundHeight(p.x, p.z)).toBe(CURB_H);
    for (let i = 0; i < SILOS.count; i++) {
      const x = SILOS.x + (2 * i + 1 - SILOS.count) * SILOS.r;
      expect(w.isFree(x, SILOS.z + SILOS.r - 0.5, 0.2)).toBe(false);
      expect(w.isFree(x, SILOS.z + SILOS.r + 0.5, 0.2)).toBe(true);
    }
    expect(w.isFree(TIDEGLASS.x - TIDEGLASS.r - 1, TIDEGLASS.z, 0.3)).toBe(true);
    expect(w.isFree(TIDEGLASS.x - TIDEGLASS.r + 1, TIDEGLASS.z, 0.3)).toBe(false);
    expect(harbourZone(w.layout, -2712, 392)).toBe(KILN_POINT);
    expect(harbourZone(w.layout, -2712, 319)).toBe(GLASS_INLET);
    for (const dock of INLET_SLIPS) {
      expect(w.baseGround(rectCX(dock), dock.minZ + 2)).toBeLessThan(-3);
      expect(w.groundHeight(rectCX(dock), dock.minZ + 2)).toBeGreaterThan(0);
      expect(w.waterDepth(dock.minX - 3, dock.minZ + 2)).toBeGreaterThan(4);
      expect(onInlet(rectCX(dock), dock.maxZ)).toBe(true);
    }
  });

  it('draws one continuous street bed at zero and a raised pavement exactly over the walkable land', () => {
    const { base, pavement } = inletSurfaces();
    const material = new THREE.MeshBasicMaterial();
    const meshes = [new THREE.Mesh(base, material), new THREE.Mesh(pavement, material)];
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    let samples = 0;
    for (let x = INLET_BOX.minX + 2.6; x < INLET_BOX.maxX; x += 7) {
      for (let z = INLET_BOX.minZ + 2.3; z < INLET_BOX.maxZ; z += 7) {
        if (rectContains(QUAY, x, z) || inletShore.dist(x, z) < 0.01 || Math.abs(inletRoadDistance(x, z) - 5) < 0.03) continue;
        ray.ray.origin.set(x, 5, z);
        const hits = ray.intersectObjects(meshes, false);
        if (!onInlet(x, z)) {
          expect(hits.length).toBe(0);
          continue;
        }
        samples++;
        expect(hits.at(-1)?.point.y).toBeCloseTo(0, 5);
        expect(hits[0]?.point.y, [x, z].join()).toBeCloseTo(w.baseGround(x, z), 5);
      }
    }
    expect(samples).toBeGreaterThan(2000);
    for (const m of meshes) m.geometry.dispose();
    material.dispose();
  });
});
