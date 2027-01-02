// One person as drawn: what he keeps from frame to frame, and his pose worked out from motion capture, the simulation's
// aim, the ground under his feet and the blows he takes. CrowdView says what he is doing (Act) and moves his arms to what
// he holds; AvatarCrowd (avatars.ts) draws him.
import * as THREE from 'three';
import { clamp, damp, lerp, moveTowards, smoothstep, wrapAngle } from '../../core/math';
import { appearanceHash as hash } from '../../sim/appearance';
import { CROUCH_DOWN, CROUCH_LEAN } from '../../sim/pose';
import type { Clip, Moves, Temper } from './motions';
import { armsOf, Blend } from './motions';
import { HAND, type Grip, type HandPose } from './hands';
import { PLAIN, type Manner } from './manner';
import { Ragdoll, type Solid } from './ragdoll';
import {
  ARMS, chain, CHEST, CLAVICLES, HEAD, LEGS, limbFrame, middle, N, NECK, PELVIS, Q, SOFT, SPINE, SPINE1, twistOf, UP, V, type Rig,
} from './rig';

/** What someone is doing, for his whole body. */
export type Mode = 'move' | 'talk' | 'listen' | 'text' | 'wave' | 'crouch' | 'sit' | 'joints' | 'fall' | 'rise' | 'work';

/** What CrowdView knows of someone this frame. */
/** What his face does: a mouth speaking (0..1 open, -1 round .. 1 spread; `speaks` 0 is his own), and what he feels (0..1 each). */
export interface Mien {
  speaks: number;
  open: number;
  wide: number;
  anger: number;
  fear: number;
  smile: number;
  /** Both brows up: a question, a doubt. */
  brow: number;
}
export const STILL: Readonly<Mien> = { speaks: 0, open: 0, wide: 0, anger: 0, fear: 0, smile: 0, brow: 0 };

export interface Act extends Mien {
  mode: Mode;
  /** Of a docker at work (mode 'work'): which of the work clips he is at, and how long he has been (s). */
  task: number;
  taskFor: number;
  /** Which sentence of what he says he is at, and whether he says it with his hands held up. */
  beat: number;
  pleads: boolean;
  x: number;
  y: number;
  z: number;
  /** Which way his hips face (rad), and how he goes over the ground (m/s). */
  yaw: number;
  vx: number;
  vz: number;
  grounded: boolean;
  /** On a floor that is not the ground's: a bus's. */
  aboard: boolean;
  /** His first step out of a swim onto the shallows. */
  ashore?: boolean;
  /** Explicit support for each sole when descending steps above the ground. */
  steps?: { soles: readonly [THREE.Vector3, THREE.Vector3]; weight: number };
  /** Runs for his life. */
  panic: boolean;
  /** 0 on his feet .. 1 seated, and the height of his hip joints there. */
  sit: number;
  seatY: number;
  /** How far the chest is turned to `chest` (0 as the motion has it), and how far he looks along `look`. */
  aim: number;
  chest: THREE.Quaternion;
  gaze: number;
  look: THREE.Vector3;
  /** Where the simulation has his gun's shoulder, and where he lays his cheek to a stock: how much of each. */
  brace: number;
  shoulder: THREE.Vector3;
  cheek: number;
  sight: THREE.Vector3;
  /** Feet apart and hips down, as one stands to fight or shoot (0..1), the left foot ahead. */
  stance: number;
  /** Hip travel over the planted feet, forwards into a blow or back on a pull (m). */
  lunge: number;
  /** Crouching, 0 to 1 (Character.crouch): only in 'move'. */
  crouch: number;
  /** His right arm as he holds a phone to his ear (0..1), and both as he reads one in his lap (0..1). */
  phone: number;
  reads: number;
  /** Leaning back on a wall behind him, a foot up against it (0..1): `wall` is how far (m) behind where he stands it is. */
  back: number;
  wall: number;
  /** Near enough for feet on kerbs and eyes that move, and for the rest of a face. */
  near: boolean;
  close: boolean;
}

export function makeAct(): Act {
  return { mode: 'move', task: 0, taskFor: 0, beat: 0, pleads: false, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true, aboard: false, panic: false, sit: 0, seatY: 0.5, aim: 0, chest: Q(), gaze: 0, look: V().set(0, 0, 1), brace: 0, shoulder: V(), cheek: 0, sight: V(), stance: 0, lunge: 0, crouch: 0, phone: 0, reads: 0, back: 0, wall: 0.4, near: true, close: true, ...STILL };
}

interface Foot {
  x: number;
  z: number;
  yaw: number;
  /** 0..1 through a step to its place, 1 standing. */
  step: number;
  fromX: number;
  fromZ: number;
  fromYaw: number;
  /** The ground's height over his own under it, as drawn. */
  lift: number;
  /** Walking, where the ball of it came down and is held, and how far the stride has it from there (m). */
  down: boolean;
  pinX: number;
  pinZ: number;
  slipX: number;
  slipZ: number;
}

const foot = (): Foot => ({ x: 0, z: 0, yaw: 0, step: 1, fromX: 0, fromZ: 0, fromYaw: 0, lift: 0, down: false, pinX: 0, pinZ: 0, slipX: 0, slipZ: 0 });

/** Someone standing looks round once in this long (s). */
const LOOK_EVERY = 15;
/** Stopped, he stands plainly for this long (s) before he puts his hands on his hips. */
const SETTLES = 5;
/** A change of what he does is eased over this (s): the pose he was in fades out of the one he goes into. */
const EASE: Partial<Record<Mode, number>> = { fall: 0.08, crouch: 0.4, rise: 0.5, sit: 0.35, joints: 0.4 };
const EASE_ELSE = 0.3;
/** The hips turn this far (rad) to the way he goes while his chest faces another; the rest is in his steps. */
const HIP_TURN = 0.75;
/** Further than this (m) in a frame, over what he walks, he has been put there. */
const MOVED = 0.6;
/** Standing, a foot steps to its place when it is this far off it (m, rad). */
const STEP_OFF = 0.1;
const STEP_TURN = 0.4;
const STEP_TIME = 0.26;
/** A planted foot is let go of when the stride has it this far from where it came down (m). */
const SLIP = 0.16;
/** One way of standing is changed for another after this long (s), some after twice that. */
const SHIFT_EVERY = 11;
const SHIFT_TIME = 1.1;
/** Who listens nods once in this long (s), or does not. */
const NOD_EVERY = 9;
/** Turning where he stands his hips come after his shoulders, by this much at most (rad). */
const HIPS_BEHIND = 0.75;
/** Falling this fast (m/s) he takes the whole of a landing in his knees. */
const HARD_LANDING = 7.5;
/** Getting up takes this long (s), and less when he is off at once. */
const RISE_TIME = 1.6;

export { hash };

/** To and fro in the middle of a clip that starts and ends with the arms down. */
const middleOf = (time: number, own: number): number => 0.5 + 0.1 * Math.sin(time * 0.6 + own * 6.28);

const T = {
  a: V(), b: V(), c: V(), d: V(), e: V(), hip: V(), mid: V(), hinge: V(), pole: V(), t: V(), u: V(), f: V(), old: V(), oldHinge: V(),
  q: Q(), r: Q(), s: Q(), t2: Q(), yaw: Q(), un: Q(), low: Q(), high: Q(), full: Q(), held: Q(), lift: V(), bend: V(), e1: new THREE.Euler(0, 0, 0, 'YXZ'), m: new THREE.Matrix4(),
};
const blend = new Blend();
const extra = new Blend();
const ankles = [V(), V()] as const;
const knees = [V(), V()] as const;
const hips = [V(), V()] as const;
const heels = [Q(), Q()] as const;
const wristQ = Q();

/** The chest's bones and all that hangs from them, with how much of a turn of the chest each takes. */
const ABOVE: ReadonlyArray<readonly [number, number]> = [
  [SPINE, 0.3], [SPINE1, 0.65], [CHEST, 1], [NECK, 1], [HEAD, 1], ...CLAVICLES.map((b) => [b, 1] as const), ...ARMS.flatMap((r) => [[r, 1], [r + 1, 1], [r + 2, 1]] as const),
];

export class Body {
  readonly q = Array.from({ length: N }, Q);
  readonly p = Array.from({ length: N }, V);
  /** Last frame's places, for the speed of his limbs. */
  private readonly was = Array.from({ length: N }, V);
  private wasDt = 0;
  /** What is left of the pose he was in when he changed what he does. */
  private readonly off = Array.from({ length: N }, Q);
  private readonly offP = V();
  private offAge = 1;
  private offTime = 1;
  private offSwim = false;
  private mode: Mode | null = null;

  private phase: number;
  /** Heel contact at each half stride, forwards or backwards. */
  get stridePhase(): number {
    return this.phase;
  }

  /** His own walk, stroll and way to stand, and what he does next while he stands. */
  private plain: Clip | null = null;
  private stroll: Clip | null = null;
  private jog: Clip | null = null;
  private stands: Clip | null = null;
  /** The way he stood before, and how far he has come over from it. */
  private stood: Clip | null = null;
  private shifted = 1;
  private shiftAt = 0;
  private shifts = 0;
  /** His stride as a share of the clip's: the feet reach as far as he goes. */
  private reachOf = 1;
  /** In the air (0..1), how fast he goes up or down there (m/s), and what is left of a landing (m his hips sink by, and how fast). */
  private air = 0;
  private vy = 0;
  private flew = 0;
  private readonly sunk = { at: 0, v: 0 };
  private looks: Clip | null = null;
  /** How far he is at each of his work clips, and how far through it (s). */
  private readonly tasks = [0, 0, 0, 0];
  private readonly taskAt = [0, 0, 0, 0];
  /** What he does this time as he listens, and the time of it. */
  private nod: Clip | null = null;
  private nodded = -1;
  private speed = 0;
  private walk = 0;
  /** How he speeds up or slows down (m/s2, eased), and the velocity it is taken from. */
  private readonly push = { x: 0, z: 0, vx: 0, vz: 0 };
  private still: number;
  private hipTurn = 0;
  /** How far his hips are still behind the way he faces as he turns where he stands (rad). */
  private lag = 0;
  private skew = 0;
  private reverse = false;
  private y = 0;
  private step = 0;
  private readonly feet = [foot(), foot()] as const;
  private standing = false;
  /** Where he was in the last frame, and whether he has been put somewhere else since (a scene's cut, a teleport, a correction). */
  private readonly last = { x: 0, z: 0, yaw: 0 };
  private moved = false;
  /** How far his seat has his hips from the height the motion does (m): his feet are the ground's, not theirs. */
  private seat = 0;

