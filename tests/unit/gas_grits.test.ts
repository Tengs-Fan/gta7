import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { input, makeSim, placeInCar, step, world } from './helpers';
import { REPAIR_COST } from '../../src/sim/gasGrits';
import { SERVICE_PAD } from '../../src/world/country/gasGrits';
import { rectCX, rectCZ } from '../../src/world/layout';

const bay = { x: rectCX(SERVICE_PAD), z: rectCZ(SERVICE_PAD) };
const w = world();

function park(heading = Math.PI, x = bay.x, z = bay.z) {
  const sim = makeSim({ world: w, police: false });
  const car = sim.spawnVehicle('sedan', x, z, heading);
  placeInCar(sim, car);
  car.health = car.spec.health * 0.55;
  const garage = sim.peds.gasGrits!;
  garage.stream(car.pos);
  const tess = garage.attendant!;
  const horn = () => sim.update(1 / 60, input({ hornPressed: true, horn: true }));
  const paid: number[] = [];
  sim.events.on('money', (e) => paid.push(e.amount));
  return { sim, car, garage, tess, horn, paid };
}

describe('Gas & Grits full service', () => {
  it('lets the driver call Tess with the horn and charges once, at the wheel', () => {
    const { sim, tess, car, paid, horn } = park();
    const start = { ...tess.pos }, paint = car.color;
    expect(sim.interactions.prompt()).toContain(`$${REPAIR_COST}`);
    horn();
    expect(sim.interactions.prompt()).toContain('on her way');
    step(sim, 4);
    expect(Math.hypot(tess.pos.x - start.x, tess.pos.z - start.z)).toBeGreaterThan(5);
    expect(car.condition).toBe(0.55);
    expect(paid).toEqual([]);
    horn();
    step(sim, 14);
    expect(paid).toEqual([-REPAIR_COST]);
    expect(sim.progress.money).toBe(250 - REPAIR_COST);
    expect(car.condition).toBe(1);
    expect(car.color).toBe(paint);
    expect(sim.interactions.prompt()).toContain('good shape');
    horn();
    step(sim, 5);
    expect(paid).toHaveLength(1);
    expect(Math.hypot(tess.pos.x - start.x, tess.pos.z - start.z)).toBeLessThan(0.2);
  });

  it('can reach the wheel without walking through the car from both directions and at an angle', () => {
    for (const heading of [0, 0.48, 1.56, 2.69, Math.PI, 3.44, 5.91]) {
      const { sim, car, tess, horn } = park(heading);
      horn();
      let closest = Infinity, kneel = 0;
      for (let n = 0; n < 620; n++) {
        sim.update(1 / 30, input());
        const dx = tess.pos.x - car.pos.x, dz = tess.pos.z - car.pos.z;
        const side = Math.abs(Math.cos(heading) * dx - Math.sin(heading) * dz);
        const along = Math.abs(Math.sin(heading) * dx + Math.cos(heading) * dz);
        closest = Math.min(closest, Math.max(side - car.halfW, along - car.halfL));
        if (tess.brain!.mechanic!.elapsed > 0) kneel++;
      }
      expect(closest, `heading ${heading}`).toBeGreaterThan(0.35);
      expect(kneel, `heading ${heading}`).toBeGreaterThan(90);
      expect(car.condition).toBe(1);
    }
  });

  it('starts with the punctured wheel, even at full health', () => {
    for (let i = 0; i < 4; i++) {
      const { sim, tess, car, paid, horn } = park();
      car.health = car.spec.health;
      car.flat[i] = true;
      horn();
      expect(tess.brain!.mechanic!.target?.index).toBe(i);
      step(sim, 16);
      expect(car.flat.includes(true)).toBe(false);
      expect(paid).toEqual([-REPAIR_COST]);
      expect(tess.brain!.mechanic!.target).toBeUndefined();
    }
  });

  it('keeps the horn free for drivers outside the bay, short on cash or wanted', () => {
    const { sim, car, tess, horn } = park();
    let beeps = 0;
    sim.events.on('horn', () => beeps++);
    car.pos.z += 5;
    expect(sim.interactions.prompt()).toContain('yellow box');
    horn();
    car.pos.z -= 5;
    sim.progress.money = REPAIR_COST - 1;
    expect(sim.interactions.prompt()).toContain('need');
    horn();
    sim.progress.money = REPAIR_COST;
    sim.wanted.setLevel(1);
    expect(sim.interactions.prompt()).toContain('cops');
    horn();
    expect(tess.brain!.mechanic!.target).toBeUndefined();
    expect(beeps).toBe(3);
  });

  it.each(['heat', 'pump', 'exit', 'stagger'] as const)('cancels a repair in progress without billing for it (%s)', (reason) => {
    const { sim, car, tess, horn, paid } = park();
    horn();
    for (let i = 0; i < 360 && tess.brain!.mechanic!.elapsed < 1.5; i++) sim.update(1 / 30, input());
    expect(tess.brain!.mechanic!.elapsed).toBeGreaterThan(1);
    const pump = w.grid.colliders[w.propColliders[w.layout.country.places.town.pumps[0]!]!]!;
    try {
      if (reason === 'heat') sim.wanted.setLevel(2);
      if (reason === 'pump') pump.broken = true;
      if (reason === 'exit') sim.update(1 / 60, input({ enterExit: true }));
      if (reason === 'stagger') tess.staggerTimer = 0.3;
      step(sim, 5);
      expect(paid).toEqual([]);
      expect(tess.brain!.mechanic!.target).toBeUndefined();
      expect(car.condition).toBeLessThan(0.6);
      if (reason === 'pump') expect(sim.interactions.prompt()).toContain('closed');
    } finally {
      pump.broken = false;
    }
  });

  it('orbits toward a flat only for an idle chase camera and gives the stick priority', () => {
    const { sim, car, horn } = park(0);
    car.flat[1] = true;
    horn();
    expect(sim.interactions.serviceWheel).toBeUndefined();
    step(sim, 5);
    expect(sim.interactions.serviceWheel).toBe(1);
    const camera = (turn: boolean, calm = false, far = false) => {
      const cam = new CameraController(16 / 9);
      cam.mode = 'play';
      cam.reducedMotion = calm;
      cam.zoomLevel = far ? 1 : 0;
      cam.reset(sim);
      for (let i = 0; i < 100; i++) cam.update(1 / 30, sim, false);
      const x = cam.camera.position.x - car.pos.x;
      if (turn) {
        cam.look(950, 0);
        for (let i = 0; i < 120; i++) cam.update(1 / 30, sim, false);
        expect(cam.camera.position.x).toBeGreaterThan(car.pos.x + 1);
      }
      return x;
    };
    expect(camera(true)).toBeLessThan(-2);
    expect(camera(false, true)).toBeCloseTo(0, 2);
    expect(camera(false, false, true)).toBeCloseTo(0, 2);
  });

  it('retires the attendant on leaving town and avoids doubling her on return', () => {
    const { sim, garage, tess, horn } = park();
    horn();
    garage.stream({ x: 0, z: 0 });
    expect(tess.removed).toBe(true);
    garage.stream(bay);
    garage.stream(bay);
    expect(sim.characters.filter((c) => !c.removed && c.brain?.mechanic)).toEqual([garage.attendant]);
    expect(sim.interactions.prompt()).toContain('call Tess');
  });

  it('cancels on departure, leaving the player in control and the damage unpaid', () => {
    const { sim, car, paid, horn } = park();
    horn();
    step(sim, 1.3);
    step(sim, 1.6, input({ throttle: 1 }));
    expect(car.speed).toBeGreaterThan(1);
    step(sim, 16);
    expect(paid).toEqual([]);
    expect(car.condition).toBeLessThan(0.6);
  });
});
