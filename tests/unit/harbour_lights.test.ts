import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { clamp, wrapAngle } from '../../src/core/math';
import { crossStreet } from '../../src/render/country/streetBlades';
import { PropsView } from '../../src/render/props';
import { MarkerView } from '../../src/render/markers';
import { RegattaView } from '../../src/render/regatta';
import { getActivity } from '../../src/sim/activities';
import { BEACON_FAST, BEACON_LIMIT, BEACONS, BERTH } from '../../src/sim/activities/beaconRun';
import { REGATTA_START } from '../../src/sim/activities/regatta';
import { Sim } from '../../src/sim/sim';
import { formatKeys } from '../../src/ui/glyphs';
import { blipKindIds } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import { INLET_SLIPS } from '../../src/world/country/inlet';
import { rectContains } from '../../src/world/layout';
import { input, placeInCar, step, teleport, world } from './helpers';
import { behind, DT } from './mp_helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

function atPier(multiplayer = false) {
  const sim = new Sim({ world: world(), ambient: false, police: false, multiplayer });
  const boat = sim.spawnVehicle('speedboat', CEDAR_LANDING.x - 3, CEDAR_LANDING.z, Math.PI);
  placeInCar(sim, boat);
  return { sim, boat };
}

function castOff(sim: Sim) {
  step(sim, DT, input({ job: true }));
  step(sim, 1.6);
  const job = sim.activities.job;
  if (job?.kind !== 'beaconRun' || job.stage !== 'racing') throw new Error('Could not start Beacon Run');
  return job;
}