  private aim = 0;
  private brace = 0;
  private cheek = 0;
  private stance = 0;
  /** Eased share of the captured arm that lifts a handset to the ear. */
  phone = 0;
  private reads = 0;
  private back = 0;
  private gaze = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookTilt = 0;

  /** A blow: how far he is bent by it (x, z of the way it pushes him, rad) and turned, and how fast. */
  private readonly bent = { x: 0, z: 0, vx: 0, vz: 0, turn: 0, vt: 0, head: 1, spring: 16 };
  readonly blow = { x: 0, z: 0, force: 0, zone: 'body', kind: '', time: -1 };
  /** Since when, hands up, he has had one of them on its way down to a button; -1: he has not. */
  pressing = -1;
  doll: Ragdoll | null = null;
  private rise = 0;

  /** Each hand's shape, the one it comes from and how far it has come, and the one it was last told to take. */
  readonly hands = [0, 1].map(() => ({ pose: HAND.relaxed as HandPose, from: HAND.relaxed as HandPose, t: 1, next: HAND.relaxed as HandPose }));
  readonly eyes = { yaw: 0, pitch: 0, blink: 0, jaw: 0, wide: 0 };
  /** How far each of rig.ts SOFT is shifted, in the head's frame (m). */
  readonly soft = SOFT.map(() => V());
  private readonly mien: Mien = { ...STILL };
  private pain = 0;
  private blinkAt: number;
  private aside = 0;
  /** The gesture he is in as he speaks and the one before it, each a talk clip with its clock less the world's (s). */
  readonly gesture = { temper: 'calm' as Temper, which: -1, beat: 0, begun: 0, ends: 0, clip: null as Clip | null, from: 0, was: null as Clip | null, wasFrom: 0, over: 1, count: 0 };
  /** How hard the word he is at comes, in anger or fear (0..1). */
  stress = 0;
  /** Which hand he pleads with, held up both: 0 the left .. 1 the right; another with each gesture. */
  lead = 0;
  frame = -10;
  /** How long he has been drawn (s). */
  private age = 0;

  constructor(readonly rig: Rig, readonly moves: Moves, readonly id: number, readonly k: number, readonly manner: Manner = PLAIN) {
    this.phase = hash(id, 3);
    this.still = hash(id, 5) * LOOK_EVERY;
    this.blinkAt = hash(id, 9) * 4;
  }

  /** The chest's turn in the world, from upright and facing +z. */
  chestTurn(out: THREE.Quaternion): THREE.Quaternion {
    return out.copy(this.q[CHEST]!).multiply(this.rig.restInv[CHEST]!);
  }

  headTurn(out: THREE.Quaternion): THREE.Quaternion {
    return out.copy(this.q[HEAD]!).multiply(this.rig.restInv[HEAD]!);
  }

  /** Hit from the way (x, z) points, `force` 0..1: bent by it on his feet, or down with it. */
  struck(x: number, z: number, force: number, zone: string, kind: string): void {
    this.blow.x = x;
    this.blow.z = z;
    this.blow.force = force;
    this.blow.zone = zone;
    this.blow.kind = kind;
    this.blow.time = 0;
    const b = this.bent;
    // (The first of it is there in the frame he is hit.)
    // A bullet is through him in a moment; from a fist or a shove he takes a third of a second to come up again.
    b.spring = kind === 'melee' ? 10 : 16;
    const v = ((9 + 8 * force) * b.spring) / 15;
    const at = 0.04 + 0.06 * force;
    b.x += x * at;
    b.z += z * at;
    b.vx += x * v;
    b.vz += z * v;
    b.head = zone === 'head' ? 1.8 : 1.15;
    b.vt += (hash(this.id, Math.round(this.age * 60)) < 0.5 ? -1 : 1) * v * 0.75;
    this.eyes.blink = 1;
  }

  /** Works out his pose but for what his arms reach for. `joints`: the pose CrowdView's own joints gave (mode 'joints'). */
  pose(act: Act, dt: number, time: number, fresh: boolean, solid: Solid | null, joints?: () => void): void {
    const { q, p, rig, k } = this;
    for (let b = 0; b < N; b++) this.was[b]!.copy(p[b]!);
    this.age += dt;
    if (this.blow.time >= 0) this.blow.time += dt;
    const speed = Math.hypot(act.vx, act.vz);
    const l = this.last;
    // Riders and swimmers bypass stand(). On landing their last footholds can be a whole trip away.
    this.moved = fresh || (this.mode === 'joints' && act.mode !== 'joints') || Math.hypot(act.x - l.x, act.z - l.z) > MOVED + speed * dt || Math.abs(wrapAngle(act.yaw - l.yaw)) > Math.PI / 2;
    if (this.moved) this.lag = 0;
    else if (act.mode !== 'joints') this.lag = clamp((this.lag - wrapAngle(act.yaw - l.yaw)) * Math.exp(-(6.5 + 8 * this.walk) * dt), -HIPS_BEHIND, HIPS_BEHIND);
    l.x = act.x;
    l.z = act.z;
    l.yaw = act.yaw;
    this.flight(act, dt, fresh);
    if (fresh) {
      this.speed = speed;
      this.walk = speed > 0.3 ? 1 : 0;
      Object.assign(this.push, { x: 0, z: 0, vx: act.vx, vz: act.vz });
      this.y = act.y;
      this.step = 0;
      // (Still lying where he fell, if he was out of sight.)
      this.mode = act.mode === 'fall' && this.doll ? 'fall' : null;
      this.offAge = this.offTime = 1;
      this.standing = false;
      if (act.mode !== 'fall') this.doll = null;
      this.aim = act.aim;
      this.brace = act.brace;
      this.cheek = act.cheek;
      this.stance = act.stance;
      this.phone = act.phone;
      this.reads = act.reads;
      this.back = act.back;
      this.gaze = act.gaze;
      this.hipTurn = this.skew = 0;
      Object.assign(this.bent, { x: 0, z: 0, vx: 0, vz: 0, turn: 0, vt: 0 });
    } else {
      this.speed = damp(this.speed, speed, 10, dt);
      const a = this.push;
      if (dt > 0) {
        a.x = damp(a.x, clamp((act.vx - a.vx) / dt, -20, 20), 11, dt);
        a.z = damp(a.z, clamp((act.vz - a.vz) / dt, -20, 20), 11, dt);
      }
      a.vx = act.vx;
      a.vz = act.vz;
      this.walk = damp(this.walk, speed > 0.3 ? 1 : 0, 9, dt);
      // A kerb is stepped, not jumped: his height goes over to the new ground's in a moment.
      const up = act.y - this.y;
      if (act.grounded && Math.abs(up) > 0.02 && Math.abs(up) < 0.6) this.step -= up;
      this.step *= Math.exp(-9 * dt);
      this.y = act.y;
      // A gun comes up in the time the simulation takes to raise it.
      this.aim = act.aim > this.aim ? Math.min(act.aim, this.aim + dt * 9) : damp(this.aim, act.aim, 8, dt);
      this.brace = damp(this.brace, act.brace, 14, dt);
      this.cheek = damp(this.cheek, act.cheek, 10, dt);
      this.stance = damp(this.stance, act.stance, 7, dt);
      this.phone = damp(this.phone, act.phone, 7, dt);
      this.reads = damp(this.reads, act.reads, 5, dt);
      this.back = damp(this.back, act.back, act.back > 0 ? 3.5 : 8, dt);
      this.gaze = damp(this.gaze, act.gaze, 5, dt);
    }
    this.still = speed > 0.3 ? 0 : this.still + dt;

    let mode = act.mode;
    if (mode !== 'fall' && this.doll) {
      // Down, he gets up before he does anything else.
      if (this.mode === 'fall') this.rise = 0;
      this.rise += (dt / RISE_TIME) * (speed > 1 ? 1.7 : 1);
      if (this.rise < 1) mode = 'rise';
      else this.doll = null;
    }
    const was = this.mode;
    const fell = mode === 'fall' && was !== 'fall';
    const from = was !== null && was !== mode && !(fell && this.doll === null && was === null);
    if (from) for (let b = 0; b < N; b++) this.off[b]!.copy(q[b]!);
    if (from) this.offP.copy(p[PELVIS]!);

    if (mode === 'fall') this.fall(act, dt, solid, fell, fresh);
    else if (mode === 'joints') joints?.();
    else this.motion(act, mode, time, dt);
    this.mode = mode;

    // A swimmer's feet still trail almost horizontally over deeper water.
    // Solve the planted stride first, then ease into it from the last kick.
    if (from) this.offSwim = !!act.ashore && mode === 'move';
    const ashore = this.offSwim && (from || this.offAge < this.offTime);
    if (ashore) this.trunk(act, dt, mode);
    if (from && mode !== 'fall') {
      for (let b = 0; b < N; b++) this.off[b]!.multiply(T.q.copy(q[b]!).invert());
      this.offP.sub(p[PELVIS]!);
      this.offAge = 0;
      this.offTime = EASE[mode] ?? (was === 'crouch' || was === 'sit' || (was === 'joints' && !ashore) ? 0.45 : EASE_ELSE);
      // (Set down somewhere else altogether he is there at once: he does not glide over.)
      if (this.offP.lengthSq() > 2.25) this.offAge = this.offTime;
    } else if (this.offAge < this.offTime) this.offAge += dt;
    if (mode !== 'fall' && this.offAge < this.offTime) {
      const w = 1 - smoothstep(0, 1, this.offAge / this.offTime);
      for (let b = 0; b < N; b++) q[b]!.premultiply(T.q.identity().slerp(this.off[b]!, w));
      p[PELVIS]!.addScaledVector(this.offP, w);
    }
    if (mode !== 'fall') {
      if (mode !== 'joints' && !ashore) this.trunk(act, dt, mode);
      else chain(rig, k, q, p);
      this.head(act, dt, mode, time);
    } else chain(rig, k, q, p);
    this.face(act, dt, time, mode);
    this.wasDt = dt;
    for (const h of this.hands) {
      if (h.next !== h.pose) {
        h.from = fresh ? h.next : h.t >= 0.5 ? h.pose : h.from;
        h.pose = h.next;
        h.t = 0;
      }
      h.t = Math.min(1, h.t + dt / 0.14);
    }
  }

