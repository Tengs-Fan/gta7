import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { Overhangs } from '../../src/render/overhangs';
import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import type { VehicleKind } from '../../src/sim/specs';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { PASS_STATION } from '../../src/world/energy';
import { frameAt, toWorld } from '../../src/world/frame';
import { StaticWorld } from '../../src/world/staticWorld';

let W: StaticWorld;
beforeAll(() => {
  W = new StaticWorld();
});

const DT = 1 / 60;

/** A `kind` on the open beach with a play camera settled behind it; `go` moves it `secs` by hand and steps the camera. */
function rig(kind: VehicleKind = 'sports', dt = DT, heading = 0.4) {
  const sim = new Sim({ world: W, ambient: false, police: false });
  const b = W.layout.bounds;
  const v = sim.spawnVehicle(kind, b.beachStartX + 40, (b.landMinZ + b.landMaxZ) / 2, heading);
  sim.seat(sim.player, v, 0);
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  const go = (secs: number, speed: number, turn: number, slip = 0, each?: (i: number) => void) => {
    for (let i = 0; i < Math.round(secs / dt); i++) {
      v.heading = wrapAngle(v.heading + turn * dt);
      v.angVel = turn;
      v.vel.x = Math.sin(v.heading + slip) * speed;
      v.vel.z = Math.cos(v.heading + slip) * speed;
      v.pos.x += v.vel.x * dt;
      v.pos.z += v.vel.z * dt;
      v.pos.y = W.groundHeight(v.pos.x, v.pos.z) + r.lift;
      v.speed = speed;
      v.forwardSpeed = Math.cos(slip) * speed;
      cam.update(dt, sim, false);
      each?.(i);
    }
  };
  /** How far round the car the camera stands: the way from it to the car, off the car's nose (+: hanging back in a turn to the lower heading). */
  const flank = () => wrapAngle(Math.atan2(v.pos.x - cam.camera.position.x, v.pos.z - cam.camera.position.z) - v.heading);
  // `lift`: how far up the ground has stepped (a kerb).
  const r = { sim, v, cam, go, flank, lift: 0 };
  return r;
}

/** Where `p` stands in the camera's frame: x, y in -1..1 across it, z > 1 behind the lens. */
function onScreen(cam: CameraController, p: { x: number; y: number; z: number }): THREE.Vector3 {
  cam.camera.updateMatrixWorld(true);
  return new THREE.Vector3(p.x, p.y, p.z).project(cam.camera);
}

