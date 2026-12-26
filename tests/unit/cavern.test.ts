import type * as THREE from 'three';
import { expect, it } from 'vitest';
import { Overhangs } from '../../src/render/overhangs';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { BEACONS } from '../../src/sim/activities/beaconRun';
import { hullDepth } from '../../src/sim/boatPhysics';
import { Sim } from '../../src/sim/sim';
import { SEABED_Y, WATER_Y } from '../../src/world/constants';
import {
  CAVERN, CAVERN_BOX, CAVERN_STEP, CAVERN_TUNNEL, cavernAxis, cavernBank, cavernCeiling, cavernCrest, cavernGround,
  cavernLip, cavernRay, cavernSoffit, cavernTop,
} from '../../src/world/country/cavern';
import { crownGround } from '../../src/world/country/crown';
import { ravenGround } from '../../src/world/country/raven';
import { installCanvasStubs } from '../support/canvasStub';
import { input, placeInCar, step, world } from './helpers';
import { DT } from './mp_helpers';

installCanvasStubs();
const { CameraController } = await import('../../src/render/camera');
const { cavernMeshes, cavernCover } = await import('../../src/render/country/cavern');
const w = world();

it('meets the Crown Range on the same stakes and leaves the Raven path and Westwind approach clear', () => {
  const { minX, minZ, maxX, maxZ } = CAVERN_BOX;
  let height = 0;
  for (let z = minZ; z <= maxZ; z++) {
    expect(cavernGround(maxX, z)).toBe(crownGround(maxX, z));
    expect(cavernGround(minX, z)).toBe(ravenGround(minX, z));
    for (let x = minX; x <= maxX; x += CAVERN_STEP) {
      const y = cavernGround(x, z);
      height = Math.max(height, y);
      if (z <= -368) expect(y).toBeLessThan(125);
    }
  }
  expect(height).toBeGreaterThan(100);
  // The two masses touch across a narrow neck above the high-water line.
  for (let x = minX; x < CAVERN_TUNNEL.minX; x++) expect(cavernGround(x, -194)).toBeGreaterThan(WATER_Y);
  const trees = w.layout.props.filter(p => p.kind === 'pine' && p.x > -3288 && p.x < maxX && p.z > minZ && p.z < maxZ);
  expect(trees.length).toBeGreaterThan(140);
  for (const p of trees) {
    expect(cavernGround(p.x, p.z) - p.y).toBeLessThan(0.83);
    for (let a = 0; a < 6.28; a += Math.PI / 8) {
      expect(cavernGround(p.x + 0.26 * p.scale * Math.cos(a), p.z + 0.26 * p.scale * Math.sin(a))).toBeGreaterThan(p.y);
    }
  }
});

it('traces the bank, underside and ridge independently and leaves the mouths open at water level', () => {
  const x = -3192.35;
  for (let z = -259; z <= -105; z += 4.7) {
    const y = cavernCrest(x, z), ceiling = cavernSoffit(x, z);
    expect(w.groundHeight(x, z)).toBe(y);
    expect(w.groundHeight(x, z, ceiling - 0.01)).toBe(SEABED_Y);
    expect(w.baseGround(x, z)).toBe(SEABED_Y);
    expect(cavernTop(x, z, 5)).toBeGreaterThanOrEqual(y);
    expect(w.riseRay(x, 0, z, 0, 1, 0, 0, 150)).toBeCloseTo(ceiling, 6);
    expect(w.riseRay(x, 150, z, 0, -1, 0, 0, 150)).toBeCloseTo(150 - y, 6);
    expect(w.lineOfSight(x, 3, z, x, y + 5, z)).toBe(false);
    const across = cavernRay(x, 3, z, 1, 0, 0, 0, 84);
    expect(across).toBeGreaterThan(28);
    expect(cavernBank(x + across, z)).toBeCloseTo(3, 6);
  }
  for (const south of [false, true]) {
    const z = cavernLip(x, south), dir = south ? -1 : 1;
    const y = (cavernCrest(x, z) + cavernSoffit(x, z)) / 2;
    expect(cavernRay(x, y, z - dir * 22, 0, 0, dir, 0, 44)).toBeCloseTo(22, 6);
    expect(cavernCeiling(x, z - 0.02 * dir)).toBe(Infinity);
    expect(cavernCeiling(x, z + 0.02 * dir)).toBeLessThan(y);
  }
  expect(w.lineOfSight(x, 2, -317, x, 2, -46)).toBe(true);
});

it('keeps the full Beacon Run rings in deep water with a clear lane between them, even through a downpour', () => {
  const overhangs = new Overhangs();
  cavernCover(overhangs);
  const rain = buildCoverMap(w, undefined, overhangs);
  const start = BEACONS.findIndex(pt => pt.label === CAVERN);
  expect(start).toBe(6);
  let depth = Infinity, headroom = Infinity, under = 0;
  for (let i = start - 1; i <= start + 1; i++) {
    const a = BEACONS[i]!, b = BEACONS[i + 1]!;
    for (let j = 0; j <= 150; j++) {
      const z = a.z + (b.z - a.z) * j / 150;
      const centre = a.x + (b.x - a.x) * j / 150;
      for (let k = -21; k <= 21; k++) {
        const x = centre + k;
        depth = Math.min(depth, w.waterDepth(x, z, WATER_Y));
        headroom = Math.min(headroom, cavernCeiling(x, z));
      }
      if (-260 < z && z < -107) {
        expect(coverAt(rain, centre, z)).toBeGreaterThan(10);
        expect(Math.abs(cavernAxis(z) - centre)).toBeLessThan(12);
        under++;
      }
    }
  }
  expect(under).toBeGreaterThan(125);
  expect(depth).toBeGreaterThan(1.5);
  expect(headroom).toBeGreaterThan(12);
});