  // ---------------------------------------------------------------------------
  // The motion under everything

  private motion(act: Act, mode: Mode, time: number, dt: number): void {
    const M = this.moves;
    const own = hash(this.id, 11);
    const v = this.speed / this.k;
    // Which way he goes against the way he faces: backwards the steps run backwards.
    let turn = 0;
    if (this.walk > 0.01 && Math.hypot(act.vx, act.vz) > 0.3) {
      const way = wrapAngle(Math.atan2(act.vx, act.vz) - act.yaw);
      if (Math.abs(way) > 1.95) this.reverse = true;
      else if (Math.abs(way) < 1.6) this.reverse = false;
      turn = this.reverse ? wrapAngle(way + Math.PI) : way;
      const hip = clamp(turn, -HIP_TURN, HIP_TURN);
      this.hipTurn = damp(this.hipTurn, hip, 9, dt);
      this.skew = damp(this.skew, turn - hip, 9, dt);
    } else {
      this.hipTurn = damp(this.hipTurn, 0, 8, dt);
      this.skew = damp(this.skew, 0, 8, dt);
    }
    blend.clear();
    const add = (clip: Clip, u: number, w: number) => w > 0.001 && blend.add(clip, u, w);
    const spot = mode === 'move' ? 1 - this.walk : 1;
    const here = (clip: Clip, w: number) => add(clip, time / clip.seconds + own * 7, w * spot);
    if (mode === 'crouch') here(M.crouch, 1);
    else if (mode === 'rise') {
      // Up out of a crouch.
      const out = smoothstep(0.2, 0.42, this.rise);
      add(M.crouch, own, 1 - out);
      const stood = smoothstep(0.75, 1, this.rise);
      add(M.crouchOut, lerp(0.1, 0.6, smoothstep(0.2, 1, this.rise)), out * (1 - stood));
      this.gait(M, act, v, dt, out * stood * this.walk);
      add(M.stand[0]!, own, out * stood * (1 - this.walk));
    } else if (mode === 'sit') {
      const at = act.sit;
      const down = at >= 0.999 ? 1 : 0;
      const clip = M.sit[own < 0.5 ? 0 : 1]!;
      if (down) add(clip, time / clip.seconds + own * 7, 1);
      else add(M.sitDown, at * 0.92, 1);
    } else if (spot > 0.001) {
      if (mode === 'text') add(M.text, middleOf(time, own), spot);
      else if (mode === 'talk') this.gesturing(M.talk, M.gestures, this.temper(act, 0.7, 0.4), mode, act.beat, time, dt, spot);
      else if (mode === 'listen') {
        const temper = this.temper(act, 0.2, 0.2);
        if (temper === 'calm') {
          // He listens his own way, and now and then nods or thinks it over.
          const clock = time + own * NOD_EVERY;
          const turn = Math.floor(clock / NOD_EVERY);
          if (turn !== this.nodded) {
            // (Of what amuses him he laughs.)
            const from = act.smile > 0.4 && M.laughs.length ? M.laughs : M.nods;
            this.nodded = turn;
            this.nod = from.length && hash(this.id, 300 + turn) < 0.6 ? from[Math.floor(hash(this.id, 400 + turn) * from.length)]! : null;
          }
          const { nod } = this;
          const at = (clock % NOD_EVERY) - 1;
          const l = nod ? smoothstep(0, 1, Math.min(at, Math.min(nod.seconds, NOD_EVERY - 1.2) - at) / 0.5) : 0;
          here(M.listens[Math.floor(hash(this.id, 12) * M.listens.length)]!, 1 - l);
          if (nod) add(nod, clamp(at / nod.seconds, 0, 0.999), l * spot);
        }
        else this.gesturing(M.talk, M.hears, temper, mode, 0, time, dt, spot);
      }
      else if (mode === 'wave') here(M.wave, 1);
      else if (mode === 'work' && M.work.length) {
        // From one thing to the next over half a second.
        this.tasks.forEach((w, i) => {
          this.tasks[i] = moveTowards(w, i === act.task ? 1 : 0, dt / 0.5);
          if (i === act.task) this.taskAt[i] = act.taskFor;
          else this.taskAt[i]! += dt;
          add(M.work[i]!, this.taskAt[i]! / M.work[i]!.seconds, smoothstep(0, 1, this.tasks[i]!) * spot);
        });
        const all = this.tasks.reduce((sum, w) => sum + smoothstep(0, 1, w), 0);
        if (all < 0.98) add(M.stand[0]!, own, (1 - all) * spot);
      }
      else {
        // Standing, and every so often a long look up and down the street.
        // (Which way he stands he takes up as he stops.)
        if (!this.stands || this.still < SETTLES) {
          this.stands = M.stand[Math.floor(hash(this.id, 13) * M.stand.length)]!;
          this.stood = null;
          this.shiftAt = SETTLES + SHIFT_EVERY * (1 + hash(this.id, 15));
        } else if (this.still > this.shiftAt) {
          // Nobody stands one way for long: his weight goes over to the other leg.
          this.stood = this.stands;
          this.stands = M.stand[Math.floor(hash(this.id, 120 + ++this.shifts) * M.stand.length)]!;
          this.shifted = this.stands === this.stood ? 1 : 0;
          this.shiftAt = this.still + SHIFT_EVERY * (1 + hash(this.id, 220 + this.shifts));
        }
        this.shifted = Math.min(1, this.shifted + dt / SHIFT_TIME);
        const stand = this.stands;
        const over = smoothstep(0, 1, this.shifted);
        // (Just come to a stop he only stands; how he waits comes after a while.)
        const wait = smoothstep(SETTLES, SETTLES + 1.6, this.still);
        // That look, and by turns with it one of the things people do who wait.
        const turn = Math.floor(this.still / LOOK_EVERY);
        const fidget = M.fidgets.length && (turn + Math.floor(hash(this.id, 14) * 2)) % 2 ? M.fidgets[Math.floor(hash(this.id, 40 + turn) * M.fidgets.length)]! : null;
        if (this.still % LOOK_EVERY < 1) this.looks = fidget ?? M.look;
        const look = this.looks ?? M.look;
        const at = (this.still % LOOK_EVERY) - (LOOK_EVERY - look.seconds);
        const l = clamp(Math.min(at, look.seconds - at) / 0.6, 0, 1) * (1 - this.aim) * (1 - this.stance);
        here(stand, (1 - l) * wait * over);
        if (this.stood && over < 1) here(this.stood, (1 - l) * wait * (1 - over));
        here(M.stand[0]!, (1 - l) * (1 - wait));
        add(look, clamp(at / look.seconds, 0, 0.999), l * spot);
      }
    }
    if (mode === 'move') this.gait(M, act, v, dt, this.walk);

    const lag = mode === 'move' || mode === 'talk' || mode === 'listen' ? this.lag * (1 - this.stance) : 0;
    const yaw = T.yaw.setFromAxisAngle(UP, act.yaw + this.hipTurn + lag);
    const { q, p } = this;
    for (let b = 0; b < N; b++) q[b]!.copy(blend.q[b]!).normalize().premultiply(yaw);
    // Each swings his arms as far as he does, one often less than the other.
    if (mode === 'move' && this.plain && this.walk > 0.01 && v < 2.4) {
      const hang = armsOf(this.plain);
      ARMS.forEach((r, side) => {
        const less = (1 - (0.45 + 0.55 * hash(this.id, 19 + side))) * this.walk * (1 - this.aim);
        for (let b = 0; b < 3; b++) q[r + b]!.slerp(T.q.copy(hang[side * 3 + b]!).premultiply(yaw), less);
      });
    }
    const root = p[PELVIS]!.copy(blend.p).multiplyScalar(this.k / Math.max(1e-6, blend.weight));
    if (mode === 'sit') {
      // Over the seat, his feet drawn in under the clip's own seat height.
      root.x = 0;
      root.z = 0;
      const own = root.y;
      root.y = lerp(own, act.seatY + (this.rig.restP[PELVIS]!.y - this.rig.hip) * this.k, smoothstep(0.4, 1, act.sit));
      this.seat = root.y - own;
    }
    root.applyQuaternion(yaw);
    root.x += act.x;
    root.y += act.y + this.step;
    root.z += act.z;

    // The chest faces where he does, not where his hips have turned to go.
    // (Turning where he stands his head goes first, then his shoulders.)
    if (Math.abs(this.hipTurn) + Math.abs(lag) > 0.01) for (const [b, w] of ABOVE) q[b]!.premultiply(T.q.setFromAxisAngle(UP, -(this.hipTurn + lag * (b === HEAD ? 1.25 : b === NECK ? 1 : lerp(0.72, 1, this.aim))) * w));
    // How he carries himself: stooped or straight, rolling a little over the leg he is on.
    const m = this.manner;
    const loose = mode === 'move' || mode === 'talk' || mode === 'listen' || mode === 'text' ? 1 - this.aim : 0;
    if (loose > 0.01 && m !== PLAIN) {
      const across = T.a.set(Math.cos(act.yaw), 0, -Math.sin(act.yaw));
      for (const [b, w] of ABOVE) q[b]!.premultiply(T.q.setFromAxisAngle(across, m.stoop * loose * (b === HEAD ? -0.15 : w)));
      if (this.walk > 0.05 && m.sway) {
        const ahead = T.a.set(Math.sin(act.yaw + this.hipTurn), 0, Math.cos(act.yaw + this.hipTurn));
        const roll = m.sway * this.walk * loose * (1 - smoothstep(2, 3, v)) * Math.cos(2 * Math.PI * (this.phase - 0.22));
        q[PELVIS]!.premultiply(T.q.setFromAxisAngle(ahead, roll));
        for (const [b, w] of ABOVE) if (b !== HEAD) q[b]!.premultiply(T.q.setFromAxisAngle(ahead, -0.6 * roll * w));
      }
    }
    // Phone to his ear: the arm (and the tilt of the head) of someone on the phone, on whatever the rest of him does.
    if (this.phone > 0.01) {
      extra.clear();
      extra.add(M.phone, middleOf(time, own), 1);
      const face = T.r.copy(q[CHEST]!).multiply(T.q.copy(extra.q[CHEST]!).normalize().invert());
      for (const b of [CLAVICLES[1], ARMS[1], ARMS[1] + 1, ARMS[1] + 2]) q[b]!.slerp(T.q.copy(extra.q[b]!).normalize().premultiply(face), this.phone);
      q[HEAD]!.slerp(T.q.copy(extra.q[HEAD]!).normalize().premultiply(face), this.phone * 0.8);
    }
    if (this.reads > 0.01) {
      extra.clear();
      extra.add(M.text, middleOf(time, own), 1);
      const face = T.r.copy(q[CHEST]!).multiply(T.q.copy(extra.q[CHEST]!).normalize().invert());
      for (const b of [...CLAVICLES, ...ARMS.flatMap((r) => [r, r + 1, r + 2]), NECK, HEAD]) q[b]!.slerp(T.q.copy(extra.q[b]!).normalize().premultiply(face), this.reads);
    }
  }