describe('the chase camera swings after the car', () => {
  it('lets the car turn first: its flank shows in a corner, on the outside, and grows in', () => {
    const r = rig();
    r.go(1, 16, 0);
    expect(Math.abs(r.flank())).toBeLessThan(0.02);
    const seen: number[] = [];
    r.go(1.2, 16, 0.9, 0, () => seen.push(r.flank()));
    // Turning to a higher heading the camera is left at the lower one.
    expect(seen[5]!).toBeGreaterThan(-0.09);
    expect(r.flank()).toBeLessThan(-0.2);
    expect(r.flank()).toBeGreaterThan(-0.5);
    for (let i = 1; i < 30; i++) expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]! + 1e-3);
  });

  it('shows more of it in a slide', () => {
    const corner = rig();
    corner.go(1.5, 16, 0.9);
    const slide = rig();
    slide.go(1.5, 16, 0.9, -0.35);
    expect(Math.abs(slide.flank())).toBeGreaterThan(Math.abs(corner.flank()) + 0.2);
  });

  it('settles back behind it without swinging past', () => {
    const r = rig();
    r.go(1.5, 18, 1.1);
    let past = -Infinity;
    r.go(2.5, 18, 0, 0, () => (past = Math.max(past, r.flank())));
    expect(past).toBeLessThan(0.02);
    expect(Math.abs(r.flank())).toBeLessThan(0.02);
  });

  it('keeps the car and the road ahead of it in the frame, in a hairpin, a slide and a spin', () => {
    for (const [turn, slip, speed] of [[0.9, 0, 16], [2.2, 0, 9], [1.2, -0.7, 18], [-1.2, 0.7, 18], [4, 0, 14]] as const) {
      const r = rig();
      r.go(0.5, speed, 0);
      r.go(1.5, speed, turn, slip, () => {
        const car = onScreen(r.cam, { x: r.v.pos.x, y: r.v.pos.y + 0.7, z: r.v.pos.z });
        expect(car.z).toBeLessThan(1);
        expect(Math.abs(car.x), `car ${turn} ${slip}`).toBeLessThan(0.5);
        expect(Math.abs(car.y)).toBeLessThan(0.9);
        // Where the car will be in 0.7 s, on the arc it is driving.
        const h = r.v.heading + slip + (Math.abs(turn) < 3 ? turn * 0.35 : 0);
        const road = onScreen(r.cam, { x: r.v.pos.x + Math.sin(h) * speed * 0.7, y: r.v.pos.y, z: r.v.pos.z + Math.cos(h) * speed * 0.7 });
        expect(road.z).toBeLessThan(1);
        expect(Math.abs(road.x), `road ${turn} ${slip}`).toBeLessThan(1);
      });
    }
  });

  it('moves the same at 30 frames a second as at 144', () => {
    const at = [1 / 30, 1 / 144].map((dt) => {
      const r = rig('sports', dt);
      r.go(1, 16, 0);
      r.go(1.2, 16, 0.9);
      return r.flank();
    });
    expect(Math.abs(at[0]! - at[1]!)).toBeLessThan(0.05);
  });

  it('closes up as the car brakes and falls behind as it pulls away', () => {
    const boom = (from: number, to: number, secs: number) => {
      const r = rig();
      r.go(3, from, 0);
      const d0 = Math.hypot(r.cam.camera.position.x - r.v.pos.x, r.cam.camera.position.z - r.v.pos.z);
      let most = 0;
      const n = Math.round(secs / DT);
      for (let i = 1; i <= n; i++) {
        r.go(DT, from + ((to - from) * i) / n, 0);
        const d = Math.hypot(r.cam.camera.position.x - r.v.pos.x, r.cam.camera.position.z - r.v.pos.z) - d0;
        if (Math.abs(d) > Math.abs(most)) most = d;
      }
      return most;
    };
    expect(boom(30, 0, 2)).toBeLessThan(-0.6);
    expect(boom(0, 24, 3)).toBeGreaterThan(0.4);
  });

  it('knocks over a kerb at speed, not with camera shake off', () => {
    const jolt = (shake: boolean) => {
      const r = rig();
      r.cam.shakeEnabled = shake;
      r.go(1, 14, 0);
      let most = 0;
      r.lift = 0.14;
      r.go(0.3, 14, 0, 0, () => (most = Math.max(most, (r.cam as unknown as { kickPos: THREE.Vector3 }).kickPos.length())));
      return most;
    };
    expect(jolt(true)).toBeGreaterThan(0.01);
    expect(jolt(false)).toBe(0);
  });
});

describe('the look in a vehicle', () => {
  const orbit = (c: CameraController) => (c as unknown as { orbitYaw: number }).orbitYaw;

  it('is held for two seconds after the mouse, then swings back behind gently', () => {
    const r = rig();
    r.go(1, 15, 0);
    r.cam.look(-400, 0);
    const was = orbit(r.cam);
    expect(Math.abs(was)).toBeGreaterThan(0.8);
    r.go(1.9, 15, 0);
    expect(orbit(r.cam)).toBeCloseTo(was, 5);
    let step = 0;
    let last = was;
    r.go(3, 15, 0, 0, (i) => {
      const o = orbit(r.cam);
      if (i < 12) step = Math.max(step, Math.abs(o - last));
      last = o;
    });
    expect(step).toBeLessThan(0.03);
    expect(Math.abs(orbit(r.cam))).toBeLessThan(0.02);
  });

  it('stays while the car stands still', () => {
    const r = rig();
    r.go(1, 0, 0);
    r.cam.look(-400, 0);
    const was = orbit(r.cam);
    r.go(8, 0, 0);
    expect(orbit(r.cam)).toBeCloseTo(was, 5);
  });
});

describe('the reduced motion setting', () => {
  it('keeps the chase camera close behind, its lens still', () => {
    const r = rig();
    r.cam.reducedMotion = true;
    r.go(1.5, 40, 0);
    const fov = r.cam.camera.fov;
    r.go(1.5, 40, 0.9);
    expect(Math.abs(r.flank())).toBeLessThan(0.16);
    expect(fov).toBeCloseTo(r.cam.baseFov - 10, 1);
    expect(r.cam.camera.up.y).toBe(1);
  });
});

