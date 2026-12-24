// A new game's opening (src/sim/missions/opening.ts): the bus, the look down the street, Lou on the phone; short, over at
// a key, and nothing of it left behind.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { beginOpening, endOpening } from '../../src/sim/missions/opening';
import { callers } from '../../src/sim/witnesses';
import { laneDX, laneDZ, laneX, laneZ } from '../../src/world/roads';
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

  it('takes the strollers off his stretch of pavement, on the side the lens is, and nobody else', () => {
    const sim = makeSim({ ambient: false, police: false });
    const home = { ...sim.player.pos };
    const road = sim.roads.nearestLane(home.x, home.z);
    const lane = { dx: laneDX(road.lane, road.s), dz: laneDZ(road.lane, road.s) };
    const away = { x: (home.x - laneX(road.lane, road.s)) / road.dist, z: (home.z - laneZ(road.lane, road.s)) / road.dist };
    const put = (along: number, across = 0) => {
      // (Along the kerb lane there, and across to the pavement's far side.)
      const c = sim.spawnCharacter('civilian', home.x + lane.dx * along + away.x * across, home.z + lane.dz * along + away.z * across);
      c.owner = 'ped';
      return c;
    };
    const [near, behind, far, porch] = [put(6), put(-6), put(24), put(3, 9)];
    expect(beginOpening(sim)).toBe(true);
    const o = sim.missions.opening!;
    expect(o.dx * lane.dx + o.dz * lane.dz).toBeGreaterThan(0.99);
    expect([near.removed, behind.removed, far.removed, porch.removed]).toEqual([true, true, false, false]);
    while (sim.missions.opening!.shot === 'bus') step(sim, DT);
    // The cut to the street, from behind him: one coming up from there would be in the lens.
    const [later, ahead] = [put(-7), put(8)];
    while (sim.missions.opening!.shot === 'street') step(sim, DT);
    expect([later.removed, ahead.removed]).toEqual([false, true]);
    while (sim.missions.opening) step(sim, DT);
    expect(later.removed).toBe(true);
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
