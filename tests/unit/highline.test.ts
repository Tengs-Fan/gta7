import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { dustAt } from '../../src/render/fx/puffs';
import { highlineGeometry } from '../../src/render/country/highline';
import { places } from '../../src/sim/activities/places';
import { HIGHLINE_BIKE, HIGHLINE_HALF, HIGHLINE_LENGTH, highlinePoint, highlineProjection, highlineSpot } from '../../src/world/country/highline';
import { highlinePosts } from '../../src/world/country/highlineSigns';
import { WATER_Y } from '../../src/world/constants';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

const w = world();

describe('Highline Trail over Cathedral Reach', () => {
  it('keeps the track clear all the way from the Seawall to Pacific Way, including over navigable water', () => {
    let tunnel = 0, blocked = 0;
    for (let s = 0; s < HIGHLINE_LENGTH; s += 0.25) {
      for (const k of [-1.8, 0, 1.8]) {
        const { x, z } = highlineSpot(s, k);
        const y = w.groundHeight(x, z);
        if (y < WATER_Y + 3 || w.slideAt(x, z, y) || !w.isFree(x, z, 0.6)) blocked++;
        if (!k && w.groundHeight(x, z, WATER_Y) < WATER_Y - 3) tunnel += 0.25;
      }
    }
    expect(blocked).toBe(0);
    expect(tunnel).toBeGreaterThan(50);
    const marks = highlinePosts(w);
    expect(marks.filter(p => p.mark === 'start' || p.mark === 'finish')).toHaveLength(4);
    for (const { frame, y } of marks) {
      expect(w.groundHeight(frame.x, frame.z)).toBe(y);
      expect(w.isFree(frame.x, frame.z, 0.18)).toBe(false);
    }
    const { timber, labels } = highlineGeometry(w);
    expect(timber.getAttribute('position').count).toBeGreaterThan(labels.getAttribute('position').count);
    expect(labels.getAttribute('position').count).toBeGreaterThan(4 * marks.length);
    const bike = places(w).depots.find(d => d.name === 'Highline Downhill')!;
    expect(bike).toMatchObject({ kind: 'sportbike', ...HIGHLINE_BIKE });
    expect(w.isFree(bike.x, bike.z, 1.2)).toBe(true);
    expect(highlineProjection(bike.x, bike.z).d).toBeGreaterThan(HIGHLINE_HALF + 0.9);
  });

  it('walks both ways without swimming, sliding or losing sight of the player', () => {
    const sim = makeSim({ world: w, police: false });
    const head = highlinePoint(0);
    teleport(sim, head.x, head.z);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    const p = sim.player.pos, health = sim.player.health;
    for (const dir of [1, -1]) {
      cam.reset(sim);
      cam.pitch = -0.16;
      let left = HIGHLINE_LENGTH, off = 0, blocked = 0, wet = 0;
      for (let i = 0; i < 2100; i++) {
        const { s, d } = highlineProjection(p.x, p.z);
        left = dir > 0 ? HIGHLINE_LENGTH - s : s;
        if (left < 0.7) break;
        const target = highlineSpot(s + dir * Math.min(2, left), Math.sin(s / 19) * 0.45);
        cam.yaw = Math.atan2(target.x - p.x, target.z - p.z);
        step(sim, 0.1, input({ cameraYaw: cam.yaw, moveZ: 1, sprint: true }));
        cam.update(0.1, sim, false);
        const eye = cam.camera.position;
        if (!w.lineOfSight(p.x, p.y + 1.5, p.z, eye.x, eye.y, eye.z)) blocked++;
        if (sim.player.state === 'swimming') wet++;
        off = Math.max(off, d);
      }
      expect({ blocked, wet }).toEqual({ blocked: 0, wet: 0 });
      expect(left).toBeLessThan(0.7);
      expect(off).toBeLessThan(0.8);
    }
    expect(sim.player.health).toBe(health);
  });

  it('keeps the gravel grip over the tunnel and throws dust on the track alone', () => {
    const turn = (s: number) => {
      const sim = makeSim({ world: w, police: false });
      const p = highlinePoint(s);
      const v = sim.spawnVehicle('sportbike', p.x, p.z, Math.atan2(p.dx, p.dz));
      placeInCar(sim, v);
      v.vel.x = p.dx * 20;
      v.vel.z = p.dz * 20;
      v.steer = 1;
      step(sim, 1 / 60, input({ steer: 1 }));
      return Math.abs(v.angVel);
    };
    const rate = turn(200);
    expect(rate).toBeGreaterThan(0);
    expect(turn(460)).toBeCloseTo(rate, 6);
    const { x, z } = highlinePoint(200);
    const dirt = new Color();
    expect(dustAt(w, x, z, dirt, w.groundHeight(x, z))).toBe(true);
    expect(dustAt(w, x, z, dirt, WATER_Y)).toBe(false);
  });

  it.each([1, -1])('rides the wet trail with steering keys, direction %i', dir => {
    const sim = makeSim({ world: w, police: false });
    sim.weather.override('rain', 0);
    const p = highlinePoint(dir > 0 ? 0 : HIGHLINE_LENGTH);
    const bike = sim.spawnVehicle('sportbike', p.x, p.z, Math.atan2(p.dx * dir, p.dz * dir));
    placeInCar(sim, bike);
    let progress = 0, worst = 0;
    for (let i = 0; i < 600; i++) {
      const { x, z } = bike.pos;
      const { s, d } = highlineProjection(x, z);
      progress = dir > 0 ? s : HIGHLINE_LENGTH - s;
      worst = Math.max(worst, d);
      if (progress > HIGHLINE_LENGTH - 1 || bike.driver !== sim.player) break;
      const target = highlinePoint(s + dir * (4 + 0.31 * bike.speed));
      const error = wrapAngle(bike.heading + 0.09 * bike.angVel - Math.atan2(target.x - x, target.z - z));
      const steer = Math.abs(error) > 0.035 ? Math.sign(error) : 0;
      step(sim, 0.1, input({ steer, steerDigital: !!steer, throttle: bike.speed < 14 ? 1 : 0, brake: bike.speed > 15 ? 1 : 0 }));
    }
    expect(progress).toBeGreaterThan(HIGHLINE_LENGTH - 1);
    expect(worst).toBeLessThan(1.4);
    expect(sim.player.vehicle).toBe(bike);
    expect(bike.health).toBe(bike.spec.health);
  });
});