describe('the chase camera and what hangs over the pavement', () => {
  it('Overhangs.ceiling: how high the lens may stand to look under a box', () => {
    const o = new Overhangs();
    o.add(-1, -4, 1, -2, 2.5);
    const from = { x: 0, y: 1, z: 0 };
    // Straight through it: the line leaves the box 4 m out, so there it may be 1.5 m up.
    expect(o.ceiling(from, { x: 0, y: 3, z: -8 }, 0, 0)).toBeCloseTo(4, 5);
    expect(o.ceiling(from, { x: 0, y: 3, z: -3 }, 0, 0)).toBeCloseTo(2.5, 5);
    expect(o.ceiling(from, { x: 0, y: 3, z: -1.5 }, 0, 0)).toBe(Infinity);
    expect(o.ceiling(from, { x: 6, y: 3, z: -3 }, 0, 0)).toBe(Infinity);
    // Low enough that no height would do: left alone.
    expect(o.ceiling({ x: 0, y: 3, z: 0 }, { x: 0, y: 4, z: -8 }, 0, 0)).toBe(Infinity);
  });

  it('dips to pass under an awning with the car in sight, and comes back up', () => {
    // Along the beach, which is level that way.
    const r = rig('muscle', DT, Math.PI);
    const f = { x: Math.sin(r.v.heading), z: Math.cos(r.v.heading) };
    const o = new Overhangs();
    // 14 m of awning over the way, from 12 m ahead, its underside 2.4 m up.
    for (let s = 12; s < 26; s += 1) {
      const [x, z] = [r.v.pos.x + f.x * s, r.v.pos.z + f.z * s];
      o.add(x - 1.5, z - 1.5, x + 1.5, z + 1.5, W.groundHeight(x, z) + 2.4);
    }
    r.cam.overhangs = o;
    r.go(1, 0, 0);
    const up = r.cam.camera.position.y - r.v.pos.y;
    let hidden = 0;
    let low = Infinity;
    let step = 0;
    let last = r.cam.camera.position.y;
    r.go(6, 8, 0, 0, () => {
      const c = r.cam.camera.position;
      const roof = { x: r.v.pos.x, y: r.v.pos.y + 1, z: r.v.pos.z };
      if (o.ceiling(roof, c, 0, 0) < c.y) hidden++;
      low = Math.min(low, c.y - r.v.pos.y);
      step = Math.max(step, Math.abs(c.y - last));
      last = c.y;
    });
    expect(hidden).toBeLessThanOrEqual(3);
    expect(low).toBeLessThan(up - 0.5);
    expect(low).toBeGreaterThan(1.1);
    expect(step).toBeLessThan(0.2);
    expect(r.cam.camera.position.y - r.v.pos.y).toBeGreaterThan(up - 0.35);
  });

  it('comes in short of a bus right behind the car, and over it, rather than into the bus', () => {
    const r = rig('sedan');
    r.go(1, 0, 0);
    const f = { x: Math.sin(r.v.heading), z: Math.cos(r.v.heading) };
    const bus: Vehicle = r.sim.spawnVehicle('bus', r.v.pos.x, r.v.pos.z, r.v.heading);
    const back = r.v.halfL + bus.halfL + 0.8;
    bus.pos.x = r.v.pos.x - f.x * back;
    bus.pos.z = r.v.pos.z - f.z * back;
    r.go(1.5, 0, 0);
    const c = r.cam.camera.position;
    const along = (c.x - r.v.pos.x) * f.x + (c.z - r.v.pos.z) * f.z;
    expect(along).toBeGreaterThan(-(r.v.halfL + 0.9));
    const car = onScreen(r.cam, { x: r.v.pos.x, y: r.v.pos.y + 1, z: r.v.pos.z });
    expect(Math.max(Math.abs(car.x), Math.abs(car.y))).toBeLessThan(1);
  });
});