it('runs a Muskie at full throttle in both directions with a smooth chase camera under the vault', () => {
  for (const south of [true, false]) {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const boat = sim.spawnVehicle('speedboat', -3194, south ? -327 : -34, south ? 0 : Math.PI);
    placeInCar(sim, boat);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.overhangs = new Overhangs();
    cavernCover(cam.overhangs);
    cam.reset(sim);
    if (south) cam.cameraKey(sim);
    const lens = cam.camera.position;
    const last = lens.clone();
    let rise = 0, margin = Infinity, fastest = 0;
    const health = boat.health;
    for (let i = 0; i < 750 && (south ? boat.pos.z < -36 : boat.pos.z > -317); i++) {
      step(sim, DT * 2, input({ throttle: 1, cameraYaw: cam.yaw }));
      cam.update(DT * 2, sim, false);
      if (i > 10) rise = Math.max(rise, Math.abs(lens.y - last.y));
      last.copy(lens);
      fastest = Math.max(fastest, boat.speed);
      margin = Math.min(margin, cavernCeiling(lens.x, lens.z) - lens.y,
        lens.y - WATER_Y, hullDepth(boat, w, boat.pos.x, boat.pos.z, boat.heading));
    }
    expect(boat.pos.z * (south ? 1 : -1)).toBeGreaterThanOrEqual(south ? -36 : 317);
    expect(boat.pos.y).toBe(WATER_Y);
    expect(boat.health).toBe(health);
    expect(fastest).toBeGreaterThan(24);
    expect(margin).toBeGreaterThan(1.4);
    expect(rise).toBeLessThan(0.31);
  }
});

it('lets a swimmer leave and board under the roof and back a grounded boat off either bank', () => {
  const x = -3193, z = -185;
  const sim = new Sim({ world: w, ambient: false, police: false });
  const boat = sim.spawnVehicle('speedboat', x, z, 0);
  placeInCar(sim, boat);
  const board = () => {
    step(sim, DT, input({ enterExit: true }));
    step(sim, 1.6);
  };
  board();
  expect(sim.player.state).toBe('swimming');
  expect(sim.player.pos.y).toBeLessThan(WATER_Y);
  board();
  expect(sim.player.vehicle).toBe(boat);
  for (const sign of [-1, 1]) {
    boat.pos.x = x;
    boat.heading = sign * Math.PI / 2;
    step(sim, 7, input({ throttle: 1 }));
    const { pos, heading } = boat;
    const bank = pos.x;
    expect((bank - x) * sign).toBeGreaterThan(25);
    expect(boat.speed).toBeLessThan(1);
    expect(hullDepth(boat, w, bank, pos.z, heading)).toBeGreaterThan(0);
    step(sim, 3, input({ brake: 1 }));
    expect((bank - pos.x) * sign).toBeGreaterThan(4);
  }
});

it('sheds a scrambling swimmer back into the passage on the slope below the roof', () => {
  const sim = new Sim({ world: w, ambient: false, police: false });
  const p = sim.player;
  const z = -203;
  Object.assign(p.pos, { x: cavernAxis(z) - 27, y: WATER_Y - 1.3, z });
  p.state = 'swimming';
  let bankPush = 0;
  for (let i = 0; i < 720; i++) {
    step(sim, DT, input({ cameraYaw: -Math.PI / 2, moveZ: 1, sprint: true }));
    bankPush = Math.max(bankPush, w.slideAt(p.pos.x, p.pos.z, p.pos.y)?.x ?? 0);
  }
  const { x, y } = p.pos;
  expect(x).toBeLessThan(cavernAxis(z) - 32);
  expect(y).toBeLessThan(1);
  expect(w.groundHeight(x, p.pos.z)).toBeGreaterThan(40);
  expect(bankPush).toBeGreaterThan(0.5);
  step(sim, 5, input({ cameraYaw: Math.PI / 2, moveZ: 1, sprint: true }));
  expect(p.state).toBe('swimming');
  expect(p.pos.x).toBeGreaterThan(x + 9);
});

// A clipped edge above water must meet an edge of the opposite winding,
// including where the two lips cut diagonally across a survey triangle.
function leaks(geo: THREE.BufferGeometry): number {
  const p = geo.getAttribute('position'), course = geo.getAttribute('aCourse');
  const ids = new Map<string, number>();
  const index = geo.index!.array;
  const vertex = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].join(',');
    if (!ids.has(key)) ids.set(key, ids.size);
    vertex[i] = ids.get(key)!;
  }
  const balance = new Map<number, number>();
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = index[i + k]!, b = index[i + (k + 1) % 3]!;
      if (course.getY(a) > 1 || Math.max(p.getY(a), p.getY(b)) <= SEABED_Y) continue;
      if (Math.min(p.getX(a), p.getX(b)) === CAVERN_BOX.maxX) continue;
      const u = vertex[a]!, v = vertex[b]!;
      const edge = Math.max(u, v) * p.count + Math.min(u, v);
      balance.set(edge, (balance.get(edge) ?? 0) + (u > v ? 1 : -1));
    }
  }
  return [...balance.values()].filter(v => v !== 0).length;
}

it('closes both cuts on the exact same bank, sides and underside at each viewing distance', () => {
  const { near, far } = cavernMeshes(w.layout, 8);
  expect(far.getAttribute('position')).toBe(near.getAttribute('position'));
  expect(far.index!.count).toBeLessThan(near.index!.count);
  for (const geo of [near, far]) {
    expect(leaks(geo)).toBe(0);
    geo.dispose();
  }
});
