import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { CROWN_EAST, CROWN_LENGTH, crownPoint, crownProjection } from '../../src/world/country/crownRoute';
import { CROWN_WEST } from '../../src/world/country/crownSeam';
import { input, makeSim, placeInCar, step, world } from './helpers';

const w = world();

// Extend the survey along the Narrows deck to the first city block, and
// along the short approach from Valley Loop on the other side.
function lanePoint(s: number, dir: number) {
  const p = crownPoint(s, dir * 2.2);
  if (s < 0) p.x += s;
  if (s > CROWN_LENGTH) p.x += s - CROWN_LENGTH;
  return p;
}

describe('Pacific Way across the Crown Range', () => {
  it.each([-1, 1])('drives all six bends and the bridge with steering keys, direction %i', dir => {
    const sim = makeSim({ world: w, police: false });
    const start = dir > 0 ? -258 : CROWN_LENGTH + 42;
    const p = lanePoint(start, dir);
    const car = sim.spawnVehicle('sports', p.x, p.z, dir * Math.PI / 2);
    placeInCar(sim, car);
    let high = 0, worst = 0, progress = 0;
    let airborne = false;
    // Read the road every six frames. W, S and taps on A or D are the only inputs.
    for (let i = 0; i < 800; i++) {
      const { x, y, z } = car.pos;
      const s = x < CROWN_WEST ? x - CROWN_WEST : x > CROWN_EAST ? CROWN_LENGTH + x - CROWN_EAST : crownProjection(x, z).s;
      const lane = lanePoint(s, dir);
      high = Math.max(high, y);
      worst = Math.max(worst, Math.hypot(lane.x - x, lane.z - z));
      airborne ||= car.airborne;
      progress = (s - start) * dir;
      if (progress > CROWN_LENGTH + 294) break;
      const aim = lanePoint(s + dir * 16, dir);
      const turn = wrapAngle(car.heading + 0.08 * car.angVel - Math.atan2(aim.x - x, aim.z - z));
      const steer = Math.abs(turn) > 0.038 ? Math.sign(turn) : 0;
      step(sim, 0.1, input({ steer, steerDigital: !!steer, throttle: car.speed < 21.5 ? 1 : 0, brake: car.speed > 23 ? 1 : 0 }));
    }
    expect(progress).toBeGreaterThan(CROWN_LENGTH + 294);
    expect(airborne).toBe(false);
    expect(high).toBeCloseTo(62, 1);
    expect(worst).toBeLessThan(1.55);
    expect(car.health).toBe(car.spec.health);
    expect(sim.player.vehicle).toBe(car);
  });

  it.each([['bus', -1], ['tractor', 1], ['sedan', 1], ['sportbike', -1]] as const)(
    'keeps the %s in its own lane on a wet climb, without steering assistance', (kind, dir) => {
      const sim = makeSim({ world: w, police: false });
      sim.weather.override('rain', 0);
      const start = dir > 0 ? 8 : CROWN_LENGTH - 9;
      const p = lanePoint(start, dir);
      const heading = dir * Math.PI / 2;
      const car = sim.spawnVehicle(kind, p.x, p.z, heading);
      car.owner = 'traffic';
      car.persistent = true;
      sim.addDriver(car, 'civilian', 'traffic').owner = 'traffic';
      const { lane, s } = w.roads.nearestLane(p.x, p.z, heading);
      car.ai!.setLane(lane, s);
      let worst = 0, progress = 0;
      for (let i = 0; i < 1300; i++) {
        step(sim, 0.1);
        const { x, z } = car.pos;
        const pos = crownProjection(x, z);
        progress = (pos.s - start) * dir;
        worst = Math.max(worst, Math.abs(pos.side * dir - 2.05));
        if (progress > CROWN_LENGTH - 12) break;
      }
      expect(progress).toBeGreaterThan(CROWN_LENGTH - 12);
      expect(car.health).toBe(car.spec.health);
      expect(worst).toBeLessThan(0.65);
    },
  );

  it('coasts farther downhill and holds a parked car on the grade', () => {
    const coast = (dir: number) => {
      const sim = makeSim({ world: w, police: false });
      const p = lanePoint(251, dir);
      const car = sim.spawnVehicle('sports', p.x, p.z, p.heading + (dir === 1 ? 0 : Math.PI));
      placeInCar(sim, car);
      car.vel.x = Math.sin(car.heading) * 19;
      car.vel.z = Math.cos(car.heading) * 19;
      step(sim, 1);
      const rolling = car.speed;
      step(sim, 4, input({ handbrake: true }));
      const parked = { ...car.pos };
      step(sim, 2, input({ handbrake: true }));
      expect(car.pos).toEqual(parked);
      return rolling;
    };
    const difference = coast(-1) - coast(1);
    expect(difference).toBeGreaterThan(2.1);
    expect(difference).toBeLessThan(2.5);
  });
});
