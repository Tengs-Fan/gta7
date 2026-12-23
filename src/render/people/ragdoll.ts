// A body that falls: points at its joints held together by distances (Verlet integration), dropped where it stood with
// the speed it had and the blow it took, onto the ground under each point of it. Drawn only: the simulation moves the
// character it stands for, and the body is drawn after it.
import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/math';
import { ARMS, chain, CHEST, CLAVICLES, HEAD, LEGS, limbFrame, NECK, PELVIS, Q, SPINE, SPINE1, trunkFrame, V, type Rig } from './rig';

/** What a body falls on and against. */
export interface Solid {
  height(x: number, z: number): number;
  /** Moves `p` out of the walls and things standing within `r` of it. */
  push(p: THREE.Vector3, r: number): void;
}

// The points.
const NECK_P = 0;
const HEAD_P = 1;
const ARM_P = [2, 5] as const; // Shoulder, elbow, wrist.
const LEG_P = [8, 12] as const; // Hip, knee, ankle, toes.
const POINTS = 16;
/** How near the ground each comes (m): the flesh round it. */
const RADIUS = [0.1, 0.105, 0.085, 0.045, 0.035, 0.085, 0.045, 0.035, 0.1, 0.06, 0.055, 0.03, 0.1, 0.06, 0.055, 0.03];
/** How heavy each is beside the others (its share of a correction is the inverse). */
const LIGHT = [0.5, 0.9, 0.5, 1.2, 1.6, 0.5, 1.2, 1.6, 0.4, 0.9, 1.3, 2, 0.4, 0.9, 1.3, 2];

const GRAVITY = 14;
const STEP = 1 / 120;
/** The hold his muscles keep on his pose as he goes down (1/s it lets go at). */
const LET_GO = 3.2;
/** Lying still this long (s) he is no longer worked out. */
const SETTLED = 0.5;
/** How far (m) the body may lie from the character it stands for before it is drawn after him, and how fast (1/s). */
const LEASH = 0.25;
const REEL = 5;

/** Pairs held at a distance: fixed (a bone), and how hard. */
const BONES_HELD: ReadonlyArray<readonly [number, number, number]> = [
  // The trunk: shoulders, hips and neck braced against each other, a little soft along it.
  [2, 5, 1], [8, 12, 1], [0, 2, 1], [0, 5, 1], [2, 8, 0.5], [5, 12, 0.5], [2, 12, 0.4], [5, 8, 0.4], [0, 8, 0.6], [0, 12, 0.6],
  [0, 1, 1],
  [2, 3, 1], [3, 4, 1], [5, 6, 1], [6, 7, 1],
  [8, 9, 1], [9, 10, 1], [10, 11, 1], [12, 13, 1], [13, 14, 1], [14, 15, 1],
];
/** Pairs kept at least this share of their length at rest (or of the limb's) apart: joints that fold only so far. */
const LEAST: ReadonlyArray<readonly [number, number, number]> = [
  [1, 2, 0.85], [1, 5, 0.85], [2, 4, 0.42], [5, 7, 0.42], [8, 10, 0.5], [12, 14, 0.5], [9, 11, 0.95], [13, 15, 0.95], [9, 13, 0.7], [10, 14, 0.55], [2, 9, 0.62], [5, 13, 0.62],
  // The wrists off the hips and the other shoulder, the elbows off the trunk.
  [4, 8, 0.3], [7, 12, 0.3], [3, 12, 0.7], [6, 8, 0.7],
];
/** Pairs his muscles hold for a moment as they were when he was struck, legs less than arms. */
const TONE: ReadonlyArray<readonly [number, number, number]> = [
  [2, 4, 0.12], [5, 7, 0.12], [8, 10, 0.02], [12, 14, 0.02], [0, 9, 0.06], [0, 13, 0.06], [4, 0, 0.05], [7, 0, 0.05], [1, 8, 0.12], [1, 12, 0.12], [9, 13, 0.05],
];

const T = { a: V(), b: V(), c: V(), d: V(), left: V(), up: V(), hinge: V(), q: Q(), r: Q() };

