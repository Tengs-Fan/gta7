// The skeleton of a scanned person (Microsoft Rocketbox, exported by scripts/assets/people) and the arithmetic of posing
// it: where the bones rest, a limb brought to a place, and the frames bones are turned by.
//
// Everything is in the game's frame (metres, +y up, +z ahead, +x to the left). A pose is each bone's turn in the world;
// their places follow from the pelvis's.
import * as THREE from 'three';
import { clamp } from '../../core/math';

/** The bones a pose turns, parents first. */
export const BONES = [
  'Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'L Clavicle', 'L UpperArm', 'L Forearm', 'L Hand', 'R Clavicle', 'R UpperArm', 'R Forearm', 'R Hand',
  'L Thigh', 'L Calf', 'L Foot', 'L Toe0', 'R Thigh', 'R Calf', 'R Foot', 'R Toe0',
] as const;
/** The bones of a face seen close, all in the head's frame but for what a look, a blink or a shout does to them. */
export const FACE = ['LEye', 'REye', 'LEyeBlinkTop', 'REyeBlinkTop', 'LEyeBlinkBottom', 'REyeBlinkBottom', 'MJaw'] as const;
/** ...and its lips, brows and cheeks, which only shift a little: with the head, the lower lip with the jaw (Body.soft). */
export const SOFT = ['MUpperLip', 'MBottomLip', 'LMouthCorner', 'RMouthCorner', 'LInnerEyebrow', 'RInnerEyebrow', 'LOuterEyebrow', 'ROuterEyebrow', 'LCheek', 'RCheek'] as const;
/** The fingers, thumb first, three joints each, the left hand's then the right's: posed from a table (hands.ts). */
export const FINGERS = (['L', 'R'] as const).flatMap((s) => [0, 1, 2, 3, 4].flatMap((f) => ['', '1', '2'].map((j) => `${s} Finger${f}${j}`)));

export const N = BONES.length;
export const FACE_AT = N;
export const SOFT_AT = FACE_AT + FACE.length;
export const JAW_AT = SOFT_AT - 1;
export const FINGERS_AT = SOFT_AT + SOFT.length;
export const PER_HAND = FINGERS.length / 2;

export const PELVIS = 0;
export const SPINE = 1;
export const SPINE1 = 2;
export const CHEST = 3;
export const NECK = 4;
export const HEAD = 5;
/** The first bone of each arm (the upper arm, then the forearm and the hand) and leg (thigh, calf, foot, toes), left first. */
export const ARMS = [7, 11] as const;
export const LEGS = [14, 18] as const;
export const CLAVICLES = [6, 10] as const;

export const V = () => new THREE.Vector3();
export const Q = () => new THREE.Quaternion();
export const UP: Readonly<THREE.Vector3> = new THREE.Vector3(0, 1, 0);
export const LEFT: Readonly<THREE.Vector3> = new THREE.Vector3(1, 0, 0);

export interface RestBone {
  name: string;
  parent: number;
  q: number[];
  p: number[];
}

/** A hand at rest: its axes (along the fingers, towards the thumb, out of the palm), and the turn from them to its bone's. */
export interface HandRig {
  along: THREE.Vector3;
  thumb: THREE.Vector3;
  palm: THREE.Vector3;
  /** The turn of the frame (along, thumb, palm) at rest, inverted and taken on by the hand's own turn at rest. */
  toBone: THREE.Quaternion;
  /** Wrist to the knuckles (m). */
  length: number;
}

/** A body: where its bones rest, and what posing it needs worked out once. */
export interface Rig {
  parent: number[];
  /** Each bone's turn and place at rest, its inverse turn, and its place in its parent's frame. */
  restQ: THREE.Quaternion[];
  restInv: THREE.Quaternion[];
  restP: THREE.Vector3[];
  offset: THREE.Vector3[];
  /** For a limb's bone: from the limb's frame (limbFrame) to the bone's turn. */
  limb: Map<number, THREE.Quaternion>;
  length: Map<number, number>;
  hands: [HandRig, HandRig];
  hip: number;
  ankle: number;
  /** The middle of the eyes from the head's joint, at rest. */
  eyes: THREE.Vector3;
}

const T = { x: V(), y: V(), z: V(), a: V(), b: V(), c: V(), d: V(), m: new THREE.Matrix4(), q: Q(), r: Q(), s: Q() };

/** The turn whose x axis is nearest `x` and whose -y runs along `dir`. */
export function limbFrame(dir: THREE.Vector3, x: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const y = T.y.copy(dir).negate().normalize();
  const s = T.x.copy(x).addScaledVector(y, -x.dot(y));
  if (s.lengthSq() < 1e-8) s.set(0, 0, 1).addScaledVector(y, -y.z);
  s.normalize();
  T.z.crossVectors(s, y);
  return out.setFromRotationMatrix(T.m.makeBasis(s, y, T.z));
}

