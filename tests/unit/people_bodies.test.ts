// How a scanned body is posed (src/render/people): hands reach what they hold, feet stay on the ground, someone shot
// goes down onto it and gets up again, on every skeleton in the cast.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import MOODS from '../../src/assets/people/moods.json';
import MOVES from '../../src/assets/people/moves.json';
import { playerAppearance } from '../../src/sim/appearance';
import { makeBrain } from '../../src/sim/brains';
import { Character } from '../../src/sim/entities';
import { bellSwing } from '../../src/sim/lastSailing';
import { CUTOFF, GENERATOR } from '../../src/world/country/passWatch';
import { FERRY_BELL } from '../../src/world/country/southCove';
import { smoothstep } from '../../src/core/math';
import { ELM_COFFEE, ELM_COOK, ELM_POT, ELM_RADIO, ELM_TECH } from '../../src/world/eastElm';
import { ARM, BELL_PIN, KNOT_STEP, LANYARD, leverAngle } from '../../src/render/country/handlePoints';
import { LADLE } from '../../src/render/people/carry';
import { CUP_BASE, CUP_GRIP, elmAtWork, ElmHands } from '../../src/render/people/elmHands';
import { Body, makeAct } from '../../src/render/people/body';
import { HandleMotion } from '../../src/render/people/handleMotion';
import { BusExit, EXIT_GRIP } from '../../src/render/people/busExit';
import { BUS_GRAB } from '../../src/render/busDoors';
import { beginOpening } from '../../src/sim/missions/opening';
import { input, makeSim } from './helpers';
import { CIGARETTE, GRASP, gripAt, gunGrips, HAND, HAND_TEXELS, writeHandPoses } from '../../src/render/people/hands';
import { addLate, decodeMoves, type RawMoves } from '../../src/render/people/motions';
import type { Solid } from '../../src/render/people/ragdoll';
import { ARMS, CHEST, FINGERS, FINGERS_AT, HEAD, LEGS, makeRig, N, PELVIS, type RestBone } from '../../src/render/people/rig';
import { holdUmbrella } from '../../src/render/people/umbrella';
import { wrapAngle } from '../../src/core/math';

const ROOT = join(process.cwd(), 'src/assets/people');
const moves = decodeMoves(MOVES as RawMoves);
addLate(moves, MOODS as Pick<RawMoves, 'clips'>);
const rigs = readdirSync(ROOT).filter((f) => f.endsWith('.glb')).map((f) => {
  const buf = readFileSync(join(ROOT, f));
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  return { name: f, rig: makeRig(json.scenes[0].extras.rest as RestBone[]) };
});
const flat: Solid = { height: () => 0, push: () => undefined };
const STEP = 1 / 60;

function make(i: number, id = 7, k = 1) {
  const { rig, name } = rigs[i]!;
  const body = new Body(rig, name.includes('female') ? moves.f : moves.m, id, k);
  body.ground = flat.height;
  const act = makeAct();
  let time = 0;
  let first = true;
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += STEP) {
      act.x += act.vx * STEP;
      act.z += act.vz * STEP;
      body.pose(act, STEP, (time += STEP), first, flat);
      first = false;
      each?.();
      for (let b = 0; b < N; b++) {
        expect(Number.isFinite(body.p[b]!.x + body.p[b]!.y + body.p[b]!.z), `${name} bone ${b} at ${time}`).toBe(true);
        expect(body.q[b]!.length(), `${name} bone ${b} at ${time}`).toBeCloseTo(1, 3);
      }
    }
  };
  return { body, act, run, rig };
}

/** Limbs of their own length: nothing drawn apart. */
function whole(body: Body, k: number) {
  for (const root of [...ARMS, ...LEGS]) for (const b of [root, root + 1]) expect(body.p[b]!.distanceTo(body.p[b + 1]!)).toBeCloseTo(body.rig.length.get(b)! * k, 3);
}