export class Ragdoll {
  readonly at = Array.from({ length: POINTS }, V);
  private readonly was = Array.from({ length: POINTS }, V);
  private readonly len = new Float32Array(BONES_HELD.length);
  private readonly least = new Float32Array(LEAST.length);
  private readonly tone = new Float32Array(TONE.length);
  private hold = 1;
  private left = 0;
  /** Which way each elbow's and knee's hinge last ran (arms, then legs), kept while the limb is straight. */
  private readonly hinges = Array.from({ length: 4 }, V);
  private readonly turns = [Q(), Q()];
  still = 0;
  age = 0;
  /** He lands on what is under him, not on the ground of the character (hanging over an edge both are the same). */
  private readonly touch = new Uint8Array(POINTS);

  /**
   * Starts from the pose (`q`, `p`) at height `k`, a moment before which it was at `before` (both worked out `dt` s
   * apart; empty: at rest), moving with (vx, vy, vz).
   */
  start(rig: Rig, k: number, q: readonly THREE.Quaternion[], p: readonly THREE.Vector3[], before: readonly THREE.Vector3[], dt: number, vx: number, vy: number, vz: number): void {
    const bones = [NECK, HEAD, ARMS[0], ARMS[0] + 1, ARMS[0] + 2, ARMS[1], ARMS[1] + 1, ARMS[1] + 2, LEGS[0], LEGS[0] + 1, LEGS[0] + 2, LEGS[0] + 3, LEGS[1], LEGS[1] + 1, LEGS[1] + 2, LEGS[1] + 3];
    const rest = Array.from({ length: POINTS }, V);
    for (let i = 0; i < POINTS; i++) {
      const b = bones[i]!;
      this.at[i]!.copy(p[b]!);
      rest[i]!.copy(rig.restP[b]!).multiplyScalar(k);
      // The middle of the head, not the joint it turns on.
      if (i === HEAD_P) {
        T.a.set(0, 0.1 * k, 0.02 * k);
        rest[i]!.add(T.a);
        this.at[i]!.add(T.a.applyQuaternion(T.q.copy(q[HEAD]!).multiply(rig.restInv[HEAD]!)));
      }
      this.was[i]!.copy(this.at[i]!);
      const v = T.b.set(vx, vy, vz);
      if (before.length && dt > 0) {
        // How he moved about himself: his limbs go on with their swing.
        T.c.subVectors(p[b]!, before[b]!).divideScalar(dt);
        T.d.subVectors(p[PELVIS]!, before[PELVIS]!).divideScalar(dt);
        v.add(T.c.sub(T.d).clampLength(0, 4).multiplyScalar(0.7));
      }
      this.was[i]!.addScaledVector(v, -STEP);
    }
    BONES_HELD.forEach(([a, b], i) => (this.len[i] = rest[a]!.distanceTo(rest[b]!)));
    LEAST.forEach(([a, b, s], i) => {
      const limb = (b === a + 2 && a !== NECK_P) && (ARM_P.includes(a as 2) || LEG_P.includes(a as 8));
      this.least[i] = s * (limb ? rest[a]!.distanceTo(rest[a + 1]!) + rest[a + 1]!.distanceTo(rest[b]!) : rest[a]!.distanceTo(rest[b]!));
    });
    TONE.forEach(([a, b], i) => (this.tone[i] = this.at[a]!.distanceTo(this.at[b]!)));
    this.hold = 1;
    this.left = 0;
    this.still = 0;
    this.age = 0;
    // The way the trunk faces to begin with bends the straight limbs.
    this.trunk(T.up, T.left);
    for (let i = 0; i < 4; i++) this.hinges[i]!.copy(T.left).multiplyScalar(i < 2 ? -1 : 1);
  }

  /** Adds a speed (m/s) to the points: `f(i)` of (x, y, z) to point `i`. */
  shove(x: number, y: number, z: number, share: (point: number) => number): void {
    for (let i = 0; i < POINTS; i++) {
      const s = share(i) * STEP;
      this.was[i]!.x -= x * s;
      this.was[i]!.y -= y * s;
      this.was[i]!.z -= z * s;
    }
    this.still = 0;
  }