/** The turn of the frame whose x is `along`, whose y is nearest `thumb`, and whose z is theirs (out of a left palm, into a right one). */
export function handFrame(along: THREE.Vector3, thumb: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const x = T.x.copy(along).normalize();
  const y = T.y.copy(thumb).addScaledVector(x, -thumb.dot(x));
  if (y.lengthSq() < 1e-8) y.set(0, 1, 0).addScaledVector(x, -x.y);
  y.normalize();
  T.z.crossVectors(x, y);
  return out.setFromRotationMatrix(T.m.makeBasis(x, y, T.z));
}

/** The turn of a trunk (or a head) whose up is `up` and whose left is nearest `left`. */
export function trunkFrame(up: THREE.Vector3, left: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const y = T.y.copy(up).normalize();
  const x = T.x.copy(left).addScaledVector(y, -left.dot(y));
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0).addScaledVector(y, -y.x);
  x.normalize();
  T.z.crossVectors(x, y);
  return out.setFromRotationMatrix(T.m.makeBasis(x, y, T.z));
}

export function makeRig(rest: readonly RestBone[]): Rig {
  const restQ = rest.map((r) => new THREE.Quaternion().fromArray(r.q).normalize());
  const restP = rest.map((r) => new THREE.Vector3().fromArray(r.p));
  const restInv = restQ.map((q) => q.clone().invert());
  const parent = rest.map((r) => r.parent);
  const offset = rest.map((r, i) => (r.parent < 0 ? V() : restP[i]!.clone().sub(restP[r.parent]!).applyQuaternion(restInv[r.parent]!)));
  const limb = new Map<number, THREE.Quaternion>();
  const length = new Map<number, number>();
  const hinge = V();
  for (const root of [...ARMS, ...LEGS]) {
    // An elbow's hinge is square to the arm as it rests, a little bent; a knee's runs across the body.
    if (root < LEGS[0]) hinge.crossVectors(T.a.subVectors(restP[root + 1]!, restP[root]!), T.b.subVectors(restP[root + 2]!, restP[root + 1]!)).normalize();
    else hinge.copy(LEFT);
    for (const b of [root, root + 1]) {
      const dir = T.a.subVectors(restP[b + 1]!, restP[b]!);
      length.set(b, dir.length());
      limb.set(b, limbFrame(dir, hinge, Q()).invert().multiply(restQ[b]!));
    }
    // A hand left to itself goes on along its forearm.
    if (root < LEGS[0]) limb.set(root + 2, limbFrame(T.a.subVectors(restP[root + 2]!, restP[root + 1]!), hinge, Q()).invert().multiply(restQ[root + 2]!));
  }
  const hands = ([0, 1] as const).map((side) => {
    const wrist = restP[ARMS[side] + 2]!;
    const at = (f: number) => restP[FINGERS_AT + side * PER_HAND + f * 3]!;
    const mid = V();
    for (let f = 1; f < 5; f++) mid.add(at(f));
    const along = mid.multiplyScalar(0.25).sub(wrist);
    const len = along.length();
    along.divideScalar(len);
    const thumb = at(1).clone().sub(at(4));
    thumb.addScaledVector(along, -thumb.dot(along)).normalize();
    const palm = V().crossVectors(along, thumb).multiplyScalar(side ? -1 : 1);
    return { along, thumb, palm, length: len, toBone: handFrame(along, thumb, Q()).invert().multiply(restQ[ARMS[side] + 2]!) };
  }) as [HandRig, HandRig];
  const eyes = restP[FACE_AT]!.clone().add(restP[FACE_AT + 1]!).multiplyScalar(0.5).sub(restP[HEAD]!);
  return { parent, restQ, restInv, restP, offset, limb, length, hands, eyes, hip: restP[LEGS[0]]!.y, ankle: restP[LEGS[0] + 2]!.y };
}

/**
 * Where the middle joint of a two-bone limb from `a` towards `t` goes, bent towards the direction `pole`; `t` is drawn in
 * to its reach. `hinge` takes the joint's axis.
 */
export function middle(a: THREE.Vector3, t: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number, out: THREE.Vector3, hinge: THREE.Vector3): void {
  const d = T.a.subVectors(t, a);
  const reach = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.998);
  if (d.lengthSq() < 1e-10) d.set(0, -1, 0);
  d.normalize();
  t.copy(a).addScaledVector(d, reach);
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const p = T.b.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(d, -d.z);
  p.normalize();
  out.copy(a).addScaledVector(d, along).addScaledVector(p, off);
  hinge.crossVectors(p, d);
}

/** The part of `q` that turns about the unit axis `axis`. */
export function twistOf(q: THREE.Quaternion, axis: THREE.Vector3): number {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  let a = 2 * Math.atan2(d, q.w);
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Every bone's place, from bone `from` on, by their turns at height `k`. */
export function chain(rig: Rig, k: number, q: readonly THREE.Quaternion[], p: readonly THREE.Vector3[], from = 1): void {
  for (let b = from; b < N; b++) {
    const at = rig.parent[b]!;
    p[b]!.copy(rig.offset[b]!).multiplyScalar(k).applyQuaternion(q[at]!).add(p[at]!);
  }
}
