import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { westSurfaces } from '../../src/render/country/westCity';
import { Sim } from '../../src/sim/sim';
import { mapPlaces, streetRuns } from '../../src/ui/cityMap';
import { Exploration } from '../../src/ui/exploration';
import { regionName } from '../../src/ui/hud';
import { gpsRoute } from '../../src/ui/mapRender';
import { CURB_H } from '../../src/world/constants';
import {
  SOUTHBANK, WEST_BLOCKS, WEST_BOX, YARD_STREETS, WEST_JUNCTIONS, WEST_PARKING, WEST_ROADS, onWestCity, westShore,
} from '../../src/world/country/westCity';
import { alderGround, onAlderSand } from '../../src/world/country/alderBeach';
import { ALDER_BATHS, BREAKER_POINT, EAST_WHARF } from '../../src/world/country/southPlaces';
import { MARKET } from '../../src/world/country/westPlaza';
import { onSouthLookout, SEAWALL_LENGTH, SEAWALL_LINE, SEAWALL_WALK } from '../../src/world/country/westSeawall';
import { rectContains } from '../../src/world/layout';
import { nearestOnLine, pointsOn } from '../../src/world/outline';
import { laneX, laneZ } from '../../src/world/roads';
import { freshWorld, input, placeInCar, step, teleport, world } from './helpers';

const w = world();