  /** Adds `w` of his walk or run at `v` m/s (a figure of height 1), and moves its cycle on. */
  private gait(M: Moves, act: Act, v: number, dt: number, w: number): void {
    if (w <= 0.001) return;
    const pace = (c: Clip) => c.stride / c.seconds;
    const [, , brisk, , sprint] = M.gaits as [Clip, Clip, Clip, Clip, Clip];
    // His own walk and stroll, chosen as he sets off: those that load after the start change nobody's step under way.
    if (!this.plain || this.walk < 0.05) {
      // From both feet together the one behind goes past the other; from side by side, whichever he would have next.
      if (this.standing && v < 2) {
        const [l, r] = this.feet;
        const ahead = (l.x - r.x) * Math.sin(act.yaw) + (l.z - r.z) * Math.cos(act.yaw);
        const left = Math.abs(ahead) > 0.06 ? ahead > 0 : this.phase < 0.39 || this.phase > 0.89;
        this.phase = left ? 0.14 : 0.64;
      }
      this.plain = this.manner.walk ? M.swagger : M.walks[Math.floor(hash(this.id, 17) * M.walks.length)]!;
      this.stroll = M.strolls[Math.floor(hash(this.id, 18) * M.strolls.length)]!;
      this.jog = M.runs[Math.floor(hash(this.id, 16) * M.runs.length)]!;
      if (pace(this.stroll) > 0.95 * pace(this.plain)) this.stroll = M.strolls[0]!;
    }
    const { plain } = this;
    const stroll = this.stroll!;
    const jog = act.panic ? M.panic : this.jog!;
    const running = smoothstep(0, 1, (v - 1.85) / 0.7);
    const parts: Array<[Clip, number]> = [];
    const between = (list: Clip[], share: number) => {
      if (share <= 0.001) return;
      let i = 0;
      while (i < list.length - 1 && v > pace(list[i + 1]!)) i++;
      const a = list[i]!;
      const b = list[Math.min(i + 1, list.length - 1)]!;
      const t = a === b ? 0 : clamp((v - pace(a)) / (pace(b) - pace(a)), 0, 1);
      if (t < 1) parts.push([a, share * (1 - t)]);
      if (t > 0) parts.push([b, share * t]);
    };
    between([stroll, plain, brisk], 1 - running);
    between([jog, sprint], running);
    let stride = 0;
    for (const [c, s] of parts) stride += c.stride * s;
    // Below a stroll he takes shorter steps rather than slower ones; and everybody has a stride of his own, long or quick.
    // (His feet then reach as far: trunk().)
    const own = (v < 0.8 ? 0.5 + 0.625 * v : 1) * lerp(this.manner.stride, 1, running * 0.5);
    this.reachOf = own;
    stride *= own;
    this.phase = (this.phase + ((this.reverse ? -1 : 1) * v * dt * (1 - 0.85 * this.air)) / stride + 1) % 1;
    for (const [c, s] of parts) blend.add(c, this.phase, s * w);
  }

  // ---------------------------------------------------------------------------
  // The trunk, the legs under it

  /** How he talks or listens by what he feels, from `angry` and `nervous` of it on; calmly while the clips for it are not here. */
  private temper(m: Act, angry: number, nervous: number): Temper {
    // (Who pleads with his hands up steps and leans as the angry do: his arms are his own.)
    const t = m.pleads || (m.anger > angry && m.anger >= m.fear) ? 'angry' : m.fear > nervous ? 'nervous' : 'calm';
    return this.moves.talk[t].length ? t : 'calm';
  }

  /**
   * Someone who speaks: from gesture to gesture through the talk clips of his temper. A turn begins with one, a large one in
   * anger; angry or nervous he makes another for each sentence and as soon as the last is over, never the same twice running.
   * Who listens in such a mood goes through his own.
   */
  private gesturing(clips: Moves['talk'], lists: Moves['gestures'], temper: Temper, mode: Mode, beat: number, time: number, dt: number, spot: number): void {
    const g = this.gesture;
    const list = lists[temper];
    const starts = this.mode !== mode;
    const turned = temper !== g.temper;
    const next = temper !== 'calm' && (time >= g.ends || (beat !== g.beat && time - g.begun > 1.1));
    if (starts || turned || next || !g.clip) {
      let which = Math.floor(hash(this.id, 40 + g.count++) * list.length);
      if (starts && temper === 'angry') which = 0;
      if (which === g.which && !turned && !starts) which = (which + 1) % list.length;
      const [clip, from, to] = list[which]!;
      // (Out of another mode the whole pose eases over as it is.)
      Object.assign(g, { was: g.clip, wasFrom: g.from, over: starts ? 1 : 0, temper, which, begun: time, ends: time + to - from, clip: clips[temper][clip]!, from: from - time });
    }
    g.beat = beat;
    g.over = Math.min(1, g.over + dt / 0.4);
    const w = smoothstep(0, 1, g.over);
    if (g.was && w < 1) blend.add(g.was, (time + g.wasFrom) / g.was.seconds, spot * (1 - w));
    if (spot * w > 0.001) blend.add(g.clip!, (time + g.from) / g.clip!.seconds, spot * w);
  }

