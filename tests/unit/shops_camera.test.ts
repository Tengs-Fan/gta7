// The camera in the shops one walks into: wherever the player stands in the room and whichever way he looks, it stays in
// there with him (or in the doorway while he is at the door), clear of the walls, the floor and the ceiling.

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { input, makeSim, step, teleport } from './helpers';

describe('the camera in a shop', () => {
  it('never leaves the room he is in', () => {
    const sim = makeSim({ police: false });
    const kinds = new Set<string>();
    for (const p of sim.world.places.list) {
      if (kinds.has(p.spec.kind)) continue;
      kinds.add(p.spec.kind);
      for (const at of [p.pay, p.inside, ...p.goods]) {
        teleport(sim, at.x, at.z);
        for (let k = 0; k < 8; k++) {
          const cam = new CameraController(16 / 9);
          cam.mode = 'play';
          sim.player.heading = (k * Math.PI) / 4;
          cam.reset(sim);
          for (let i = 0; i < 20; i++) {
            step(sim, 1 / 60);
            cam.update(1 / 60, sim, false);
          }
          const c = cam.camera.position;
          const l = p.local(c.x, c.z);
          const where = `${p.spec.id} from ${JSON.stringify(p.local(at.x, at.z))} looking ${k * 45}: camera at ${l.x.toFixed(2)}, ${l.d.toFixed(2)}, ${c.y.toFixed(2)}`;
          expect(c.y, where).toBeGreaterThan(p.floor + 0.1);
          expect(c.y, where).toBeLessThan(p.ceiling - 0.05);
          if (at === p.inside && l.d < 0) {
            // Just through the door: still out on the pavement behind him, seeing him through the doorway.
            expect(l.d, where).toBeGreaterThan(-1.6);
            continue;
          }
          expect(l.x, where).toBeGreaterThan(0);
          expect(l.x, where).toBeLessThan(p.plan.w);
          expect(l.d, where).toBeLessThan(p.plan.d);
          expect(l.d, where).toBeGreaterThan(at === p.inside ? 0 : 0.1);
        }
      }
    }
  });

  it('keeps his head beyond the lens fade when he stops at the deli shelf', () => {
    const sim = makeSim({ police: false });
    const p = sim.world.places.list.find(p => p.spec.id === 'deli_hill')!;
    const shelf = p.goods[1]!;
    teleport(sim, shelf.x, shelf.z);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    cam.yaw = Math.atan2(p.outside.x - p.inside.x, p.outside.z - p.inside.z);
    cam.pitch = -0.14;
    for (let i = 0; i < 60; i++) cam.update(1 / 60, sim, false);
    const head = new Vector3(shelf.x, sim.player.pos.y + 1.58, shelf.z);
    const dir = cam.camera.getWorldDirection(new Vector3());
    expect(head.sub(cam.camera.position).dot(dir)).toBeGreaterThan(0.8);
    expect(cam.playerFade).toBe(1);
  });

  it.each([[16 / 9, -0.14], [16 / 10, -0.33]])('clears both jambs in a smooth turn at aspect %f and pitch %f', (aspect, pitch) => {
    const sim = makeSim({ police: false });
    const hit = makeRayHit();
    const ray = new Vector3();
    for (const p of sim.world.places.list) {
      teleport(sim, p.inside.x, p.inside.z);
      const cam = new CameraController(aspect);
      cam.mode = 'play';
      const yaw = Math.atan2(p.outside.x - p.inside.x, p.outside.z - p.inside.z);
      cam.reset(sim);
      cam.pitch = pitch;
      const previous = new Vector3();
      let largest = 0;
      const c = cam.camera.position;
      for (let i = -20; i <= 180; i++) {
        cam.yaw = yaw + Math.max(0, i) * Math.PI / 90;
        cam.update(1 / 60, sim, false);
        cam.camera.updateMatrixWorld();
        if (i > 0) largest = Math.max(largest, previous.distanceTo(c));
        previous.copy(c);
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          ray.set(x, y, -1).unproject(cam.camera).sub(c);
          const length = ray.length();
          ray.normalize();
          const clipped = sim.world.grid.raycast(c.x, c.y, c.z, ray.x, ray.y, ray.z, length, hit, blocksCamera);
          expect(clipped, `${p.spec.id}, turn ${Math.max(i, 0) * 2}°, corner ${x} ${y}`).toBe(false);
        }
      }
      expect(largest, p.spec.id).toBeLessThan(0.35);
    }
  });

  it('comes in through the door with him, and stays behind his shoulder, without a jump', () => {
    const sim = makeSim({ police: false });
    for (const p of sim.world.places.list) {
      const far = p.at(p.plan.door.x, -4);
      teleport(sim, far.x, far.z);
      const cam = new CameraController(16 / 9);
      cam.mode = 'play';
      const yaw = Math.atan2(p.inside.x - far.x, p.inside.z - far.z);
      sim.player.heading = yaw;
      cam.reset(sim);
      cam.yaw = yaw;
      cam.pitch = 0;
      const was = cam.camera.position.clone();
      for (let i = 0; i < 180; i++) {
        const d = p.local(sim.player.pos.x, sim.player.pos.z).d;
        sim.update(1 / 60, input({ moveZ: d < 3 && i > 20 ? 1 : 0, cameraYaw: yaw }));
        cam.update(1 / 60, sim, false);
        const now = cam.camera.position;
        if (i > 0) expect(now.distanceTo(was), `${p.spec.id} frame ${i}, he is ${d.toFixed(2)} m in`).toBeLessThan(0.25);
        expect(now.y - p.floor, `${p.spec.id} frame ${i}`).toBeLessThan(2.1);
        was.copy(now);
      }
      expect(p.local(sim.player.pos.x, sim.player.pos.z).d, p.spec.id).toBeGreaterThan(1.5);
    }
  });
});
