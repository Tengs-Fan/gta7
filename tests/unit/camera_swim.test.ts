// A camera that can see over a pier may already be several metres inside the stop at a crane or a moored hull.
// Changing that stop or pressing V should not pull it in again.
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { countyShore, seaHeightAt, seaUniforms, setSeaShelter, updateSea } from '../../src/render/sea';
import { bakeSeaShelter } from '../../src/render/seaShelter';
import { SWIM_FLOAT } from '../../src/sim/characterPhysics';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { WATER_Y } from '../../src/world/constants';
import { input, makeSim } from './helpers';

it('glides over a pier corner, past a moored hull and around a crane on the far camera in a storm', () => {
  const sim = makeSim({ police: false });
  const { player: p, world: w } = sim;
  sim.cheats.godMode = true;
  const sea = seaUniforms();
  sea.uDisplace.value = 1;
  setSeaShelter(sea, bakeSeaShelter(w, countyShore(w.layout.country)));
  const pier = w.layout.decks.find((d) => d.name === 'Azur Pier')!.rect;
  const finger = w.layout.decks.find((d) => d.name === 'Marina' && d.rect.maxZ > d.rect.minZ + 20)!.rect;
  const crane = w.layout.props.find((prop) => prop.kind === 'crane')!;
  const east = Math.PI / 2;
  const end = { x: pier.maxX, z: (pier.minZ + pier.maxZ) / 2, yaw: east };
  // A turn in 1.5 to 3 seconds. At the corner also change zoom as the boom crosses the lip.
  for (const test of [
    { name: 'far pier', ...end, x: end.x + 0.02, frames: 90, turn: 1, maxMove: 0.65 },
    { name: 'corner', x: end.x - 0.35, z: pier.maxZ + 0.15, yaw: 0, frames: 180, turn: 1, zoom: true, startNear: true, maxMove: 0.55 },
    { name: 'moored boat', x: finger.maxX + 0.02, z: (finger.minZ + finger.maxZ) / 2, yaw: east, frames: 90, turn: 1, maxMove: 0.55 },
    { name: 'gantry leg', x: crane.x + 6, z: crane.z + 10.3, yaw: 0, frames: 120, turn: -1, maxMove: 0.55 },
    { name: 'zoom while stationary', ...end, x: end.x + 0.3, frames: 144, turn: 0, zoom: true, maxMove: 0.04 },
  ]) {
    Object.assign(p.pos, { x: test.x, y: WATER_Y - SWIM_FLOAT, z: test.z });
    p.state = 'swimming';
    p.heading = test.yaw;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.bindSea(sea);
    cam.reset(sim);
    cam.yaw = test.yaw;
    cam.pitch = -0.12;
    if (!test.startNear) cam.cameraKey(sim);
    const lens = cam.camera.position;
    const prev = new Vector3();
    const look = new Vector3();
    const last = new Vector3();
    const head = new Vector3();
    const q = new Vector3();
    const hit = makeRayHit();
    let move = 0;
    let pan = 0;
    let gap = Infinity;
    let water = Infinity;
    let edge = 0;
    for (let i = -90; i < test.frames; i++) {
      if (i >= 0) {
        cam.look((-test.turn * 2 * Math.PI) / test.frames / 0.0024, 0);
        if (test.zoom && i % 72 === 0) cam.cameraKey(sim);
      }
      sim.update(1 / 60, input({ cameraYaw: cam.yaw }));
      updateSea(sea, (i + 90) / 60, 1, p.pos.x, p.pos.z);
      cam.update(1 / 60, sim, false);
      cam.camera.getWorldDirection(look);
      if (i >= 0) {
        move = Math.max(move, lens.distanceTo(prev));
        pan = Math.max(pan, look.angleTo(last));
        water = Math.min(water, lens.y - WATER_Y - seaHeightAt(sea, lens.x, lens.z));
        head.set(p.pos.x, p.pos.y + 1.8 + seaHeightAt(sea, p.pos.x, p.pos.z), p.pos.z);
        const dist = head.distanceTo(lens);
        q.copy(head).sub(lens).normalize();
        if (w.grid.raycast(lens.x, lens.y, lens.z, q.x, q.y, q.z, dist, hit, blocksCamera)) gap = 0;
        for (let t = 0; t < dist; t += 0.02) {
          q.copy(lens).lerp(head, t / dist);
          gap = Math.min(gap, q.y - w.groundHeight(q.x, q.z));
        }
        head.project(cam.camera);
        edge = Math.max(edge, Math.abs(head.x), Math.abs(head.y), Math.abs(head.z));
      }
      prev.copy(lens);
      last.copy(look);
    }
    expect(p.state, test.name).toBe('swimming');
    expect(water, test.name).toBeGreaterThanOrEqual(0.35 - 1e-6);
    expect(gap, test.name).toBeGreaterThan(0);
    expect(edge, test.name).toBeLessThan(1);
    // Up to 2.35 m at the corner, 18.5 degrees at the hull, 0.30 m on V while stationary.
    expect(move, test.name).toBeLessThan(test.maxMove);
    expect(pan * 180 / Math.PI, test.name).toBeLessThan(6);
  }
});