  private trunk(act: Act, dt: number, mode: Mode): void {
    const { q, p, rig, k } = this;
    chain(rig, k, q, p);
    LEGS.forEach((r, i) => {
      hips[i]!.copy(p[r]!);
      knees[i]!.copy(p[r + 1]!);
      ankles[i]!.copy(p[r + 2]!);
      heels[i]!.copy(q[r + 2]!);
    });
    const root = p[PELVIS]!;
    const upright = mode !== 'sit' && mode !== 'rise' && mode !== 'crouch';
    const s = upright ? Math.max(this.stance, mode === 'move' ? act.crouch : 0) * (1 - this.walk) : 0;
    let moved = false;
    if (act.near && mode === 'move') moved = this.strides(act);
    // An angry or a frightened man's chest comes forward, more on the word he stresses.
    const heat = mode === 'talk' ? Math.max(act.anger, act.fear) : 0;
    this.stress = damp(this.stress, heat * (act.speaks > 0 ? 0.3 + this.mien.open : 0.3), 9, dt);
    this.lead = damp(this.lead, this.gesture.count % 2, 6, dt);
    if (this.stress > 0.01) {
      const across = T.a.set(Math.cos(act.yaw), 0, -Math.sin(act.yaw));
      for (const [b, w] of ABOVE) if (b !== HEAD) q[b]!.premultiply(T.q.setFromAxisAngle(across, 0.14 * this.stress * w));
      moved = true;
    }
    const low = mode === 'move' ? act.crouch : 0;
    if (low > 0) {
      // Down between his knees, the chest on over them (a gun up sets the chest itself).
      root.y -= CROUCH_DOWN * k * low;
      const across = T.a.set(Math.cos(act.yaw), 0, -Math.sin(act.yaw));
      const over = low * CROUCH_LEAN * (1 - this.aim);
      for (const [b, w] of ABOVE) q[b]!.premultiply(T.q.setFromAxisAngle(across, over * (b === HEAD ? 0.25 : w)));
      moved = true;
    }
    if (s > 0.01) {
      // Feet apart, the left one ahead, the knees a little bent.
      root.y -= 0.045 * k * s;
      const c = Math.cos(act.yaw);
      const n = Math.sin(act.yaw);
      ankles.forEach((a, i) => {
        const x = (i ? -0.17 : 0.13) * k;
        const z = (i ? -0.19 : 0.17) * k;
        a.x = lerp(a.x, act.x + c * x + n * z, s);
        a.z = lerp(a.z, act.z - n * x + c * z, s);
        heels[i]!.premultiply(T.q.setFromAxisAngle(UP, (i ? -0.5 : -0.08) * s));
      });
      moved = true;
    } else if (this.stance > 0.01 && upright) {
      root.y -= 0.03 * k * this.stance;
      moved = true;
    }

    if (mode === 'sit') {
      for (const a of ankles) a.y -= this.seat;
      moved = true;
    } else if (mode === 'rise') {
      // His feet come onto the ground as he gets them under him.
      for (const a of ankles) a.y = Math.max(a.y, act.y + rig.ankle * k);
      moved = true;
    }
    // Leaning into a turn is left to the motion; a gun, a guard or a crouch sets the chest.
    if (this.aim > 0.001) {
      const low = T.low.copy(q[PELVIS]!).multiply(rig.restInv[PELVIS]!);
      const had = this.chestTurn(T.high);
      const want = T.full.copy(had).slerp(act.chest, this.aim);
      const change = T.s.copy(want).multiply(T.t2.copy(had).invert());
      for (const [b, w] of ABOVE) if (b !== SPINE && b !== SPINE1) q[b]!.premultiply(T.q.identity().slerp(change, w));
      // The spine shares the turn out between the hips and the chest.
      q[SPINE]!.slerp(T.q.copy(low).slerp(want, 0.36).multiply(rig.restQ[SPINE]!), this.aim);
      q[SPINE1]!.slerp(T.q.copy(low).slerp(want, 0.7).multiply(rig.restQ[SPINE1]!), this.aim);
    }
    // Setting off he leans into it, his hips ahead of his feet; stopping they hang back behind the foot he plants, and he
    // sinks onto it.
    const lean = upright && mode === 'move' && act.grounded ? 1 - 0.6 * this.aim : 0;
    const ax = this.push.x * lean;
    const az = this.push.z * lean;
    const hard = Math.hypot(ax, az);
    if (hard > 0.4) {
      const tip = Math.min(0.24, hard * 0.022);
      const braking = clamp(-(ax * act.vx + az * act.vz) / (hard * Math.max(0.6, Math.hypot(act.vx, act.vz))), 0, 1);
      const over = (rig.hip * k * Math.tan(tip)) / hard;
      root.x += ax * over * 0.8;
      root.z += az * over * 0.8;
      root.y -= tip * (0.12 + 0.22 * braking) * k;
      const axis = T.a.set(az / hard, 0, -ax / hard);
      // (Braking, his chest comes on over his hips; he does not fall back.)
      for (const [i, share] of ABOVE) if (i !== HEAD && i !== NECK) q[i]!.premultiply(T.q.setFromAxisAngle(axis, tip * share * (1 - 1.5 * braking)));
      moved = true;
    }
    this.sway(dt);
    if (upright && this.sunk.at > 1e-3) {
      // Down from a jump: into his knees, his chest on over them.
      const d = this.sunk.at;
      root.y -= d * k;
      const across = T.a.set(Math.cos(act.yaw), 0, -Math.sin(act.yaw));
      for (const [b, w] of ABOVE) q[b]!.premultiply(T.q.setFromAxisAngle(across, d * 1.9 * (b === HEAD ? -0.2 : w) * (1 - this.aim)));
      moved = true;
    }
    // Struck, he gives way and his feet hold.
    const b = this.bent;
    if (Math.abs(b.x) + Math.abs(b.z) > 1e-3) {
      root.x += b.x * 0.16 * k;
      root.z += b.z * 0.16 * k;
      root.y -= Math.min(0.06, (Math.abs(b.x) + Math.abs(b.z)) * 0.1) * k;
      moved = true;
    }
    const back = upright ? this.back * (1 - this.walk) : 0;
    if (back > 0.01) {
      // His seat and his shoulders on the wall, his weight on one leg ahead of him, the sole of the other flat against
      // it; some keep both on the ground, one ahead of the other.
      const [n, c] = [Math.sin(act.yaw), Math.cos(act.yaw)];
      const across = T.a.set(c, 0, -n);
      const off = (act.wall - 0.15 * k) * back;
      root.x -= n * off;
      root.z -= c * off;
      root.y -= 0.03 * k * back;
      for (const [b, w] of ABOVE) if (b !== HEAD) q[b]!.premultiply(T.q.setFromAxisAngle(across, -0.05 * w * back));
      const up = hash(this.id, 61) < 0.6 ? Number(hash(this.id, 62) < 0.5) : -1;
      ankles.forEach((a, i) => {
        const raised = i === up;
        const x = (i ? -0.1 : 0.1) * k;
        const z = raised ? 0.1 * k - act.wall : (i === 0 ? 0.12 : 0.02) * k;
        a.x = lerp(a.x, act.x + c * x + n * z, back);
        a.z = lerp(a.z, act.z - n * x + c * z, back);
        a.y = lerp(a.y, act.y + this.step + (raised ? 0.4 * k : rig.ankle * k), back);
        if (raised) heels[i]!.premultiply(T.q.setFromAxisAngle(across, 1.35 * back));
      });
      moved = true;
    }
    if (act.lunge !== 0) {
      root.x += Math.sin(act.yaw) * act.lunge * k;
      root.z += Math.cos(act.yaw) * act.lunge * k;
      root.y -= Math.abs(act.lunge) * 0.25 * k;
      moved = true;
    }
    if (this.brace > 0.01) {
      chain(rig, k, q, p);
      const e = T.a.subVectors(act.shoulder, p[ARMS[1]]!);
      e.y = clamp(e.y, -0.12 * k, 0.012 * k);
      const flat = Math.hypot(e.x, e.z);
      if (flat > 0.1 * k) {
        e.x *= (0.1 * k) / flat;
        e.z *= (0.1 * k) / flat;
      }
      root.addScaledVector(e, this.brace);
      moved = true;
    }

    // Steps that go another way than the hips face.
    if (Math.abs(this.skew) > 0.02 && this.walk > 0.05) {
      const c = Math.cos(this.skew);
      const n = Math.sin(this.skew);
      const hc = Math.cos(act.yaw + this.hipTurn);
      const hs = Math.sin(act.yaw + this.hipTurn);
      ankles.forEach((a, i) => {
        // (Each foot about the place under its own hip.)
        const side = (i ? -0.1 : 0.1) * k;
        const ox = act.x + hc * side;
        const oz = act.z - hs * side;
        const x = a.x - ox;
        const z = a.z - oz;
        a.x = ox + (c * x + n * z);
        a.z = oz + (-n * x + c * z);
      });
      moved = true;
    }
    if (act.steps) {
      const { soles, weight } = act.steps;
      this.standing = false;
      LEGS.forEach((r, i) => {
        ankles[i]!.lerp(T.a.copy(soles[i]!).addScaledVector(UP, rig.ankle * k), weight);
        heels[i]!.slerp(T.q.setFromAxisAngle(UP, act.yaw).multiply(rig.restQ[r + 2]!), weight);
      });
      moved = true;
    } else if (act.near && act.grounded && upright && back <= 0.01) moved = this.stand(act, dt) || moved;
    else {
      this.standing = false;
      for (const f of this.feet) f.down = false;
    }
    if (upright && mode === 'move' && this.air > 0.01 && !act.steps) {
      this.aloft(act);
      moved = true;
    }

    chain(rig, k, q, p);
    if (!moved && this.step === 0) return;
    // Down far enough for both feet to reach.
    let sink = 0;
    LEGS.forEach((r, i) => {
      const l = (rig.length.get(r)! + rig.length.get(r + 1)!) * k * 0.997;
      const h = p[r]!;
      const a = ankles[i]!;
      const flat2 = (a.x - h.x) ** 2 + (a.z - h.z) ** 2;
      const reach = Math.sqrt(Math.max(0, l * l - flat2));
      sink = Math.max(sink, Math.min(0.2 * k, h.y - a.y - reach));
    });
    if (sink > 0) for (let i = 0; i < N; i++) p[i]!.y -= sink;
    LEGS.forEach((r, i) => this.leg(r, i));
  }

  /** Brings leg `i`'s ankle to where it is to stand, its knee bent the way the motion bends it. */
  private leg(r: number, i: number): void {
    const { q, p, rig, k } = this;
    const hip = p[r]!;
    // The leg as the motion had it: its line, its bend, and the frames of its two bones.
    const line = T.d.subVectors(ankles[i]!, hip).normalize();
    const was = T.a.subVectors(p[r + 2]!, hip).normalize();
    const knee = T.pole.subVectors(p[r + 1]!, hip);
    knee.addScaledVector(was, -knee.dot(was));
    const bend = knee.length();
    // Nearly straight, it bends the way the foot points.
    T.b.set(0, 0, 1).applyQuaternion(T.q.copy(heels[i]!).multiply(rig.restInv[r + 2]!));
    knee.multiplyScalar(1).addScaledVector(T.b.addScaledVector(was, -T.b.dot(was)).normalize(), Math.max(0.004, 0.03 - bend));
    knee.normalize();
    T.oldHinge.crossVectors(knee, was).normalize();
    knee.applyQuaternion(T.r.setFromUnitVectors(was, line));
    const at = T.t.copy(ankles[i]!);
    middle(hip, at, knee, rig.length.get(r)! * k, rig.length.get(r + 1)! * k, T.mid, T.hinge);
    const turn = (b: number, u0: THREE.Vector3, u1: THREE.Vector3) => {
      limbFrame(u0, T.oldHinge, T.q).invert();
      limbFrame(u1, T.hinge, T.r).multiply(T.q);
      q[b]!.premultiply(T.r);
    };
    T.u.subVectors(p[r + 1]!, hip);
    T.f.subVectors(p[r + 2]!, p[r + 1]!);
    turn(r, T.u, T.e.subVectors(T.mid, hip));
    turn(r + 1, T.f, T.e.subVectors(at, T.mid));
    const heel = T.s.copy(heels[i]!).multiply(T.t2.copy(q[r + 2]!).invert());
    q[r + 2]!.copy(heels[i]!);
    q[r + 3]!.premultiply(heel);
    p[r + 1]!.copy(T.mid);
    p[r + 2]!.copy(at);
    p[r + 3]!.copy(rig.offset[r + 3]!).multiplyScalar(k).applyQuaternion(q[r + 2]!).add(at);
  }

  /** The ground the feet stand on, for the feet: set by AvatarCrowd. */
  ground: ((x: number, z: number) => number) | null = null;

