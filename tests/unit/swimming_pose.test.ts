// Check the actual joint transforms shared by the instanced and scanned bodies.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SWIM_FLOAT, SWIM_SPEED } from '../../src/sim/characterPhysics';
import { diveTime } from '../../src/render/people/swim';
import { GRAVITY, WATER_Y } from '../../src/world/constants';
import { installCanvasStubs } from '../support/canvasStub';
import { makeSim } from './helpers';

installCanvasStubs();
const { CrowdView } = await import('../../src/render/crowd');

describe('surface swim', () => {
  it('opens the arms during a cliff dive and closes up for water entry without diving over a dry slope', () => {
    const c = makeSim().player;
    c.pos.x = c.pos.z = c.heading = 0;
    c.pos.y = WATER_Y + 47;
    c.onGround = false;
    c.speed = c.vel.z = 4.3;
    const lake = (x: number, z: number) => z > 6 && Math.abs(x) < 8 ? WATER_Y - 5 : WATER_Y + 1;
    expect(diveTime(c, lake)).toBeCloseTo(Math.sqrt(94 / GRAVITY));
    expect(diveTime(c, () => WATER_Y)).toBe(-1);
    c.pos.y = WATER_Y + 2;
    expect(diveTime(c, () => WATER_Y - 5)).toBe(-1);
    const view = new CrowdView();
    view.bindGround(lake);
    const { parts } = view as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> };
    const gap = (part: string) => {
      const points = [0, 1].map(i => {
        const m = new THREE.Matrix4();
        parts[part]!.mesh.getMatrixAt(i, m);
        return new THREE.Vector3().setFromMatrixPosition(m);
      });
      return points[0]!.distanceTo(points[1]!);
    };
    const frame = (t: number) => {
      c.pos.y = WATER_Y + 47 - GRAVITY * t * t / 2;
      c.vel.y = -GRAVITY * t;
      c.pos.z = c.speed * t;
      view.sync([c], 0, c.pos.z - 4, 1 / 60, c.id);
      return { arms: gap('hand'), feet: gap('shoe') };
    };
    const spread = frame(0.68), entry = frame(2);
    expect(spread.arms).toBeGreaterThan(1.45);
    expect(entry.arms).toBeLessThan(0.68);
    expect(spread.feet).toBeGreaterThan(entry.feet + 0.1);
    expect(entry.feet).toBeLessThan(0.24);
  });

  it('treads at shoulder depth, rolls into alternating recoveries and settles back without a jump', () => {
    const c = makeSim().player;
    c.state = 'swimming';
    c.pos.x = c.pos.z = c.heading = 0;
    c.pos.y = WATER_Y - SWIM_FLOAT;
    const view = new CrowdView();
    const parts = (view as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
    const at = (name: string, i = 0) => {
      const m = new THREE.Matrix4();
      parts[name]!.mesh.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    };
    const frames = (speed: number) => Array.from({ length: 132 }, (_, i) => {
      c.speed = c.vel.z = speed;
      // Simulate a client receiving wrapped walk phases throughout the stroke.
      c.animPhase = (i * 0.32) % (Math.PI * 2);
      view.sync([c], 0, -4, 1 / 60, c.id);
      return { hips: at('torso'), neck: at('head'), hands: [at('hand'), at('hand', 1)], elbows: [at('forearm'), at('forearm', 1)] };
    });
    const tread = frames(0);
    const crawl = frames(SWIM_SPEED);
    const stop = frames(0);
    for (const f of [...tread, ...stop.slice(45)]) {
      expect(f.hips.y).toBeLessThan(WATER_Y - 0.38);
      expect(f.neck.y).toBeGreaterThan(WATER_Y + 0.07);
      for (const hand of f.hands) expect(hand.y).toBeLessThan(WATER_Y + 0.09);
    }
    for (const side of [0, 1]) {
      const stroke = crawl.slice(-66);
      expect(stroke.some((f) => f.hands[side]!.z > 1 && f.hands[side]!.y < WATER_Y + 0.06)).toBe(true);
      expect(stroke.some((f) => f.hands[side]!.y < WATER_Y - 0.38)).toBe(true);
      expect(stroke.some((f) => f.elbows[side]!.y > WATER_Y + 0.24 && f.hands[side]!.y < f.elbows[side]!.y - 0.15 && f.elbows[1 - side]!.y < WATER_Y)).toBe(true);
      const all = [...tread, ...crawl, ...stop];
      const steps = all.slice(1).map((f, i) => f.hands[side]!.distanceTo(all[i]!.hands[side]!));
      expect(Math.max(...steps)).toBeLessThan(0.22);
    }
  });
});
