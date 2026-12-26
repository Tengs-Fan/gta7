import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { clamp, wrapAngle } from '../../src/core/math';
import { assets } from '../../src/render/assets';
import { CameraController } from '../../src/render/camera';
import type { CountryView } from '../../src/render/country';
import { Meadow } from '../../src/render/country/meadow';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { Sim } from '../../src/sim/sim';
import { steerLimit } from '../../src/sim/vehiclePhysics';
import { colliderDist } from '../../src/world/colliders';
import { CURB_H, SEABED_Y, WATER_Y } from '../../src/world/constants';
import {
  BRIDGE_BOX, BRIDGE_CHANNEL, BRIDGE_SLAB, bridgeHeight, isKestrel, KESTREL, KESTREL_BOX, KESTREL_BRIDGE,
  KESTREL_LENGTH, KESTREL_STEP, KESTREL_TRAIL, kestrelGround, kestrelPoint, kestrelProjection, kestrelRoadEdge, kestrelTop,
  kestrelTrailEdge, LODGE, LODGE_PAD, SUMMIT, TRAM_LENGTH, TRAM_PADS, TRAM_STOPS, TRAM_TOWERS, tramPoint, TURNOUTS,
} from '../../src/world/country/kestrel';
import { trailEdge } from '../../src/world/country/raven';
import { rectContains } from '../../src/world/layout';
import { lineLength, nearestOnLine, pointsOn } from '../../src/world/outline';
import { installCanvasStubs } from '../support/canvasStub';
import { input, placeInCar, step, teleport, world } from './helpers';
import { behind, DT } from './mp_helpers';

const w = world();
const fresh = () => new Sim({ world: w, ambient: false, police: false });
const centre = (BRIDGE_BOX.minX + BRIDGE_BOX.maxX) / 2;

function camera(sim: Sim) {
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  return cam;
}

