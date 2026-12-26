import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { DRIVER_PAN, ROAD_CABS, type DriverMount } from '../../src/render/driverCamera';
import { PhotoCamera } from '../../src/render/photo';
import type { VehicleKind } from '../../src/sim/specs';
import { makeSim } from './helpers';
import '../support/lakeCity';

function rig(kind: VehicleKind = 'sedan', seat = 0) {
  const sim = makeSim({ ambient: false, police: false });
  const v = sim.spawnVehicle(kind, -22, -279, 0.2);
  sim.seat(sim.player, v, seat);
  const ctl = new CameraController(16 / 9);
  ctl.mode = 'play';
  const mount: DriverMount = {
    frame: new THREE.Matrix4().makeRotationY(v.heading).setPosition(v.pos.x, v.pos.y, v.pos.z),
    wheel: { x: 0.44, y: 1.1, z: 0.36, radius: 0.16, tilt: 0.45 },
  };
  let frames = 0;
  ctl.driverMount = () => {
    frames++;
    return mount;
  };
  ctl.reset(sim);
  const draw = () => ctl.update(1 / 60, sim, false);
  const cycle = () => { ctl.cameraKey(sim); draw(); };
  draw();
  return { v, ctl, sim, mount, draw, cycle, frames: () => frames, camera: ctl.camera };
}

describe('driving from the wheel', () => {
  it.each(ROAD_CABS)('takes a %s from close to far to the seat, then restores the chase camera', kind => {
    const { v, ctl, camera, cycle, frames } = rig(kind);
    const near = camera.near;
    cycle();
    expect(ctl.zoomLevel).toBe(1);
    expect(ctl.inside).toBeNull();
    expect(frames()).toBe(0);
    cycle();
    expect(ctl.atWheel).toBe(v);
    expect(frames()).toBe(1);
    expect(ctl.yaw).toBeCloseTo(v.heading, 4);
    cycle();
    expect(ctl.zoomLevel).toBe(0);
    expect(ctl.atWheel).toBeNull();
    expect(camera.near).toBeCloseTo(near, 4);
    expect(frames()).toBe(1);
  });

  it('rides the suspension in reduced motion while keeping the body fixed relative to the lens', () => {
    const { v, ctl, camera, mount, cycle, draw } = rig();
    ctl.reducedMotion = true;
    cycle(); cycle();
    const localEye = () => camera.position.clone().applyMatrix4(mount.frame.clone().invert());
    const p = localEye();
    const fov = camera.fov;
    mount.frame.makeRotationFromEuler(new THREE.Euler(-0.18, 0.46, 0.25, 'YXZ')).setPosition(1, 4, 5);
    v.speed = v.forwardSpeed = 44;
    v.steer = 1;
    v.controls.brake = 1;
    for (let i = 0; i < 30; ++i) draw();
    expect(p.distanceTo(localEye())).toBeLessThan(1e-5);
    expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0).transformDirection(mount.frame))).toBeLessThan(1e-5);
    expect(camera.fov).toBe(fov);
  });

  it('keeps a level firing line and tracks the same-frame look without wrapping past either window', () => {
    const { ctl, v, cycle, draw } = rig();
    cycle(); cycle();
    expect(ctl.aimRay().dir.y).toBeLessThan(0);
    expect(ctl.rayFor().dir.y).toBeCloseTo(0, 6);
    ctl.look(100, -80);
    const aim = ctl.rayFor().dir;
    expect(aim.y).toBeGreaterThan(0);
    draw();
    expect(Math.atan2(aim.x, aim.z)).toBeCloseTo(ctl.yaw, 4);
    for (const sign of [1, -1]) {
      ctl.look(sign * 2000, 0);
      draw();
      ctl.look(sign * 1100, 0);
      draw();
      expect(ctl.yaw - v.heading).toBeCloseTo(-sign * DRIVER_PAN, 4);
    }
  });

  it('the photo lens captures an upward glance and restores it on reset', () => {
    const { ctl, sim, camera, cycle, draw } = rig();
    cycle(); cycle();
    ctl.look(-120, -500);
    draw();
    expect(ctl.pitch).toBeGreaterThan(0.15);
    const orientation = camera.quaternion.clone(), eye = camera.position.clone();
    const photo = new PhotoCamera(ctl, sim, sim.player);
    for (let i = 0; i < 2; i++) {
      photo.apply();
      expect(photo.forward).toBe(true);
      expect(photo.hidePlayer).toBe(false);
      expect(camera.quaternion.angleTo(orientation)).toBeLessThan(1e-5);
      expect(camera.position.distanceTo(eye)).toBeLessThan(1e-5);
      photo.toggleView();
      photo.apply();
      expect(camera.position.distanceTo(eye)).toBeGreaterThan(1);
      photo.reset();
    }
    photo.restore();
  });

  it('releases on exit and keeps the old two views for passengers and service vehicles', () => {
    const { ctl, v, sim, cycle, draw } = rig();
    cycle(); cycle();
    ctl.lookBack = true;
    draw();
    expect(ctl.inside).toBeNull();
    ctl.lookBack = false;
    draw();
    expect(ctl.atWheel).toBe(v);
    sim.playerCtl.ejectPlayer(true);
    draw();
    expect(ctl.inside).toBeNull();
    sim.seat(sim.player, v, 0);
    draw();
    expect(ctl.atWheel).toBeNull();
    for (const other of [rig('van'), rig('firetruck'), rig('sedan', 1)]) {
      other.cycle(); other.cycle();
      expect(other.ctl.zoomLevel).toBe(0);
      expect(other.ctl.atWheel).toBeNull();
      expect(other.frames()).toBe(0);
    }
  });
});
