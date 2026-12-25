import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { PhotoCamera } from '../../src/render/photo';
import { makeSim, placeInCar, teleport } from './helpers';

function setup(driving = false) {
  const sim = makeSim({ police: false });
  const { x, z } = sim.roads.node(4, 4);
  teleport(sim, x, z);
  if (driving) placeInCar(sim, sim.spawnVehicle('sedan', x, z, 0));
  const ctl = new CameraController(16 / 9);
  ctl.mode = 'play';
  const cam = ctl.camera;
  cam.position.set(x + 1, 3, z - 5);
  cam.rotation.set(-0.1, Math.PI, 0, 'YXZ');
  cam.updateMatrixWorld();
  const lens = new PhotoCamera(ctl, sim, sim.player);
  return { lens, cam, sim, x, z };
}

describe('photo mode', () => {
  it('composes the subject off-centre without moving the lens and restores the gameplay projection', () => {
    const { lens, cam } = setup();
    const before = cam.matrixWorld.clone();
    const projection = cam.projectionMatrix.clone();
    lens.apply();
    const first = cam.position.clone();
    const subject = () => lens.subject.clone().project(cam);
    expect(subject().x).toBeCloseTo(0);
    expect(subject().y).toBeCloseTo(0);
    lens.move(1 / 6, -1 / 6, true);
    lens.magnify(4);
    lens.apply();
    expect(cam.position.distanceTo(first)).toBeLessThan(1e-7);
    expect(subject().x).toBeCloseTo(-1 / 3);
    expect(subject().y).toBeCloseTo(-1 / 3);
    expect(lens.zoom).toBeCloseTo(2);
    lens.move(0.5, -0.3, false);
    lens.apply();
    expect(cam.position.distanceTo(first)).toBeGreaterThan(1);
    lens.reset();
    lens.apply();
    expect(cam.position.distanceTo(first)).toBeLessThan(1e-7);
    expect(lens.zoom).toBe(1);
    lens.restore();
    expect(cam.matrixWorld).toEqual(before);
    expect(cam.projectionMatrix).toEqual(projection);
    expect(cam.view).toBeNull();
  });

  it('stays in front of a wall, a parked bus and the ground', () => {
    const { lens, cam, sim, x, z } = setup();
    lens.apply();
    expect(cam.position.z).toBeLessThan(z - 4);
    const bus = sim.spawnVehicle('bus', x, z - 4, Math.PI / 2);
    lens.apply();
    expect(cam.position.z).toBeGreaterThan(z - 4 + bus.halfW);
    bus.pos.x += 50;
    sim.world.grid.addBox(x - 4, z - 3, x + 4, z - 2, 0, 8, 'wall');
    lens.apply();
    expect(cam.position.z).toBeGreaterThan(z - 2);
    expect(cam.position.z).toBeLessThan(z - 1.5);
    lens.move(Math.PI / (1.8 * cam.aspect), -1, false);
    lens.apply();
    expect(cam.position.z).toBeGreaterThan(z + 2);
    expect(cam.position.y).toBeGreaterThanOrEqual(sim.world.groundHeight(cam.position.x, cam.position.z) + 0.35);
  });

  it.each([false, true])('switches to an unobstructed forward view and keeps a changed aspect (driving %s)', (driving) => {
    const { lens, cam, sim, x, z } = setup(driving);
    lens.toggleView();
    lens.magnify(60);
    lens.apply();
    expect(lens.hidePlayer).toBe(true);
    expect(lens.zoom).toBe(5);
    expect(cam.position.x).toBeCloseTo(x);
    const car = sim.player.vehicle;
    if (car) {
      expect(cam.position.z).toBeGreaterThan(car.pos.z + car.halfL);
      expect(cam.position.y).toBeGreaterThan(car.pos.y + car.spec.height);
    } else expect(cam.position.z).toBeCloseTo(z);
    lens.move(0, -3, false);
    lens.toggleView();
    lens.magnify(-80);
    lens.apply();
    expect(lens.zoom).toBe(0.75);
    expect(lens.hidePlayer).toBe(false);
    expect(cam.getWorldDirection(new THREE.Vector3()).y).toBeLessThan(0.2);
    cam.aspect = 2;
    lens.restore();
    expect(cam.aspect).toBe(2);
    expect(cam.projectionMatrix.elements[5]! / cam.projectionMatrix.elements[0]!).toBeCloseTo(2);
  });
});