  /** Moves on by `dt` s, drawn after the character at (x, z), whose ground is `floor` m high. */
  step(dt: number, solid: Solid, x: number, z: number, anchored: boolean): void {
    this.age += dt;
    const mid = T.a.addVectors(this.at[LEG_P[0]]!, this.at[LEG_P[1]]!).multiplyScalar(0.5);
    const dx = x - mid.x;
    const dz = z - mid.z;
    const d = Math.hypot(dx, dz);
    const pull = anchored && d > LEASH ? ((d - LEASH) / d) * (1 - Math.exp(-REEL * dt)) : 0;
    if (pull * d > 0.004) this.still = 0;
    if (this.still > SETTLED) return;
    if (pull > 0) {
      for (let i = 0; i < POINTS; i++) {
        this.at[i]!.x += dx * pull;
        this.at[i]!.z += dz * pull;
        this.was[i]!.x += dx * pull;
        this.was[i]!.z += dz * pull;
      }
    }
    this.left = Math.min(this.left + dt, 0.05);
    let fastest = 0;
    let down = 0;
    for (const t of this.touch) down += t;
    // Once he is down he comes to rest.
    const rest = down > 5 ? smoothstep(0.9, 2, this.age) * 0.07 : 0;
    while (this.left >= STEP) {
      this.left -= STEP;
      this.hold = Math.max(0, this.hold - LET_GO * STEP);
      let had = 0;
      for (let i = 0; i < POINTS; i++) {
        const p = this.at[i]!;
        const w = this.was[i]!;
        const air = (this.touch[i] ? 0.985 : 0.998) - rest;
        const vx = (p.x - w.x) * air;
        const vy = (p.y - w.y) * air - GRAVITY * STEP * STEP;
        const vz = (p.z - w.z) * air;
        had += (vx * vx + vy * vy + vz * vz) / LIGHT[i]!;
        w.copy(p);
        p.x += vx;
        p.y += vy;
        p.z += vz;
      }
      for (let n = 0; n < 5; n++) this.relax(n === 4);
      this.land(solid);
      // Joints only take speed away: whatever setting them right added is taken off again.
      let has = 0;
      fastest = 0;
      for (let i = 0; i < POINTS; i++) {
        const v = this.at[i]!.distanceToSquared(this.was[i]!);
        has += v / LIGHT[i]!;
        fastest = Math.max(fastest, v);
      }
      if (has > had && has > 0) {
        const k = Math.sqrt(had / has);
        for (let i = 0; i < POINTS; i++) this.was[i]!.lerp(this.at[i]!, 1 - k);
      }
    }
    if (this.age > 3.5 || (Math.sqrt(fastest) / STEP < 0.15 && this.age > 0.8)) this.still += dt;
    else this.still = 0;
  }

  private relax(last: boolean): void {
    const at = this.at;
    const pair = (a: number, b: number, want: number, k: number) => {
      const p = at[a]!;
      const q = at[b]!;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const dz = q.z - p.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const wa = LIGHT[a]!;
      const wb = LIGHT[b]!;
      const s = (k * (d - want)) / (d * (wa + wb));
      p.x += dx * s * wa;
      p.y += dy * s * wa;
      p.z += dz * s * wa;
      q.x -= dx * s * wb;
      q.y -= dy * s * wb;
      q.z -= dz * s * wb;
    };
    for (let i = 0; i < LEAST.length; i++) {
      const [a, b] = LEAST[i]!;
      if (at[a]!.distanceToSquared(at[b]!) < this.least[i]! * this.least[i]!) pair(a, b, this.least[i]!, 0.6);
    }
    if (this.hold > 0) for (let i = 0; i < TONE.length; i++) pair(TONE[i]![0], TONE[i]![1], this.tone[i]!, TONE[i]![2] * this.hold);
    this.joints();
    for (let i = 0; i < BONES_HELD.length; i++) pair(BONES_HELD[i]![0], BONES_HELD[i]![1], this.len[i]!, last ? Math.max(0.7, BONES_HELD[i]![2]) : BONES_HELD[i]![2]);
  }

  /** The trunk's up (hips to neck) and left (mean of its shoulders' and hips'). */
  private trunk(up: THREE.Vector3, left: THREE.Vector3): void {
    const at = this.at;
    up.copy(at[NECK_P]!).addScaledVector(at[LEG_P[0]]!, -0.5).addScaledVector(at[LEG_P[1]]!, -0.5).normalize();
    left.subVectors(at[ARM_P[0]]!, at[ARM_P[1]]!).add(at[LEG_P[0]]!).sub(at[LEG_P[1]]!);
    left.addScaledVector(up, -left.dot(up)).normalize();
  }

