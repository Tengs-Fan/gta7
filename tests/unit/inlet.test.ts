import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import type { CountryView } from '../../src/render/country';
import { buildCreekSpans } from '../../src/render/country/creekBridges';
import { creekSigns } from '../../src/render/country/creekSigns';
import { buildCountryRoads } from '../../src/render/country/roads';
import { Overhangs } from '../../src/render/overhangs';
import { WetGround } from '../../src/render/wetGround';
import { inletSurfaces } from '../../src/render/country/inlet';
import { buildCoverMap, coverAt, COVER_NONE } from '../../src/render/rainCover';
import { STRAND_CYCLE } from '../../src/world/country/sunset';
import { GALLERY } from '../../src/world/country/tideglass';
import { SEAWALL_CYCLE } from '../../src/world/country/westSeawall';
import { CURB_H, WATER_Y } from '../../src/world/constants';
import { CREEK_HALF, CREEK_NORTH, CREEK_SLAB, CREEK_SOUTH, CREEK_X, GULL_PORTALS, GULL_X, creekHeight, creekRise } from '../../src/world/country/creekBridges';
import { harbourBuildings, harbourZone, QUAY } from '../../src/world/country/harbour';
import {
  FREIGHT, GANTRY, GLASS_GAP, GLASS_INLET, INLET_BOX, INLET_JUNCTIONS, INLET_ROADS, INLET_SLIPS, INLET_TREES,
  INLET_CYCLE, INLET_PARKING, KILN_COUNTERS, INLET_TOWERS, INLET_BRICKS, inletRoadDistance, inletShore, KILN_POINT, KILN_STALLS, onInlet, SILOS, TIDEGLASS, WORKSHOPS, YARD_LANES,
} from '../../src/world/country/inlet';
import { rectContains, rectCX, rectCZ } from '../../src/world/layout';
import { lineLength, offsetLine, pointsOn } from '../../src/world/outline';
import { laneX, laneZ } from '../../src/world/roads';
import { places } from '../../src/sim/activities/places';
import { completionRows } from '../../src/sim/completion';
import { parseSave, serialize } from '../../src/sim/progress';
import { Sim } from '../../src/sim/sim';
import { marketCustomer } from '../../src/sim/cedarMarket';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';
import { behind, DT } from './mp_helpers';
import { installCanvasStubs } from '../support/canvasStub';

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
    // Expo rounds the back of Tideglass north of the former quay line.
    // Select by surveyed links so Southbank's continuations aren't counted twice.
    const links = new Set<string>();
    for (const { nodes, road } of roads.outerRoads) if (INLET_ROADS.includes(road)) {
      for (let i = 1; i < nodes.length; i++) links.add(nodes[i - 1] + ',' + nodes[i]);
    }
    const lanes = roads.lanes.filter(l => links.has(l.from + ',' + l.to) || links.has(l.to + ',' + l.from));
    expect(lanes).toHaveLength(2 * INLET_ROADS.reduce((n, r) => n + r.radii.length, 0));
    for (const l of lanes) {
      expect(from.has(l.id) && reachable(l.id).has(start.id)).toBe(true);
      expect(l.length).toBeGreaterThan(6);
      for (let t = 0; t <= l.length; t++) {
        const x = laneX(l, t), z = laneZ(l, t);
        expect(w.isOnRoad(x, z)).toBe(true);
        expect(w.groundHeight(x, z)).toBeCloseTo(creekRise(x, z), 5);
        expect(w.isFree(x, z, 1.5)).toBe(true);
      }
    }
  });

  it('links both footways to downtown and their crossings to the nearest lights', () => {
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
          if (!e.crosswalk) expect(w.groundHeight(x, z)).toBeCloseTo(CURB_H + creekRise(x, z), 5);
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
    for (const stall of KILN_STALLS) {
      expect(inletShore.dist(stall.minX, stall.maxZ)).toBeGreaterThan(1);
      expect(w.isFree(rectCX(stall), stall.minZ + 0.5, 0.3)).toBe(false);
      expect(w.isFree(rectCX(stall), rectCZ(stall), 0.35)).toBe(true);
    }
    for (const r of [...WORKSHOPS, ...INLET_TOWERS, ...INLET_BRICKS]) {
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


describe('Gull and Orca bridges', () => {
  const mid = (CREEK_NORTH + CREEK_SOUTH) / 2;
  const fresh = () => new Sim({ world: w, ambient: false, police: false, serviceVehicles: false });
  function follow(sim: Sim) {
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    return cam;
  }

  it('matches the actual asphalt and raised walk meshes to the driving surface on both approaches and crests', () => {
    installCanvasStubs();
    const meshes = new Map<string, THREE.Mesh>();
    const material = () => new THREE.MeshStandardMaterial();
    const kitTextures: THREE.Texture[] = [];
    const view = {
      world: w,
      city: {
        overhangs: new Overhangs(), wet: new WetGround(), kitTextures, materials: { signs: [] }, surface: material,
        ground: { material, tile: () => 4, patch: (m: THREE.Material) => m },
      } as unknown as CountryView['city'],
      add: (g, m, opts) => { meshes.set(opts!.name!, new THREE.Mesh(g, m)); },
    } as CountryView;
    buildCountryRoads(view);
    const art = creekSigns(view);
    buildCreekSpans(view, art);
    art.finish();
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const x of CREEK_X) {
      const walk = meshes.get(x === GULL_X ? 'gull-deck' : 'orca-deck')!;
      const asphalt = meshes.get('southbank-roads')!;
      for (let z = CREEK_NORTH + 1; z < CREEK_SOUTH; z += 4) for (const dx of [-7.5, -2, 2, 7.5]) {
        const y = w.groundHeight(x + dx, z);
        const road = Math.abs(dx) < 5;
        ray.ray.origin.set(x + dx, y + 1, z);
        const hit = ray.intersectObject(road ? asphalt : walk)[0]!;
        expect(Math.abs(hit.point.y - y - (road ? 0.012 : 0))).toBeLessThan(0.005);
      }
    }
    const sim = fresh();
    const steel = meshes.get('gull-steel')!;
    for (const z of [292, 294, 310, 326, 342]) {
      teleport(sim, GULL_X + 7.6, z);
      const cam = follow(sim);
      cam.pitch = 0;
      cam.yaw = 4 * Math.PI / 3;
      for (let j = 0; j < 4; j++) cam.update(DT, sim, false);
      const eye = cam.camera.position, p = sim.player.pos;
      const sight = new THREE.Vector3(p.x, p.y + 1.5, p.z).sub(eye);
      ray.far = sight.length();
      ray.set(eye, sight.normalize());
      expect(ray.intersectObject(steel)).toHaveLength(0);
    }
    for (const mesh of meshes.values()) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const t of kitTextures) t.dispose();
  });

  it('leaves a navigable channel, dry paths under each end and cover below the raised road', () => {
    const cover = buildCoverMap(w);
    for (const z of GULL_PORTALS) {
      expect(w.lineOfSight(GULL_X, 7, z, GULL_X, 20, z)).toBe(false);
      expect(coverAt(cover, GULL_X, z)).toBeCloseTo(15.8);
    }
    for (const x of CREEK_X) {
      expect(w.zoneName(x, mid)).toBe(GLASS_INLET);
      expect(coverAt(cover, x, mid)).toBeCloseTo(creekHeight(mid), 1);
      expect(w.lineOfSight(x, WATER_Y, mid, x, 8, mid)).toBe(false);
      for (const z of [293, 358]) for (let dx = -12; dx <= 12; dx++) {
        expect(w.groundHeight(x + dx, z, 0)).toBe(CURB_H);
        expect(w.isFree(x + dx, z, 0.3, true)).toBe(true);
      }
      for (let z = 302; z < 346; z++) {
        expect(w.waterDepth(x, z, WATER_Y)).toBeGreaterThan(4);
        expect(creekHeight(z) - CREEK_SLAB - WATER_Y).toBeGreaterThan(4);
        expect(w.waterDepth(x, z)).toBeLessThan(0);
      }
    }
  });

  it.each(['sports', 'bus'] as const)('keeps the %s grounded and the camera above both crests in both directions', kind => {
    for (const x of CREEK_X) for (const dir of [-1, 1]) {
      const sim = fresh();
      const car = sim.spawnVehicle(kind, x - dir * 2, mid - dir * 88, dir > 0 ? 0 : Math.PI);
      placeInCar(sim, car);
      const cam = follow(sim);
      const health = car.health;
      let air = 0, error = 0, clearance = Infinity;
      for (let i = 0; i < 25 / DT && (car.pos.z - mid) * dir < 78; i++) {
        sim.update(DT, input({ throttle: 1 }));
        cam.update(DT, sim, false);
        if (car.airborne) air++;
        const p = cam.camera.position;
        error = Math.max(error, Math.abs(car.pos.y - creekHeight(car.pos.z)));
        clearance = Math.min(clearance, p.y - creekHeight(p.z));
      }
      expect((car.pos.z - mid) * dir).toBeGreaterThanOrEqual(78);
      expect(air).toBe(0);
      expect(error).toBeLessThan(0.015);
      expect(clearance).toBeGreaterThan(1);
      expect(car.health).toBe(health);
    }
  });

  it('keeps the foot camera clear of the parapet and the edge of the slab when looking up from a raised walk', () => {
    const sim = fresh();
    for (const x of CREEK_X) for (const yaw of [4 * Math.PI / 3, 3 * Math.PI / 2]) {
      teleport(sim, x + 7.2, 299);
      const cam = follow(sim);
      cam.pitch = 0.73;
      cam.yaw = yaw;
      for (let j = 0; j < 4; j++) cam.update(DT, sim, false);
      const eye = cam.camera.position, p = sim.player.pos;
      expect(w.lineOfSight(eye.x, eye.y, eye.z, p.x, p.y + 1.5, p.z)).toBe(true);
      for (let j = 0; j < 10; j++) {
        const t = j / 10;
        const ground = w.groundHeight(eye.x + (p.x - eye.x) * t, eye.z + (p.z - eye.z) * t, p.y);
        expect(eye.y + (p.y + 1.5 - eye.y) * t - ground).toBeGreaterThan(0.15);
      }
    }
  });

  it('drives a civilian from downtown to the wharves and back on each span', () => {
    for (const x of CREEK_X) for (const dir of [-1, 1]) {
      const sim = fresh();
      teleport(sim, x + 7.5, mid);
      const lane = w.roads.nearestLane(x - dir * 2, mid, dir > 0 ? 0 : Math.PI).lane;
      const car = sim.spawnVehicle('sedan', laneX(lane, 2), laneZ(lane, 2), lane.heading);
      car.owner = 'traffic';
      sim.addDriver(car, 'civilian', 'route');
      car.ai!.setLane(lane, 2);
      car.ai!.setDestination(x, mid + dir * 92);
      const health = car.health;
      let summit = 0;
      // Include a full red phase at the landing.
      for (let i = 0; i < 50 / DT && (car.pos.z - mid) * dir < 71; i++) {
        sim.update(DT, input());
        summit = Math.max(summit, car.pos.y);
      }
      expect((car.pos.z - mid) * dir, [x, dir].join()).toBeGreaterThanOrEqual(71);
      expect(summit).toBeCloseTo(creekHeight(mid), 2);
      expect(car.health).toBe(health);
    }
  });

  it('runs a speedboat and chase camera through both spans to Marine Works and back', () => {
    for (const dir of [-1, 1]) {
      const sim = fresh();
      const boat = sim.spawnVehicle('speedboat', dir > 0 ? -3668 : -3391, 322, dir * Math.PI / 2);
      placeInCar(sim, boat);
      const cam = follow(sim);
      const health = boat.health;
      const end = dir > 0 ? -3392 : -3650;
      let clearance = Infinity;
      for (let i = 0; i < 24 / DT && (end - boat.pos.x) * dir > 0; i++) {
        sim.update(DT, behind(sim.player, { throttle: 1 }));
        cam.update(DT, sim, false);
        const p = cam.camera.position;
        if (CREEK_X.some(x => Math.abs(p.x - x) <= CREEK_HALF)) {
          clearance = Math.min(clearance, creekHeight(p.z) - CREEK_SLAB - p.y);
        }
      }
      expect((boat.pos.x - end) * dir).toBeGreaterThanOrEqual(0);
      expect(boat.health).toBe(health);
      expect(boat.pos.y).toBe(WATER_Y);
      expect(clearance).toBeGreaterThan(0.25);
      expect(clearance).toBeLessThan(4);
    }
  });

  it('aligns both edges of the bike lane with the Sunset and Southbank seawalls', () => {
    for (const d of [-1.55, 1.55]) {
      const north = offsetLine(INLET_CYCLE[0]!, d), south = offsetLine(INLET_CYCLE.at(-1)!, d);
      const sunset = offsetLine(STRAND_CYCLE, -d), southbank = offsetLine(SEAWALL_CYCLE, -d);
      expect(Math.hypot(north[0]! - sunset[0]!, north[1]! - sunset[1]!)).toBeLessThan(0.05);
      expect(Math.hypot(south.at(-2)! - southbank.at(-2)!, south.at(-1)! - southbank.at(-1)!)).toBeLessThan(0.05);
    }
  });

  it('leaves the cycle lanes clear from end to end, on the lower level beneath traffic', () => {
    for (const line of INLET_CYCLE) for (const d of [-1.5, 0, 1.5]) {
      const path = offsetLine(line, d);
      const at = pointsOn(path), length = lineLength(path);
      for (let n = 0; n <= length; n += 0.5) {
        const { x, z } = at(n);
        expect(w.groundHeight(x, z, CURB_H)).toBeCloseTo(CURB_H, 2);
        expect(w.isFree(x, z, 0.3, true), [x, z].join()).toBe(true);
      }
    }
  });

  it('rides a bike under each span without jumping to the road above', () => {
    for (const x of CREEK_X) for (const z of [292.5, 358.5]) for (const d of [-1, 1]) {
      const sim = fresh();
      const bike = sim.spawnVehicle('sportbike', x - d * 15, z, d * Math.PI / 2);
      placeInCar(sim, bike);
      const cam = follow(sim);
      let clearance = Infinity;
      for (let i = 0; i < 8 / DT && (bike.pos.x - x) * d < 15; i++) {
        sim.update(DT, input({ throttle: bike.speed < 7 ? 1 : 0 }));
        cam.update(DT, sim, false);
        const eye = cam.camera.position;
        if (Math.abs(eye.x - x) < CREEK_HALF) clearance = Math.min(clearance, creekHeight(eye.z) - CREEK_SLAB - eye.y);
        expect(bike.pos.y).toBeCloseTo(CURB_H, 2);
      }
      expect((bike.pos.x - x) * d).toBeGreaterThanOrEqual(15);
      expect(clearance).toBeGreaterThan(0.1);
      expect(clearance).toBeLessThan(1);
    }
  });

  it.each(['sedan', 'sportbike'] as const)('gets out of the %s and back in on the same level, even with a second one directly above or below', kind => {
    for (const x of CREEK_X) for (const upper of [false, true]) {
      const sim = fresh();
      const z = 292.7;
      const parked = (onBridge: boolean) => {
        const v = sim.spawnVehicle(kind, x, z, onBridge ? 0 : Math.PI / 2);
        v.pos.y = onBridge ? creekHeight(z) : CURB_H;
        v.controls.handbrake = true;
        return v;
      };
      parked(!upper);
      const car = parked(upper);
      placeInCar(sim, car);
      step(sim, 0.1);
      sim.update(DT, input({ enterExit: true }));
      step(sim, 0.5);
      expect(sim.player.state).toBe('normal');
      expect(sim.playerCtl.findEnterable(sim.player)).toBe(car);
      sim.update(DT, input({ enterExit: true }));
      for (let f = 0; f < 60 && !sim.player.vehicle; f++) {
        const { y, z } = sim.player.pos;
        expect(y).toBeCloseTo(upper ? creekHeight(z) : CURB_H, 2);
        sim.update(DT, input());
      }
      expect(sim.player.vehicle).toBe(car);
    }
  });

  it('steps from a boat onto the lower seawall under the bridge and boards again', () => {
    for (const x of CREEK_X) {
      const sim = fresh();
      const boat = sim.spawnVehicle('speedboat', x, 299.5, Math.PI / 2);
      placeInCar(sim, boat);
      step(sim, 0.1);
      sim.update(DT, input({ enterExit: true }));
      step(sim, 0.5);
      expect(sim.player.state).toBe('normal');
      expect(sim.player.pos.y).toBeCloseTo(CURB_H);
      sim.update(DT, input({ enterExit: true }));
      step(sim, 1.5);
      expect(sim.player.vehicle).toBe(boat);
    }
  });

  it('streams both parking courts on approach, including on the return visit', () => {
    const sim = new Sim({ world: w, ambient: true, seed: 8, police: false });
    for (const x of [-3564, -3220, -3564]) {
      teleport(sim, x, 451);
      sim.populate();
      step(sim, 2, input({ cameraYaw: Math.PI }));
      const parked = sim.vehicles.filter(v => !v.removed && v.owner === 'parked');
      expect(parked.some(v => INLET_PARKING.some(s => Math.abs(s.x - x) < 45 && Math.hypot(s.x - v.pos.x, s.z - v.pos.z) < 1))).toBe(true);
    }
  });
});

describe('Kiln Point Market', () => {
  it('serves all four regional foods and a local tip across the counter, on a rotating shift', () => {
    const tried = new Set<number>();
    for (const day of [1, 2, 3]) {
      const sim = new Sim({ world: w, ambient: true, police: false, streetCrime: true, startHour: 12 });
      sim.clock.day = day;
      sim.weather.override('clear', 0);
      step(sim, DT);
      teleport(sim, -3602, 406);
      sim.populate();
      for (const [j, { x, z, front }] of KILN_COUNTERS.entries()) {
        teleport(sim, x, front - 1);
        const trader = sim.characters.find(c => c.act === 'wait' && c.pos.x === x && c.pos.z === z);
        sim.player.health = 20;
        const cash = sim.progress.money;
        const prompt = sim.interactions.prompt();
        if (!trader) {
          expect(prompt).toContain('Back tomorrow');
          continue;
        }
        tried.add(j);
        expect(marketCustomer(trader, sim.player)).toBe(sim.player);
        expect(prompt).toContain(['sockeye', 'Pippin Hollow', 'Marble & Rye', 'florist', 'Lazy Q'][j]!);
        sim.interactions.interact();
        const price = [7, 3, 5, 0, 4][j]!;
        expect(sim.progress.money).toBe(cash - price);
        expect(sim.player.health).toBe(20 + 4 * price);
        teleport(sim, x, z);
        expect(sim.interactions.prompt()).toBeNull();
      }
      sim.clock.set(21);
      teleport(sim, KILN_COUNTERS[0]!.x, KILN_COUNTERS[0]!.front - 1);
      expect(sim.interactions.prompt()).toContain('Kiln Point Market');
    }
    expect(tried.size).toBe(5);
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