describe('Mount Kestrel', () => {
  it('keeps police guns and cash on the bridge only when the officer was on its deck', () => {
    const sim = fresh();
    const x = -3480, z = -501;
    const fallen = (y: number) => {
      const officer = sim.spawnCharacter('cop', x, z);
      officer.pos.y = y;
      if (y < WATER_Y) officer.state = 'swimming';
      officer.inventory.give('pistol', 12);
      officer.inventory.current = 'pistol';
      officer.cash = 16;
      sim.combat.kill(officer, sim.player, 'bullet', 1, 0);
      return sim.pickups.filter(p => p.tag === 'drop');
    };
    expect(fallen(WATER_Y - 1.3)).toHaveLength(0);
    const deck = fallen(w.groundHeight(x, z));
    expect(deck.map(p => p.kind).sort()).toEqual(['money', 'weapon']);
    for (const p of deck) expect(p.pos.y).toBeCloseTo(bridgeHeight(p.pos.z));
  });

  it('keeps the north and west sea lanes open and samples the same two triangles across every cell', () => {
    const { minX, minZ, maxX, maxZ } = KESTREL_BOX;
    const h = KESTREL_STEP, g = kestrelGround;
    let highest = 0, edge = -Infinity, error = 0;
    for (let z = minZ; z <= maxZ; z += h) for (let x = minX; x <= maxX; x += h) {
      const a = g(x, z);
      highest = Math.max(a, highest);
      if (z === minZ || x === minX || z === maxZ || x === maxX) edge = Math.max(edge, a);
      if (x === maxX || z === maxZ) continue;
      const b = g(x + h, z), c = g(x, z + h), d = g(x + h, z + h);
      error = Math.max(error,
        Math.abs(w.baseGround(x + h / 3, z + h / 3) - (a + b + c) / 3),
        Math.abs(w.baseGround(x + 2 * h / 3, z + 2 * h / 3) - (d + b + c) / 3));
    }
    expect(minX - w.bounds.worldMinX).toBeGreaterThan(55);
    expect(minZ - w.bounds.worldMinZ).toBeGreaterThan(30);
    expect(edge).toBe(SEABED_Y);
    expect(highest).toBeGreaterThan(SUMMIT.y + 20);
    expect(error).toBeLessThan(1e-7);
    expect(w.zoneName(LODGE.x, LODGE.z)).toBe(KESTREL);
    expect(w.zoneName(SUMMIT.x, SUMMIT.z)).toBe(KESTREL);
  });

  it('gives the lodge and tram level forecourts, standing room on the summit and carriages clearance on both sides', () => {
    for (const [i, rect] of [LODGE_PAD, ...TRAM_PADS].entries()) {
      const y = i === 0 ? LODGE.y : TRAM_STOPS[i - 1]!.y;
      for (let x = rect.minX; x <= rect.maxX; x++) for (let z = rect.minZ; z <= rect.maxZ; z++) expect(kestrelGround(x, z)).toBe(y);
    }
    for (const tower of TRAM_TOWERS) {
      const t = (tower.z - TRAM_STOPS[0].z) / (TRAM_STOPS[1].z - TRAM_STOPS[0].z);
      const p = tramPoint(t);
      expect(p.y).toBeCloseTo(tower.y, 6);
      expect(kestrelGround(p.x, p.z)).toBe(tower.ground);
    }
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      expect(kestrelGround(SUMMIT.x + 5 * Math.cos(a), SUMMIT.z + 5 * Math.sin(a))).toBeCloseTo(SUMMIT.y, 5);
    }
    let clear = Infinity, road = Infinity;
    for (let s = 0; s <= TRAM_LENGTH; s += 0.25) for (let off = -6; off <= 6; off++) {
      const p = tramPoint(s / TRAM_LENGTH, off);
      const height = p.y - kestrelGround(p.x, p.z);
      clear = Math.min(clear, height);
      if (kestrelRoadEdge(p.x, p.z) <= 0) road = Math.min(road, height);
    }
    expect(clear).toBeGreaterThanOrEqual(7 - 1e-6);
    expect(road).toBeGreaterThan(14);
  });

  it('leaves the full carriageway clear around every bend and keeps the shoulders near the centre height', () => {
    let grade = 0, cross = 0, obstruction = -1, clearance = Infinity;
    // Include overhanging signs above car height and trees growing under the bridge approaches.
    for (let s = BRIDGE_BOX.minZ - BRIDGE_BOX.maxZ; s < KESTREL_LENGTH; s += 0.25) {
      const { x, z } = s < 0 ? { x: centre, z: BRIDGE_BOX.minZ - s } : kestrelPoint(s);
      const y = w.groundHeight(x, z);
      w.grid.query(x - 6, z - 6, x + 6, z + 6, c => {
        if (c.y1 > y + 0.1 && c.y0 < y + 4.5) clearance = Math.min(clearance, colliderDist(c, x, z));
      });
    }
    for (let s = 0; s < KESTREL_LENGTH; s += 0.5) {
      const p = kestrelPoint(s);
      if (!w.isFree(p.x, p.z, 4) || !w.isOnRoad(p.x, p.z)) obstruction = s;
      grade = Math.max(grade, 2 * Math.abs(kestrelPoint(s + 0.5).y - p.y));
      for (const side of [-4, 0, 4]) {
        const x = p.x - side * Math.cos(p.heading), z = p.z + side * Math.sin(p.heading);
        cross = Math.max(cross, Math.abs(w.groundHeight(x, z) - p.y));
        if (w.slideAt(x, z)) obstruction = s;
      }
    }
    expect(obstruction).toBe(-1);
    expect(clearance).toBeGreaterThan(4.9);
    expect(grade).toBeLessThan(0.12);
    expect(cross).toBeLessThan(0.06);
    for (const p of TURNOUTS) {
      expect(kestrelRoadEdge(p.x, p.z)).toBeLessThan(-4);
      expect(kestrelGround(p.x, p.z)).toBeCloseTo(p.y, 3);
    }
  });

  it('lets the tyres slide farther in loose material just outside the asphalt', () => {
    const lateral = (z: number) => {
      const sim = fresh();
      const v = sim.spawnVehicle('sports', -3442, z, Math.PI / 2);
      placeInCar(sim, v);
      v.vel.z = 5;
      step(sim, DT);
      return v.vel.z;
    };
    expect(lateral(-717)).toBeGreaterThan(lateral(-724));
  });

  it('keeps a bridge-high road, sidewalks and solid approaches above a fully navigable race channel', () => {
    const { minZ, maxZ } = BRIDGE_CHANNEL;
    expect(w.zoneName(centre, -470)).toBe(KESTREL_BRIDGE);
    expect(trailEdge(centre, -374)).toBeLessThan(0);
    expect(coverAt(buildCoverMap(w), centre, -470)).toBeCloseTo(bridgeHeight(-470), 1);
    expect(w.lineOfSight(centre, WATER_Y, -470, centre, 11, -470)).toBe(false);
    expect(w.lineOfSight(centre - 15, 1, -470, centre + 15, 1, -470)).toBe(true);
    for (let z = BRIDGE_BOX.minZ; z <= BRIDGE_BOX.maxZ; z++) {
      const y = bridgeHeight(z);
      expect(w.isFree(centre, z, 4)).toBe(true);
      expect(w.groundHeight(centre, z)).toBeCloseTo(y, 5);
      expect(w.groundHeight(centre + 5, z)).toBeCloseTo(y + CURB_H, 5);
      if (z > minZ && z < maxZ) {
        expect(w.waterDepth(centre, z, WATER_Y)).toBeGreaterThan(4);
        expect(y - BRIDGE_SLAB - WATER_Y).toBeGreaterThan(6);
      } else expect(w.waterDepth(centre, z, WATER_Y)).toBeLessThan(0);
    }
  });

  it('keeps a speedboat and chase camera under the span on the Beacon Run line', () => {
    const sim = fresh();
    const boat = sim.spawnVehicle('speedboat', -3547, -484, Math.atan2(173, 38));
    const health = boat.health;
    placeInCar(sim, boat);
    const cam = camera(sim);
    let clearance = Infinity;
    for (let i = 0; i < 15 / DT && boat.pos.x < -3438; i++) {
      step(sim, DT, behind(sim.player, { throttle: 1 }));
      cam.update(DT, sim, false);
      const p = cam.camera.position;
      if (rectContains(BRIDGE_BOX, p.x, p.z)) clearance = Math.min(clearance, bridgeHeight(p.z) - BRIDGE_SLAB - p.y);
    }
    expect(boat.pos.x).toBeGreaterThanOrEqual(-3438);
    expect(boat.health).toBe(health);
    expect(boat.pos.y).toBe(WATER_Y);
    expect(clearance).toBeGreaterThan(0.2);
    expect(Number.isFinite(clearance)).toBe(true);
  });

  it.each(['sports', 'sportbike'] as const)('drives the %s in the right lane both ways from the Seawall to the lodge', (kind) => {
    // A point 10 m ahead steers the front wheels. Ease off 30 m before a hairpin and accelerate out.
    const at = (s: number) => s < 0 ? { x: centre, z: BRIDGE_BOX.minZ - s, heading: Math.PI } : kestrelPoint(s);
    for (const dir of [-1, 1]) {
      const lane = (s: number) => {
        const p = at(s);
        return { x: p.x - dir * 1.8 * Math.cos(p.heading), z: p.z + dir * 1.8 * Math.sin(p.heading), heading: p.heading };
      };
      const sim = fresh();
      const start = lane(dir === 1 ? -257 : KESTREL_LENGTH - 3);
      const v = sim.spawnVehicle(kind, start.x, start.z, start.heading + (dir === 1 ? 0 : Math.PI));
      const health = v.health;
      placeInCar(sim, v);
      const cam = camera(sim);
      let arrived = false, airborne = false, clearance = Infinity;
      for (let n = 0; n < 1400; n++) {
        const { x, z } = v.pos;
        const s = z > BRIDGE_BOX.minZ ? BRIDGE_BOX.minZ - z : kestrelProjection(x, z).s;
        if (dir === 1 ? s > KESTREL_LENGTH - 6 : s < -255) {
          arrived = true;
          break;
        }
        const aim = lane(s + dir * 10);
        const turn = wrapAngle(v.heading - Math.atan2(aim.x - x, aim.z - z));
        const delta = Math.atan(1.2 * v.spec.length * Math.sin(turn) / Math.hypot(aim.x - x, aim.z - z));
        const steer = clamp(delta / steerLimit(v.spec, v.speed), -1, 1);
        let limit = dir === -1 && s < -210 ? 10 : 22;
        for (let a = 0; a <= 30; a += 10) if (Math.abs(wrapAngle(at(s + dir * (a + 15)).heading - at(s + dir * a).heading)) > 0.25) limit = 12;
        step(sim, 0.1, input({ steer, throttle: v.speed < limit - 0.5 ? 1 : 0, brake: v.speed > limit + 1 ? 1 : 0 }));
        cam.update(0.1, sim, false);
        const p = cam.camera.position;
        clearance = Math.min(clearance, p.y - w.groundHeight(p.x, p.z, v.pos.y));
        airborne ||= v.airborne;
      }
      expect(arrived).toBe(true);
      expect(v.health).toBe(health);
      expect(airborne).toBe(false);
      expect(clearance).toBeGreaterThan(1.5);
    }
  });

  it('stops shots below the rock face, slides downhill and accounts for crags under a helicopter', () => {
    const { x, y, z } = SUMMIT;
    expect(w.riseRay(x, y + 5, z, 0, -1, 0, 0, 10)).toBeCloseTo(5);
    expect(w.riseRay(x, y + 1, z, 5, 0, 0, 0, 1)).toBe(-1);
    expect(w.riseRay(-3614, 180, -1000, 0, 0, 130, 0, 1)).toBeGreaterThan(0);
    expect(kestrelTop(-3614, -924, 7)).toBeGreaterThan(190);
    let faces = 0;
    for (let i = -3688; i < -3328; i += 5) for (let j = -990; j < -925; j += 5) {
      const down = w.slideAt(i, j);
      if (!down) continue;
      expect(down.slope).toBeGreaterThan(0.8);
      expect(Math.hypot(down.x, down.z)).toBeCloseTo(1);
      faces++;
    }
    expect(faces).toBeGreaterThan(200);
  });

  it('runs to the summit and back without slipping off the trail or losing sight of the player', () => {
    const sim = fresh(), p = sim.player.pos;
    const at = pointsOn(KESTREL_TRAIL), length = lineLength(KESTREL_TRAIL);
    teleport(sim, at(0).x, at(0).z);
    const cam = camera(sim);
    const health = sim.player.health;
    let visible = true, edge = -Infinity;
    for (const goal of [length, 0]) {
      let remaining = length;
      for (let frame = 0; frame < 700; frame++) {
        const s = nearestOnLine(KESTREL_TRAIL, p.x, p.z).s;
        remaining = Math.abs(goal - s);
        if (remaining < 0.6) break;
        const aim = at(clamp(s + Math.sign(goal - s) * 1.9, 0, length));
        cam.yaw = Math.atan2(aim.x - p.x, aim.z - p.z);
        step(sim, 0.05, input({ cameraYaw: cam.yaw, moveZ: 1, sprint: true }));
        cam.update(0.05, sim, false);
        const v = cam.camera.position;
        visible &&= w.lineOfSight(p.x, p.y + 1.5, p.z, v.x, v.y, v.z);
        edge = Math.max(edge, kestrelTrailEdge(p.x, p.z));
      }
      expect(remaining).toBeLessThan(0.6);
    }
    expect(visible).toBe(true);
    expect(edge).toBeLessThan(0);
    expect(sim.player.health).toBe(health);
  });

  it('keeps the walkers on the summit trail and thins their numbers after dark', () => {
    for (const hour of [14, 23]) {
      const sim = new Sim({ world: w, ambient: true, police: false, streetCrime: true });
      sim.clock.set(hour);
      teleport(sim, -3466, -931);
      sim.populate();
      let peak = 0;
      for (let i = 0; i < 40; i++) {
        const hikers = sim.characters.filter(c => c.owner === 'ped' && !c.removed && isKestrel(c.pos.x, c.pos.z));
        peak = Math.max(peak, hikers.length);
        for (const { pos: p } of hikers) {
          expect(kestrelTrailEdge(p.x, p.z)).toBeLessThan(0);
          expect(p.y).toBeCloseTo(kestrelGround(p.x, p.z), 4);
        }
        step(sim, 0.5);
      }
      expect(peak).toBeGreaterThan(0);
      expect(peak).toBeLessThanOrEqual(hour === 14 ? 5 : 2);
    }
  });

  it('plants the High grass on both verges at Raven Head while keeping the road and bridge walks bare', () => {
    installCanvasStubs();
    // A dense meadow makes every possible grass tile count, regardless of the forest texture.
    const map = { box: BRIDGE_BOX, w: 1, h: 1, data: new Uint8Array([255, 0, 0, 255]), rows: new Uint8Array(4) };
    const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2() } };
    const scan = vi.spyOn(assets, 'texture').mockReturnValueOnce(new THREE.DataTexture(new Uint8Array(4), 1, 1));
    const meadow = new Meadow({ world: w } as CountryView, map, wind);
    scan.mockRestore();
    meadow.setEnabled(true);
    const apron = BRIDGE_BOX.maxZ - 5;
    const heights = vi.spyOn(w, 'groundHeight');
    for (let i = 0; i < 12; i++) meadow.update(centre, apron);
    // Placing a clump reuses the terrain sample taken when checking clearance.
    const samples = heights.mock.calls.map(([x, z]) => `${x},${z}`);
    heights.mockRestore();
    expect(samples.length).toBeGreaterThan(0);
    expect(new Set(samples).size).toBe(samples.length);
    let onDeck = 0, left = 0, right = 0;
    for (const mesh of meadow.group.children as THREE.InstancedMesh[]) {
      if (!mesh.visible) continue;
      const m = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) {
        const x = m[16 * i + 12]!, z = m[16 * i + 14]!;
        if (rectContains(BRIDGE_BOX, x, z, 0.3)) onDeck++;
        else if (Math.abs(z - apron) < 8 && Math.abs(x - centre) < 16) {
          if (x < centre) left++;
          else right++;
        }
      }
    }
    expect(Math.min(left, right)).toBeGreaterThan(0);
    expect(onDeck).toBe(0);
  });
});
