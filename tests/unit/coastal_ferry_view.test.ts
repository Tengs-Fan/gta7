import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { promenadePlan } from '../../src/render/city/promenade';
import { CoastalFerryView } from '../../src/render/coastalFerry';
import type { Effects } from '../../src/render/effects';
import { PhotoCamera } from '../../src/render/photo';
import { seaUniforms, updateSea } from '../../src/render/sea';
import { Sim } from '../../src/sim/sim';
import { boardingTime, COASTAL_STOPS, crossingAt, FERRY_BOW, FERRY_DECK } from '../../src/world/coastalFerry';
import { input, step, world } from './helpers';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());
const dt = 1 / 30;
const w = world();

function sailing(index: number) {
  const sim = new Sim({ world: w, ambient: false, police: false });
  const ctl = new CameraController(16 / 9);
  ctl.mode = 'play';
  sim.activities.boardFerry(String(index));
  step(sim, 1);
  const job = sim.activities.job;
  if (job?.kind !== 'coastalFerry') throw new Error('No sailing');
  ctl.update(dt, sim, false);
  return { sim, job, ctl, cam: ctl.camera };
}

describe('MV Kittiwake', () => {
  it('breaks the quay rail at the Seaview ticket gate', () => {
    const { x, z } = COASTAL_STOPS[0];
    const { rails } = promenadePlan(w);
    const crosses = rails.filter(([a, b]) => Math.abs(a.z - z) < 8 && Math.min(a.x, b.x) < x + 3 && Math.max(a.x, b.x) > x - 3);
    expect(crosses).toEqual([]);
  });

  it.each([0, 1, 2, 3])('frames passage %i in heavy seas with both feet and all three deck views on the moving vessel', index => {
    const { sim, job, ctl, cam } = sailing(index);
    const sea = seaUniforms();
    sea.uDisplace.value = 1;
    ctl.bindSea(sea);
    const { frame, deck } = ctl.ferry;
    const point = new THREE.Vector3(), previous = new THREE.Vector3();
    let projected = 0, move = 0, heave = 0, slip = 0;
    const direction = job.from > job.to ? -1 : 1;
    for (const aspect of [16 / 9, 4 / 3]) {
      cam.aspect = aspect;
      for (let i = 0; i < job.duration * 10; i++) {
        job.elapsed = i / 10;
        job.pose = crossingAt(index, job.elapsed);
        updateSea(sea, job.elapsed, 1, job.pose.x, job.pose.z);
        ctl.update(0.1, sim, false);
        frame.updateMatrixWorld();
        cam.updateMatrixWorld();
        if (i) move = Math.max(move, previous.distanceTo(cam.position));
        previous.copy(cam.position);
        for (const x of [-3.95, 3.95]) for (const z of [-11.9, 11.9]) {
          point.set(x, 0, z).applyMatrix4(frame.matrixWorld).project(cam);
          projected = Math.max(projected, Math.abs(point.x), Math.abs(point.y));
        }
        for (const [side, sole] of deck.soles.entries()) {
          heave = Math.max(heave, Math.abs(sole.y - FERRY_DECK - job.pose.y));
          frame.worldToLocal(point.copy(sole));
          const port = side ? -direction : direction;
          slip = Math.max(slip, Math.abs(point.y - FERRY_DECK - 0.006),
            Math.abs(point.z - direction * FERRY_BOW - port * 0.076), Math.abs(point.x - port * 0.134));
        }
      }
    }
    expect(move).toBeLessThan(2);
    expect(projected).toBeLessThan(0.9);
    expect(heave).toBeGreaterThan(0.1);
    expect(slip).toBeLessThan(1e-6);
    for (const z of [FERRY_BOW, 5.76, -9.54]) {
      ctl.cameraKey(sim);
      ctl.update(dt, sim, false);
      expect(ctl.ferry.onDeck).toBe(true);
      expect(frame.worldToLocal(point.copy(cam.position)).z).toBeCloseTo(direction * z);
      expect(cam.near).toBeLessThan(0.05);
    }
    step(sim, dt, input({ enterExit: true }), dt);
    ctl.update(dt, sim, false);
    expect(ctl.ferry.onDeck).toBe(false);
    expect(cam.up.toArray()).toEqual([0, 1, 0]);
    expect(cam.position.distanceTo(sim.player.pos)).toBeLessThan(6);
  });

  it('orbits above every ticket canopy in Photo Mode without pulling the lens inside the ship', () => {
    for (const index of [0, 1, 2]) {
      const { sim, job, ctl, cam } = sailing(index);
      const home = cam.position.clone();
      const photo = new PhotoCamera(ctl, sim, sim.player);
      photo.apply();
      expect(cam.position.equals(home)).toBe(true);
      expect(photo.hidePlayer).toBe(false);
      photo.toggleView();
      for (let i = 0; i < 40; i++) {
        photo.yaw = COASTAL_STOPS[job.from]!.frame.rot + i * Math.PI / 20;
        photo.pitch = 0.19;
        photo.apply();
        expect(cam.position.distanceTo(photo.subject)).toBeGreaterThan(20);
        expect(cam.position.y).toBeGreaterThan(0);
        expect(photo.subject.clone().project(cam).lengthSq()).toBeLessThan(1);
      }
      photo.restore();
      expect(cam.position.equals(home)).toBe(true);
    }
  });

  it('shares the scheduled hull between trips, docks on the correct side and leaves twin wakes only while moving', () => {
    const model = new CoastalFerryView();
    const ctl = new CameraController(16 / 9);
    const ship = model.group.getObjectByName('MV Kittiwake')!;
    const sea = seaUniforms();
    const eye = new THREE.Vector3();
    const ids: number[] = [];
    const fx = { boatWake: ({ id }: { id: number }) => ids.push(id) } as unknown as Effects;
    const sync = (time: number, epoch?: number) => model.sync(time, epoch, null, ctl.ferry, eye, 0, sea, fx, true, dt);
    let triangles = 0;
    ship.traverse(m => { if (m instanceof THREE.Mesh) triangles += m.geometry.index!.count / 3; });
    expect(ship.children).toHaveLength(4);
    expect(triangles).toBeLessThan(6200);
    const ramp = ship.children[3]!;
    for (const [i, station] of COASTAL_STOPS.entries()) {
      eye.set(station.x, 2, station.z);
      sync(boardingTime(i) - 6, 0);
      expect(ship.visible && ramp.visible).toBe(true);
      expect(ramp.position.x * (i === 2 ? 1 : -1)).toBeGreaterThan(3.6);
      expect(ramp.scale.x).toBe(1);
      sync(boardingTime(i), undefined);
      expect(ship.visible).toBe(false);
      expect(model.group.getObjectByName(station.name)!.visible).toBe(true);
    }
    expect(ids).toEqual([]);
    const mid = boardingTime(0) + 63;
    sync(mid, 0);
    expect(ship.visible).toBe(false);
    expect(ids).toEqual([]);
    eye.copy(crossingAt(0, 63));
    sync(mid, 0);
    expect(ship.visible).toBe(true);
    expect(ramp.visible).toBe(false);
    expect(new Set(ids).size).toBe(2);
    model.dispose();
  });
});
