import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Radio, RADIO_OFF } from '../../src/audio/radio';
import { buildClubhouse } from '../../src/render/country/paddlers';
import { collectBlips, gpsRoute, waypointReach } from '../../src/ui/mapRender';
import { ENERGY_STATIONS, energyStationAt } from '../../src/world/energy';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { DOWNTOWN_BLOCKS, DOWNTOWN_PARKING, DOWNTOWN_SECTIONS, MOTOR_COURTS, PENDER_EDGE, POINT_EDGE, cityRoadDistance } from '../../src/world/country/downtown';
import { CLUB_FRAME, CLUB_RECEIVER, COURT, GATE, PADDLERS, PENDER_CAFE, PENDER_SHOPS, insideClub, shopTop } from '../../src/world/country/pender';
import { BAY, STRAIT, parkPoint } from '../../src/world/country/straitPark';
import { STRAND_CYCLE, STRAND_FOOT, SOUNDING } from '../../src/world/country/sunset';
import { harbourBuildings, QUAY } from '../../src/world/country/harbour';
import { IDENTITY, toWorld } from '../../src/world/frame';
import { lineLength, pointAt } from '../../src/world/outline';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

const w = world();
const cover = buildCoverMap(w);

describe('the new western street survey', () => {
  it('keeps the whole peninsula connected to the port and clear of the frontages', () => {
    expect(DOWNTOWN_BLOCKS).toHaveLength(10);
    for (const section of DOWNTOWN_SECTIONS) {
      const length = lineLength(section);
      for (let i = 0; i < length; i++) {
        const { x, z } = pointAt(section, i);
        expect(w.isOnRoad(x, z), `street at ${x},${z}`).toBe(true);
        expect(w.groundHeight(x, z)).toBeCloseTo(0, 3);
        expect(w.isFree(x, z, 3.25)).toBe(true);
      }
    }
    for (let i = 0; i < lineLength(POINT_EDGE); i++) {
      const { x, z, dx, dz } = pointAt(POINT_EDGE, i);
      expect(w.waterDepth(x - dz, z + dx)).toBeLessThan(0);
    }
  });

  it('streams cars beside the hotel, filling station and both quayside mews', () => {
    const sim = makeSim({ world: w, ambient: true, police: false, seed: 90 });
    for (const r of MOTOR_COURTS) {
      const hotel = r === MOTOR_COURTS[0];
      teleport(sim, hotel ? -3833 : (r.minX + r.maxX) / 2, hotel ? 61 : r.maxZ + 64);
      sim.populate();
      step(sim, 0.5);
      expect(sim.vehicles.some(({ owner, removed, pos }) => !removed && owner === 'parked'
        && pos.x >= r.minX && pos.x <= r.maxX && pos.z >= r.minZ && pos.z <= r.maxZ)).toBe(true);
    }
    for (const { x, z, heading } of DOWNTOWN_PARKING) {
      expect(energyStationAt(x, z)).toBeUndefined();
      for (let t = -1.6; t <= 1.6; t += 0.4) {
        expect(w.isFree(x + Math.sin(heading) * t, z + Math.cos(heading) * t, 1.22)).toBe(true);
      }
    }
  });

  it('lets a van turn out of the middle hotel bay without moving either neighbour', () => {
    const sim = makeSim({ world: w, police: false, serviceVehicles: false });
    const [front, van, back] = DOWNTOWN_PARKING.slice(0, 3).map(({ x, z, heading }, i) =>
      sim.spawnVehicle(i === 1 ? 'van' : 'pickup', x, z, heading));
    placeInCar(sim, van);
    const start = [front.pos.x, front.pos.z, back.pos.x, back.pos.z];
    for (let i = 0; i < 540 && van.pos.x > -3797; i++) {
      const turn = Math.max(-0.75, Math.min(0.8, (van.pos.z - 11) * 0.32));
      const steer = Math.max(-1, Math.min(1, 2.15 * (van.heading + Math.PI / 2 + turn)));
      sim.update(1 / 60, input({ throttle: van.speed > 4.3 ? 0 : 0.65, steer }));
    }
    expect(w.isOnRoad(van.pos.x, van.pos.z)).toBe(true);
    expect([front.pos.x, front.pos.z, back.pos.x, back.pos.z]).toEqual(start);
  });

  it('keeps the public footpath and two-way cycle route clear to the timber landing', () => {
    for (const [line, radius] of [[STRAND_FOOT, 1.3], [STRAND_CYCLE, 1.45]] as const) {
      const length = lineLength(line);
      expect(length).toBeGreaterThan(740);
      for (let i = 2; i < length - 1; i += 0.5) {
        const { x, z } = pointAt(line, i);
        expect(w.isFree(x, z, radius), `seawall at ${x},${z}`).toBe(true);
        expect(w.waterDepth(x, z)).toBeLessThan(0);
        expect(cityRoadDistance(x, z)).toBeGreaterThan(5 + radius);
      }
    }
    expect(w.isFree(SOUNDING.x, SOUNDING.z, 0.4)).toBe(false);
  });

  it('keeps the four gates sheltered and the public circuit open around Strait Park', () => {
    for (let i = 0; i < STRAIT.bays; i++) {
      const foot = parkPoint((i - 0.5) * BAY, STRAIT.base);
      const door = parkPoint(i * BAY, STRAIT.wall + 1.8);
      const circuit = parkPoint(i * BAY, 37);
      expect(w.isFree(foot.x, foot.z, 0.3)).toBe(false);
      expect(w.isFree(door.x, door.z, 0.7)).toBe(true);
      expect(coverAt(cover, door.x, door.z)).toBeGreaterThan(20);
      expect(w.isFree(circuit.x, circuit.z, 1.25)).toBe(true);
      expect(coverAt(cover, circuit.x, circuit.z)).toBeLessThan(1);
    }
  });

  it('turns the rigid walls and rain shadow with the shop windows and addresses', () => {
    for (const b of harbourBuildings) {
      if (b.minX > QUAY.maxX || b.maxZ > QUAY.maxZ) continue;
      const point = (u: number, v: number) => toWorld(b.frame ?? IDENTITY, b.minX + (b.maxX - b.minX) * u, b.minZ + (b.maxZ - b.minZ) * v);
      const { x, z } = point(0.5, 0.5);
      expect(coverAt(cover, x, z)).toBeGreaterThan(5);
      for (const u of [0.02, 0.5, 0.98]) for (const v of [0.02, 0.5, 0.98]) {
        const p = point(u, v);
        expect(w.isFree(p.x, p.z, 0.1)).toBe(false);
        expect(cityRoadDistance(p.x, p.z)).toBeGreaterThan(9.9);
      }
    }
  });
});