describe('Beacon Run, the Marine Works night shift', () => {
  it('offers the shift at Cedar Pier, explains the time skip, and leaves the original Marina and checklist alone', () => {
    const { sim } = atPier();
    sim.clock.set(14);
    const prompt = sim.activities.jobPrompt()!;
    expect(prompt).toContain('Press T to start Beacon Run at dusk');
    expect(formatKeys(prompt, 'pad', { inVehicle: true })).toContain('D-pad down');
    castOff(sim);
    expect(sim.clock.label()).toMatch(/^19:4/);
    expect(sim.activities.objectives()).toMatchObject([{ ...BEACONS[0], worldMarker: false }]);
    step(sim, DT, input({ job: true }));
    expect(sim.activities.busy).toBe(false);
    expect(sim.activities.objectives()).toHaveLength(0);
    expect(sim.controlLock).toBe(0);
    expect(getActivity('beaconRun')?.completion).toBeUndefined();
    expect(blipKindIds()).not.toContain('activity:beaconRun');
    const marina = sim.spawnVehicle('speedboat', REGATTA_START.x, REGATTA_START.z, REGATTA_START.heading);
    placeInCar(sim, marina);
    expect(sim.activities.jobPrompt()).toContain('Gull Regatta');
  });

  it('keeps the time at night and requires a stopped boat, no stars and a single-player game', () => {
    const { sim, boat } = atPier();
    sim.clock.set(23);
    sim.clock.rate = 0;
    boat.speed = 15;
    expect(sim.activities.jobPrompt()).toBeNull();
    sim.activities.toggleJob();
    expect(sim.activities.busy).toBe(false);
    boat.speed = 0;
    sim.wanted.level = 1;
    sim.activities.toggleJob();
    expect(sim.activities.busy).toBe(false);
    sim.wanted.level = 0;
    expect(sim.activities.jobPrompt()).toBe('Press T to start Beacon Run');
    castOff(sim);
    expect(sim.clock.hours).toBe(23);
    const mp = atPier(true).sim;
    const hour = mp.clock.hours;
    expect(mp.activities.jobPrompt()).toBeNull();
    mp.activities.toggleJob();
    expect(mp.activities.busy).toBe(false);
    expect(mp.clock.hours).toBe(hour);
  });

  it('shows the active and upcoming pairs, turns the last one green and reserves the ring for docking', () => {
    const { sim } = atPier();
    const job = castOff(sim);
    const view = new RegattaView();
    const markers = new MarkerView();
    const floats = view.mesh.getObjectByName('beaconFloats') as THREE.InstancedMesh;
    const bulbs = floats.getObjectByName('beaconLights') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i <= BERTH; i++) {
      job.gate = i;
      view.sync(sim, i);
      markers.syncObjectives(sim.activities.objectives(), () => WATER_Y, i);
      expect(markers.group.children.some(o => o.visible)).toBe(i === BERTH);
      expect(view.mesh.count).toBe(0);
      expect(floats.count).toBe(i === 0 || i === BERTH ? 4 : 6);
      expect(floats.castShadow || bulbs.castShadow).toBe(false);
      for (let k = 0; k < floats.count; k++) {
        floats.getMatrixAt(k, m);
        const [x, y, z] = new THREE.Vector3().setFromMatrixPosition(m).toArray();
        expect(y).toBeCloseTo(WATER_Y);
        expect(sim.world.waterDepth(x, z, WATER_Y)).toBeGreaterThan(1);
        bulbs.getColorAt(k, color);
        const pair = (k >> 1) - (i ? 1 : 0);
        if (pair === -1) expect(color.g).toBeGreaterThan(color.r + color.b);
        if (pair === 0) expect(color.r).toBeGreaterThan(color.g + color.b);
        if (pair === 1) expect(color.b).toBeGreaterThan(color.g + color.r);
      }
    }
    sim.activities.toggleJob();
    view.sync(sim, 100);
    markers.syncObjectives(sim.activities.objectives(), () => WATER_Y, 100);
    expect(view.mesh.visible).toBe(false);
    expect(floats.visible).toBe(false);
    expect(markers.group.children.some(o => o.visible)).toBe(false);
    const marina = sim.spawnVehicle('speedboat', REGATTA_START.x, REGATTA_START.z, REGATTA_START.heading);
    placeInCar(sim, marina);
    sim.activities.toggleJob();
    view.sync(sim, 101);
    expect(view.mesh.visible).toBe(true);
    expect(view.mesh.count).toBeGreaterThan(0);
    expect(floats.visible).toBe(false);
    view.dispose();
  });

  it('keeps a navigable line clear of the Southbank seawall and world edges on either side of the lights', () => {
    const w = world();
    const { worldMinX, worldMaxZ } = w.layout.bounds;
    // A pilot can aim for either buoy, then overshoot by a boat length on the outside of a bend.
    let depth = Infinity, margin = Infinity;
    const start = BEACONS.findIndex(g => g.label === 'South cove');
    const end = BEACONS.findIndex(g => g.label === 'Foundry bend');
    expect(end).toBeGreaterThan(start);
    for (let i = start; i < end; i++) {
      const a = BEACONS[i]!, b = BEACONS[i + 1]!;
      const dx = b.x - a.x, dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      const side = Math.max(a.radius, b.radius) + 6;
      for (let d = 0; d <= length; d += 2) for (const off of [-side, 0, side]) {
        const x = a.x + (dx * d - dz * off) / length;
        const z = a.z + (dz * d + dx * off) / length;
        depth = Math.min(depth, w.waterDepth(x, z, WATER_Y));
        margin = Math.min(margin, x - worldMinX, worldMaxZ - z);
      }
    }
    expect(depth).toBeGreaterThan(4);
    expect(margin).toBeGreaterThan(10);
  });

  it('ends without paying on a lost boat, exit, overtime or a jump across the route', () => {
    for (const cause of ['lost', 'exit', 'time', 'jump']) {
      const { sim, boat } = atPier();
      const job = castOff(sim);
      const money = sim.progress.money;
      if (cause === 'lost') sim.removeVehicle(boat);
      if (cause === 'exit') step(sim, DT, input({ enterExit: true }));
      if (cause === 'time') job.elapsed = BEACON_LIMIT;
      if (cause === 'jump') boat.pos.z = BEACONS[0].z;
      step(sim, 1);
      expect(sim.activities.busy, cause).toBe(false);
      expect(sim.progress.money).toBe(money);
      expect(sim.activities.status()).toBeNull();
    }
  });

  it('requires a slow approach within stepping distance, and pays only the lights on a late, damaged run', () => {
    const { sim, boat } = atPier();
    const job = castOff(sim);
    const money = sim.progress.money;
    const berth = BEACONS[BERTH]!;
    job.gate = BERTH;
    job.elapsed = BEACON_FAST + 1;
    boat.health -= 30;
    boat.heading = 0;
    const notes: string[] = [];
    sim.events.on('message', e => notes.push(e.text));
    boat.pos.x = job.previousX = berth.x - 2;
    boat.pos.z = job.previousZ = berth.z;
    sim.activities.update(DT);
    expect(sim.activities.busy).toBe(true); // Within the ring, too far from the slip broadside.
    sim.activities.update(DT);
    expect(notes).toEqual([expect.stringContaining('closer to the slip')]);
    boat.pos.x = berth.x;
    boat.speed = 4;
    sim.activities.update(DT);
    expect(sim.activities.busy).toBe(true);
    expect(sim.progress.money).toBe(money);
    boat.speed = 0;
    sim.activities.update(DT);
    expect(sim.activities.busy).toBe(false);
    expect(sim.progress.money).toBe(money + 900);
    step(sim, DT, input({ enterExit: true }));
    step(sim, 1);
    expect(rectContains(INLET_SLIPS[0]!, sim.player.pos.x, sim.player.pos.z)).toBe(true);
  });

  it.each([24, 21])('sails all the lights with a %i m/s turn speed, brakes, gets paid once and steps onto the slip', limit => {
    const sim = new Sim({ world: world(), ambient: true, police: false, seed: 7 });
    teleport(sim, CEDAR_LANDING.x, CEDAR_LANDING.z);
    step(sim, 1);
    step(sim, DT, input({ enterExit: true }));
    step(sim, 1);
    const job = castOff(sim);
    const boat = job.boat;
    const money = sim.progress.money;
    const lights: number[] = [], pay: number[] = [];
    sim.events.on('streetRunCheckpoint', e => lights.push(e.index));
    sim.events.on('activityMilestone', e => pay.push(e.reward));

    // Short steering inputs damp the rudder's lag. Ease off before the bridge and Kiln Point,
    // then use the boat's braking distance to idle up to the berth.
    for (let n = 0; sim.activities.busy && n < BEACON_LIMIT / DT; n += 3) {
      const target = BEACONS[job.gate]!;
      const x = target.x - boat.pos.x, z = target.z - boat.pos.z;
      const turn = wrapAngle(Math.atan2(x, z) - boat.heading);
      const steer = clamp(-turn * 2.3 + boat.angVel * 0.82, -1, 1);
      const docking = job.gate === BERTH;
      const speed = docking ? Math.sqrt(11.5 * Math.max(0, Math.hypot(x, z) - 1.2)) : job.gate === 8 || job.gate === 9 || job.gate >= 12 ? limit : 33;
      const throttle = boat.speed < speed ? 1 : 0;
      const brake = boat.speed > speed + (docking ? 0 : 1) ? 1 : 0;
      step(sim, 3 * DT, behind(sim.player, { throttle, brake, steer }));
    }

    expect(lights).toEqual(Array.from({ length: BERTH }, (_, i) => i + 1));
    expect(boat.health).toBe(boat.spec.health);
    expect(job.elapsed < BEACON_FAST).toBe(limit === 24);
    expect(boat.speed).toBeLessThan(2);
    expect(pay).toEqual([limit === 24 ? 1340 : 1140]);
    expect(sim.progress.money).toBe(money + pay[0]!);
    step(sim, 0.5);
    step(sim, DT, input({ enterExit: true }));
    step(sim, 1);
    expect(pay).toHaveLength(1);
    expect(sim.player.state).toBe('normal');
    expect(rectContains(INLET_SLIPS[0]!, sim.player.pos.x, sim.player.pos.z)).toBe(true);
  });
});

