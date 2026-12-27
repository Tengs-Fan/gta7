import { Vector3, type PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { moveAngleTowards } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { PhotoCamera } from '../../src/render/photo';
import { SWIM_FLOAT } from '../../src/sim/characterPhysics';
import { SWIM_DEPTH, WATER_Y } from '../../src/world/constants';
import { GROTTO_BEND, GROTTO_MOUTH, grottoRay } from '../../src/world/country/grotto';
import { input, makeSim, world } from './helpers';

function start(x: number, z: number, yaw: number, pitch: number) {
  const sim = makeSim({ world: world(), police: false });
  const p = sim.player;
  const bed = sim.world.groundHeight(x, z, WATER_Y);
  p.state = bed < WATER_Y - SWIM_DEPTH ? 'swimming' : 'normal';
  Object.assign(p.pos, { x, y: p.state === 'swimming' ? WATER_Y - SWIM_FLOAT : bed, z });
  p.onGround = true;
  p.heading = yaw;
  const ctl = new CameraController(16 / 9);
  ctl.mode = 'play';
  ctl.reset(sim);
  ctl.cameraKey(sim);
  ctl.yaw = yaw;
  ctl.pitch = pitch;
  for (let i = 0; i < 60; i++) ctl.update(1 / 60, sim, false);
  ctl.camera.updateMatrixWorld();
  return { sim, p, ctl, cam: ctl.camera };
}

const clear = (a: Vector3, b: Vector3) =>
  grottoRay(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, 0, 1) < 0;

// An unobstructed centre ray alone still left a strip of sky at a corner of the frame.
function inAir(cam: PerspectiveCamera, subject: Vector3) {
  const eye = cam.position;
  const corner = new Vector3();
  if (eye.y < WATER_Y + 0.349 || !clear(subject, eye)) return false;
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    if (!clear(eye, corner.set(x, y, -1).unproject(cam))) return false;
  }
  return true;
}

it('pans past the rock at the inner turn without trying to see over the mountain', () => {
  const { sim, p, ctl, cam } = start(-2431, -66, 0, -0.72);
  const head = new Vector3(p.pos.x, p.pos.y + 1.8, p.pos.z);
  const last = cam.position.clone();
  let step = 0;
  for (let i = 1; i <= 144; i++) {
    ctl.yaw = i * Math.PI / 72;
    ctl.update(1 / 60, sim, false);
    cam.updateMatrixWorld();
    expect(inAir(cam, head)).toBe(true);
    step = Math.max(step, cam.position.distanceTo(last));
    last.copy(cam.position);
  }
  // With the original quay rule this pan jumped 58 m in a single frame.
  expect(step).toBeLessThan(0.55);
});

it.each([false, true])('follows the swim between the falls and dry shore (returning %s)', returning => {
  const path = [[GROTTO_MOUTH.x, -42], [GROTTO_MOUTH.x, -48], [GROTTO_MOUTH.x, -57], [-2443, -61],
    [GROTTO_BEND.x, GROTTO_BEND.z], [-2431, -66], [-2430, -72], [-2430, -78], [-2430, -87]] as const;
  const points = returning ? [...path].reverse() : path;
  const [x, z] = points[0]!;
  const { sim, p, ctl, cam } = start(x, z, returning ? 0 : Math.PI, returning ? 0.2 : -0.8);
  const last = cam.position.clone(), turn = cam.quaternion.clone(), head = new Vector3();
  let at = 1, move = 0, angle = 0, edge = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 35 / dt && at < points.length; i++) {
    const [u, v] = points[at]!;
    ctl.yaw = moveAngleTowards(ctl.yaw, Math.atan2(u - p.pos.x, v - p.pos.z), 2.9 * dt);
    sim.update(dt, input({ cameraYaw: ctl.yaw, moveZ: 1, sprint: true }));
    ctl.update(dt, sim, false);
    cam.updateMatrixWorld();
    head.set(p.pos.x, p.pos.y + (p.state === 'swimming' ? 1.8 : 1.53), p.pos.z);
    expect(inAir(cam, head)).toBe(true);
    head.project(cam);
    edge = Math.max(edge, Math.abs(head.x), Math.abs(head.y), Math.abs(head.z));
    move = Math.max(move, cam.position.distanceTo(last));
    angle = Math.max(angle, cam.quaternion.angleTo(turn));
    last.copy(cam.position);
    turn.copy(cam.quaternion);
    if (Math.hypot(u - p.pos.x, v - p.pos.z) < 2.1) at++;
  }
  expect(at).toBe(points.length);
  expect(p.state).toBe(returning ? 'swimming' : 'normal');
  if (!returning) expect(p.pos.y).toBeGreaterThan(WATER_Y);
  expect(edge).toBeLessThan(1);
  expect(move).toBeLessThan(0.55);
  expect(angle * 180 / Math.PI).toBeLessThan(6);
});

it.each([[GROTTO_BEND.x, GROTTO_BEND.z], [-2430, -87]])('keeps the photo orbit clear and restores the live lens at %i, %i', (x, z) => {
  const { sim, p, ctl, cam } = start(x, z, 0, -0.17);
  const pose = cam.matrixWorld.clone(), projection = cam.projectionMatrix.clone();
  const lens = new PhotoCamera(ctl, sim, p);
  lens.magnify(-8);
  lens.move(0.5, -0.5, true);
  for (let i = 0; i < 36; i++) {
    lens.yaw = i * Math.PI / 18;
    lens.pitch = -1.2;
    lens.apply();
    expect(inAir(cam, lens.subject)).toBe(true);
  }
  lens.toggleView();
  lens.apply();
  expect(inAir(cam, lens.subject)).toBe(true);
  lens.restore();
  expect(cam.matrixWorld).toEqual(pose);
  expect(cam.projectionMatrix).toEqual(projection);
  expect(cam.view).toBeNull();
  ctl.update(1 / 60, sim, false);
  expect(cam.position.distanceTo(new Vector3().setFromMatrixPosition(pose))).toBeLessThan(0.01);
});