describe('scanned bodies', () => {
  it('plants Kai on the bus floor, tread and kerb while he holds the entrance rail', () => {
    const sim = makeSim({ ambient: false, police: false });
    expect(beginOpening(sim)).toBe(true);
    const { bus } = sim.missions.opening!;
    const c = sim.player, k = c.appearance.height;
    const { body, rig } = make(rigs.findIndex(r => r.name === 'male_adult_12.glb'), c.id, k);
    const motion = new BusExit();
    const local = (p: THREE.Vector3) => p.clone().sub(bus.pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), -bus.heading);
    const sole = (side: 0 | 1) => {
      const ankle = local(body.p[LEGS[side] + 2]!);
      ankle.y -= rig.ankle * k;
      return ankle;
    };
    for (let f = 0; f <= 80; f++) {
      const a = makeAct();
      Object.assign(a, c.pos, { yaw: c.heading });
      motion.sync(sim);
      if (f === 80) {
        expect(motion.pose(a)).toBe(false);
        break;
      }
      expect(motion.pose(a)).toBe(true);
      body.pose(a, STEP, sim.time, f === 0, flat);
      motion.hold(body);
      whole(body, k);
      const left = sole(0), right = sole(1);
      if (f < 25) expect(right.y).toBeCloseTo(0.445, 2);
      if (f >= 25 && f <= 49) {
        expect(left.x).toBeCloseTo(-1.36, 2);
        expect(left.y).toBeCloseTo(0.25, 2);
      }
      if (f >= 50 && f < 64) {
        const ankle = body.p[LEGS[1] + 2]!;
        expect(right.y).toBeCloseTo(sim.world.groundHeight(ankle.x, ankle.z) - bus.pos.y, 2);
      }
      if (f < 37) {
        const point = local(new THREE.Vector3().setFromMatrixPosition(body.carried(0, EXIT_GRIP, new THREE.Matrix4())));
        expect(Math.hypot(point.x + BUS_GRAB[0], point.z - BUS_GRAB[1])).toBeLessThan(0.012);
        expect(point.y).toBeGreaterThan(BUS_GRAB[2]);
        expect(point.y).toBeLessThan(BUS_GRAB[3]);
        expect(local(body.p[HEAD]!).y).toBeLessThan(2.02);
      }
      sim.update(STEP, input());
    }
  });

  it('takes the moving cutoff and the bell pull in either hand, with the feet still under the player', () => {
    const i = rigs.findIndex(r => r.name === 'male_adult_12.glb');
    // The cutoff marker is about 21 cm uphill of the generator's base.
    const base = -0.21;
    const grip = new THREE.Matrix4(), inProp = new THREE.Vector3(), across = new THREE.Vector3(1, 0, 0);
    const knot = new THREE.Vector3(...LANYARD);
    knot.y -= 2 * KNOT_STEP;
    for (const [bell, dx, dz, side] of [
      [false, 0, 0, 1], [false, -0.86, 0.39, 0],
      [true, 0, -1.05, 1], [true, -0.26, -1.2, 0], [true, 0, -0.61, 1],
    ] as const) {
      const h = new HandleMotion(), at = bell ? FERRY_BELL : CUTOFF;
      const c = new Character(7, 'player', at.x + dx, 0, at.z + dz, playerAppearance(0, 'Lee'));
      const { body } = make(i, c.id, c.appearance.height);
      for (let f = -12; f <= 42; f++) {
        const a = makeAct();
        Object.assign(a, c.pos);
        if (f >= 0) {
          if (bell) h.lanyard(f * STEP);
          else h.lever(f * STEP, base);
        }
        const reaching = h.begin(c);
        expect(reaching).toBe(f >= 0 && f < 39);
        if (reaching) h.posture(a);
        body.pose(a, STEP, 1 + f * STEP, f === -12, flat);
        if (reaching) h.take(body);
        whole(body, c.appearance.height);
        if (f === (bell ? 16 : 22)) expect(body.hands[side]!.next).toBe(HAND.open);
        if (f < (bell ? 7 : 9) || f > (bell ? 14 : 20)) continue;
        expect(h.side).toBe(side);
        expect(body.hands[side]!.next).toBe(HAND.grip);
        inProp.setFromMatrixPosition(body.carried(side, h.grip, grip));
        if (bell) {
          // Even right against the plinth, the knot should clear the jacket.
          expect(inProp.z - body.p[PELVIS]!.z).toBeGreaterThan(0.15);
          inProp.sub(FERRY_BELL).setY(inProp.y - BELL_PIN).applyAxisAngle(across, -bellSwing(f * STEP));
          expect(inProp.distanceTo(knot)).toBeLessThan(0.01);
        } else {
          inProp.x -= GENERATOR.x - ARM.x;
          inProp.y -= base + ARM.y;
          inProp.z -= GENERATOR.z - ARM.z;
          inProp.applyAxisAngle(across, -leverAngle(f * STEP));
          expect(Math.abs(inProp.x)).toBeLessThan(0.13);
          expect(Math.hypot(inProp.y, inProp.z + ARM.length)).toBeLessThan(0.055);
        }
      }
    }
  });

  it('makes a shorter open-handed gesture at range and gives way to other actions', () => {
    const h = new HandleMotion();
    const c = new Character(7, 'player', CUTOFF.x, 0, CUTOFF.z - 1, playerAppearance(0, 'Lee'));
    h.lever(0.2, 0);
    expect(h.begin(c)).toBe(true);
    expect(h.weight).toBeGreaterThan(0.2);
    expect(h.weight).toBeLessThan(0.6);
    const { body, act } = make(0);
    Object.assign(act, c.pos);
    h.posture(act);
    body.pose(act, STEP, 0.2, true, flat);
    h.take(body);
    expect(body.hands[h.side]!.next).toBe(HAND.open);
    whole(body, 1);
    c.heading = Math.PI;
    expect(h.begin(c)).toBe(false);
    c.heading = 0;
    expect(h.begin(c, true)).toBe(true);
    expect(h.side).toBe(0);
    c.speed = 4;
    expect(h.begin(c)).toBe(false);
    c.speed = 0;
    c.state = 'entering';
    expect(h.begin(c)).toBe(false);
  });

  it('supports the cup from pickup and brings both hands together at the pass', () => {
    const hands = new ElmHands(), matrix = new THREE.Matrix4();
    const cup = new THREE.Vector3(), contact = new THREE.Vector3();
    const face = Math.atan2(ELM_COFFEE.x - ELM_COOK.x, ELM_COFFEE.z - ELM_COOK.z);
    let gap = 0;
    for (const k of [0.9, 1.07]) for (let i = 0; i < rigs.length; i++) {
      const cook = new Character(6, 'civilian', ELM_COOK.x, 0, ELM_COOK.z, playerAppearance(0, 'Lee'));
      const guest = new Character(7, 'civilian', ELM_COFFEE.x, 0, ELM_COFFEE.z, playerAppearance(0, 'Lee'));
      const a = make(i, cook.id, k), b = make(i, guest.id, k);
      const order = { cook, guest, elapsed: 0 };
      const brain = cook.brain = makeBrain('browse');
      brain.spotX = a.act.x = cook.pos.x;
      brain.spotZ = a.act.z = cook.pos.z;
      brain.spotYaw = ELM_COOK.yaw;
      b.act.x = guest.pos.x;
      b.act.z = guest.pos.z;
      b.act.yaw = guest.heading = face - Math.PI;
      for (const act of [a.act, b.act]) act.grounded = act.near = true;
      for (let j = 0; j <= 54; j++) {
        const t = order.elapsed = j / 30;
        a.act.yaw = cook.heading = ELM_COOK.yaw + (face - ELM_COOK.yaw) * smoothstep(0.5, 1.45, t);
        a.act.look.set(Math.sin(face), 0, Math.cos(face));
        hands.prepareCoffee(cook, a.act, order);
        a.body.pose(a.act, 1 / 30, t, j === 0, flat);
        b.body.pose(b.act, 1 / 30, t, j === 0, flat);
        hands.coffee(cook, a.body, order);
        hands.coffee(guest, b.body, order);
        cup.setFromMatrixPosition(hands.left);
        if (t >= 0.73) gap = Math.max(gap, cup.distanceTo(contact.setFromMatrixPosition(a.body.carried(0, CUP_BASE, matrix))));
        if (t >= 1.72) gap = Math.max(gap, cup.distanceTo(contact.setFromMatrixPosition(b.body.carried(1, CUP_GRIP, matrix))));
      }
    }
    expect(gap).toBeLessThan(0.018);
  });

  it('puts the ladle in the pot, turns the driver on the board and raises a spoonful from a level bowl', () => {
    const hands = new ElmHands();
    const tip = new THREE.Vector3(), bowl = new THREE.Vector3(), lips = new THREE.Vector3();
    for (const job of ['cook', 'tech', 'diner'] as const) {
      const station = job === 'cook' ? ELM_COOK : ELM_TECH;
      for (const i of [0, Math.floor(rigs.length / 2), rigs.length - 1]) for (const k of [0.94, 1.06]) {
        const c = new Character(7, 'civilian', station.x, 0, station.z, playerAppearance(0, 'Lee'));
        const { body, act } = make(i, c.id, k);
        c.appearance.height = k;
        const b = c.brain = makeBrain('browse');
        b.elmJob = job;
        b.spotX = act.x = c.pos.x;
        b.spotZ = act.z = c.pos.z;
        b.spotYaw = act.yaw = c.heading = station.yaw;
        act.grounded = act.near = true;
        if (job === 'tech') {
          act.crouch = 0.13;
          act.lunge = 0.089;
        }
        expect(elmAtWork(c)).toBe(false);
        b.phase = 1;
        expect(elmAtWork(c)).toBe(true);
        let contact = 0, lift = 0;
        for (let frame = 0; frame < 72; frame++) {
          const t = frame / 12;
          body.pose(act, 1 / 12, t, frame === 0, flat);
          if (job === 'diner') {
            hands.eat(c, body, t, 0);
            bowl.setFromMatrixPosition(hands.left);
            tip.set(0, -0.122, 0).applyMatrix4(hands.right);
            if (hands.left.elements[5] > 0.99 && tip.distanceTo(bowl) < 0.097) contact++;
            if (tip.distanceTo(body.lips(lips)) < 0.073) lift++;
          } else {
            const cook = job === 'cook';
            const at = cook ? ELM_POT : ELM_RADIO;
            hands.work(c, body, t, cook && frame > 65 ? 1 : 0);
            tip.set(0, cook ? -LADLE : -0.177, 0).applyMatrix4(hands.right);
            const error = Math.hypot(tip.x - at.x, tip.z - at.z);
            const h = tip.y - at.y;
            if (cook ? error < 0.18 && h < 0 && h > -0.2 : error < 0.035 && Math.abs(h) < 0.02) contact++;
            if (h > 0.08) lift++;
          }
          if (frame % 9 === 3) whole(body, k);
        }
        if (job === 'cook') expect(contact).toBe(72);
        else {
          expect(contact).toBeGreaterThan(38);
          expect(lift).toBeGreaterThan(3);
        }
        b.mode = 'flee';
        expect(elmAtWork(c)).toBe(false);
      }
    }
  });

  it('keeps the umbrella in a closed hand and clear of the head through the lift and both crosswinds', () => {
    const grip = new THREE.Matrix4(), local = new THREE.Matrix4(), head = new THREE.Vector3(), wrist = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (let i = 0; i < rigs.length; i++) for (const k of [0.93, 1.06]) {
      const { body, act, rig } = make(i, i, k);
      act.vz = 1.45;
      for (const lift of [0.15, 0.32, 0.5, 0.68, 0.9, 1]) {
        body.pose(act, STEP, lift, lift === 0.15, flat);
        body.headTurn(q);
        for (const sign of [-1, 1]) for (const raised of [0, 0.51]) {
          const open = holdUmbrella(body, act, i, lift, lift, { x: -8 * sign, z: 9 * sign }, grip, raised);
          local.copy(grip).invert();
          // Measure the skull in the umbrella frame. The rim spreads out as the runner slides up.
          head.set(0, -0.004, -0.07).add(rig.eyes).multiplyScalar(k).applyQuaternion(q).add(body.p[HEAD]!).applyMatrix4(local);
          const d = Math.hypot(head.x, head.z);
          expect(d).toBeGreaterThan(0.125);
          const rim = 0.077 + 0.503 * open;
          const bottom = 0.236 + 0.399 * open;
          expect(Math.hypot(Math.max(0, d - rim), Math.max(0, bottom - head.y))).toBeGreaterThan(0.16);
          if (lift === 1) expect(d).toBeLessThan(0.4);
          const hold = wrist.setFromMatrixPosition(grip).distanceTo(body.p[ARMS[1] + 2]!);
          expect(hold).toBeGreaterThan(0.065);
          expect(hold).toBeLessThan(0.108);
        }
      }
    }
  });

  it('stand and walk on the ground, whoever they are', () => {
    for (let i = 0; i < rigs.length; i++) {
      const { body, act, run, rig } = make(i, i);
      let low = Infinity;
      let high = 0;
      const feet = () => {
        const y = Math.min(body.p[LEGS[0] + 2]!.y, body.p[LEGS[1] + 2]!.y);
        low = Math.min(low, y);
        high = Math.max(high, y);
      };
      run(1, feet);
      act.vz = 1.4;
      run(1.5, feet);
      expect(low, rigs[i]!.name).toBeGreaterThan(rig.ankle - 0.05);
      expect(high, rigs[i]!.name).toBeLessThan(rig.ankle + 0.09);
      whole(body, 1);
    }
  });

  it('walk each in his own way: ten side by side at one pace have four strides and more, and swing their arms unlike', () => {
    const i = rigs.findIndex((r) => r.name === 'male_adult_01.glb');
    const strides = new Set<number>();
    const swings: number[] = [];
    for (let id = 1; id <= 10; id++) {
      const { body, act, run } = make(i, id);
      act.vz = 1.35;
      run(1.5);
      const from = act.z;
      const left = () => body.p[ARMS[0] + 2]!.z - body.p[ARMS[0]]!.z;
      const steps: number[] = [];
      let [min, max, was] = [Infinity, -Infinity, 0];
      run(6, () => {
        [min, max] = [Math.min(min, left()), Math.max(max, left())];
        const ahead = body.p[LEGS[0] + 2]!.z - body.p[LEGS[1] + 2]!.z;
        if (was < 0 && ahead >= 0) steps.push(act.z - from);
        was = ahead;
      });
      strides.add(Math.round(((steps[steps.length - 1]! - steps[0]!) / (steps.length - 1)) * 50));
      swings.push(max - min);
      whole(body, 1);
    }
    expect(strides.size).toBeGreaterThan(3);
    expect(Math.max(...swings) / Math.min(...swings)).toBeGreaterThan(1.4);
  });

  it('bring a hand to a gun: the grip in the palm, the barrel along the hand', () => {
    const m = new THREE.Matrix4();
    const pole = new THREE.Vector3(-0.4, -1, 0);
    for (let i = 0; i < rigs.length; i += 5) {
      const { body, act, run, rig } = make(i, i);
      act.aim = 1;
      act.stance = 1;
      run(1);
      m.makeTranslation(act.x - 0.05, 1.38 * (rig.hip / 0.94), act.z + 0.42);
      const g = gunGrips('pistol').right;
      body.hold(1, m, g, pole);
      const wrist = g.wrist.clone().applyMatrix4(m);
      expect(body.p[ARMS[1] + 2]!.distanceTo(wrist), rigs[i]!.name).toBeLessThan(0.01);
      // And back: the gun carried by that hand is where it was.
      const at = body.carried(1, g, new THREE.Matrix4());
      expect(new THREE.Vector3().setFromMatrixPosition(at).distanceTo(new THREE.Vector3().setFromMatrixPosition(m))).toBeLessThan(0.015);
      whole(body, 1);
    }
  });

  it('close their fingers round a grip and open them again', () => {
    const { rig } = rigs[0]!;
    const table = new Float32Array(HAND_TEXELS * 4);
    writeHandPoses(rig, moves.hands, table, 0);
    const tip = (pose: number, f: number) => {
      const o = (pose * FINGERS.length + f) * 12;
      const p = rig.restP[FINGERS_AT + f]!;
      return new THREE.Vector3(...[0, 1, 2].map((r) => table[o + r * 4]! * p.x + table[o + r * 4 + 1]! * p.y + table[o + r * 4 + 2]! * p.z + table[o + r * 4 + 3]!) as [number, number, number]);
    };
    for (const side of [0, 1] as const) {
      const hand = rig.hands[side];
      const wrist = rig.restP[ARMS[side] + 2]!;
      // The last joint of the middle finger, off the palm's plane and along it.
      const f = side * 15 + 8;
      const out = (p: number) => tip(p, f).sub(wrist).dot(hand.palm);
      const along = (p: number) => tip(p, f).sub(wrist).dot(hand.along);
      expect(out(HAND.grip) - out(HAND.open)).toBeGreaterThan(0.03);
      expect(along(HAND.open) - along(HAND.grip)).toBeGreaterThan(0.03);
      expect(along(HAND.fist)).toBeLessThan(along(HAND.grip));
    }
    const at = gripAt(0, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), HAND.grip);
    expect(at.wrist.z).toBeCloseTo(-GRASP.along, 5);
    // A left hand pointing ahead with its thumb up has its palm to the right (-x): the wrist is to the left of what it holds.
    expect(at.wrist.x).toBeCloseTo(GRASP.out, 5);
  });

  it('go down where they are hit, onto the ground and not into it, and get up again', () => {
    for (let i = 0; i < rigs.length; i += 4) {
      for (const [x, z] of [[0, -1], [0, 1], [1, 0]] as const) {
        const { body, act, run } = make(i, i + 3);
        run(0.5);
        body.struck(x, z, 0.6, 'body', 'bullet');
        act.mode = 'fall';
        run(2.5);
        const what = `${rigs[i]!.name} ${x},${z}`;
        expect(body.p[PELVIS]!.y, what).toBeLessThan(0.45);
        expect(body.p[HEAD]!.y, what).toBeLessThan(0.55);
        for (let b = 0; b < N; b++) expect(body.p[b]!.y, `${what} bone ${b}`).toBeGreaterThan(-0.03);
        whole(body, 1);
        act.mode = 'move';
        run(2.5);
        expect(body.p[HEAD]!.y, what).toBeGreaterThan(1.4);
        expect(body.doll, what).toBe(null);
      }
    }
  });

  it('are at once where they are set down: only a change of pose where they stand is eased', () => {
    const { body, act, run } = make(0);
    run(1);
    act.x += 3;
    act.mode = 'crouch';
    run(STEP);
    expect(Math.abs(body.p[PELVIS]!.x - act.x)).toBeLessThan(0.4);
    run(1);
    const before = body.p[PELVIS]!.clone();
    act.mode = 'move';
    run(STEP);
    expect(body.p[PELVIS]!.distanceTo(before)).toBeLessThan(0.1);
  });

  it('keep the chest on the aim while the legs go another way', () => {
    const { body, act, run } = make(0);
    act.aim = 1;
    act.chest.setFromEuler(new THREE.Euler(0.1, -0.65, 0, 'YXZ'));
    for (const [vx, vz] of [[1.6, 0], [-1.6, 0], [0, -1.6], [0, 4]] as const) {
      act.vx = vx;
      act.vz = vz;
      run(1.2);
      expect(body.chestTurn(new THREE.Quaternion()).angleTo(act.chest)).toBeLessThan(0.08);
      expect(body.p[CHEST]!.y).toBeGreaterThan(1.1);
    }
  });

  it('hold a cigarette by the first two fingers, its lit end out of the back of the hand', () => {
    const { body, run, rig } = make(0);
    run(0.5);
    const at = body.carried(1, CIGARETTE, new THREE.Matrix4());
    const lit = new THREE.Vector3().setFromMatrixColumn(at, 1);
    const hand = ARMS[1] + 2;
    const palm = rig.hands[1].palm.clone().applyQuaternion(rig.restInv[hand]!).applyQuaternion(body.q[hand]!);
    expect(lit.dot(palm)).toBeLessThan(-0.95);
  });

  it('lean on a wall behind them: hips and shoulders back to it and not through, the feet on the ground or one sole against it', () => {
    for (let i = 0; i < rigs.length; i++) {
      const { body, act, run, rig } = make(i, i * 3 + 1);
      Object.assign(act, { back: 1, wall: 0.42 });
      run(2.5);
      for (const b of [PELVIS, CHEST]) {
        expect(body.p[b]!.z, rigs[i]!.name).toBeLessThan(-0.12);
        expect(body.p[b]!.z, rigs[i]!.name).toBeGreaterThan(-0.36);
      }
      const [a, b] = LEGS.map((r) => body.p[r + 2]!);
      expect(Math.min(a!.y, b!.y), rigs[i]!.name).toBeCloseTo(rig.ankle, 1);
      for (const f of [a!, b!]) if (f.y > rig.ankle + 0.1) expect(f.z).toBeCloseTo(-0.32, 1);
      whole(body, 1);
    }
  });

  it('begin a turn to speak with a gesture, and a large one in anger', () => {
    const tops = { calm: 0, angry: 0 };
    let n = 0;
    for (const { name } of [rigs.find((r) => r.name.includes('female'))!, rigs.find((r) => !r.name.includes('female'))!]) {
      for (let id = 1; id <= 8; id++) {
        for (const temper of ['calm', 'angry'] as const) {
          const { body, act, run } = make(rigs.findIndex((r) => r.name === name), id);
          act.anger = temper === 'angry' ? 1 : 0;
          for (let turn = 0; turn < 4; turn++) {
            act.mode = 'listen';
            run(1.3 + turn);
            act.mode = 'talk';
            let top = -1;
            run(1.6, () => (top = Math.max(top, ...ARMS.map((a) => body.p[a + 2]!.y - body.p[PELVIS]!.y))));
            // (Hanging, the wrists are at the hips or below.)
            expect(top, `${name} ${id} ${temper} turn ${turn}`).toBeGreaterThan(0.09);
            tops[temper] += top;
            n++;
          }
        }
      }
    }
    expect(tops.angry / (n / 2)).toBeGreaterThan(tops.calm / (n / 2) + 0.03);
  });

  it('plants both feet where the ride ended after a seated torso and hands left the old stance behind', () => {
    const { body, act, run } = make(0);
    act.mode = 'move';
    act.near = true;
    act.grounded = true;
    run(0.6);
    act.mode = 'joints';
    act.x += 2.6;
    for (let i = 0; i < 38; i++) body.pose(act, STEP, 0.6 + i * STEP, false, flat, () => { body.p[PELVIS]!.x = act.x; });
    act.mode = 'move';
    run(0.32, () => {
      for (const l of LEGS) expect(Math.abs(body.p[l + 2]!.x - act.x)).toBeLessThan(0.32);
    });
  });

  it('put somewhere else or turned about in one frame, have their feet under them in that very frame', () => {
    for (const mode of ['move', 'talk'] as const) {
      for (const [x, z, turn] of [[9, -4, 0], [0.9, 0, 0], [0, 0, 2.6], [400, 300, 1]] as const) {
        const { body, act, run } = make(1, 3);
        act.mode = mode;
        run(1.5);
        const under = () => LEGS.map((l) => Math.hypot(body.p[l + 2]!.x - body.p[PELVIS]!.x, body.p[l + 2]!.z - body.p[PELVIS]!.z));
        const before = Math.max(...under());
        act.x += x;
        act.z += z;
        act.yaw += turn;
        run(STEP);
        expect(Math.max(...under()), `${mode} ${x}, ${z}, ${turn}`).toBeLessThan(before + 0.03);
        // And the toes ahead of the heels the way he faces.
        for (const l of LEGS) {
          const toe = body.p[l + 3]!;
          const heel = body.p[l + 2]!;
          expect(Math.abs(wrapAngle(Math.atan2(toe.x - heel.x, toe.z - heel.z) - act.yaw)), `${mode} ${turn} toes`).toBeLessThan(0.7);
        }
      }
    }
  });

  it('in anger or fear make another gesture for every sentence, or every few seconds as they listen, never the same twice running, their feet not sliding under them', () => {
    for (const temper of ['anger', 'fear'] as const) {
      for (const female of [true, false]) {
        for (const mode of ['talk', 'listen'] as const) for (let id = 1; id <= 5; id++) {
          const { body, act, run } = make(rigs.findIndex((r) => r.name.includes('female') === female), id);
          run(1);
          act.mode = mode;
          act[temper] = mode === 'talk' ? 1 : 0.25;
          const made: string[] = [];
          const begun: number[] = [];
          let t = 0;
          let slid = 0;
          const was = LEGS.map((l) => body.p[l + 2]!.clone());
          // Where his hands were in the last 2.5 s, against his hips.
          const hands: THREE.Vector3[][] = [[], []];
          let still = Infinity;
          run(20, () => {
            t += STEP;
            // (A sentence every 1.7 s.)
            act.beat = Math.floor(t / 1.7);
            const g = body.gesture;
            if (g.begun !== begun.at(-1)) {
              made.push(g.temper + g.which);
              begun.push(g.begun);
            }
            hands.forEach((h, i) => {
              h.push(body.p[ARMS[i]! + 2]!.clone().sub(body.p[PELVIS]!));
              if (h.length > 150) h.shift();
            });
            if (t > 3 && Math.round(t * 60) % 15 === 0) {
              const box = new THREE.Box3();
              still = Math.min(still, Math.max(...hands.map((h) => box.setFromPoints(h).getSize(new THREE.Vector3()).length())));
            }
            LEGS.forEach((l, i) => {
              const f = body.p[l + 2]!;
              // On the ground before and after, and somewhere else.
              if (t > 0.5 && f.y < body.rig.ankle + 0.012 && was[i]!.y < body.rig.ankle + 0.012) slid += Math.hypot(f.x - was[i]!.x, f.z - was[i]!.z);
              was[i]!.copy(f);
            });
          });
          expect(made.every((m, i) => m !== made[i - 1]), `${temper} ${id}: ${made.join(' ')}`).toBe(true);
          expect(new Set(made).size, `${temper} ${id}: ${made.join(' ')}`).toBeGreaterThan(2);
          for (let i = 1; i < begun.length; i++) expect(begun[i]! - begun[i - 1]!, `${temper} ${id} gesture ${i}`).toBeLessThan(3.1);
          expect(still, `${mode} ${temper} ${female ? 'f' : 'm'} ${id} hands`).toBeGreaterThan(temper === 'anger' ? 0.15 : 0.06);
          expect(slid, `${temper} ${id} slides`).toBeLessThan(0.6);
        }
      }
    }
  });

  it('talk calmly in any mood while the clips of anger and fear are not here, which the start does not wait for', () => {
    expect(Object.keys(MOVES.clips).filter((name) => /angry|nervous/.test(name))).toEqual([]);
    const body = new Body(rigs[0]!.rig, decodeMoves(MOVES as RawMoves).m, 1, 1);
    const act = makeAct();
    for (const mode of ['talk', 'listen'] as const) {
      for (const mood of ['anger', 'fear'] as const) {
        Object.assign(act, { mode, anger: 0, fear: 0, [mood]: 1 });
        for (let i = 0; i < 60; i++) body.pose(act, STEP, i * STEP, i === 0, flat);
        expect(body.gesture.temper).toBe('calm');
        whole(body, 1);
      }
    }
  });

  it('look the other in the eye in a talk, aside now and then, more as they speak than as they listen, and blink', () => {
    const away = { talk: 0, listen: 0 };
    let blinks = 0;
    for (const mode of ['talk', 'listen'] as const) {
      for (let id = 1; id <= 6; id++) {
        const { body, act, run } = make(0, id);
        act.mode = mode;
        act.look.set(0, 0, 1);
        act.gaze = 0.85;
        run(1.5);
        const head = new THREE.Quaternion();
        const way = new THREE.Vector3();
        let shut = false;
        run(30, () => {
          way.set(Math.sin(body.eyes.yaw), 0, Math.cos(body.eyes.yaw)).applyQuaternion(body.headTurn(head));
          if (Math.abs(Math.atan2(way.x, way.z)) > 0.2) away[mode] += STEP / 180;
          if (body.eyes.blink > 0.5 && !shut) blinks++;
          shut = body.eyes.blink > 0.5;
        });
      }
    }
    expect(away.talk).toBeGreaterThan(0.15);
    expect(away.talk).toBeLessThan(0.45);
    expect(away.listen).toBeGreaterThan(0.05);
    expect(away.listen).toBeLessThan(away.talk - 0.05);
    // (Six minutes in all: people blink ten to thirty times a minute.)
    expect(blinks / 6).toBeGreaterThan(10);
    expect(blinks / 6).toBeLessThan(40);
  });

  it('move their heads in a talk, a little and without a jolt, still turned to the other', () => {
    for (const mode of ['talk', 'listen'] as const) {
      const { body, act, run } = make(0);
      act.mode = mode;
      act.look.set(0, 0, 1);
      act.gaze = 0.85;
      run(1.5);
      const was = new THREE.Quaternion();
      const now = new THREE.Quaternion();
      const way = new THREE.Vector3();
      body.headTurn(was);
      let [far, fast, least, most] = [0, 0, Infinity, -Infinity];
      run(12, () => {
        body.headTurn(now);
        fast = Math.max(fast, now.angleTo(was) / STEP);
        was.copy(now);
        way.set(0, 0, 1).applyQuaternion(now);
        far = Math.max(far, way.angleTo(act.look));
        least = Math.min(least, way.y);
        most = Math.max(most, way.y);
      });
      // (With the clip's own movement alone 0.08 aside and 0.05 up and down.)
      if (mode === 'talk') expect(far, mode).toBeGreaterThan(0.12);
      else expect(most - least, mode).toBeGreaterThan(0.065);
      expect(far, mode).toBeLessThan(0.5);
      expect(fast, mode).toBeLessThan(2.5);
    }
  });

  it('open the mouth for what they say, spread or round it, and only near the camera', () => {
    const { body, act, run } = make(0);
    Object.assign(act, { speaks: 1, open: 1 });
    run(0.5);
    expect(body.eyes.jaw).toBeGreaterThan(0.35);
    expect(body.eyes.jaw).toBeLessThan(0.5);
    const corner = () => body.soft[2]!.x;
    Object.assign(act, { open: 0.4, wide: 1 });
    run(0.5);
    const spread = corner();
    act.wide = -1;
    run(0.5);
    expect(spread - corner()).toBeGreaterThan(0.002);
    act.open = 0;
    run(0.5);
    expect(body.eyes.jaw).toBeLessThan(0.05);
    // No part of a face moves further than a face does.
    Object.assign(act, { open: 1, wide: 1, anger: 1, fear: 1, smile: 1, brow: 1 });
    run(1);
    for (const v of body.soft) expect(v.length()).toBeLessThan(0.02);
    Object.assign(act, { close: false, open: 1 });
    run(0.5);
    expect(body.eyes.wide).toBe(0);
  });
});
