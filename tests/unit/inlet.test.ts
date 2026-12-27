import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { inletSurfaces } from '../../src/render/country/inlet';
import { buildCoverMap, coverAt, COVER_NONE } from '../../src/render/rainCover';
import { GALLERY } from '../../src/world/country/tideglass';
import { CURB_H } from '../../src/world/constants';
import { harbourBuildings, harbourZone, QUAY } from '../../src/world/country/harbour';
import {
  FREIGHT, GANTRY, GLASS_GAP, GLASS_INLET, INLET_BOX, INLET_JUNCTIONS, INLET_ROADS, INLET_SLIPS, INLET_TREES,
  inletRoadDistance, inletShore, KILN_POINT, onInlet, SILOS, TIDEGLASS, WORKSHOPS, YARD_LANES,
} from '../../src/world/country/inlet';
import { rectContains, rectCX, rectCZ } from '../../src/world/layout';
import { laneX, laneZ } from '../../src/world/roads';
import { places } from '../../src/sim/activities/places';
import { completionRows } from '../../src/sim/completion';
import { parseSave, serialize } from '../../src/sim/progress';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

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
    const lanes = roads.lanes.filter(l => l.sx < INLET_BOX.maxX && Math.max(l.sz, l.ez) > QUAY.maxZ && Math.max(l.sz, l.ez) < INLET_BOX.maxZ);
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
    const seen = new Set([w.walk.nearestNode(-3315.5, 208.5)]);
    for (const k of seen) for (const e of nodes[k]!.edges) seen.add(e.to);
    const crossings = new Set<number>();
    for (const n of nodes) {
      if (!rectContains(INLET_BOX, n.x, n.z) || n.z <= QUAY.maxZ || n.z >= INLET_BOX.maxZ) continue;
      expect(seen.has(n.id)).toBe(true);
      expect(n.edges.length).toBeGreaterThanOrEqual(2);
      for (const e of n.edges) {
        if (n.id > e.to || nodes[e.to]!.z >= INLET_BOX.maxZ) continue;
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
    expect(w.isFree(TIDEGLASS.x - TIDEGLASS.r + 1, TIDEGLASS.z, 0.3)).toBe(true);
    expect(w.isFree(TIDEGLASS.x + TIDEGLASS.r, TIDEGLASS.z, 0.3)).toBe(false);
    expect(harbourZone(w.layout, -3480, 392)).toBe(KILN_POINT);
    expect(harbourZone(w.layout, -3480, 319)).toBe(GLASS_INLET);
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


describe('Inside Passage at Tideglass', () => {
  const { x, z, r } = TIDEGLASS;

  it('walks across the threshold, stops at the glass and returns to the plaza through the same doors', () => {
    const sim = makeSim({ police: false });
    teleport(sim, x - r - 3, z);
    const walk = (direction: number) => input({ moveZ: 1, cameraYaw: direction * Math.PI / 2 });
    step(sim, 4.8, walk(1));
    expect(sim.player.pos.y).toBeCloseTo(CURB_H, 2);
    expect(sim.player.pos.x).toBeGreaterThan(x - GALLERY.screen - 0.6);
    expect(sim.player.pos.x).toBeLessThanOrEqual(x - GALLERY.screen);
    step(sim, 5, walk(-1));
    expect(sim.player.pos.x).toBeLessThan(x - r - 1);
  });

  it('keeps the full viewing ring open and the walls, glass and entrance posts solid', () => {
    const { screen, wall, post } = GALLERY;
    for (let i = 0; i < 240; i++) {
      const a = i * Math.PI / 120;
      const pass = (radius: number) => w.isFree(x - radius * Math.cos(a), z + radius * Math.sin(a), 0.35);
      expect(pass(screen)).toBe(false);
      for (const radius of [screen + 0.7, 19, wall - 0.8]) expect(pass(radius)).toBe(true);
      if (Math.cos(a) < 0.99) expect(pass(r)).toBe(false);
    }
    for (const side of [-1, 1]) expect(w.isFree(x - post.distance, z + side * post.offset, 0.2)).toBe(false);
    expect(w.isFree(x - post.distance, z, 0.35)).toBe(true);
    expect(w.isFree(x - post.distance, z, 0.84)).toBe(false);
  });

  it('keeps the floor, shops, studios and silos dry but leaves the open pavement and seawater in rain', () => {
    const m = buildCoverMap(w);
    for (let i = 0; i < 60; i++) {
      const a = i * Math.PI / 30;
      expect(coverAt(m, x - 22 * Math.cos(a), z + 22 * Math.sin(a))).toBeGreaterThan(GALLERY.ceiling);
      expect(coverAt(m, x - 31 * Math.cos(a), z + 31 * Math.sin(a))).toBe(COVER_NONE);
    }
    for (const b of [...WORKSHOPS, ...harbourBuildings]) expect(coverAt(m, rectCX(b), rectCZ(b))).toBeGreaterThan(5);
    expect(coverAt(m, SILOS.x, SILOS.z)).toBe(32);
    expect(coverAt(m, -3480, 319)).toBe(COVER_NONE);
  });
});

describe('Glass Gap on Cedar Street', () => {
  // Drive the full approach from the junction with Pacific Way, then brake only once all four wheels are back down.
  const cross = (kind: 'sports' | 'sportbike' | 'compact', offset: number, saved: number[] = []) => {
    const sim = makeSim({ world: w, ambient: false, police: false, serviceVehicles: false });
    sim.progress.stunts = [...saved];
    const v = sim.spawnVehicle(kind, GLASS_GAP.x + offset, 116, 0);
    placeInCar(sim, v);
    const before = sim.progress.money;
    let speed = 0, launch = 0, land = 0;
    for (let t = 0; t < 14 * 60; t++) {
      const air = v.airborne;
      sim.update(1 / 60, input(land ? { brake: 1 } : { throttle: 1 }));
      if (!air && v.airborne) {
        speed = v.speed * 3.6;
        launch = v.pos.z;
      }
      if (air && !v.airborne) land = v.pos.z;
      if (v.inWater || (land && v.speed < 0.2)) break;
    }
    expect(launch).toBeCloseTo(GLASS_GAP.z + GLASS_GAP.length / 2, -1);
    return { sim, v, speed, launch, land, bonus: sim.progress.money - before };
  };

  it('keeps both marked lines clear under the gantry, across the landing and between the studios', () => {
    const { x, z, half } = GANTRY;
    for (const d of [-1, 1]) {
      expect(w.isFree(x + d * half, z, 0.3)).toBe(false);
      for (const lane of YARD_LANES) {
        const along = lane.maxZ - lane.minZ > lane.maxX - lane.minX;
        const length = along ? lane.maxZ - lane.minZ : lane.maxX - lane.minX;
        for (let i = 0; i <= length; i++) {
          const px = along ? rectCX(lane) + d * 1.6 : lane.minX + i;
          const pz = along ? lane.minZ + i : rectCZ(lane) + d * 1.6;
          expect(w.isFree(px, pz, 1.08), [px, pz].join()).toBe(true);
        }
      }
    }
    for (const b of FREIGHT) {
      expect(w.baseGround(rectCX(b), rectCZ(b))).toBe(CURB_H);
      expect(w.isFree(rectCX(b), rectCZ(b), 0.2)).toBe(false);
    }
    expect(places(w).crane.minX).toBeGreaterThan(w.bounds.landMinX);
  });

  it('clears the channel from either lane with room to brake and pays once across a save', () => {
    const gap = w.layout.ramps.find(r => r.gap)!;
    expect(gap.id).toBeGreaterThan(5);
    const first = cross('sports', -2.4);
    expect(first.speed).toBeGreaterThan(150);
    expect(first.land - first.launch).toBeGreaterThan(65);
    expect(first.v.inWater).toBe(false);
    expect(first.v.speed).toBeLessThan(0.2);
    expect(first.v.pos.z).toBeLessThan(440);
    expect(first.bonus).toBeGreaterThan(1000);
    const save = parseSave(serialize(first.sim.progress, [], 0, 12, 1))!;
    expect(save.stunts).toEqual([gap.id]);
    const again = cross('sportbike', 2.4, save.stunts);
    expect(again.land - again.launch).toBeGreaterThan(gap.gap!.distance);
    expect(again.v.inWater).toBe(false);
    expect(again.v.speed).toBeLessThan(0.2);
    expect(again.bonus).toBe(0);
    expect(again.sim.progress.stunts).toEqual([gap.id]);
  });

  it('counts a dry landing only, and keeps the full completion credit of older saves', () => {
    const short = cross('compact', 0);
    expect(short.speed).toBeLessThan(140);
    expect(short.v.inWater).toBe(true);
    expect(short.sim.progress.stunts).toEqual([]);
    expect(short.bonus).toBe(0);
    const { sim } = short;
    const row = () => completionRows(sim, sim.players[0]!).find(r => r.id === 'stunts');
    const jumps = w.layout.ramps.filter(r => r.stunt).map(r => r.id);
    expect(jumps).toHaveLength(7);
    expect(jumps.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5]);
    for (const ids of [jumps.slice(0, 6), jumps.slice(1), jumps]) {
      sim.progress.stunts = ids;
      expect(row()).toMatchObject({ done: 6, total: 6 });
    }
  });
});