  /** Feet on the ground under them, and standing, where they were put down until they have to step. */
  private stand(act: Act, dt: number): boolean {
    const g = this.ground;
    let moved = false;
    const hold = this.walk < 0.25 && this.offAge >= this.offTime;
    // (Put somewhere else in one frame, he has his feet under him there at once.)
    if (this.moved) {
      this.standing = false;
      for (const f of this.feet) f.step = 1;
    }
    const yaw = act.yaw + this.lag * (1 - this.stance);
    ankles.forEach((a, i) => {
      const f = this.feet[i]!;
      const other = this.feet[1 - i]!;
      if (hold) {
        if (!this.standing) {
          f.x = a.x;
          f.z = a.z;
          f.yaw = yaw;
          f.step = 1;
        }
        const off = Math.hypot(a.x - f.x, a.z - f.z);
        const turn = Math.abs(wrapAngle(yaw - f.yaw));
        if (f.step >= 1 && other.step >= 1 && (off > STEP_OFF * this.k || turn > STEP_TURN)) {
          f.step = 0;
          f.fromX = f.x;
          f.fromZ = f.z;
          f.fromYaw = f.yaw;
        }
        if (f.step < 1) {
          f.step = Math.min(1, f.step + dt / STEP_TIME);
          const u = smoothstep(0, 1, f.step);
          f.x = lerp(f.fromX, a.x, u);
          f.z = lerp(f.fromZ, a.z, u);
          f.yaw = f.fromYaw + wrapAngle(yaw - f.fromYaw) * u;
          a.y += Math.sin(Math.PI * f.step) * 0.06 * this.k;
        }
        a.x = f.x;
        a.z = f.z;
        heels[i]!.premultiply(T.q.setFromAxisAngle(UP, wrapAngle(f.yaw - yaw)));
        moved = true;
      } else if (this.standing) {
        // Off again: what is left of where it stood goes in the first of the stride.
        f.fromX = f.x - a.x;
        f.fromZ = f.z - a.z;
        f.step = 0;
      }
      if (!hold) this.pin(f, i, a, act, dt);
      else f.down = false;
      if (!hold && f.step < 1) {
        f.step = Math.min(1, f.step + dt / 0.22);
        const w = 1 - smoothstep(0, 1, f.step);
        a.x += f.fromX * w;
        a.z += f.fromZ * w;
        moved = true;
      }
      if (g) {
        // Over the ground under the ball and the heel, whichever is higher: quickly while it is in the air, not at a jump.
        T.a.set(0, 0, 0.11 * this.k).applyQuaternion(T.q.copy(heels[i]!).multiply(this.rig.restInv[LEGS[i]! + 2]!));
        const want = clamp(Math.max(g(a.x, a.z), g(a.x + T.a.x, a.z + T.a.z)) - act.y, -0.35, 0.35);
        f.lift = this.moved ? want : damp(f.lift, want, 20, dt);
        if (Math.abs(f.lift) > 0.002) {
          // (What his body still has to come up or down by is not his feet's.)
          a.y += f.lift;
          moved = true;
        }
        if (this.step !== 0) a.y -= this.step;
      }
    });
    this.standing = hold;
    return moved;
  }

  /** His feet as far apart as he has them, and reaching as far as his stride goes. */
  private strides(act: Act): boolean {
    const m = this.manner;
    const e = lerp(1, this.reachOf, this.walk);
    if (m === PLAIN && Math.abs(e - 1) < 0.01) return false;
    const root = this.p[PELVIS]!;
    const yaw = act.yaw + this.hipTurn;
    const [n, c] = [Math.sin(yaw), Math.cos(yaw)];
    const on = (1 - this.stance) * (1 - this.air);
    const ankle = this.rig.ankle * this.k;
    ankles.forEach((a, i) => {
      const s = ((a.x - root.x) * n + (a.z - root.z) * c) * (e - 1);
      const side = (i ? -1 : 1) * m.wide * this.k * on;
      a.x += n * s + c * side;
      a.z += c * s - n * side;
      const up = a.y - act.y - ankle;
      if (up > 0 && e < 1) a.y -= up * (1 - e) * 0.7;
      if (m.splay) heels[i]!.premultiply(T.q.setFromAxisAngle(UP, (i ? -1 : 1) * m.splay * on));
    });
    return true;
  }

  /**
   * The ball of a foot stays where it came down till it leaves the ground, however his pace changes meanwhile; what the
   * stride has gone on by then is made up in the air.
   */
  private pin(f: Foot, i: number, a: THREE.Vector3, act: Act, dt: number): void {
    const { rig, k } = this;
    const r = LEGS[i]!;
    const ball = T.a.copy(rig.offset[r + 3]!).multiplyScalar(k).applyQuaternion(heels[i]!).add(a);
    const down = !this.moved && ball.y - act.y - this.step < rig.restP[r + 3]!.y * k + (f.down ? 0.03 : 0.016) * k;
    if (down && !f.down) {
      f.pinX = ball.x + f.slipX;
      f.pinZ = ball.z + f.slipZ;
    }
    f.down = down;
    if (down) {
      f.slipX = f.pinX - ball.x;
      f.slipZ = f.pinZ - ball.z;
      const far = Math.hypot(f.slipX, f.slipZ);
      if (far > SLIP * k) {
        f.slipX *= (SLIP * k) / far;
        f.slipZ *= (SLIP * k) / far;
        f.pinX = ball.x + f.slipX;
        f.pinZ = ball.z + f.slipZ;
      }
    } else {
      const left = this.moved ? 0 : Math.exp(-16 * dt);
      f.slipX *= left;
      f.slipZ *= left;
    }
    a.x += f.slipX;
    a.z += f.slipZ;
  }

  /** Whether he is off the ground, by what his height does; coming down he sinks into his knees, the further the harder. */
  private flight(act: Act, dt: number, fresh: boolean): void {
    const g = this.sunk;
    const off = !act.grounded && !act.aboard && !act.steps && act.mode === 'move' && act.sit <= 0;
    if (fresh || this.moved || dt <= 0) {
      this.air = off && fresh ? 1 : this.moved ? 0 : this.air;
      this.vy = this.flew = g.at = g.v = 0;
      return;
    }
    if (off) {
      this.vy = damp(this.vy, clamp((act.y - this.y) / dt, -14, 9), 30, dt);
      this.flew += dt;
    } else {
      // (A step off a kerb is no jump.)
      if (this.flew > 0.16 && this.vy < -1) g.v = Math.max(g.v, 0.35 + 2.4 * Math.min(1, -this.vy / HARD_LANDING) ** 1.5);
      this.flew = this.vy = 0;
    }
    this.air = damp(this.air, off && this.flew > 0.05 ? 1 : 0, off ? 13 : 20, dt);
    for (let t = Math.min(dt, 0.05); t > 1e-6; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      g.v += (-130 * g.at - 17 * g.v) * h;
      g.at = Math.max(0, g.at + g.v * h);
    }
  }

  /** In the air: the legs under him as he goes up, one ahead when he was running, out for the ground as he comes down, and his arms out. */
  private aloft(act: Act): void {
    const { q, p, rig, k } = this;
    chain(rig, k, q, p);
    const w = this.air;
    const yaw = act.yaw + this.hipTurn;
    const [n, c] = [Math.sin(yaw), Math.cos(yaw)];
    const run = smoothstep(1, 4, this.speed / k);
    const falls = smoothstep(1.5, -4, this.vy);
    const long = (rig.length.get(LEGS[0])! + rig.length.get(LEGS[0] + 1)!) * k;
    const first = this.phase < 0.25 || this.phase >= 0.75 ? 0 : 1;
    LEGS.forEach((r, i) => {
      const hip = p[r]!;
      const lead = i === first ? 1 : 0;
      const ahead = lerp(lerp(0.1 + 0.12 * lead, lead ? 0.52 : -0.5, run), lerp(0.16 + 0.08 * lead, lead ? 0.5 : -0.1, run), falls) * long;
      const down = lerp(lerp(0.8 - 0.06 * lead, lead ? 0.68 : 0.66, run), lerp(0.93, lead ? 0.86 : 0.84, run), falls) * long;
      const a = ankles[i]!;
      const side = (i ? -1 : 1) * 0.03 * k;
      T.a.set(hip.x + n * ahead + c * side, hip.y - down, hip.z + c * ahead - n * side);
      a.lerp(T.a, w);
      a.y = Math.max(a.y, act.y + rig.ankle * k * 0.9);
      // Toes down behind him, up again for the ground.
      const point = lerp(lerp(0.5, lead ? 0.15 : 1.0, run), lerp(0.12, lead ? -0.2 : 0.55, run), falls);
      const flat = T.q.setFromAxisAngle(UP, yaw).multiply(T.r.setFromAxisAngle(T.b.set(1, 0, 0), point)).multiply(rig.restQ[r + 2]!);
      heels[i]!.slerp(flat, w);
    });
    const free = w * (1 - this.aim) * (1 - this.brace);
    if (free > 0.01) ARMS.forEach((r, i) => {
      const sg = i ? -1 : 1;
      const out = T.a.set(n, 0, c);
      const swing = i === first ? -1 : 1;
      const turn = T.q.setFromAxisAngle(out, sg * (0.42 + 0.4 * falls) * free);
      const fore = T.r.setFromAxisAngle(T.b.set(c, 0, -n), -(0.25 + 0.45 * run * swing) * free);
      for (let b = 0; b < 3; b++) q[r + b]!.premultiply(fore).premultiply(turn);
      q[r + 1]!.premultiply(T.s.setFromAxisAngle(T.b.set(c, 0, -n), -0.5 * free));
      q[r + 2]!.premultiply(T.s);
    });
  }

