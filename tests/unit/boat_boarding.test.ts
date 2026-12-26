import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SWIM_FLOAT } from '../../src/sim/characterPhysics';
import { boatApproachTime, boatBoardTime } from '../../src/sim/entry';
import { WATER_Y } from '../../src/world/constants';
import { installCanvasStubs } from '../support/canvasStub';
import { input, makeSim, step } from './helpers';

installCanvasStubs();
const { CameraController } = await import('../../src/render/camera');
const { BoatView } = await import('../../src/render/boatView');
const { CrowdView } = await import('../../src/render/crowd');
const { riderMount } = await import('../../src/render/riders');
const { BoatBoarding } = await import('../../src/render/people/boatBoarding');

describe('climbing aboard', () => {
  it.each(['speedboat', 'dinghy'] as const)('pulls a swimmer over either side of a rolling %s before the helm takes over', (kind) => {
    const sim = makeSim({ ambient: false, police: false });
    const c = sim.player;
    const v = sim.spawnVehicle(kind, 700, -180, 0.58);
    v.pos.y = WATER_Y;
    const boat = new BoatView(kind);
    boat.bind(v);
    const crowd = new CrowdView();
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    const parts = (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
    const joint = (name: string, i = 0) => {
      const m = new THREE.Matrix4();
      parts[name]!.mesh.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    };
    const dt = 1 / 30;
    for (const side of [1, -1]) {
      if (c.vehicle) sim.unseat(c);
      // Each run starts in open water, independent of disembarking on the previous run.
      crowd.boarding.reset();
      c.pos.x = v.pos.x + Math.cos(v.heading) * side * (v.halfW + 0.92);
      c.pos.z = v.pos.z - Math.sin(v.heading) * side * (v.halfW + 0.92);
      c.pos.y = WATER_Y - SWIM_FLOAT;
      c.heading = v.heading - side * Math.PI / 2;
      c.state = 'swimming';
      cam.reset(sim);
      let prev: THREE.Vector3 | null = null;
      let high = -Infinity;
      let jump = 0;
      let entry = -1;
      let atRim = 0;
      for (let i = -10; i <= 37; i++) {
        step(sim, dt, input({ enterExit: i === 0 }));
        boat.sync(v, dt, 3 + i * dt, 0);
        cam.update(dt, sim, false);
        crowd.sync([c], cam.camera.position.x, cam.camera.position.z, dt, c.id);
        const mount = riderMount(v)!;
        const inv = mount.frame.matrixWorld.clone().invert();
        const hip = joint('torso').applyMatrix4(inv);
        if (prev) jump = Math.max(jump, hip.distanceTo(prev));
        prev = hip;
        if (i >= 0 && !c.vehicle) {
          high = Math.max(high, hip.y);
          const head = joint('head');
          cam.camera.updateMatrixWorld();
          const screen = head.project(cam.camera);
          expect(Math.abs(screen.y)).toBeLessThan(0.92);
          expect(Math.abs(screen.x)).toBeLessThan(0.9);
          expect(cam.camera.position.distanceTo(joint('head'))).toBeGreaterThan(1.25);
          expect(cam.camera.position.y).toBeGreaterThan(WATER_Y);
          const left = joint('hand').applyMatrix4(inv);
          const right = joint('hand', 1).applyMatrix4(inv);
          if ([left, right].every((h) => h.y > 0.3 && Math.abs(h.x - side * v.halfW) < 0.4)) atRim++;
        }
        if (c.vehicle && entry < 0) entry = i;
      }
      expect(c.vehicle).toBe(v);
      expect(entry * dt).toBeCloseTo(boatBoardTime(WATER_Y - SWIM_FLOAT), 1);
      expect(atRim).toBeGreaterThanOrEqual(4);
      const seat = riderMount(v)!.seats[0]!;
      expect(high).toBeGreaterThan(seat.hip.y + 0.25);
      expect(jump).toBeLessThan(0.29);
      expect(prev!.distanceTo(new THREE.Vector3().copy(seat.hip))).toBeLessThan(0.001);
    }
  });

  it.each(['speedboat', 'dinghy'] as const)('clears the side of a %s before the splash and keeps a smooth handoff to treading', (kind) => {
    const sim = makeSim({ ambient: false, police: false });
    const c = sim.player;
    const v = sim.spawnVehicle(kind, 700, -180, 1.1);
    v.pos.y = WATER_Y;
    const boat = new BoatView(kind);
    boat.bind(v);
    const crowd = new CrowdView();
    sim.seat(c, v, 0);
    const torso = (crowd as unknown as { parts: { torso: { mesh: THREE.InstancedMesh } } }).parts.torso.mesh;
    const matrix = new THREE.Matrix4();
    const dt = 1 / 30;
    let prev: THREE.Vector3 | undefined;
    let lift = -Infinity;
    for (let i = -3; i <= 30; i++) {
      step(sim, dt, (t) => input({ enterExit: i === 0 && t === 0 }));
      boat.sync(v, dt, 1 + i * dt, 0);
      crowd.sync([c], v.pos.x, v.pos.z - 6, dt, c.id);
      torso.getMatrixAt(0, matrix);
      const hip = new THREE.Vector3().setFromMatrixPosition(matrix);
      if (prev) expect(hip.distanceTo(prev), `${kind} frame ${i} ${c.state}`).toBeLessThan(0.36);
      if (i === 0) expect(crowd.boarding.boatExit(c)?.wet).toBe(true);
      const local = hip.clone().applyMatrix4(riderMount(v)!.frame.matrixWorld.clone().invert());
      if (i > 0) lift = Math.max(lift, local.y);
      if (c.state === 'swimming') expect(local.x).toBeGreaterThan(v.halfW);
      prev = hip;
    }
    expect(lift).toBeGreaterThan(riderMount(v)!.seats[0]!.hip.y + 0.18);
    expect(c.state).toBe('swimming');
    expect(crowd.boarding.boatExit(c)).toBeUndefined();
    expect(prev!.y).toBeLessThan(WATER_Y);
  });

  it('steps across to a higher dock and clears the pose on a new seat, removal or knockdown', () => {
    const sim = makeSim();
    const c = sim.player;
    const v = sim.spawnVehicle('speedboat', 700, -190, 0);
    v.pos.y = WATER_Y;
    const boat = new BoatView(v.kind);
    boat.bind(v);
    boat.sync(v, 1 / 30, 1, 0);
    const mount = riderMount(v)!;
    const crowd = new CrowdView();
    const sync = () => crowd.sync([c], v.pos.x, v.pos.z - 6, 1 / 30, c.id);
    const pose = new BoatBoarding();
    for (const action of ['land', 'seat', 'knocked', 'removed']) {
      sim.seat(c, v, 0);
      sync();
      sim.unseat(c);
      c.state = 'normal';
      Object.assign(c.pos, { x: v.pos.x - 2.2, y: 0.46, z: v.pos.z });
      sync();
      const exit = crowd.boarding.boatExit(c)!;
      expect(exit.wet).toBe(false);
      if (action === 'land') {
        const prev = new THREE.Vector3().copy(mount.seats[0]!.hip);
        for (let i = 0; i < 30 && crowd.boarding.boatExit(c); i++) {
          pose.leave(c, exit, mount.frame.matrixWorld, mount.seats[0]!, 0);
          expect(pose.hip.distanceTo(prev)).toBeLessThan(0.33);
          prev.copy(pose.hip);
          sync();
        }
        prev.applyMatrix4(mount.frame.matrixWorld);
        expect(Math.abs(prev.x - c.pos.x)).toBeLessThan(0.02);
        expect(prev.y).toBeGreaterThan(c.pos.y + 0.75);
      } else {
        if (action === 'seat') sim.seat(c, v, 0);
        if (action === 'knocked') c.state = 'knocked';
        if (action === 'removed') v.removed = true;
        sync();
        if (c.vehicle) sim.unseat(c);
      }
      expect(crowd.boarding.boatExit(c)).toBeUndefined();
    }
  });

  it.each([4.8, -5.6])('swims around the hull from z=%s instead of crossing the bow or outboard in a frame', (z) => {
    const sim = makeSim({ ambient: false, police: false });
    const v = sim.spawnVehicle('speedboat', 700, -190, 0);
    v.pos.y = WATER_Y;
    const boat = new BoatView(v.kind);
    boat.bind(v);
    boat.sync(v, 1 / 30, 1, 0);
    const mount = riderMount(v)!;
    const climb = new BoatBoarding();
    const c = sim.player;
    Object.assign(c.pos, { x: v.pos.x + 0.1, y: WATER_Y - SWIM_FLOAT, z: v.pos.z + z });
    c.state = 'swimming';
    c.heading = z > 0 ? Math.PI : 0;
    const duration = boatBoardTime(c.pos.y) + boatApproachTime(c, v);
    expect(duration).toBeGreaterThan(1.4);
    const last = new THREE.Vector3();
    for (let i = 0; i <= Math.ceil(30 * duration); i++) {
      c.enterTimer = i / 30;
      climb.sample(c, v, mount.frame.matrixWorld, mount.seats[0]!, 0, 1);
      if (i > 0) expect(last.distanceTo(climb.hip)).toBeLessThan(0.32);
      if (Math.abs(climb.hip.z) < 2 && climb.hip.y < 0) expect(climb.hip.x).toBeGreaterThan(v.halfW);
      last.copy(climb.hip);
    }
    expect(climb.wheel).toBe(true);
  });

  it('steps down from a quay and plants both shoes in the footwell without dropping below the sole', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('speedboat', 700, -190, 0);
    v.pos.y = WATER_Y;
    const boat = new BoatView(v.kind);
    boat.bind(v);
    boat.sync(v, 1 / 30, 1, 0);
    const m = riderMount(v)!;
    const seat = m.seats[0]!;
    const c = sim.player;
    c.pos.x = v.pos.x + v.halfW + 1.2;
    c.pos.z = v.pos.z;
    c.pos.y = 0.45;
    c.heading = -Math.PI / 2;
    const climb = new BoatBoarding();
    for (let i = 0; i <= 30; i++) {
      c.enterTimer = i / 30 * (boatBoardTime(c.pos.y) + boatApproachTime(c, v));
      climb.sample(c, v, m.frame.matrixWorld, seat, 0, 0);
      for (const k of [0, 1] as const) expect(climb.feet[k].y).toBeGreaterThanOrEqual(seat.feet[k].y - 0.001);
    }
    for (const k of [0, 1] as const) {
      expect(climb.feet[k].distanceTo(new THREE.Vector3().copy(seat.feet[k]))).toBeLessThan(0.001);
      expect(climb.hands[k].distanceTo(new THREE.Vector3().copy(seat.hands[k]))).toBeLessThan(0.001);
    }
    expect(climb.wheel).toBe(true);
  });
});