  /** Moves point `a` by `by` along `axis` against point `b`, and that against it: nothing pushes itself along. */
  private part(a: number, b: number, axis: THREE.Vector3, by: number): void {
    const wa = LIGHT[a]!;
    const wb = LIGHT[b]!;
    this.at[a]!.addScaledVector(axis, (by * wa) / (wa + wb));
    this.at[b]!.addScaledVector(axis, (-by * wb) / (wa + wb));
  }

  /** Knees fold backwards and elbows forwards only; a thigh swings back a little way, the head tips so far. */
  private joints(): void {
    const at = this.at;
    this.trunk(T.up, T.left);
    const fwd = T.d.crossVectors(T.left, T.up);
    for (const root of LEG_P) {
      const hip = at[root]!;
      const knee = at[root + 1]!;
      const ankle = at[root + 2]!;
      // The knee ahead of the line from hip to ankle (the way his hips face), never behind it.
      const l = T.a.subVectors(ankle, hip);
      const t = clamp(T.b.subVectors(knee, hip).dot(l) / Math.max(1e-6, l.lengthSq()), 0, 1);
      const off = T.b.copy(hip).addScaledVector(l, t).sub(knee).dot(fwd);
      if (off > 0) {
        this.part(root + 1, root + 2, fwd, off * 0.5);
        this.part(root + 1, root, fwd, off * 0.3);
      }
      // A thigh goes back no further than 20 degrees past the trunk's line, and not out past 50.
      const back = T.a.subVectors(knee, hip);
      const len = back.length() || 1e-6;
      const f = back.dot(fwd) / len;
      if (f < -0.34) this.part(root + 1, root, fwd, (-0.34 - f) * len * 0.5);
      const side = root === LEG_P[0] ? 1 : -1;
      const out = (back.dot(T.left) * side) / len;
      if (out > 0.7) this.part(root + 1, root, T.left, -side * (out - 0.7) * len * 0.5);
      else if (out < -0.25) this.part(root + 1, root, T.left, side * (-0.25 - out) * len * 0.5);
      // The toes ahead of the ankle, at about a right angle to the shin.
      const shin = T.a.subVectors(ankle, knee).normalize();
      const foot = T.b.subVectors(at[root + 3]!, ankle);
      const fl = foot.length() || 1e-6;
      const down = foot.dot(shin) / fl;
      if (down > 0.8) this.part(root + 3, root + 2, shin, -(down - 0.8) * fl * 0.5);
      else if (down < 0.1) this.part(root + 3, root + 2, shin, (0.1 - down) * fl * 0.5);
      const ahead = T.c.copy(fwd).addScaledVector(shin, -fwd.dot(shin));
      const la = ahead.length();
      if (la > 0.2) {
        ahead.divideScalar(la);
        const short = 0.35 * fl - foot.dot(ahead);
        if (short > 0) this.part(root + 3, root + 2, ahead, short * 0.5);
      }
    }
    for (const root of ARM_P) {
      // An upper arm goes back and across only so far.
      const l = T.a.subVectors(at[root + 1]!, at[root]!);
      const len = l.length() || 1e-6;
      const f = l.dot(fwd) / len;
      if (f < -0.7) this.part(root + 1, root, fwd, (-0.7 - f) * len * 0.5);
      const side = root === ARM_P[0] ? 1 : -1;
      const out = (l.dot(T.left) * side) / len;
      if (out < -0.35) this.part(root + 1, root, T.left, side * (-0.35 - out) * len * 0.5);
    }
    // The head: 55 degrees off the trunk's line at most.
    const h = T.a.subVectors(at[HEAD_P]!, at[NECK_P]!);
    const hl = h.length() || 1e-6;
    const c = h.dot(T.up) / hl;
    if (c < 0.57) this.part(HEAD_P, NECK_P, T.up, (0.57 - c) * hl * 0.6);
  }

  private land(solid: Solid): void {
    for (let i = 0; i < POINTS; i++) {
      const p = this.at[i]!;
      const w = this.was[i]!;
      const r = RADIUS[i]!;
      const floor = solid.height(p.x, p.z);
      const deep = floor + r - p.y;
      this.touch[i] = deep > -0.01 ? 1 : 0;
      if (deep > 0) {
        // A step's edge is no wall and no spring: up out of it over a few steps, and no speed for it.
        const up = Math.min(deep, deep > 0.12 ? 0.02 : deep);
        const vy = p.y - w.y;
        p.y += up;
        w.y = p.y - Math.max(0, -vy * 0.12);
        // It drags along the ground.
        const grip = 0.12;
        w.x += (p.x - w.x) * grip;
        w.z += (p.z - w.z) * grip;
      }
      if (i === HEAD_P || i === NECK_P || i % 4 === 2 || i === 9 || i === 13 || i === 8 || i === 12) solid.push(p, r);
    }
  }