it('hangs the cross street above each western signal and knocks its name down with the pole', () => {
  const w = world(), props = new PropsView(w);
  const labels = new Set<string>();
  const at = w.layout.props.findIndex(p => p.kind === 'signal' && p.dir === 3 && w.roads.nodes[p.node]!.x === -3508 && w.roads.nodes[p.node]!.z === 16);
  expect(crossStreet(w.roads, w.layout.props[at]!)).toEqual({ name: 'Cedar St', district: 'inlet' });
  const before = new THREE.Matrix4(), after = new THREE.Matrix4();
  let hit = false;
  props.group.traverse(mesh => {
    if (!(mesh instanceof THREE.InstancedMesh) || mesh.geometry.name !== 'west-street-blade') return;
    const ids: number[] = mesh.userData.propIndices;
    expect(mesh.geometry.getAttribute('aBlade').count).toBe(ids.length);
    for (const id of ids) {
      const pole = w.layout.props[id]!;
      expect(pole.kind).toBe('signal');
      labels.add(crossStreet(w.roads, pole)!.name);
    }
    const slot = ids.indexOf(at);
    if (slot < 0) return;
    mesh.getMatrixAt(slot, before);
    props.breakProp(at, 1, 0);
    mesh.getMatrixAt(slot, after);
    expect(after.equals(before)).toBe(false);
    props.restoreAll();
    mesh.getMatrixAt(slot, after);
    expect(after.equals(before)).toBe(true);
    hit = true;
  });
  expect(hit).toBe(true);
  for (const name of ['Pacific Way', 'Inlet St', 'Seawall Dr', 'Kiln Lane', 'Cordage Ave']) expect(labels.has(name)).toBe(true);
});