describe('looking back', () => {
  it('shows the road behind while it is held, the car still in the picture, and is back behind the car at once', () => {
    const r = rig();
    r.go(2, 25, 0);
    const before = r.cam.camera.position.clone();
    const chaser = () => ({ x: r.v.pos.x - Math.sin(r.v.heading) * 18, y: r.v.pos.y + 0.8, z: r.v.pos.z - Math.cos(r.v.heading) * 18 });
    expect(onScreen(r.cam, chaser()).z).toBeGreaterThan(1);
    r.cam.lookBack = true;
    r.go(DT, 25, 0);
    for (const at of [chaser(), r.v.pos]) {
      const p = onScreen(r.cam, at);
      expect(p.z).toBeLessThan(1);
      expect(Math.abs(p.x)).toBeLessThan(0.4);
      expect(Math.abs(p.y)).toBeLessThan(0.95);
    }
    r.go(1, 25, 0.5);
    r.cam.lookBack = false;
    r.go(DT, 25, 0);
    expect(onScreen(r.cam, chaser()).z).toBeGreaterThan(1);
    expect(Math.abs(r.flank())).toBeLessThan(0.5);
    expect(before.distanceTo(r.v.pos as THREE.Vector3)).toBeGreaterThan(5);
  });

  it('does nothing on foot', () => {
    const sim = new Sim({ world: W, ambient: false, police: false });
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    cam.lookBack = true;
    cam.update(DT, sim, false);
    const yaw = cam.yaw;
    cam.lookBack = false;
    cam.update(DT, sim, false);
    expect(cam.yaw).toBe(yaw);
  });
});

describe('the camera over a dead player', () => {
  it('starts its turn where no street tree stands between it and him', () => {
    const tree = W.layout.props.find((q) => q.kind === 'tree' && q.scale > 0.8 && W.layout.props.filter((o) => o.kind === 'tree' && Math.hypot(o.x - q.x, o.z - q.z) < 14).length === 1)!;
    for (const a of [0, 1, 2, 3, 4, 5, 6]) {
      const sim = new Sim({ world: W, ambient: false, police: false });
      const p = sim.player;
      p.pos.x = tree.x + Math.sin(a) * 3;
      p.pos.z = tree.z + Math.cos(a) * 3;
      const cam = new CameraController(16 / 9);
      cam.mode = 'play';
      cam.reset(sim);
      cam.yaw = Math.atan2(p.pos.x - tree.x, p.pos.z - tree.z);
      sim.combat.damageCharacter(p, 1e4, null, 'bullet', 0, 0, 1);
      sim.update(DT, neutralInput());
      expect(sim.playerDown).toBe(true);
      for (let i = 0; i < 60; i++) cam.update(DT, sim, false);
      const c = cam.camera.position;
      const [dx, dz] = [p.pos.x - c.x, p.pos.z - c.z];
      const t = Math.min(1, Math.max(0, ((tree.x - c.x) * dx + (tree.z - c.z) * dz) / (dx * dx + dz * dz)));
      expect(Math.hypot(c.x + dx * t - tree.x, c.z + dz * t - tree.z), `at ${a}`).toBeGreaterThan(1.5);
    }
  });
});

describe('at the pumps', () => {
  // Nose-on to one island, the lens used to stand over the pump of the other, whose orange top hid the car.
  it.each([1, -1])('shows the whole tail of a car stopped across the bays, facing %i', (side) => {
    const sim = new Sim({ world: W, ambient: false, police: false });
    const f = frameAt(0, 0, PASS_STATION.x, PASS_STATION.z, PASS_STATION.yaw);
    for (const kind of ['sedan', 'sports', 'pickup'] as const) {
      const at = toWorld(f, 0, -2.5);
      const v = sim.spawnVehicle(kind, at.x, at.z, PASS_STATION.yaw + (side * Math.PI) / 2);
      sim.seat(sim.player, v, 0);
      const cam = new CameraController(16 / 9);
      cam.mode = 'play';
      cam.reset(sim);
      for (let i = 0; i < 120; i++) cam.update(DT, sim, false);
      const tail = { x: v.pos.x - Math.sin(v.heading) * (v.halfL + 0.05), y: v.pos.y + v.spec.height / 2, z: v.pos.z - Math.cos(v.heading) * (v.halfL + 0.05) };
      const to = cam.camera.position.clone().sub(new THREE.Vector3(tail.x, tail.y, tail.z));
      const far = to.length();
      to.divideScalar(far);
      expect(W.grid.raycast(tail.x, tail.y, tail.z, to.x, to.y, to.z, far, makeRayHit(), blocksCamera), kind).toBe(false);
      const roof = onScreen(cam, { x: v.pos.x, y: v.pos.y + v.spec.height, z: v.pos.z });
      expect(roof.y, kind).toBeGreaterThan(-0.9);
      sim.playerCtl.ejectPlayer(true);
      v.removed = true;
    }
  });
});