  /** The bones as the body lies: their turns into `q` and places into `p`, the hands `limp` at the wrist. */
  pose(rig: Rig, k: number, q: readonly THREE.Quaternion[], p: readonly THREE.Vector3[]): void {
    const at = this.at;
    const hips = T.left.subVectors(at[LEG_P[0]]!, at[LEG_P[1]]!);
    T.up.copy(at[NECK_P]!).addScaledVector(at[LEG_P[0]]!, -0.5).addScaledVector(at[LEG_P[1]]!, -0.5);
    const low = trunkFrame(T.up, hips, this.turns[0]!);
    const high = trunkFrame(T.up, T.c.subVectors(at[ARM_P[0]]!, at[ARM_P[1]]!), this.turns[1]!);
    // The pelvis's own place: half way between the hip joints, by where they hang from it.
    const mid = T.a.addVectors(rig.restP[LEGS[0]]!, rig.restP[LEGS[1]]!).multiplyScalar(0.5);
    p[PELVIS]!.addVectors(at[LEG_P[0]]!, at[LEG_P[1]]!).multiplyScalar(0.5).add(T.b.subVectors(rig.restP[PELVIS]!, mid).multiplyScalar(k).applyQuaternion(low));
    const bend = (b: number, w: number) => q[b]!.slerpQuaternions(low, high, w).multiply(rig.restQ[b]!);
    bend(PELVIS, 0);
    bend(SPINE, 0.25);
    bend(SPINE1, 0.6);
    bend(CHEST, 1);
    for (const c of CLAVICLES) bend(c, 1);
    // The head after the way it hangs, its face as his chest turns it.
    const nod = T.b.set(0, 0.12, 0.03).applyQuaternion(high).normalize();
    T.q.setFromUnitVectors(nod, T.d.subVectors(at[HEAD_P]!, at[NECK_P]!).normalize());
    q[HEAD]!.copy(T.q).multiply(high).multiply(rig.restQ[HEAD]!);
    q[NECK]!.copy(T.r.identity().slerp(T.q, 0.5)).multiply(high).multiply(rig.restQ[NECK]!);
    // Limbs, their joints' places from the bones above so nothing comes apart.
    chain(rig, k, q, p);
    const limb = (root: number, first: number, n: number) => {
      const u = T.a.subVectors(at[first + 1]!, at[first]!).normalize();
      const f = T.b.subVectors(at[first + 2]!, at[first + 1]!).normalize();
      const h = T.hinge.crossVectors(u, f);
      const kept = this.hinges[n]!;
      const s = h.length();
      // Nearly straight, it keeps the way it last bent.
      if (s > 0.12) {
        h.divideScalar(s);
        if (h.dot(kept) < -0.3 && s < 0.35) h.negate();
        kept.lerp(h, 0.35).normalize();
      }
      limbFrame(u, kept, q[root]!).multiply(rig.limb.get(root)!);
      limbFrame(f, kept, T.q);
      q[root + 1]!.copy(T.q).multiply(rig.limb.get(root + 1)!);
      if (root < LEGS[0]) q[root + 2]!.copy(T.q).multiply(rig.limb.get(root + 2)!);
    };
    ARMS.forEach((root, i) => limb(root, ARM_P[i]!, i));
    LEGS.forEach((root, i) => {
      limb(root, LEG_P[i]!, 2 + i);
      const f = LEG_P[i]!;
      // The foot from the ankle to the toes, across the knee's hinge.
      const rest = T.a.subVectors(rig.restP[root + 3]!, rig.restP[root + 2]!);
      limbFrame(rest, T.c.set(1, 0, 0), T.q).invert();
      limbFrame(T.b.subVectors(at[f + 3]!, at[f + 2]!), this.hinges[2 + i]!, T.r).multiply(T.q);
      q[root + 2]!.copy(T.r).multiply(rig.restQ[root + 2]!);
      q[root + 3]!.copy(T.r).multiply(rig.restQ[root + 3]!);
    });
  }
}