  /** The blow's bend, sprung back. */
  private sway(dt: number): void {
    const b = this.bent;
    if (Math.abs(b.x) + Math.abs(b.z) + Math.abs(b.vx) + Math.abs(b.vz) + Math.abs(b.turn) + Math.abs(b.vt) < 1e-3) return;
    const w = b.spring;
    for (let t = Math.min(dt, 0.05); t > 0; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      b.vx += (-w * w * b.x - 1.5 * w * b.vx) * h;
      b.vz += (-w * w * b.z - 1.5 * w * b.vz) * h;
      b.vt += (-w * w * b.turn - 1.5 * w * b.vt) * h;
      b.x += b.vx * h;
      b.z += b.vz * h;
      b.turn += b.vt * h;
    }
    const a = Math.min(0.75, Math.hypot(b.x, b.z));
    // Tipped the way he is pushed: about the level line square to it.
    const axis = T.a.set(b.z, 0, -b.x);
    if (axis.lengthSq() > 1e-10) axis.normalize();
    else axis.set(1, 0, 0);
    for (const [i, share] of ABOVE) {
      const s = i === HEAD ? b.head : i === NECK ? (1 + b.head) / 2 : share;
      this.q[i]!.premultiply(T.q.setFromAxisAngle(UP, b.turn * share)).premultiply(T.r.setFromAxisAngle(axis, a * s));
    }
  }

  // ---------------------------------------------------------------------------
  // Head and face

