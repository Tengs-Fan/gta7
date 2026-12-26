import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { Bighorns } from '../../src/render/country/life/herd';
import { roadsideGeometry } from '../../src/render/country/mountainSafety';
import { SIGHTS } from '../../src/render/lookout';
import { PhotoCamera } from '../../src/render/photo';
import { CROWN_PEAK, TALON_PEAK } from '../../src/world/country/crown';
import { OPAL_LOOKOUT } from '../../src/world/country/crownRoute';
import { crownRoadside } from '../../src/world/country/crownSafety';
import { KESTREL_SCOPE, kestrelLens } from '../../src/world/country/kestrelTrail';
import { LODGE } from '../../src/world/country/kestrelRoute';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { toWorld } from '../../src/world/frame';
import { input, makeSim, step, teleport, world } from './helpers';

const dt = 1 / 60;
const w = world();

function atScope(opal = false) {
  const sim = makeSim({ world: w, police: false });
  const at = opal ? toWorld(OPAL_LOOKOUT.frame, 3, 2.6) : { x: KESTREL_SCOPE.x, z: KESTREL_SCOPE.z - 1.07 };
  teleport(sim, at.x, at.z);
  step(sim, 0.1);
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.lookout.head = new THREE.Object3D();
  cam.lookout.opalHead = new THREE.Object3D();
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

describe('the Opal Lookout telescope', () => {
  it('tracks the live ram through zoom, holds on pause and after a manual pan, and reacquires with V', () => {
    const { sim, cam } = atScope(true);
    const lens = cam.lookout;
    const ram = new THREE.Vector3(-2552, 55.5, -20);
    lens.ram = ram;
    sim.clock.day = 1;
    sim.clock.set(23);
    expect(sim.interactions.prompt()).toContain('bighorns');
    step(sim, dt, input({ interact: true }));
    cam.update(dt, sim, false);
    expect(lens.subject?.name).toBe('Bighorn ram');
    expect(lens.tracking).toBe(true);
    expect(sim.interactions.prompt()).toContain('leave');
    const error = () => cam.camera.getWorldDirection(new THREE.Vector3()).angleTo(ram.clone().sub(cam.camera.position));
    expect(error()).toBeLessThan(1e-6);
    expect(lens.power).toBe(9);
    lens.zoom(1);
    lens.zoom(1);
    cam.look(0, 0);
    lens.pan(0, 0);
    const yaw = lens.yaw;
    ram.x += 1.2;
    ram.y -= 0.25;
    const before = error();
    cam.update(0, sim, false);
    expect(lens.yaw).toBe(yaw);
    cam.update(dt, sim, false);
    expect(lens.power).toBe(18);
    expect(error()).toBeGreaterThan(0);
    expect(error()).toBeLessThan(before);
    for (let i = 0; i < 60; i++) cam.update(dt, sim, false);
    expect(error()).toBeLessThan(0.00001);
    cam.look(450, 230);
    cam.update(dt, sim, false);
    expect(lens.tracking).toBe(false);
    expect(lens.reacquire).toBe(true);
    const held = cam.camera.quaternion.clone();
    ram.x -= 2;
    cam.update(0.1, sim, false);
    expect(cam.camera.quaternion.angleTo(held)).toBeLessThan(1e-6);
    cam.cameraKey(sim);
    cam.update(dt, sim, false);
    expect(lens.tracking).toBe(true);
    expect(lens.power).toBe(18);
    expect(error()).toBeLessThan(1e-6);
    step(sim, dt, input({ interact: true }));
    cam.update(dt, sim, false);
    expect(lens.active).toBe(false);
    expect(lens.opalHead!.rotation.y).toBe(OPAL_SCOPE.heading);
    expect(lens.opalHead!.rotation.x).toBe(-OPAL_SCOPE.pitch);
  });

  it('frames real landmarks without the rail in shot, turns only the local head and cannot follow the player off deck', () => {
    const { sim, cam } = atScope(true);
    const lens = cam.lookout;
    const summit = lens.head!.quaternion.clone();
    const herd = new Bighorns();
    lens.ram = herd.target;
    const deck = new THREE.Mesh(roadsideGeometry(crownRoadside(), true).hardware);
    const ray = new THREE.Raycaster();
    ray.near = 0.1;
    ray.far = 3;
    sim.interactions.interact();
    for (const name of ['Bighorn ram', 'Opal Lake', 'Opal Falls', 'Coyote Ridge', 'The Crown', 'Mount Talon']) {
      cam.update(dt, sim, false);
      const camera = cam.camera;
      const at = lens.subject!;
      expect(at.name).toBe(name);
      const axis = camera.getWorldDirection(new THREE.Vector3());
      expect(axis.distanceTo(lens.opalHead!.getWorldDirection(new THREE.Vector3()))).toBeLessThan(1e-6);
      expect(lens.head!.quaternion.angleTo(summit)).toBeLessThan(1e-6);
      const eye = camera.position;
      expect(eye.distanceTo(new THREE.Vector3().copy(OPAL_SCOPE.pivot))).toBeCloseTo(0.64, 5);
      const p = eye.clone().addScaledVector(axis, at.metres / Math.cos(at.pitch) - 0.64);
      const peak = name === 'The Crown' ? CROWN_PEAK : name === 'Mount Talon' ? TALON_PEAK : undefined;
      if (peak) {
        p.set(peak.x, w.groundHeight(peak.x, peak.z) + 0.85, peak.z);
        camera.updateMatrixWorld();
        const summit = p.clone().project(camera);
        expect(Math.abs(summit.x)).toBeLessThan(0.04);
        expect(summit.y).toBeGreaterThan(0.27);
        expect(summit.y).toBeLessThan(0.55);
      }
      expect(w.lineOfSight(eye.x, eye.y, eye.z, p.x, p.y, p.z), name).toBe(true);
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
        ray.setFromCamera(new THREE.Vector2(x, y), camera);
        expect(ray.intersectObject(deck).length, name).toBe(0);
      }
      cam.cameraKey(sim);
    }
    // Back on the ram. Track a real walk at full magnification.
    const start = new THREE.Vector3().copy(herd.target);
    const projected = new THREE.Vector3();
    lens.zoom(1);
    lens.zoom(1);
    let worst = 0;
    for (let i = 0; i < 450; i++) {
      herd.update(1 / 30, []);
      cam.update(1 / 30, sim, false);
      cam.camera.updateMatrixWorld();
      projected.copy(herd.target).project(cam.camera);
      worst = Math.max(worst, Math.abs(projected.x), Math.abs(projected.y));
    }
    expect(start.distanceTo(herd.target)).toBeGreaterThan(2);
    expect(lens.subject!.name).toBe('Bighorn ram');
    expect(lens.power).toBe(18);
    expect(worst).toBeLessThan(0.1);
    const outside = toWorld(OPAL_LOOKOUT.frame, 3.6, 4.7);
    teleport(sim, outside.x, outside.z);
    step(sim, dt);
    cam.update(dt, sim, false);
    expect(sim.interactions.current()?.kind).not.toBe('lookout');
    expect(lens.active).toBe(false);
  });
});