describe('fuel and fast charge', () => {
  it('names every forecourt on the printed map, and keeps the radar clear on foot', () => {
    const sim = makeSim({ world: w });
    const stations = collectBlips(sim, 0, 0, { map: true }).filter(b => b.kind === 'energy');
    expect(stations.map(b => b.detail)).toEqual(ENERGY_STATIONS.map(s => s.name));
    expect(collectBlips(sim, 0).some(b => b.kind === 'energy')).toBe(false);
  });

  it('guides a driver out of each pump aisle without cutting across dispensers or kerb furniture', () => {
    const sim = makeSim({ world: w, ambient: false, police: false });
    const car = sim.spawnVehicle('sedan', 0, 0, 0);
    placeInCar(sim, car);
    for (const s of ENERGY_STATIONS) for (const lateral of [-8.75, 0, 8.75]) {
      const dx = Math.sin(s.yaw), dz = Math.cos(s.yaw);
      teleport(sim, s.x + dz * lateral, s.z - dx * lateral);
      car.heading = s.yaw;
      for (const end of ENERGY_STATIONS) {
        if (s === end) continue;
        const route = gpsRoute(sim, end.x, end.z, 0, true);
        const exit = route.findIndex(p => w.isOnRoad(p.x, p.z));
        const drive = s.name + ' to ' + end.name + ' from aisle ' + lateral;
        expect(exit, drive).toBeGreaterThan(0);
        for (let i = 0; i < exit; i++) {
          const a = route[i], b = route[i + 1];
          for (let u = 0; u <= 1; u += 1 / 32) {
            expect(w.isFree(a.x + u * (b.x - a.x), a.z + u * (b.z - a.z), 1.25), drive).toBe(true);
          }
        }
      }
    }
  });

  for (const s of ENERGY_STATIONS) it('routes to ' + s.name + ' and drives a pickup in without hitting the pumps', () => {
    const sim = makeSim({ world: w, ambient: false, police: false });
    const dx = Math.sin(s.yaw), dz = Math.cos(s.yaw);
    const v = sim.spawnVehicle('pickup', s.x - dx * 25, s.z - dz * 25, s.yaw);
    placeInCar(sim, v);
    v.energy = 0.1;
    const pin = collectBlips(sim, 0).filter(b => b.kind === 'energy' && b.sticky);
    expect(pin).toHaveLength(1);
    expect(pin[0]!.detail).toBe(s.name);
    const route = gpsRoute(sim, s.x, s.z);
    expect(route.at(-1)).toMatchObject({ x: s.x, z: s.z });
    expect(waypointReach(s.x, s.z)).toBeLessThan(6.5);
    const health = v.health;
    for (let i = 0; i < 360; i++) {
      const d = Math.hypot(v.pos.x - s.x, v.pos.z - s.z);
      if (d < 4 && v.speed < 0.38) break;
      sim.update(1 / 60, d < 5 ? input({ handbrake: true }) : input({ throttle: v.speed > 5 ? 0 : 0.7 }));
    }
    expect(v.health).toBe(health);
    expect(v.speed).toBeLessThan(0.45);
    expect(energyStationAt(v.pos.x, v.pos.z)).toBe(s);
    expect(coverAt(cover, s.x, s.z)).toBeGreaterThan(4.5);
    const before = sim.progress.money;
    sim.update(1 / 60, input({ interact: true }));
    expect(v.energy).toBe(1);
    expect(sim.progress.money).toBeLessThan(before);
    expect(sim.interactions.prompt()).toMatch(/full/i);
  });
});

