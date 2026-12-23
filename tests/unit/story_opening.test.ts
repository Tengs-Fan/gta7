// A new game's opening (src/sim/missions/opening.ts): the bus, the look down the street, Lou on the phone; short, over at
// a key, and nothing of it left behind.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { beginOpening, endOpening } from '../../src/sim/missions/opening';
import { callers } from '../../src/sim/witnesses';
import { input, makeSim, step } from './helpers';

const DT = 1 / 60;

function begun(ambient = false) {
  const sim = makeSim({ ambient, police: false });
  const home = { ...sim.player.pos };
  expect(beginOpening(sim)).toBe(true);
  return { sim, home, o: sim.missions.opening! };
}

describe("a new game's opening", () => {
  it('lets him off a bus that drives away, and is over within 12 s with him where a new game puts him', () => {
    const { sim, home, o } = begun(true);
    const at = { ...o.bus.pos };
    expect(Math.hypot(sim.player.pos.x - home.x, sim.player.pos.z - home.z)).toBeGreaterThan(1);
    const shots = new Set<string>();
    let t = 0;
    for (; t < 20 && sim.missions.opening; t += DT) {
      shots.add(o.shot);
      sim.update(DT, input());
      expect(sim.player.state).toBe('normal');
    }
    expect([...shots]).toEqual(['bus', 'street', 'phone']);
    expect(t).toBeLessThan(12);
    expect(Math.hypot(o.bus.pos.x - at.x, o.bus.pos.z - at.z)).toBeGreaterThan(20);
    expect(sim.player.pos.x).toBeCloseTo(home.x, 1);
    expect(sim.player.pos.z).toBeCloseTo(home.z, 1);
    expect(sim.player.phoneTimer).toBe(0);
    expect(sim.player.health).toBe(sim.player.maxHealth);
    const x = sim.player.pos.x;
    step(sim, 1, input({ moveZ: 1, cameraYaw: Math.PI / 2 }));
    expect(Math.abs(sim.player.pos.x - x)).toBeGreaterThan(1);
  });

  it.each(['jump', 'interact', 'firePressed', 'enterExit'] as const)('is over at once with %s, and the bus still leaves', (k) => {
    const { sim, home, o } = begun();
    step(sim, 1);
    const at = { ...o.bus.pos };
    sim.update(DT, input({ [k]: true }));
    expect(sim.missions.opening).toBeNull();
    expect(sim.player.vehicle).toBeNull();
    expect(Math.hypot(sim.player.pos.x - home.x, sim.player.pos.z - home.z)).toBeLessThan(0.1);
    step(sim, 6);
    expect(Math.hypot(o.bus.pos.x - at.x, o.bus.pos.z - at.z)).toBeGreaterThan(10);
  });

  it('keeps him in every picture, and hands the view over behind him', () => {
    const { sim } = begun();
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    let frames = 0;
    while (sim.missions.opening && frames < 900) {
      sim.update(DT, input());
      if (!sim.missions.opening) break;
      cam.update(DT, sim, false);
      cam.camera.updateMatrixWorld(true);
      const p = new THREE.Vector3(sim.player.pos.x, sim.player.pos.y + 1.5, sim.player.pos.z).project(cam.camera);
      expect(p.z, `frame ${frames}`).toBeLessThan(1);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `frame ${frames}`).toBeLessThan(0.9);
      frames++;
    }
    cam.update(DT, sim, false);
    expect(Math.cos(cam.yaw - sim.player.heading)).toBeGreaterThan(0.7);
  });

  it('is no witness on the phone, and none in a multiplayer room', () => {
    const { sim } = begun();
    step(sim, 9);
    expect(sim.player.phoneTimer).toBeGreaterThan(0);
    expect(callers(sim)).toEqual([]);
    endOpening(sim);
    expect(sim.player.phoneTimer).toBe(0);
    expect(beginOpening(makeSim({ ambient: false, police: false, multiplayer: true }))).toBe(false);
  });
});