describe('Southbank · both banks of the harbour share one street network', () => {
  it('routes legally in both directions from Coyote Pass to every new lane, with room for a car', () => {
    const { roads } = w;
    const pass = roads.lanes.find(l => l.line.name === 'Coyote Pass Road')!.id;
    const edges = roads.lanes.map(l => l.turns.filter(t => t.legal).map(t => t.to.id));
    const reverse = edges.map((): number[] => []);
    for (const [id, outward] of edges.entries()) for (const next of outward) reverse[next]!.push(id);
    const reach = (graph: number[][]) => {
      const seen = new Set([pass]);
      for (const id of seen) for (const next of graph[id]!) seen.add(next);
      return seen;
    };
    const out = reach(edges), back = reach(reverse);
    const lanes = roads.lanes.filter(l => rectContains(WEST_BOX, l.sx, l.sz) || rectContains(WEST_BOX, l.ex, l.ez));
    expect(lanes).toHaveLength(WEST_ROADS.reduce((n, r) => n + 2 * r.radii.length, 0));
    expect(WEST_BLOCKS.length).toBeGreaterThanOrEqual(35);
    for (const l of lanes) {
      expect(out.has(l.id) && back.has(l.id)).toBe(true);
      expect(l.length).toBeGreaterThan(6);
      for (let s = 0; s <= l.length; s++) {
        const x = laneX(l, s), z = laneZ(l, s);
        expect(w.isOnRoad(x, z) && w.isFree(x, z, 1.5), [x, z].join()).toBe(true);
        expect(w.groundHeight(x, z)).toBeCloseTo(0, 5);
      }
    }
  });

  it('keeps the footways connected from Fir Street through every signal crossing', () => {
    const { nodes } = w.walk;
    const seen = new Set([w.walk.nearestNode(-3315.5, 208.5)]);
    for (const id of seen) for (const edge of nodes[id]!.edges) seen.add(edge.to);
    const crossings = new Set<number>();
    const approaches: number[] = [];
    for (const n of nodes) {
      if (!rectContains(WEST_BOX, n.x, n.z)) continue;
      expect(seen.has(n.id) && n.edges.length >= 2).toBe(true);
      for (const e of n.edges) {
        const q = nodes[e.to]!;
        if (q.z < WEST_BOX.minZ) approaches.push(q.x);
        else if (n.id > q.id) continue;
        if (e.crosswalk) {
          expect(e.length).toBeCloseTo(15);
          const junction = w.roads.nodes[e.roadNode]!;
          if (junction.degree > 2) expect(junction.signal).toBe(true);
          crossings.add(junction.id);
        }
        for (let i = 0; i <= e.length; i++) {
          const x = n.x + (q.x - n.x) * i / e.length, z = n.z + (q.z - n.z) * i / e.length;
          expect(w.isFree(x, z, 0.35), [x, z].join()).toBe(true);
          if (!e.crosswalk) expect(w.groundHeight(x, z)).toBeCloseTo(onAlderSand(x, z) ? alderGround(x, z) : CURB_H, 5);
        }
      }
    }
    // From the western seawall, the walks flank Kiln, run through the rail court,
    // flank Keel, run through the foundry passage and flank Cambie before the eastern seawall.
    approaches.sort((a, b) => a - b);
    expect(approaches.slice(1, -1)).toEqual([-3571.5, -3556.5, -3500, -3492, -3435.5, -3420.5, -3324, -3227.5, -3212.5]);
    expect(approaches[0]).toBeLessThan(-3600);
    expect(approaches.at(-1)).toBeGreaterThan(-3200);
    expect(crossings.size).toBe(WEST_JUNCTIONS.length);
  });

  it('cuts the rendered kerbs and road surfaces to the exact contact map, including square corner pads', () => {
    const { base, pavement } = westSurfaces();
    const material = new THREE.MeshBasicMaterial();
    const meshes = [new THREE.Mesh(base, material), new THREE.Mesh(pavement, material)];
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const compare = (x: number, z: number) => {
      ray.ray.origin.set(x, 2, z);
      const hits = ray.intersectObjects(meshes, false);
      if (!onWestCity(x, z)) return expect(hits).toHaveLength(0);
      expect(w.zoneName(x, z)).toBe(SOUTHBANK);
      expect(hits.at(-1)?.point.y).toBeCloseTo(0, 5);
      expect(hits[0]?.point.y, [x, z].join()).toBeCloseTo(w.baseGround(x, z), 5);
    };
    for (const [x, z] of WEST_JUNCTIONS) for (const dx of [-4.7, 4.7]) for (const dz of [-4.7, 4.7]) compare(x + dx, z + dz);
    for (let x = WEST_BOX.minX + 2.73; x < WEST_BOX.maxX; x += 8) {
      for (let z = WEST_BOX.minZ + 2.618; z < WEST_BOX.maxZ; z += 8) {
        if (westShore.dist(x, z) > 0.01) compare(x, z);
      }
    }
    base.dispose();
    pavement.dispose();
    material.dispose();
  });

  it('streams road traffic, pedestrians and parked cars on each waterfront', () => {
    for (const { x, z } of WEST_PARKING) for (const dx of [-2.5, 0, 2.5]) {
      expect(w.groundHeight(x + dx, z)).toBe(CURB_H);
      expect(w.isFree(x + dx, z, 1.15), [x, z].join()).toBe(true);
    }
    for (const [x, z] of [[-3650, 854], [-3150, 890]] as const) {
      const sim = new Sim({ world: w, seed: 1, ambient: true, police: false, startHour: 12 });
      teleport(sim, x, z);
      sim.populate();
      step(sim, 4);
      const here = sim.vehicles.filter(v => !v.removed && rectContains(WEST_BOX, v.pos.x, v.pos.z));
      expect(here.filter(v => v.owner === 'traffic' && v.speed > 1).length).toBeGreaterThan(7);
      expect(here.some(v => v.owner === 'parked')).toBe(true);
      expect(sim.characters.filter(c => c.owner === 'ped' && !c.removed && rectContains(WEST_BOX, c.pos.x, c.pos.z)).length).toBeGreaterThan(12);
    }
  });

  it('adds its signal and prop colliders in the same order when rebuilding from a cached plan', () => {
    const other = freshWorld();
    expect(other.grid.colliders).toHaveLength(w.grid.colliders.length);
    expect(other.propColliders).toEqual(w.propColliders);
  });

  it('keeps both sides of the seawall clear of railings, parked cars, trees and the sea', () => {
    const at = pointsOn(SEAWALL_LINE);
    expect(SEAWALL_LENGTH).toBeGreaterThan(1800);
    let edge = Infinity;
    for (let s = 0; s < SEAWALL_LENGTH; s++) {
      const { x, z, dx, dz } = at(s);
      edge = Math.min(edge, westShore.dist(x, z));
      for (const off of [-3, -1.67, 0, 1.6, 3.2]) {
        const u = x - dz * off, v = z + dx * off;
        expect(w.groundHeight(u, v) === CURB_H && w.isFree(u, v, 0.5), [x, z, off].join()).toBe(true);
      }
    }
    expect(edge).toBeGreaterThan(4);
    for (const { x, z } of WEST_PARKING) {
      for (const a of [-3.6, 0, 3.6]) for (const b of [-1.38, 1.38]) {
        expect(nearestOnLine(SEAWALL_LINE, x + a, z + b).d).toBeGreaterThan(3.65);
      }
    }
  });

  it('lets a seated visitor get up between the benches and the rail and rejoin the walk at each lookout', () => {
    for (const [x, z] of [[-3559, 727], [-3420, 729], [-2812, 921], [-3486, 1058]] as const) {
      const sim = new Sim({ world: w, seed: 11, ambient: false, police: false, startHour: 15 });
      teleport(sim, x, z);
      // Sample successive afternoon occupancy slots. Each viewpoint has just one timber deck in range.
      while (sim.time < 1800 && !sim.peds.life.spawnSeated(0, true)) sim.time += 150;
      const sitter = sim.characters.find(c => onSouthLookout(c.pos.x, c.pos.z) && c.sit === 1);
      expect(sitter, [x, z].join()).toBeDefined();
      const c = sitter!;
      c.brain!.modeTimer = 0.5;
      for (let i = 0; i < 2100 && onSouthLookout(c.pos.x, c.pos.z); i++) sim.update(1 / 60, input());
      expect(c.alive && c.sit === 0 && c.seatProp < 0 && c.brain?.mode === 'wander').toBe(true);
      expect(onSouthLookout(c.pos.x, c.pos.z)).toBe(false);
      expect(c.pos.y).toBeCloseTo(CURB_H);
    }
  });

  it('shows the neighbourhood and market only after exploration, with a single label run per through street', () => {
    expect(regionName(SOUTHBANK)).toBe('WEST COAST');
    const chart = new Exploration(w), names = mapPlaces(w), runs = streetRuns(w);
    const market = names.find(n => n.text === 'Southbank Market')!;
    for (const title of [SOUTHBANK, ALDER_BATHS, BREAKER_POINT, EAST_WHARF.name]) {
      expect(names.filter(n => n.text === title)).toHaveLength(1);
    }
    for (const name of ['Kingsway', 'Main St', 'Cordage Ave']) {
      expect(runs.filter(r => r.name === name && r.avenue)).toHaveLength(1);
    }
    expect(chart.known(market)).toBe(false);
    chart.visit(MARKET.photo);
    expect(chart.known(market)).toBe(true);
    expect(runs.find(r => r.name === 'Southbank Seawall')?.pts).toEqual(Array.from(SEAWALL_WALK));
    for (const b of YARD_STREETS) {
      const matching = runs.filter(r => r.name === b.road.name);
      expect(matching).toHaveLength(1);
      expect(matching[0]!.avenue).toBe(true);
      for (const dir of [1, -1]) {
        const s = new Sim({ world: w, ambient: false, police: false });
        const x = b.x - dir * 2, approach = b.z - 29;
        placeInCar(s, s.spawnVehicle('sports', x, dir > 0 ? approach : 808, dir > 0 ? 0 : Math.PI));
        const route = gpsRoute(s, x, dir > 0 ? 808 : approach, 0, true);
        const middle = b.crossing[1];
        expect(nearestOnLine(route.flatMap(p => [p.x, p.z]), b.x, middle).d).toBeLessThan(0.1);
        expect(nearestOnLine(matching[0]!.pts, b.x, middle).d).toBeLessThan(0.1);
      }
    }
  });
});
