// How riders are drawn on the bikes (render/people/riding.ts, BikeView's stance): the seat and the ground within reach of
// every height, the leg swung clear of the tail, the bike let down onto a foot where it stops, and the way on and off.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  };
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

import { bikeModel } from '../../src/render/bikeModels';
import { BikeView } from '../../src/render/bikeView';
import { Boarding } from '../../src/render/people/boarding';
import { ANKLE, BALL, footDown, makeRidePose, ridePose, STILL, stepsUp, swingAt, swungFoot, type Swing } from '../../src/render/people/riding';
import { riderMount } from '../../src/render/riders';
import { hipSpread, SKELETON } from '../../src/sim/pose';
import { makeSim } from './helpers';

const KINDS = ['sportbike', 'scooter'] as const;
const HEIGHTS = [0.92, 1, 1.06];
const LEG = SKELETON.thigh + SKELETON.shin;

describe('riders as drawn', () => {
  it('have both feet on the pegs within their legs, and the ball of the foot or its sole on them', () => {
    for (const kind of KINDS) {
      const m = bikeModel(kind);
      for (const seat of [0, 1]) for (const s of HEIGHTS) {
        const pose = ridePose(m, seat, s, 0, 10, makeRidePose());
        pose.feet.forEach((f, k) => {
          const hip = new THREE.Vector3((k ? -1 : 1) * hipSpread(1), pose.hip.y, pose.hip.z);
          expect(hip.distanceTo(f), `${kind} seat ${seat} height ${s}`).toBeLessThan(LEG * s);
          const peg = m.seats[seat]!.feet[k]!;
          const [sn, cs] = [Math.sin(pose.toes), Math.cos(pose.toes)];
          if (kind === 'scooter' && seat === 0) expect(f.y - ANKLE * s).toBeCloseTo(peg.y, 3);
          else {
            // The ball of the foot, from the ankle down and ahead as the foot is turned.
            expect(f.y - (ANKLE * cs + BALL * sn) * s).toBeCloseTo(peg.y, 3);
            expect(f.z + (BALL * cs - ANKLE * sn) * s).toBeCloseTo(peg.z, 3);
          }
        });
      }
    }
  });

  it('crouch over clip-ons and sit up on a scooter, and sit up again where they stand', () => {
    const sport = ridePose(bikeModel('sportbike'), 0, 1, 0, 10, makeRidePose()).lean;
    expect(sport).toBeGreaterThan(0.85);
    expect(ridePose(bikeModel('sportbike'), 0, 1, 1, 0, makeRidePose()).lean).toBeLessThan(sport - 0.2);
    expect(ridePose(bikeModel('scooter'), 0, 1, 0, 10, makeRidePose()).lean).toBeLessThan(0.35);
  });

  it('reach the ground with the left foot where the bike leans onto it', () => {
    for (const kind of KINDS) for (const s of HEIGHTS) {
      const m = bikeModel(kind);
      const t = STILL[m.style];
      const lean = new THREE.Matrix4().makeRotationZ(-t.lean);
      const pose = ridePose(m, 0, s, 1, 0, makeRidePose());
      const hip = new THREE.Vector3(pose.hip.x + hipSpread(1), pose.hip.y, pose.hip.z).applyMatrix4(lean);
      const foot = footDown(m, pose, s, hipSpread(1), new THREE.Vector3());
      expect(hip.distanceTo(foot), `${kind} height ${s}`).toBeLessThan(LEG * s);
    }
  });

  it('swing a leg over clear of the tail, and end where they ride', () => {
    for (const kind of KINDS) for (const seat of [0, 1]) for (const side of [1, -1]) {
      const m = bikeModel(kind);
      const pose = ridePose(m, seat, 1, 0, 0, makeRidePose());
      const end = pose.feet[side > 0 ? 1 : 0];
      const start = new THREE.Vector3(side * 0.42, ANKLE, pose.hip.z + 0.1);
      const at = new THREE.Vector3();
      const was = swungFoot(0, side, pose.hip.z, m.seatTop[1], start, end, new THREE.Vector3());
      expect(was.distanceTo(start)).toBeLessThan(1e-6);
      let crossed = 0;
      for (let i = 1; i <= 200; i++) {
        swungFoot(i / 200, side, pose.hip.z, m.seatTop[1], start, end, at);
        expect(at.distanceTo(was), 'one path').toBeLessThan(0.08);
        if (Math.abs(at.x) < 0.12) {
          crossed++;
          expect(at.y, `${kind} seat ${seat} at ${i / 200}`).toBeGreaterThan(m.seatTop[1] + 0.08);
        }
        was.copy(at);
      }
      expect(crossed).toBeGreaterThan(0);
      expect(at.distanceTo(end)).toBeLessThan(1e-6);
      const w = swingAt(1, stepsUp(m, seat), {} as Swing);
      expect([w.turned, w.over, w.lift, w.bow, w.stance, w.near, w.far]).toEqual([1, 1, 0, 0, 1, 1, 1]);
    }
  });
});

describe('a bike with a rider', () => {
  it('is let down onto his foot where it stops and stands up as it goes, his hands on its grips as they turn', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sportbike', 0, 0, 0);
    const view = new BikeView('sportbike');
    view.bind(v);
    const steps = (n: number) => { for (let i = 0; i < n; i++) view.sync(v, 1 / 60, 0, 0); };
    steps(60);
    const bike = riderMount(v)!.bike!;
    expect(bike.still, 'nobody on it').toBe(0);
    sim.seat(sim.player, v, 0);
    steps(60);
    expect(bike.still).toBe(1);
    v.forwardSpeed = 6;
    steps(60);
    expect(bike.still).toBe(0);
    const [l, r] = bike.grips.map((g) => new THREE.Vector3().setFromMatrixPosition(g));
    expect(l!.x).toBeGreaterThan(0.2);
    expect(r!.x).toBeCloseTo(-l!.x, 5);
    v.steer = 1;
    v.forwardSpeed = 1.7;
    steps(1);
    expect(new THREE.Vector3().setFromMatrixPosition(bike.grips[0]).z).not.toBeCloseTo(l!.z, 2);
  });

  it('is got onto and off by a passage of its own, and not off one that throws him', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('scooter', 0, 0, 0);
    const c = sim.spawnCharacter('civilian', 1.2, 0.2);
    const b = new Boarding();
    const follow = () => {
      b.begin(1 / 60);
      const p = b.follow(c, 0, 0);
      const hips = p ? p.hips : null;
      b.end();
      return p && { hips, dir: p.dir, walking: p.walking };
    };
    for (let i = 0; i < 5; i++) expect(follow()).toBeNull();
    sim.seat(c, v, 0);
    let last = -1;
    let n = 0;
    for (; n < 200; n++) {
      const p = follow();
      if (!p) break;
      expect(p.dir).toBe(1);
      expect(p.hips!).toBeGreaterThanOrEqual(last);
      last = p.hips!;
    }
    expect(last).toBeGreaterThan(0.95);
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(150);
    for (const state of ['normal', 'knocked'] as const) {
      sim.unseat(c);
      c.pos.x = v.pos.x + v.halfW + 0.7;
      c.pos.z = v.pos.z + 0.3;
      c.state = state;
      const p = follow();
      if (state === 'knocked') expect(p).toBeNull();
      else expect(p!.dir).toBe(-1);
      for (let i = 0; i < 120; i++) follow();
      c.state = 'normal';
      sim.seat(c, v, 0);
      for (let i = 0; i < 200; i++) follow();
    }
  });
});
