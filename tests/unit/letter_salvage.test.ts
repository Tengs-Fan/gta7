import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import type { CountryView } from '../../src/render/country';
import { buildLakeMail } from '../../src/render/country/lakeMail';
import { lakeMoorings } from '../../src/sim/boats';
import { LAKE_START, salvageTargets, takeSatchel } from '../../src/sim/letters/salvage';
import { mailState } from '../../src/sim/letters/state';
import { Sim } from '../../src/sim/sim';
import { SWIM_DEPTH, WATER_Y } from '../../src/world/constants';
import { DOCK_Y } from '../../src/world/country/lake';
import { input, placeInCar, step, teleport, world } from './helpers';

const w = world(), dt = 1 / 60;
const atDock = (ambient = false) => {
  const sim = new Sim({ world: w, ambient, police: false, seed: 5, startHour: 16 });
  teleport(sim, LAKE_START.x, LAKE_START.z);
  sim.player.heading = LAKE_START.heading;
  return sim;
};

describe('Not One Postcard · the sealed bags on Lake Collines', () => {
  it('starts on dry timber and keeps every leg open to swimmers and both moorings throughout the drift', () => {
    expect(w.groundHeight(LAKE_START.x, LAKE_START.z)).toBe(DOCK_Y);
    expect(w.isFree(LAKE_START.x, LAKE_START.z, 1.5)).toBe(true);
    let shallowest = Infinity;
    for (let time = 0; time < 180; time += 3) {
      const targets = salvageTargets(time, 0);
      expect(targets.map(t => t.id)).toEqual([0, 1, 2]);
      for (const p of targets) {
        const q = salvageTargets(time + 1, 0)[p.id]!;
        expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.31);
        for (const end of [...targets.slice(p.id + 1), ...lakeMoorings(w)]) {
          const dx = end.x - p.x, dz = end.z - p.z, count = Math.ceil(Math.hypot(dx, dz));
          for (let i = 0; i <= count; i++) {
            shallowest = Math.min(shallowest, w.waterDepth(p.x + dx * i / count, p.z + dz * i / count, WATER_Y));
          }
        }
      }
    }
    expect(shallowest).toBeGreaterThan(SWIM_DEPTH + 0.5);
  });

  it('walks up to a streamed Puffin, boards with F and steers to all three without grounding', () => {
    const sim = atDock(true), p = sim.player, mooring = lakeMoorings(w)[0]!;
    step(sim, 1, () => {
      const dx = mooring.x + 2.6 - p.pos.x, dz = mooring.z - p.pos.z;
      return input({ cameraYaw: Math.atan2(dx, dz), moveZ: Math.hypot(dx, dz) > 0.19 ? 1 : 0 });
    });
    sim.update(dt, input({ enterExit: true }));
    for (let i = 0; i < 100 && !p.vehicle; i++) sim.update(dt, input());
    const boat = p.vehicle!;
    expect(boat.kind).toBe('dinghy');
    let mask = 0, drive = input();
    const passed = [];
    for (let tick = 0; tick < 60 * 60 && mask < 7; tick++) {
      if (tick % 5 === 0) {
        // Digital controls. Coast through the turns and accelerate in open water.
        const next = salvageTargets(sim.time, mask)[0]!;
        const dx = next.x - boat.pos.x, dz = next.z - boat.pos.z;
        const yaw = wrapAngle(Math.atan2(dx, dz) - boat.heading), turn = yaw - 0.35 * boat.angVel;
        const limit = 10.3 * Math.max(0.35, Math.min(1, 1.25 - Math.abs(yaw))) * Math.max(0.55, Math.min(1, Math.hypot(dx, dz) / 18));
        drive = input({ throttle: boat.speed < limit ? 1 : 0, steer: Math.abs(turn) > 0.055 ? -Math.sign(turn) : 0 });
      }
      sim.update(dt, drive);
      const found = takeSatchel(sim, mask);
      if (found !== mask) passed.push(found);
      mask = found;
    }
    expect(passed).toEqual([1, 3, 7]);
    expect(boat.health).toBe(boat.spec.health);
  });

  it('lets a swimmer retrieve them in a different order, with no duplicate pickup', () => {
    const sim = atDock(), p = sim.player;
    let mask = 0;
    for (const id of [1, 0, 2]) {
      const before = mask;
      for (let i = 0; i < 95 * 60 && mask === before; i++) {
        const t = salvageTargets(sim.time, mask).find(v => v.id === id)!;
        sim.update(dt, input({ moveZ: 1, cameraYaw: Math.atan2(t.x - p.pos.x, t.z - p.pos.z) }));
        mask = takeSatchel(sim, mask);
      }
      expect(p.state).toBe('swimming');
      expect(mask).toBe(before | (1 << id));
      expect(takeSatchel(sim, mask)).toBe(mask);
    }
    expect(p.health).toBe(p.maxHealth);
    expect(salvageTargets(sim.time, mask)).toEqual([]);
  });

  it('leaves a bag for a swimmer or live boat, never a car or a sinking wreck', () => {
    const sim = atDock(), { x, z } = salvageTargets(sim.time, 0)[2]!;
    teleport(sim, x, z);
    expect(takeSatchel(sim, 1)).toBe(1);
    placeInCar(sim, sim.spawnVehicle('sedan', x, z, 0));
    expect(takeSatchel(sim, 1)).toBe(1);
    const next = atDock(), boat = next.spawnVehicle('dinghy', x + 3.4, z, 0);
    placeInCar(next, boat);
    expect(takeSatchel(next, 1)).toBe(5);
    boat.destroyed = true;
    expect(takeSatchel(next, 1)).toBe(1);
  });

  it('tucks the wreck under the shore side of the T-head, away from the boats, until the mail is recovered', () => {
    const sim = atDock(), moving = new THREE.Group(), cam = sim.player.pos;
    const update = buildLakeMail({ moving } as CountryView);
    sim.progress.markDone('wheels');
    const mail = mailState(sim)!;
    Object.assign(mail, { stage: 'launch', tracking: true });
    update(0, 0, sim, cam);
    expect(moving.getObjectByName('lake-mail')).toBeUndefined();
    const wreck = moving.getObjectByName('submerged-county-van')!;
    expect(wreck.visible).toBe(true);
    const { head, walk } = w.layout.country.lakeland.dock;
    const { min, max } = new THREE.Box3().setFromObject(wreck, true);
    expect(min.x).toBeLessThan(head.maxX);
    expect(max.x).toBeLessThan(head.maxX + 1.6);
    expect(min.z).toBeGreaterThan(walk.maxZ + 2);
    expect(max.z).toBeLessThan(head.maxZ - 2);
    expect(min.y).toBeLessThan(WATER_Y);
    expect(max.y).toBeGreaterThan(WATER_Y);
    expect(max.y).toBeLessThan(WATER_Y + 0.5);
    for (const boat of lakeMoorings(w)) expect(min.x - boat.x).toBeGreaterThan(6);
    mail.stage = 'lake';
    update(0, 1, sim, cam);
    expect(wreck.visible).toBe(true);
    mail.stage = 'scope';
    update(0, 1, sim, cam);
    expect(wreck.visible).toBe(false);
  });

  it('draws only tracked, unclaimed bags at their exact pickup locations on the simulation clock', () => {
    const sim = atDock(), moving = new THREE.Group();
    const update = buildLakeMail({ moving } as CountryView);
    const cam = sim.player.pos;
    update(0, 0, sim, cam);
    expect(moving.children).toHaveLength(0);
    sim.progress.markDone('wheels');
    const mail = mailState(sim)!;
    Object.assign(mail, { stage: 'lake', tracking: true });
    const m = new THREE.Matrix4();
    for (const mask of [0, 2, 6, 5, 4]) {
      mail.salvage = mask;
      sim.time += 4;
      update(1, 90, sim, cam);
      const target = salvageTargets(sim.time, mask), group = moving.getObjectByName('lake-mail')!;
      expect(group.visible).toBe(true);
      expect(group.children.length).toBeLessThanOrEqual(3);
      for (const item of group.children as THREE.InstancedMesh[]) {
        expect(item.count).toBe(target.length);
        target.forEach(({ x, z }, i) => {
          item.getMatrixAt(i, m);
          expect(m.elements[12]).toBeCloseTo(x, 3);
          expect(m.elements[14]).toBeCloseTo(z, 3);
          expect(m.elements[13]).toBeCloseTo(WATER_Y, 1);
        });
      }
    }
    mail.tracking = false;
    update(0, 1, sim, cam);
    expect(moving.children.some(m => m.visible)).toBe(false);
    mail.tracking = true;
    update(0, 1, sim, { x: 0, y: 0, z: 0 });
    expect(moving.children.some(m => m.visible)).toBe(false);
    mail.salvage = 7;
    update(0, 1, sim, cam);
    expect(moving.children.some(m => m.visible)).toBe(false);
  });
});
