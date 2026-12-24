// A streetcar's passenger sees the street from his seat (camera.ts, seatView): where the eye is, how far he can turn it, and
// the camera key.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { STREETCAR_SEATS } from '../../src/render/streetcarSeats';
import type { Vehicle } from '../../src/sim/entities';
import { STREETCAR_DOORS } from '../../src/sim/specs';
import { input, makeSim } from './helpers';
import '../support/lakeCity';

const DT = 1 / 30;

function ride(section: 1 | 2, seat = 1) {
  const sim = makeSim({ ambient: false, police: false, seed: 5 });
  sim.traffic.density = 0;
  const t = sim.streetcars.put(0, 40);
  const v = t.cars[section]!;
  sim.player.pos.x = v.pos.x;
  sim.player.pos.z = v.pos.z;
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  cam.update(DT, sim, false);
  sim.seat(sim.player, v, seat);
  cam.update(DT, sim, false);
  return { sim, t, v, cam };
}

/** `p` in `v`'s frame. */
function within(v: Vehicle, p: THREE.Vector3): { x: number; y: number; z: number } {
  const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
  const [dx, dz] = [p.x - v.pos.x, p.z - v.pos.z];
  return { x: dx * cos - dz * sin, y: p.y - v.pos.y, z: dx * sin + dz * cos };
}

describe('a seat in the streetcar', () => {
  it('has the eye at a window on the kerb side, looking up the street, past the door in the middle section', () => {
    for (const section of [1, 2] as const) {
      const { v, cam } = ride(section);
      const seat = STREETCAR_SEATS[v.kind]![0]!;
      const eye = within(v, cam.camera.position);
      expect(cam.inside).toBe(v);
      expect(eye.x).toBeLessThan(-0.7);
      expect(eye.z).toBeCloseTo(seat.z, 0);
      const out = wrapAngle(cam.yaw - v.heading);
      expect(out).toBeLessThan(-0.3);
      expect(out).toBeGreaterThan(-1);
      if (section === 1) expect(STREETCAR_DOORS[v.kind]! - eye.z).toBeGreaterThan(1);
    }
  });

  it('turns all the way round without the lens touching a pane, a seat or a pole', () => {
    const { sim, v, cam } = ride(1);
    const c = cam.camera;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 400; i++) {
      cam.look(60, 25 * Math.sin(i / 9));
      cam.update(DT, sim, false);
      c.updateMatrixWorld(true);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const p = within(v, corner.set(x, y, -1).unproject(c));
        // (The walls stand at 1.19 m, the panes further out; the backs of the seats end at 1.47 m; the poles stand at 0.4 m.)
        expect(Math.abs(p.x)).toBeLessThan(1.18);
        expect(Math.abs(p.x)).toBeGreaterThan(0.45);
        expect(p.y).toBeGreaterThan(1.47);
        expect(Math.abs(p.z)).toBeLessThan(2.5);
      }
    }
  });

  it('keeps the way he looks as the car turns, and turns with it by itself no faster than it does', () => {
    const { sim, v, cam } = ride(1);
    cam.look(-700, 0);
    cam.update(DT, sim, false);
    const rel = wrapAngle(cam.yaw - v.heading);
    let most = 0;
    for (let i = 0; i < 60 / DT; i++) {
      const [yaw, heading] = [cam.yaw, v.heading];
      sim.update(DT, input());
      cam.update(DT, sim, false);
      expect(wrapAngle(cam.yaw - v.heading - rel)).toBeCloseTo(0, 6);
      most = Math.max(most, Math.abs(wrapAngle(cam.yaw - yaw)));
      expect(Math.abs(wrapAngle(cam.yaw - yaw))).toBeCloseTo(Math.abs(wrapAngle(v.heading - heading)), 6);
    }
    // (No jerk at a joint of the track: 0.7 rad/s at most.)
    expect(most / DT).toBeLessThan(0.7);
  });

  it('goes out over the car and back with the camera key, and out behind him as he gets off', () => {
    const { sim, v, cam } = ride(1);
    cam.cameraKey(sim);
    cam.update(DT, sim, false);
    expect(cam.inside).toBeNull();
    expect(within(v, cam.camera.position).y).toBeGreaterThan(3);
    expect(cam.zoomLevel).toBe(0);
    cam.cameraKey(sim);
    cam.update(DT, sim, false);
    expect(cam.inside).toBe(v);
    const p = sim.player;
    sim.unseat(p);
    p.state = 'normal';
    p.pos.x = v.pos.x - Math.cos(v.heading) * 3;
    p.pos.z = v.pos.z + Math.sin(v.heading) * 3;
    cam.update(DT, sim, false);
    expect(cam.inside).toBeNull();
    expect(cam.camera.near).toBeCloseTo(0.3, 6);
    cam.cameraKey(sim);
    expect(cam.zoomLevel).toBe(1);
  });
});
