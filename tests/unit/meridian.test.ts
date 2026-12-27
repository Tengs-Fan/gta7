import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TAU } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { PhotoCamera } from '../../src/render/photo';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { callCab } from '../../src/sim/activities/cab';
import { LIFT_TIME } from '../../src/sim/activities/meridian';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { WEST_END } from '../../src/sim/westEnd';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { CURB_H } from '../../src/world/constants';
import { LIFT, MERIDIAN, MERIDIAN_DOOR, onMeridianDeck } from '../../src/world/country/meridian';
import { input, makeSim, step, teleport, world } from './helpers';

describe('Meridian Lookout', () => {
  const w = world();
  const { x, y, z, radius, ceiling } = MERIDIAN;
  const E = input({ interact: true });
  const F = input({ enterExit: true });

  function lobby(multiplayer = false) {
    const sim = makeSim({ world: w, multiplayer, police: false });
    teleport(sim, MERIDIAN_DOOR.x, MERIDIAN_DOOR.z);
    step(sim, 0.1);
    return sim;
  }

  it('keeps the street and kerb under the gallery at grade, with a real door in front of the old lobby', () => {
    expect(w.groundHeight(x, 114)).toBe(0);
    expect(w.groundHeight(x, 114, 1)).toBe(0);
    expect(w.groundHeight(x, MERIDIAN_DOOR.z)).toBe(CURB_H);
    expect(w.isFree(x, LIFT.centre, 0.3)).toBe(false);
    expect(w.isFree(x, MERIDIAN_DOOR.z, 0.4)).toBe(true);
    expect(w.isFree(x, 108.5, 0.6)).toBe(true);
    const roof = buildCoverMap(w);
    for (let i = 0; i < MERIDIAN.bays * 2; i++) {
      const a = i * Math.PI / MERIDIAN.bays, dx = Math.sin(a), dz = Math.cos(a);
      const hit = makeRayHit();
      const px = x + dx * 14, pz = z + dz * 14;
      expect(coverAt(roof, px, pz)).toBeGreaterThan(ceiling);
      expect(w.groundHeight(px, pz, y)).toBe(y);
      expect(w.grid.raycast(px, y + 1, pz, dx, 0, dz, 7, hit, blocksCamera)).toBe(true);
      expect(hit.collider?.tag).toBe('glass');
      expect(hit.t).toBeCloseTo(radius - 14 - 0.1, 0);
    }
  });

  it('gives a free ride past Pacific Way, swaps seats, walks the full ring and comes back down', () => {
    const sim = lobby();
    const funds = sim.progress.money;
    expect(sim.interactions.prompt()).toContain('Meridian Lookout');
    step(sim, 1 / 60, E);
    expect(sim.player.state).toBe('inFlight');
    step(sim, LIFT_TIME / 2);
    expect(sim.player.pos.y).toBeCloseTo(y / 2, 0);
    const camera = new CameraController(16 / 9);
    camera.mode = 'play';
    camera.update(1 / 60, sim, false);
    expect(camera.camera.getWorldDirection(new THREE.Vector3()).x).toBeLessThan(-0.8);
    camera.cameraKey(sim);
    camera.update(1 / 60, sim, false);
    expect(camera.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.8);
    const photo = new PhotoCamera(camera, sim, sim.player);
    expect(photo.subject.x).toBeCloseTo(x);
    photo.apply();
    expect(photo.forward).toBe(true);
    photo.restore();
    step(sim, LIFT_TIME / 2 + 0.2);
    expect(sim.player.pos).toMatchObject({ ...MERIDIAN_DOOR, y });
    expect(sim.interactions.prompt()).toContain('Pacific Way');
    // Take a complete circuit under player control, even across the open space over the road.
    const p = sim.player.pos;
    const walkTo = (tx: number, tz: number) => {
      for (let frame = 0; frame < 160 && Math.hypot(tx - p.x, tz - p.z) > 0.25; frame++) {
        step(sim, 1 / 60, input({ moveZ: 1, cameraYaw: Math.atan2(tx - p.x, tz - p.z) }));
      }
      expect(Math.hypot(tx - p.x, tz - p.z)).toBeLessThan(0.25);
      expect(onMeridianDeck(p.x, p.z, p.y)).toBe(true);
    };
    for (let i = 0; i <= 24; i++) walkTo(x + 16 * Math.sin(i * TAU / 24), z + 16 * Math.cos(i * TAU / 24));
    walkTo(x, MERIDIAN_DOOR.z);
    step(sim, 1 / 60, E);
    step(sim, LIFT_TIME + 0.1);
    expect(sim.player.pos).toMatchObject({ ...MERIDIAN_DOOR, y: CURB_H });
    expect(sim.player.state).toBe('normal');
    expect(sim.player.onGround).toBe(true);
    expect(sim.progress.money).toBe(funds);
    expect(sim.controlLock).toBe(0);
    expect(sim.activities.job).toBeNull();
  });

  it('holds the perimeter through a sprinting jump and keeps the exit available after a wanted star', () => {
    const sim = lobby();
    step(sim, 1 / 60, E);
    step(sim, 1 / 60, F);
    step(sim, 2, t => input({ moveZ: 1, sprint: true, cameraYaw: 0, jump: t > 0.8 && t < 0.84 }));
    expect(sim.player.pos.z - z).toBeGreaterThan(19);
    expect(sim.player.pos.z - z).toBeLessThan(radius);
    expect(sim.player.pos.y).toBeCloseTo(y);
    step(sim, 2.6, input({ moveZ: 1, cameraYaw: Math.PI }));
    sim.wanted.setLevel(1);
    expect(sim.interactions.prompt()).toContain('Pacific Way');
    step(sim, 1 / 60, E);
    step(sim, 1 / 60, F);
    expect(sim.player.pos.y).toBe(CURB_H);
    expect(sim.controlLock).toBe(0);
    expect(sim.interactions.prompt()).toContain('cops');
  });

  it('cannot board from the road, inside the shaft, from another level or in multiplayer', () => {
    const sim = lobby();
    for (const [height, pz] of [[CURB_H, 114], [CURB_H, LIFT.front - 0.2], [63, MERIDIAN_DOOR.z]] as const) {
      Object.assign(sim.player.pos, { y: height, z: pz });
      expect(sim.interactions.current()).toBeNull();
      expect(sim.activities.boardMeridian()).toBe(false);
    }
    const mp = lobby(true);
    expect(mp.interactions.markers.some(m => m.kind === 'meridian')).toBe(false);
    expect(mp.activities.boardMeridian()).toBe(false);
  });

  it('a cab called from above the road cannot take the return lift’s job slot', () => {
    const sim = lobby();
    step(sim, 1 / 60, E);
    step(sim, 1 / 60, F);
    expect(callCab(sim)).toMatchObject({ ok: false, text: expect.stringContaining('Pacific Way') });
    expect(sim.activities.job).toBeNull();
    step(sim, 1 / 60, E);
    step(sim, 1 / 60, F);
    expect(sim.player.pos.y).toBe(CURB_H);
    expect(callCab(sim).ok).toBe(true);
  });

  it('resumes a mid-ride or gallery autosave safely at the western hotel', () => {
    const sim = lobby();
    step(sim, 1 / 60, E);
    for (const t of [5, 10]) {
      step(sim, t);
      const save = parseExt(serializeExt(sim));
      expect(save?.lodging).toBe(WEST_END.id);
      const loaded = makeSim({ world: w });
      applyExt(loaded, save);
      step(loaded, 0.2);
      expect(loaded.player.pos.y).toBe(CURB_H);
      expect(loaded.player.state).toBe('normal');
      expect(loaded.controlLock).toBe(0);
      expect(w.isFree(loaded.player.pos.x, loaded.player.pos.z, 0.4)).toBe(true);
    }
  });
});
