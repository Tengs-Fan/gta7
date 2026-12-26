import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { WATER_Y } from '../../src/world/constants';
import { crownGround, crownRay } from '../../src/world/country/crown';
import { OPAL_FALLS as f, streamHalfWidth, streamX, streamY } from '../../src/world/country/opalFalls';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { input, makeSim, step, teleport, world } from './helpers';

describe('Opal Falls', () => {
  it('carries the shallow stream down a continuous bed between two raised banks', () => {
    let margin = Infinity, depth = 0, rim = Infinity;
    for (let z: number = f.sourceZ; z <= f.z; z += 0.125) {
      const x = streamX(z), half = streamHalfWidth(z), y = streamY(z);
      if (z < f.z) expect(streamY(z + 0.125)).toBeLessThan(y);
      for (let i = -3; i <= 3; i++) {
        const d = y - crownGround(x + half * i / 4, z);
        margin = Math.min(margin, d);
        depth = Math.max(depth, d);
      }
      for (const side of [-1, 1]) rim = Math.min(rim, crownGround(x + side * 1.2 * half, z) - y);
    }
    expect(margin).toBeGreaterThan(0.02);
    expect(depth).toBeLessThan(0.28);
    expect(rim).toBeGreaterThan(0.02);
  });

  it('keeps the falling sheet clear of the cliff all the way to the plunge pool and in view from the deck', () => {
    const p = OPAL_SCOPE.pivot;
    let clearance = Infinity, minDepth = Infinity;
    for (let i = 0; i <= 20; i++) {
      const u = i / 20, z = f.z + (f.impactZ - f.z) * u;
      const y = f.y + (WATER_Y - f.y) * u * u;
      for (let x = f.x - 5; x <= f.x + 5; x += 0.5) {
        clearance = Math.min(clearance, y - crownGround(x, z));
        expect(crownRay(p.x, p.y, p.z, x - p.x, y - p.y, z - p.z, 0, 1)).toBe(-1);
        if (u === 1) minDepth = Math.min(minDepth, world().waterDepth(x, z, WATER_Y));
      }
    }
    expect(clearance).toBeGreaterThan(0.1);
    expect(minDepth).toBeGreaterThan(3.5);
  });

  it('takes a running jump off the lip, lands in deep water, drifts and swims back against the flow', () => {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    teleport(sim, f.x, f.z - 6);
    const start = p.health;
    const cash = sim.progress.money;
    const splashes: boolean[] = [];
    sim.events.on('splash', e => splashes.push(e.big));
    const run = input({ moveZ: 1, cameraYaw: 0 });
    step(sim, 1.25, run);
    step(sim, 1 / 60, { ...run, jump: true });
    step(sim, 1.5, run);
    expect(p.pos.y).toBeGreaterThan(WATER_Y);
    expect(p.onGround).toBe(false);
    step(sim, 2, run);
    expect(p.state).toBe('swimming');
    expect(p.health).toBe(start);
    expect(sim.progress.money - cash).toBe(100);
    expect(splashes).toEqual([false]);
    step(sim, 0.5);
    expect(Math.abs(p.pos.z - f.impactZ)).toBeLessThan(4);
    const z = p.pos.z;
    step(sim, 2);
    expect(p.speed).toBe(0);
    expect(p.pos.z - z).toBeGreaterThan(1);
    step(sim, 4, input({ moveZ: 1, cameraYaw: Math.PI }));
    expect(p.pos.z).toBeLessThan(z);
    expect(p.state).toBe('swimming');
  });

  it.each([[30, -0.31, 0], [60, 0.18, -0.7], [120, 0, 0.4]])('keeps the swimmer in frame from the short boom through impact at %i Hz', (hz, pitch, yaw) => {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    teleport(sim, f.x, f.z - 6);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    cam.pitch = pitch;
    cam.yaw = yaw;
    const point = new Vector3();
    let reach = 0, edge = 0;
    for (let frame = 0; frame < hz * 5; frame++) {
      const t = (frame + 0.5) / hz;
      sim.update(1 / hz, input({ cameraYaw: 0, moveZ: t >= 0.35 && t <= 3.43 ? 1 : 0, jump: frame === Math.floor(1.6 * hz) }));
      cam.update(1 / hz, sim, false);
      cam.camera.updateMatrixWorld();
      if (t < 1.5) continue;
      point.set(p.pos.x, p.pos.y + (p.state === 'swimming' ? 1.53 : 1.48), p.pos.z);
      reach = Math.max(reach, cam.camera.position.distanceTo(point));
      point.project(cam.camera);
      edge = Math.max(edge, Math.abs(point.x), Math.abs(point.y));
    }
    expect(p.state).toBe('swimming');
    expect(reach).toBeLessThan(5);
    expect(edge).toBeLessThan(1);
  });

  it('keeps trees and rock colliders out of the channel and lets swimmers reach the base', () => {
    const w = world();
    for (let z: number = f.sourceZ; z <= f.z; z++) {
      const x = streamX(z), r = streamHalfWidth(z);
      for (let i = -2; i <= 2; i++) {
        const u = x + r * i / 2;
        expect(w.isFree(u, z, 0.45)).toBe(true);
        expect(w.groundHeight(u, z)).toBeCloseTo(crownGround(u, z), 5);
      }
    }
    for (let z: number = f.impactZ; z <= 42; z++) {
      expect(w.waterDepth(f.x, z, WATER_Y)).toBeGreaterThan(2);
      expect(w.isFree(f.x, z, 0.45, true)).toBe(true);
    }
  });
});
