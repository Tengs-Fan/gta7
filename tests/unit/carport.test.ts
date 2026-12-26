import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { mapleLighting } from '../../src/render/city/mapleCourt';
import type { CityHalo, CityPool } from '../../src/render/lightSprites';
import { places } from '../../src/sim/activities/places';
import { GARAGE_KEY, storedCars } from '../../src/sim/properties';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { CARPORT } from '../../src/world/carport';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { localX, localZ, toWorld } from '../../src/world/frame';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

const W = world();
const { garageArea: area, garageBays } = places(W);
const { frame } = area;
const gap = (p: { x: number; z: number }) => area.maxX - CARPORT.wallDepth - localX(frame, p.x, p.z);

describe('the concrete wall behind the safehouse parking bays', () => {
  it('stops the camera at the drawn surface across all four bays', () => {
    const hit = makeRayHit();
    expect(garageBays).toHaveLength(4);
    for (const { x, z, heading } of garageBays) {
      const cast = W.grid.raycast(x, 1.8, z, Math.sin(heading), 0, Math.cos(heading), 6, hit, blocksCamera);
      expect(cast).toBe(true);
      expect(hit.collider).toBe(W.carport.wall);
      expect(gap(hit)).toBeCloseTo(0, 6);
    }
    // Looking out from the third bay on foot used to put the lens behind the concrete.
    const sim = makeSim({ world: W, police: false });
    const p = toWorld(frame, area.maxX - 2.8, area.minZ + 10);
    teleport(sim, p.x, p.z);
    sim.player.heading = frame.rot - 1.42;
    const view = new CameraController(16 / 9);
    view.mode = 'play';
    view.reset(sim);
    view.yaw = sim.player.heading;
    view.pitch = -0.05;
    for (let i = 0; i < 30; i++) {
      view.update(1 / 60, sim, false);
      expect(gap(view.camera.position)).toBeGreaterThan(0);
    }
  });

  it('stops a sprint on foot at the concrete, including from the alley in the old grid', () => {
    const sim = makeSim({ world: W, police: false });
    const bay = garageBays[1]!;
    teleport(sim, bay.x, bay.z);
    step(sim, 1, input({ cameraYaw: bay.heading, moveZ: 1, sprint: true }));
    expect(gap(sim.player.pos)).toBeCloseTo(sim.player.radius, 2);
    // The recorded single-player walk used to pass through the other side here.
    if (!W.layout.sites?.garage) {
      teleport(sim, area.maxX + 1, bay.z);
      step(sim, 1, input({ cameraYaw: -Math.PI / 2, moveZ: 1, sprint: true }));
      expect(sim.player.pos.x).toBeCloseTo(area.maxX + sim.player.radius, 2);
    }
  });

  it('stops a car at the bumper and lets the driver back out', () => {
    const sim = makeSim({ world: W, police: false });
    const b = garageBays[2]!;
    const car = sim.spawnVehicle('sedan', b.x, b.z, b.heading);
    placeInCar(sim, car);
    car.vel.x = 5 * Math.sin(b.heading);
    car.vel.z = 5 * Math.cos(b.heading);
    step(sim, 1, input({ throttle: 1 }));
    expect(gap(car.pos) - car.halfL).toBeCloseTo(0, 2);
    expect(car.speed).toBeLessThan(0.2);
    step(sim, 1.75, input({ brake: 1 }));
    expect(localX(frame, car.pos.x, car.pos.z)).toBeLessThan(area.minX);
  });

  it('restores long vehicles against the stop line and leaves ordinary cars centred', () => {
    const sim = makeSim({ world: W, police: false });
    const kinds = ['sedan', 'pickup', 'bus', 'firetruck'];
    applyExt(sim, { [GARAGE_KEY]: { owned: true, cars: kinds.map(kind => ({ kind })) } });
    const cars = storedCars(sim);
    expect(cars.map(v => v.kind)).toEqual(kinds);
    cars.forEach((v, i) => {
      expect(gap(v.pos) - v.halfL).toBeGreaterThan(0.5);
      if (i < 2) {
        expect(v.pos.x).toBe(garageBays[i]!.x);
        expect(v.pos.z).toBe(garageBays[i]!.z);
      }
    });
    step(sim, 0.25);
    expect(serializeExt(sim)?.[GARAGE_KEY]).toMatchObject({ owned: true, cars: kinds.map(kind => ({ kind })) });

    const truck = cars[3]!;
    const door = toWorld(frame, localX(frame, truck.pos.x, truck.pos.z) + 0.32, localZ(frame, truck.pos.x, truck.pos.z) + 1.6);
    teleport(sim, door.x, door.z);
    const pressF = () => {
      sim.update(1 / 60, input({ enterExit: true }));
      step(sim, 2);
    };
    pressF();
    expect(sim.player.vehicle?.id).toBe(truck.id);
    pressF();
    expect(sim.player.vehicle).toBeNull();
    expect(W.isFree(sim.player.pos.x, sim.player.pos.z, 0.33)).toBe(true);
    pressF();
    expect(sim.player.vehicle?.id).toBe(truck.id);
    step(sim, 1.5, input({ brake: 1 }));
    expect(storedCars(sim)).toHaveLength(3);
    expect(localX(frame, truck.pos.x, truck.pos.z)).toBeLessThan(area.minX);
  });
});

it('lights the service wall across the aisle and faces the garage sign toward Maple', () => {
  const lights: CityHalo[] = [], pools: CityPool[] = [];
  mapleLighting(W.layout, lights, pools);
  const lot = W.layout.sites?.garage;
  if (!lot) {
    expect(lights).toHaveLength(0);
    expect(pools).toHaveLength(0);
    return;
  }
  expect(lights).toHaveLength(3);
  expect(pools).toHaveLength(5);
  for (let i = 0; i < lights.length; i++) {
    const lens = lights[i]!, pool = pools[i]!;
    expect(localX(frame, lens.x, lens.z)).toBeLessThan(area.minX);
    expect(localZ(frame, lens.x, lens.z)).toBeGreaterThan(area.minZ);
    expect(localZ(frame, lens.x, lens.z)).toBeLessThan(area.maxZ);
    expect(lens.x - pool.x).toBeCloseTo(pool.nx * 0.67);
    expect(lens.z - pool.z).toBeCloseTo(pool.nz * 0.67);
  }
  for (const spill of pools.slice(-2)) {
    const at = localZ(frame, spill.x + spill.nx * spill.reach, spill.z + spill.nz * spill.reach);
    expect(at).toBeLessThan(area.minZ);
  }
});