  private head(act: Act, dt: number, mode: Mode, time: number): void {
    const { q, p, rig, k } = this;
    // In a talk nobody holds his head still: it dips as he says something, sways and tilts, and who listens nods.
    let [dip, sway, tilt] = [0, 0, 0];
    const talks = mode === 'talk' || act.speaks > 0;
    if (talks || mode === 'listen') {
      const own = hash(this.id, 25) * 9;
      sway = 0.05 * Math.sin(time * 0.83 + own) + 0.03 * Math.sin(time * 1.9 + own * 2);
      tilt = 0.05 * Math.sin(time * 0.57 + own * 3);
      sway += 0.16 * this.lookAside(time, talks);
      if (talks) {
        // (By the loudness of what he says, or in the rhythm of talk with nothing to hear.)
        dip = act.speaks > 0 ? (0.13 + 0.1 * act.anger) * this.mien.open : 0.05 * Math.max(0, Math.sin(time * 4.3 + own));
      } else {
        const n = time / 2.9 + own;
        const u = (n % 1) * 2.9;
        // (An angry man shakes it.)
        if (act.anger > 0.2) sway += u < 1.2 ? 0.34 * Math.sin((u / 1.2) * 6 * Math.PI) * Math.sin((u / 1.2) * Math.PI) : 0;
        else if (hash(this.id, Math.floor(n) + 63) < 0.5 && u < 0.9) dip = 0.12 * Math.sin((u / 0.9) * 2 * Math.PI) ** 2;
      }
    }
    if (this.gaze > 0.01) {
      // Where he looks, against the way his chest faces.
      const chest = this.chestTurn(T.high);
      const d = T.a.copy(act.look).applyQuaternion(T.q.copy(chest).invert());
      const yaw = clamp(Math.atan2(d.x, d.z), -1.25, 1.25);
      const pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.8, 0.8);
      const quick = this.aim > 0.5 ? 18 : 7;
      this.lookYaw = damp(this.lookYaw, yaw + sway, quick, dt);
      this.lookPitch = damp(this.lookPitch, pitch - dip, quick + (dip > 0 ? 5 : 0), dt);
      this.lookTilt = damp(this.lookTilt, tilt, quick, dt);
      T.e1.set(-this.lookPitch, this.lookYaw, this.cheek * 0.22 + this.lookTilt, 'YXZ');
      const to = T.full.copy(chest).multiply(T.q.setFromEuler(T.e1));
      const mid = T.low.copy(chest).slerp(to, 0.45);
      q[NECK]!.slerp(T.q.copy(mid).multiply(rig.restQ[NECK]!), this.gaze);
      q[HEAD]!.slerp(T.q.copy(to).multiply(rig.restQ[HEAD]!), this.gaze * (mode === 'move' ? 1 : 0.8));
      // (Looking at a man does not hold his head still when he is hit by him: it goes back further than the chest.)
      const b = this.bent;
      const tip = Math.min(0.75, Math.hypot(b.x, b.z)) * (b.head - 1) * this.gaze;
      if (tip > 1e-3) {
        const axis = T.a.set(b.z, 0, -b.x).normalize();
        q[NECK]!.premultiply(T.q.setFromAxisAngle(axis, tip * 0.5));
        q[HEAD]!.premultiply(T.q.setFromAxisAngle(axis, tip));
      }
      p[HEAD]!.copy(rig.offset[HEAD]!).multiplyScalar(k).applyQuaternion(q[NECK]!).add(p[NECK]!);
    }
    if (this.cheek > 0.01) {
      // His cheek down to the stock: the neck bent until his right eye comes over it, as far as it goes.
      const turn = this.headTurn(T.high);
      const eye = T.b.copy(rig.eyes).multiplyScalar(k);
      eye.x -= 0.032 * k;
      eye.applyQuaternion(turn).add(p[HEAD]!);
      const a = T.a.subVectors(eye, p[NECK]!).normalize();
      const b = T.c.subVectors(act.sight, p[NECK]!).normalize();
      T.q.setFromUnitVectors(a, b);
      const angle = 2 * Math.acos(clamp(Math.abs(T.q.w), 0, 1));
      const w = this.cheek * Math.min(1, 0.55 / Math.max(1e-3, angle));
      q[NECK]!.premultiply(T.r.identity().slerp(T.q, w));
      p[HEAD]!.copy(rig.offset[HEAD]!).multiplyScalar(k).applyQuaternion(q[NECK]!).add(p[NECK]!);
    }
  }

  /**
   * Nobody looks another in the eye all through a talk: -1 or 1 while he looks aside, 0 while he does not. For his words
   * now and then as he speaks, less often as he listens.
   */
  private lookAside(time: number, talks: boolean): number {
    const n = Math.floor(time / 1.15 + hash(this.id, 27) * 9);
    if (hash(this.id, n + 57) >= (talks ? 0.3 : 0.14)) return 0;
    return hash(this.id, n + 91) < 0.5 ? -1 : 1;
  }

  private face(act: Act, dt: number, time: number, mode: Mode): void {
    const e = this.eyes;
    if (!act.near) return;
    const limp = mode === 'fall' && this.doll !== null && act.aim < 0;
    let yaw = 0;
    let pitch = 0;
    if (this.gaze > 0.2 && !limp) {
      const d = T.a.copy(act.look).applyQuaternion(this.headTurn(T.q).invert());
      yaw = clamp(Math.atan2(d.x, d.z), -0.5, 0.5);
      pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.3, 0.3);
      // From one eye of the other's to the other and his mouth, and aside; the lids go down as they leave him and come back.
      const n = Math.floor(time * 1.3 + hash(this.id, 23) * 10);
      yaw += (hash(this.id, n) - 0.5) * 0.07;
      pitch += (hash(this.id, n + 31) - 0.6) * 0.05;
      const talks = mode === 'talk' || act.speaks > 0;
      const aside = talks || mode === 'listen' ? this.lookAside(time, talks) : 0;
      if (aside !== this.aside && this.blinkAt > 0.2) this.blinkAt = 0;
      this.aside = aside;
      if (aside) {
        yaw = clamp(yaw + 0.38 * aside, -0.5, 0.5);
        pitch += talks ? 0.08 : -0.1;
      }
    } else if (!limp) {
      // Looking about: from one thing to the next, a second or so on each.
      const n = Math.floor(time * 0.7 + hash(this.id, 21) * 10);
      yaw = (hash(this.id, n) - 0.5) * 0.5;
      pitch = (hash(this.id, n + 77) - 0.6) * 0.16;
    }
    e.yaw = damp(e.yaw, yaw, 30, dt);
    e.pitch = damp(e.pitch, pitch, 30, dt);
    this.blinkAt -= dt;
    if (this.blinkAt < -0.16) this.blinkAt = 1.4 + 4 * hash(this.id, Math.floor(time * 10));
    const shut = this.blinkAt < 0 ? Math.sin((-this.blinkAt / 0.16) * Math.PI) : 0;
    const hurt = this.blow.time >= 0 && this.blow.time < 0.35 ? 1 - this.blow.time / 0.35 : 0;
    e.blink = limp ? 0.75 : Math.max(shut, hurt * 0.8);
    const talk = act.speaks > 0 ? 0 : mode === 'talk' || this.phone > 0.6 ? Math.max(0, Math.sin(time * 11 + this.id) * Math.sin(time * 4.3 + this.id * 2)) * 0.35 : 0;
    if (!act.close) {
      e.wide = 0;
      e.jaw = damp(e.jaw, limp ? 0.3 : Math.max(hurt * 0.8, act.panic ? 0.45 : 0, talk), 16, dt);
      return;
    }
    // What he feels comes over his face in a tenth of a second and goes in a second.
    const m = this.mien;
    for (const f of ['anger', 'fear', 'smile', 'brow'] as const) m[f] = damp(m[f], limp ? 0 : act[f], act[f] > m[f] ? 14 : 3, dt);
    this.pain = damp(this.pain, limp ? 0 : hurt > 0 ? 1 : mode === 'fall' ? 0.7 : 0, hurt > 0 ? 30 : 2.5, dt);
    const says = act.speaks > 0;
    m.open = damp(m.open, says ? act.open : talk * 1.6, 26, dt);
    m.wide = damp(m.wide, says ? act.wide : talk > 0 ? Math.sin(time * 6.1 + this.id) * 0.5 : 0, 18, dt);
    const { open, wide, anger, fear, smile, brow } = m;
    const pain = this.pain;
    e.wide = fear * (1 - pain);
    if (!limp) e.blink = Math.max(shut, hurt * 0.8, 0.22 * anger, 0.55 * pain, 0.12 * smile);
    e.jaw = limp ? damp(e.jaw, 0.3, 16, dt) : Math.min(1, Math.max(0.42 * open, 0.4 * fear, 0.5 * pain, 0.1 * anger));
    // Lips, corners, brows (inner, outer) and cheeks: mm of shift, the left side's, mirrored for the right.
    const round = Math.max(0, -wide);
    const spread = Math.max(0, wide);
    const w = Math.max(open, Math.abs(wide) * 0.6);
    const lip = this.soft;
    lip[0]!.set(0, 2.5 * open + 2.6 * pain + 1.2 * anger + 0.8 * smile, 2.6 * round * w);
    lip[1]!.set(0, -1.4 * open * (1 - round) - 1.2 * pain - 1.4 * fear, 2.8 * round * w - 0.5 * anger);
    const x = 3.2 * spread * w - 5 * round * w + 5.2 * smile + 3 * fear + 3 * pain - 1.2 * anger;
    const y = -3.4 * e.jaw + 4.8 * smile - 2.2 * fear - 2.2 * anger + 0.6 * pain;
    const iy = 4.2 * fear - 4.6 * anger - 3.4 * pain + 0.8 * smile + 1.4 * open + 3.2 * brow;
    const ix = -1.8 * anger - 1.4 * pain - 0.8 * fear;
    const oy = 1.2 * fear + 1.2 * anger - 2 * pain + 0.8 * smile + 1.4 * open + 3.6 * brow;
    const cy = 3.4 * smile + 3 * pain + 0.8 * anger;
    for (const s of [0, 1] as const) {
      const g = s ? -1 : 1;
      lip[2 + s]!.set(g * x, y, 2 * round * w - 1.6 * (spread * w + smile));
      lip[4 + s]!.set(g * ix, iy, 0);
      lip[6 + s]!.set(0, oy, 0);
      lip[8 + s]!.set(g * 0.6 * smile, cy, 1.2 * smile);
    }
    for (const v of lip) v.multiplyScalar(0.001);
  }

  // ---------------------------------------------------------------------------
  // Down

  private fall(act: Act, dt: number, solid: Solid | null, fell: boolean, fresh: boolean): void {
    const { q, p, rig, k } = this;
    if (!solid) return;
    if (!this.doll || fell) {
      if (fresh || !this.doll) {
        if (fresh) {
          // First seen down: he lies as he would have fallen.
          this.mode = 'fall';
          const m: Mode = 'move';
          this.motion({ ...act, vx: 0, vz: 0 }, m, 0, 0);
          chain(rig, k, q, p);
        }
        this.doll = new Ragdoll();
      }
      const d = this.doll;
      const b = this.blow;
      const recent = !fresh && b.time >= 0 && b.time < 0.25;
      // Knocked down by a fist he is not thrown: his knees go, he sits down on it and then goes over.
      const felled = recent && b.kind === 'melee';
      const on = felled ? 0.55 : 1;
      d.start(rig, k, q, p, fresh ? [] : this.was, fresh ? 0 : this.wasDt, act.vx * on, act.grounded || felled ? 0 : 2.2, act.vz * on);
      const x = recent ? b.x : Math.sin(act.yaw) * (hash(this.id, 31) < 0.6 ? -1 : 1);
      const z = recent ? b.z : Math.cos(act.yaw) * (hash(this.id, 31) < 0.6 ? -1 : 1);
      if (recent && b.kind === 'vehicle') {
        // A car takes his legs from under him; the rest of him comes after, over the bonnet.
        d.shove(x, 0.35, z, (i) => (i >= 8 ? 3.2 : i < 2 ? -2.6 : -1));
      } else if (recent && b.kind === 'explosion') d.shove(x, 0.8, z, (i) => (i < 8 ? 3.4 : 2.4));
      else {
        const f = felled ? 0.9 + 0.5 * b.force : recent ? 1.1 + 1.5 * b.force : 0.9;
        const high = b.zone === 'head' && recent;
        d.shove(x, 0, z, (i) => f * (i === 1 ? (high ? 2.6 : 1.3) : i === 0 ? 1.4 : i === 2 || i === 5 ? 1.2 : i === 8 || i === 12 ? 0.5 : i === 9 || i === 13 ? 0 : 0.3));
        // Turned a little by it, and his knees going.
        const side = hash(this.id, 37) < 0.5 ? 1 : -1;
        if (felled) d.shove(x, -1, z, (i) => (i === 8 || i === 12 ? 1.1 : i === 10 || i === 14 ? -0.4 : 0));
        const [fx, fz] = [Math.sin(act.yaw), Math.cos(act.yaw)];
        d.shove(fx, 0, fz, (i) => (i === (side > 0 ? 9 : 13) ? 2.6 : i === (side > 0 ? 13 : 9) ? 1.4 : 0));
        d.shove(0, -1, 0, (i) => (i === 8 || i === 12 ? 1.6 : i < 8 ? 0.6 : 0));
        d.shove(z * side, 0, -x * side, (i) => (i === 2 ? 0.8 : i === 5 ? -0.8 : i === 1 ? 0.4 : 0));
      }
      if (fresh) for (let t = 0; t < 2.6; t += 1 / 40) d.step(1 / 40, solid, act.x, act.z, true);
    }
    this.doll.step(dt, solid, act.x, act.z, true);
    this.doll.pose(rig, k, q, p);
  }

  // ---------------------------------------------------------------------------
  // Arms

  /**
   * Brings the wrist of arm `side` (0 left) to `wrist`, the elbow towards the direction `pole`, and turns the hand as
   * `hand` (its frame, rig.ts handFrame) or lets it go on along the forearm. `w` how much of it.
   */
  reach(side: 0 | 1, wrist: THREE.Vector3, pole: THREE.Vector3, hand: THREE.Quaternion | null, w = 1): void {
    const { q, p, rig, k } = this;
    const r = ARMS[side];
    const sh = p[r]!;
    const at = T.t.copy(wrist);
    if (w < 1) at.lerpVectors(p[r + 2]!, wrist, w);
    // A long reach takes the shoulder with it.
    const far = T.a.subVectors(at, sh);
    const l = (rig.length.get(r)! + rig.length.get(r + 1)!) * k;
    const over = far.length() / l - 0.86;
    if (over > 0) {
      const cl = CLAVICLES[side];
      const arm = T.b.subVectors(sh, p[cl]!);
      const to = T.c.copy(arm).addScaledVector(far.normalize(), Math.min(0.09, over * l) * 1);
      const t = T.q.setFromUnitVectors(arm.normalize(), to.normalize());
      q[cl]!.premultiply(t);
      sh.copy(rig.offset[r]!).multiplyScalar(k).applyQuaternion(q[cl]!).add(p[cl]!);
    }
    middle(sh, at, pole, rig.length.get(r)! * k, rig.length.get(r + 1)! * k, T.mid, T.hinge);
    const upper = limbFrame(T.u.subVectors(T.mid, sh), T.hinge, T.r).multiply(rig.limb.get(r)!);
    const f = T.f.subVectors(at, T.mid).normalize();
    const lower = limbFrame(f, T.hinge, T.s);
    const free = T.t2.copy(lower).multiply(rig.limb.get(r + 2)!);
    lower.multiply(rig.limb.get(r + 1)!);
    if (hand) {
      wristQ.copy(hand).multiply(rig.hands[side]!.toBone);
      // The forearm turns over with the hand, most of the way: nobody's wrist twists by itself.
      const roll = clamp(twistOf(T.q.copy(wristQ).multiply(T.full.copy(free).invert()), f), -2.4, 2.4);
      lower.premultiply(T.q.setFromAxisAngle(f, roll * 0.6));
      upper.premultiply(T.q.setFromAxisAngle(T.u.normalize(), roll * 0.08));
    } else wristQ.copy(free);
    if (w >= 1) {
      q[r]!.copy(upper);
      q[r + 1]!.copy(lower);
      q[r + 2]!.copy(wristQ);
    } else {
      q[r]!.slerp(upper, w);
      q[r + 1]!.slerp(lower, w);
      q[r + 2]!.slerp(wristQ, w);
    }
    p[r + 1]!.copy(rig.offset[r + 1]!).multiplyScalar(k).applyQuaternion(q[r]!).add(sh);
    p[r + 2]!.copy(rig.offset[r + 2]!).multiplyScalar(k).applyQuaternion(q[r + 1]!).add(p[r + 1]!);
  }

  /** The hand `side` closed as `grip` on a thing whose frame is `m`. */
  hold(side: 0 | 1, m: THREE.Matrix4, grip: Grip, pole: THREE.Vector3, w = 1): void {
    const at = T.e.copy(grip.wrist).applyMatrix4(m);
    const turn = T.yaw.setFromRotationMatrix(m).multiply(grip.q);
    this.fingers(side, grip.pose);
    this.reach(side, at, pole, turn, w);
  }

  /** Where a thing held as `grip` in hand `side` is, by the hand as posed. */
  carried(side: 0 | 1, grip: Grip, out: THREE.Matrix4): THREE.Matrix4 {
    const r = ARMS[side] + 2;
    const frame = T.q.copy(this.q[r]!).multiply(T.r.copy(this.rig.hands[side]!.toBone).invert());
    const turn = frame.multiply(T.s.copy(grip.q).invert());
    const at = T.a.copy(grip.wrist).applyQuaternion(turn).negate().add(this.p[r]!);
    return out.makeRotationFromQuaternion(turn).setPosition(at);
  }

  /** Hand `side` `up` m higher, turned as it is, the elbow where it bends now. */
  raise(side: 0 | 1, up: number): void {
    const r = ARMS[side];
    const wrist = T.lift.copy(this.p[r + 2]!);
    const pole = T.bend.addVectors(this.p[r]!, wrist).multiplyScalar(-0.5).add(this.p[r + 1]!);
    wrist.y += up;
    this.reach(side, wrist, pole, T.held.copy(this.q[r + 2]!).multiply(T.r.copy(this.rig.hands[side]!.toBone).invert()));
  }

  /** Between his lips. */
  lips(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.rig.eyes).add(T.b.set(0, -0.068, 0.012)).multiplyScalar(this.k).applyQuaternion(this.headTurn(T.q)).add(this.p[HEAD]!);
  }

  fingers(side: 0 | 1, pose: HandPose): void {
    this.hands[side]!.next = pose;
  }
}