describe('the approach from Cedar Narrows', () => {
  it('supports the north quay over the submerged part of the cavern grid', () => {
    expect(w.waterDepth(-3300, -17)).toBeLessThan(0);
    for (let i = 0; i < lineLength(PENDER_EDGE); i++) {
      const { x, z, dx, dz } = pointAt(PENDER_EDGE, i);
      expect(w.groundHeight(x - dz, z + dx)).toBeCloseTo(0.15, 2);
    }
  });

  it('keeps Pender open under the gate, and shelters the walk-through arcade', () => {
    for (const b of PENDER_SHOPS) {
      const solid = b === PADDLERS ? b.maxZ - 0.5 : b.minZ + 1;
      expect(w.isFree(b.minX + 1, solid, 0.35)).toBe(false);
      expect(coverAt(cover, b.minX + 1, b.minZ + 1)).toBeCloseTo(shopTop(b), 2);
    }
    for (let z = -15.5; z <= 42.5; z++) expect(w.isFree(COURT.x, z, 1.08)).toBe(true);
    expect(coverAt(cover, COURT.x, 15.5)).toBeGreaterThan(4.9);
    expect(coverAt(cover, COURT.x, 5)).toBeLessThan(0);
    expect(coverAt(cover, GATE.x, GATE.z)).toBeCloseTo(GATE.clearance);
    expect(w.isFree(GATE.x, GATE.z + GATE.main, 0.4)).toBe(false);
    expect(w.isFree(GATE.x, GATE.z, 4.8)).toBe(true);
  });

  it('walks through the open club bay, around the boat to the stereo and back outside', () => {
    const sim = makeSim({ world: w, ambient: false, police: false });
    const p = sim.player.pos;
    const approach = toWorld(CLUB_FRAME, 1.15, 2);
    teleport(sim, approach.x, approach.z);
    expect(insideClub(p)).toBe(false);
    const go = (yaw: number) => {
      for (let j = 0; j < 240; j++) sim.update(1 / 60, input({ moveZ: 1, cameraYaw: yaw }));
    };
    go(0);
    expect(insideClub(p)).toBe(true);
    expect(Math.hypot(p.x - CLUB_RECEIVER.x, p.z - CLUB_RECEIVER.z)).toBeLessThan(2.6);
    expect(p.z).toBeLessThan(CLUB_RECEIVER.z);
    expect(coverAt(cover, p.x, p.z)).toBeGreaterThan(10);
    const hull = toWorld(CLUB_FRAME, -2, -4);
    expect(w.isFree(hull.x, hull.z, 0.33)).toBe(false);
    go(Math.PI);
    expect(insideClub(p)).toBe(false);
    expect(p.z).toBeLessThan(PADDLERS.minZ);
  });

  it('hides the listening room at distance and moves its tuning needle in the same mesh', () => {
    const radio = new Radio(), moving = new THREE.Group();
    const update = buildClubhouse({ moving, clubTuning: () => radio.clubTuning });
    expect(moving.children).toHaveLength(1);
    const gear = moving.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const pos = gear.geometry.getAttribute('position') as THREE.BufferAttribute;
    const inside = () => update(0, 0, null, { ...CLUB_RECEIVER, y: 2 });
    radio.listenAt('club');
    update(0, 0, null, { x: 12, y: 3, z: -400 });
    expect(gear.visible).toBe(false);
    expect(gear.material.map).toBeNull();
    inside();
    expect(gear.visible).toBe(true);
    const version = pos.version, index = pos.updateRanges[0].start / 3;
    const fm = [pos.getX(index), pos.getY(index), pos.getZ(index)];
    inside();
    expect(pos.version).toBe(version);
    radio.tune('RIVAGE 98.9');
    inside();
    expect(pos.getX(index)).toBeLessThan(fm[0]);
    radio.tune('THE BOWL 1090 AM');
    inside();
    expect(pos.getY(index)).toBeLessThan(fm[1]);
    radio.tune(RADIO_OFF);
    inside();
    expect(pos.getZ(index)).toBeLessThan(fm[2]);
    update(0, 0, null, { x: -3608, y: 3, z: 308 });
    expect(gear.visible).toBe(false);
    gear.material.dispose();
    gear.geometry.dispose();
  });

  it('serves the posted prices at both Pender windows on staffed shifts', () => {
    const sim = makeSim({ world: w, startHour: 13, police: false, ambient: true, streetCrime: true });
    sim.clock.day = 1;
    sim.clock.rate = 0;
    sim.weather.override('clear', 0);
    teleport(sim, COURT.x, 13);
    sim.populate();
    for (const [i, p] of PENDER_CAFE.entries()) {
      teleport(sim, p.x, p.z + 2.55);
      sim.player.health = 50;
      const before = sim.progress.money, price = i ? 6 : 4;
      expect(sim.interactions.prompt()).toContain(i ? 'milk tea' : 'egg tarts');
      sim.update(1 / 60, input({ interact: true }));
      expect(sim.progress.money).toBe(before - price);
      expect(sim.player.health).toBe(50 + price * 4);
      sim.update(1 / 60, input({}));
    }
    sim.clock.set(21);
    expect(sim.interactions.prompt()).toContain('8 AM');
  });
});
