import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { SIGHTS } from '../../src/render/lookout';
import { PhotoCamera } from '../../src/render/photo';
import { KESTREL_SCOPE, kestrelLens } from '../../src/world/country/kestrelTrail';
import { LODGE } from '../../src/world/country/kestrelRoute';
import { input, makeSim, step, teleport, world } from './helpers';

const dt = 1 / 60;
const w = world();

function atScope() {
  const sim = makeSim({ world: w, police: false });
  teleport(sim, KESTREL_SCOPE.x, KESTREL_SCOPE.z - 1.07);
  step(sim, 0.1);
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.lookout.head = new THREE.Object3D();
  cam.reset(sim);
  cam.update(dt,sim,false);
  return { sim,cam };
}

describe('the public summit telescope', () => {
  it('enters from the trail with E, cycles sights with the camera key, and leaves in the original chase view', () => {
    const { sim,cam } = atScope();
    expect(sim.interactions.prompt()).toMatch(/telescope/);
    const original = cam.camera.near;
    step(sim,dt,input({ interact: true }));
    cam.update(dt,sim,false);
    const lens = cam.lookout;
    expect(lens.active).toBe(true);
    expect(cam.scoped).toBe(false);
    expect(lens.bearing).toBe(172);
    expect(cam.camera.fov).toBeCloseTo(28,0);
    expect(sim.interactions.prompt()).toMatch(/leave/);
    for (const sight of SIGHTS) {
      expect(lens.subject?.name).toBe(sight.name);
      const p = kestrelLens(sight.heading,sight.pitch);
      const d = cam.camera.getWorldDirection(new THREE.Vector3());
      expect(d.distanceTo(lens.head!.getWorldDirection(new THREE.Vector3()))).toBeLessThan(1e-6);
      expect(cam.camera.position.distanceTo(new THREE.Vector3(p.x,p.y,p.z))).toBeLessThan(1e-6);
      cam.cameraKey(sim);
      cam.update(dt,sim,false);
    }
    expect(lens.subject).toBe(SIGHTS[0]);
    step(sim,dt,input({ interact: true }));
    cam.update(dt,sim,false);
    expect(lens.active).toBe(false);
    expect(cam.camera.near).toBe(original);
    expect(cam.camera.fov).toBeGreaterThan(50);
    expect(sim.player.onGround).toBe(true);
    expect(sim.controlLock).toBe(0);
  });

  it('opens on the northern lights on a clear active night and keeps the framing if clouds roll in', () => {
    const { sim, cam } = atScope();
    sim.clock.day = 1;
    sim.clock.set(23);
    expect(sim.interactions.prompt()).toContain('northern lights');
    sim.interactions.interact();
    cam.update(dt, sim, false);
    expect(cam.lookout.subject?.name).toBe('Northern lights');
    expect(cam.lookout.bearing).toBe(0);
    expect(cam.lookout.pitch).toBeGreaterThan(0.3);
    expect(Math.cos(cam.listenerYaw - Math.PI)).toBeCloseTo(1, 6);
    for (const sight of SIGHTS) {
      cam.cameraKey(sim);
      cam.update(dt, sim, false);
      expect(cam.lookout.subject).toBe(sight);
    }
    cam.cameraKey(sim);
    cam.update(dt, sim, false);
    expect(cam.lookout.subject?.name).toBe('Northern lights');
    const rotation = cam.camera.quaternion.clone();
    sim.weather.state.cloud = 0.98;
    cam.update(dt, sim, false);
    expect(cam.lookout.subject).toBeUndefined();
    expect(cam.camera.quaternion.angleTo(rotation)).toBeLessThan(1e-6);
    cam.cameraKey(sim);
    cam.update(dt, sim, false);
    expect(cam.lookout.subject).toBe(SIGHTS[0]);
  });

  it('holds direction on a paused frame, can photograph exactly what the lens sees and exits when displaced', () => {
    const { sim,cam } = atScope();
    sim.interactions.interact();
    cam.update(dt,sim,false);
    for (let i=0; i<12; i++) cam.lookout.zoom(1);
    cam.look(890,213);
    cam.update(dt,sim,false);
    expect(cam.lookout.power).toBe(18);
    expect(cam.lookout.subject).toBeUndefined();
    expect(cam.camera.fov).toBeLessThan(5);
    const pos = cam.camera.position.clone();
    const rotation = cam.camera.quaternion.clone();
    cam.update(0,sim,false);
    const photo = new PhotoCamera(cam,sim,sim.player);
    photo.apply();
    expect(photo.hidePlayer).toBe(true);
    expect(cam.camera.position.distanceTo(pos)).toBeLessThan(1e-5);
    expect(cam.camera.quaternion.angleTo(rotation)).toBeLessThan(1e-5);
    photo.restore();
    teleport(sim, LODGE.x, LODGE.z);
    step(sim,dt);
    cam.update(dt,sim,false);
    expect(cam.lookout.active).toBe(false);
    expect(sim.interactions.lookout).toBe(false);
    expect(cam.camera.position.distanceTo(pos)).toBeGreaterThan(90);
  });
});
