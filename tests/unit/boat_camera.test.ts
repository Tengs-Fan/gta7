// Fixed 30 Hz camera, two sim ticks per frame. The pose and hull are the drawn ones,
// including the waves, while the simulation keeps the boat level on WATER_Y.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SWIM_FLOAT } from '../../src/sim/characterPhysics';
import { Sim } from '../../src/sim/sim';
import { WATER_Y } from '../../src/world/constants';
import { CEDAR_LANDING, CEDAR_PIER_HEAD } from '../../src/world/country/harbour';
import { CHANNEL, narrowsRise, SLAB, SPAN } from '../../src/world/country/narrows';
import { installCanvasStubs } from '../support/canvasStub';
import { input, world } from './helpers';

installCanvasStubs();
const { CameraController } = await import('../../src/render/camera');
const { BoatView } = await import('../../src/render/boatView');
const { CrowdView } = await import('../../src/render/crowd');
const { riderMount } = await import('../../src/render/riders');
const { seaHeightAt, seaUniforms, updateSea } = await import('../../src/render/sea');
const w = world();
const east = Math.PI / 2;
const dt = 1 / 30;

it('follows the climb and disembarkation without jumping through hull, pier or bridge', () => {
  const crowd = new CrowdView();
  const head = (crowd as unknown as { parts: { head: { mesh: THREE.InstancedMesh } } }).parts.head.mesh;
  const sea = seaUniforms();
  sea.uDisplace.value = 1;
  crowd.bindSea(sea);
  const poses: Array<{ name: string; yaw: number; exit?: boolean; reboard?: boolean; dinghy?: boolean; far?: boolean; pan?: boolean; pier?: boolean; bridge?: 'calm' | 'swell'; x?: number; z?: number }> = [
    { name: 'back against the rail', yaw: east },
    { name: 'bow facing out', yaw: 0, x: 0, z: 4.8 },
    { name: 'bow facing in', yaw: Math.PI, x: 0, z: 4.8 },
    { name: 'other side', yaw: -east, x: -2, dinghy: true, far: true },
    { name: 'from the pier', yaw: -east, pier: true },
    { name: 'under the span', yaw: east, bridge: 'calm' },
    { name: 'bow under the bridge in a swell', yaw: east, bridge: 'swell', far: true, x: 0, z: 5.6 },
    { name: 'fast pan across the gunwale', yaw: Math.PI, far: true, exit: true, pan: true },
    { name: 'step onto the pier', yaw: -east, pier: true, exit: true },
    { name: 'drop into water', yaw: 0.188, exit: true },
    { name: 'cross over the boat', yaw: east, exit: true },
    { name: 'climb straight back in', yaw: east, exit: true, reboard: true },
    { name: 'long boom exit', yaw: east, exit: true, far: true },
    { name: 'over the tube', yaw: 0.38, exit: true, dinghy: true },
  ];
  for (const pose of poses) {
    const { name, yaw, pier, bridge, exit } = pose;
    const sim = new Sim({ world: w, ambient: false, police: false });
    const p = sim.player;
    const x = pier ? CEDAR_PIER_HEAD.minX - 1.8 : bridge ? CHANNEL.minX + 4 : 719;
    const z = pier ? CEDAR_LANDING.z : bridge ? (SPAN.minZ + SPAN.maxZ) / 2 : -160;
    const kind = pose.dinghy ? 'dinghy' : 'speedboat';
    const v = sim.spawnVehicle(kind, x, z, pier ? Math.PI : 0);
    v.pos.y = WATER_Y;
    const boat = new BoatView(kind);
    boat.bind(v);
    boat.bindSea(sea);
    if (exit) sim.seat(p, v, 0);
    else {
      p.state = pier ? 'normal' : 'swimming';
      p.pos.x = pier ? CEDAR_LANDING.x : x + (pose.x ?? 2.45);
      p.pos.z = z + (pose.z ?? 0);
      p.pos.y = pier ? w.groundHeight(p.pos.x, z) : WATER_Y - SWIM_FLOAT;
      p.heading = -east;
      p.onGround = true;
    }
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.bindSea(sea);
    cam.reset(sim);
    if (pose.far) cam.cameraKey(sim);
    if (exit) cam.look((v.heading - yaw) / 0.0024, 0);
    else {
      cam.yaw = yaw;
      cam.pitch = -0.153;
    }
    const lens = cam.camera.position;
    const prev = new THREE.Vector3(), look = new THREE.Vector3(), last = new THREE.Vector3();
    const q = new THREE.Vector3(), m = new THREE.Matrix4();
    let move = 0, angle = 0, edge = 0, hull = Infinity, floor = Infinity, roof = Infinity;
    for (let i = -15; i <= 80; i++) {
      // One full turn in two seconds, starting at the helm and ending in the water.
      if (pose.pan && i > 0 && i <= 60) cam.look(-Math.PI * dt / 0.0024, 0);
      sim.update(dt / 2, input({ enterExit: i === 1 || (i === 13 && !!pose.reboard), cameraYaw: cam.yaw }));
      sim.update(dt / 2, input({ cameraYaw: cam.yaw }));
      updateSea(sea, (i + 15) * dt, bridge === 'calm' ? 0 : 1, p.pos.x, p.pos.z);
      cam.update(dt, sim, false);
      boat.sync(v, dt, (i + 15) * dt, 0);
      crowd.sync([p], lens.x, lens.z, dt, p.id);
      cam.camera.getWorldDirection(look);
      if (i > 0) {
        move = Math.max(move, lens.distanceTo(prev));
        angle = Math.max(angle, look.angleTo(last));
        head.getMatrixAt(0, m);
        q.setFromMatrixPosition(m).project(cam.camera);
        edge = Math.max(edge, Math.abs(q.x), Math.abs(q.y));
        q.copy(lens).applyMatrix4(m.copy(riderMount(v)!.frame.matrixWorld).invert());
        hull = Math.min(hull, Math.max(Math.abs(q.x) - v.halfW, Math.abs(q.z) - v.halfL, q.y - v.spec.height));
        floor = Math.min(floor, lens.y - w.groundHeight(lens.x, lens.z, WATER_Y), lens.y - WATER_Y - seaHeightAt(sea, lens.x, lens.z));
        if (bridge && lens.z >= SPAN.minZ && lens.z <= SPAN.maxZ) roof = Math.min(roof, narrowsRise(lens.x) - SLAB - lens.y);
      }
      prev.copy(lens);
      last.copy(look);
    }
    expect(p.state, name).toBe(exit && !pose.reboard ? pier ? 'normal' : 'swimming' : 'inVehicle');
    expect(move, name).toBeLessThan(pose.pan ? 1.3 : pose.far ? 0.78 : 0.55);
    expect(THREE.MathUtils.radToDeg(angle), name).toBeLessThan(pose.pan ? 12 : 5.5);
    expect(edge, name).toBeLessThan(0.85);
    expect(hull, name).toBeGreaterThan(0.15);
    expect(floor, name).toBeGreaterThan(0.34);
    expect(roof, name).toBeGreaterThan(0.25);
  }
});

it('turns with the mouse on both sides of the hand-over at the helm', () => {
  const sim = new Sim({ world: w, ambient: false, police: false });
  const v = sim.spawnVehicle('speedboat', 719, -160, 0);
  v.pos.y = WATER_Y;
  const p = sim.player;
  Object.assign(p.pos, { x: 721, y: WATER_Y - SWIM_FLOAT, z: -160 });
  p.state = 'swimming';
  p.heading = -east;
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  const frame = (press = false) => {
    sim.update(dt, input({ enterExit: press, cameraYaw: cam.yaw }));
    cam.update(dt, sim, false);
  };
  const heading = () => {
    const d = cam.camera.getWorldDirection(new THREE.Vector3());
    return Math.atan2(d.x, d.z);
  };
  for (let i = 0; i < 12; i++) frame();
  frame(true);
  for (let i = 0; !p.vehicle && i < 45; i++) frame();
  expect(p.vehicle).toBe(v);
  for (const leaving of [false, true]) {
    if (leaving) frame(true);
    const start = heading();
    for (let i = 0; i < 5; i++) {
      cam.look(-25, 0);
      frame();
    }
    expect(heading() - start).toBeCloseTo(0.3, 1);
    for (let i = 0; i < 40; i++) frame();
  }
  expect(p.state).toBe('swimming');
});
