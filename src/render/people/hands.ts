// How hands are held: the fingers' poses, worked out once for each body as a table the shader reads (a hand costs nothing
// a frame), and where each gun is gripped.
import * as THREE from 'three';
import { isGun, type WeaponId } from '../../sim/specs';
import { WEAPON_POINTS } from '../../sim/pose';
import { handFrame, ARMS, FINGERS, FINGERS_AT, PER_HAND, Q, V, type Rig } from './rig';

/** The poses in the table, by number. */
export const HAND = { relaxed: 0, open: 1, grip: 2, trigger: 3, fist: 4, forend: 5, phone: 6, text: 7, wheel: 8, smoke: 9, point: 10, leaf: 11, cup: 12 } as const;
export type HandPose = (typeof HAND)[keyof typeof HAND];
export const HAND_POSES = Object.keys(HAND).length;
/** Texels a body takes in the table: three rows of a matrix a finger joint a pose. */
export const HAND_TEXELS = HAND_POSES * FINGERS.length * 3;

/** Bends at the knuckle and the two joints past it (degrees) for each finger from the first, and the way each part of the thumb points: along the fingers, to the thumb's side, out of the palm. */
interface Shape {
  bend: ReadonlyArray<readonly [number, number, number]>;
  thumb: ReadonlyArray<readonly [number, number, number]>;
}
const all = (a: number, b: number, c: number) => [[a, b, c], [a + 2, b, c], [a + 4, b, c], [a + 5, b - 4, c]] as const;
const SHAPES: Partial<Record<keyof typeof HAND, Shape>> = {
  // Hanging: each finger a little more bent than the one before it, the thumb beside the first. (The motion capture's gloves splayed them.)
  relaxed: { bend: [[13, 24, 14], [18, 30, 18], [23, 34, 20], [28, 36, 22]], thumb: [[0.74, 0.52, 0.34], [0.89, 0.3, 0.3], [0.94, 0.12, 0.26]] },
  open: { bend: [[-4, 6, 4], [-2, 6, 4], [0, 8, 5], [2, 10, 6]], thumb: [[0.55, 0.75, 0.25], [0.7, 0.68, 0.15], [0.8, 0.6, 0.1]] },
  grip: { bend: all(52, 72, 42), thumb: [[0.7, 0.42, 0.58], [0.8, 0, 0.62], [0.72, -0.38, 0.5]] },
  trigger: { bend: [[22, 42, 26], [54, 74, 42], [58, 74, 42], [60, 70, 42]], thumb: [[0.72, 0.5, 0.5], [0.95, 0.12, 0.34], [0.97, -0.02, 0.18]] },
  fist: { bend: all(76, 96, 58), thumb: [[0.6, 0.3, 0.72], [0.7, -0.3, 0.7], [0.3, -0.85, 0.42]] },
  forend: { bend: all(38, 58, 40), thumb: [[0.72, 0.55, 0.42], [0.88, 0.22, 0.42], [0.93, -0.05, 0.35]] },
  point: { bend: [[4, 6, 4], [62, 80, 46], [66, 80, 46], [70, 76, 44]], thumb: [[0.7, 0.42, 0.58], [0.8, -0.2, 0.6], [0.6, -0.5, 0.5]] },
  // Three fingers laid along the back of the handset, the thumb and little finger around its sides.
  phone: { bend: [[-4, -9, 3], [1, -14, -2], [-1, -13, 0], [3, -5, 1]], thumb: [[0.52, 0.85, 0.03], [0.94, 0.23, 0.17], [0.98, -0.12, 0.32]] },
  // Round a paper cup, the fingers not closed.
  cup: { bend: all(34, 46, 26), thumb: [[0.66, 0.5, 0.56], [0.8, 0.1, 0.6], [0.82, -0.25, 0.5]] },
  // The first two fingers out, what is between them held there, the others and the thumb folded in.
  smoke: { bend: [[14, 12, 8], [18, 16, 10], [58, 66, 40], [64, 68, 40]], thumb: [[0.7, 0.5, 0.5], [0.86, 0.1, 0.5], [0.85, -0.2, 0.48]] },
  // Paper lying on the straight fingers, the thumb over its edge.
  leaf: { bend: [[-6, 3, 2], [-5, 3, 2], [-4, 3, 2], [-3, 4, 3]], thumb: [[0.62, 0.55, 0.55], [0.8, -0.15, 0.55], [0.85, -0.5, 0]] },
  wheel: { bend: all(44, 66, 40), thumb: [[0.68, 0.6, 0.4], [0.72, 0.5, 0.48], [0.75, 0.35, 0.55]] },
};

/**
 * Writes body `rig`'s hand poses into `out` at `at` (floats): for each pose and finger joint, three rows of the matrix
 * that carries a point of the hand at rest to where the pose has it, the hand itself still at rest. `captured` are poses
 * out of the motion capture: each joint's turn seen from its hand.
 */
export function writeHandPoses(rig: Rig, captured: Record<string, number[]>, out: Float32Array, at: number): void {
  const turn = Q();
  const q = Q();
  const axis = V();
  const dir = V();
  const p = V();
  const r = V();
  const v = V();
  const m = new THREE.Matrix4();
  for (const [name, pose] of Object.entries(HAND)) {
    const shape = SHAPES[name as keyof typeof HAND];
    const caught = captured[name] ?? captured.relaxed;
    for (let f = 0; f < FINGERS.length; f++) {
      const side = f < PER_HAND ? 0 : 1;
      const hand = rig.hands[side];
      const finger = Math.floor((f % PER_HAND) / 3);
      const joint = f % 3;
      const bone = FINGERS_AT + f;
      const rest = rig.restP[bone]!;
      if (joint === 0) p.copy(rest);
      else p.add(v.subVectors(rest, rig.restP[bone - 1]!).applyQuaternion(turn));
      // (`turn` is what this joint turns by from rest, all the joints before it with it.)
      if (!shape) {
        if (caught) turn.copy(rig.restQ[ARMS[side] + 2]!).multiply(q.fromArray(caught, f * 4)).multiply(rig.restInv[bone]!).normalize();
        else turn.identity();
      } else {
        const next = joint < 2 ? rig.restP[bone + 1]! : null;
        if (next) dir.subVectors(next, rest).normalize();
        if (finger === 0) {
          const [a, b, c] = shape.thumb[joint]!;
          v.set(0, 0, 0).addScaledVector(hand.along, a).addScaledVector(hand.thumb, b).addScaledVector(hand.palm, c).normalize();
          turn.setFromUnitVectors(dir, v);
        } else {
          const bend = shape.bend[finger - 1]!;
          let sum = 0;
          for (let j = 0; j <= joint; j++) sum += bend[j]!;
          axis.crossVectors(joint === 0 ? dir : hand.along, hand.palm).normalize();
          turn.setFromAxisAngle(axis, (sum * Math.PI) / 180);
        }
      }
      const e = m.makeRotationFromQuaternion(turn).elements;
      r.copy(rest).applyQuaternion(turn);
      const t = [p.x - r.x, p.y - r.y, p.z - r.z];
      let o = at + (pose * FINGERS.length + f) * 12;
      for (let i = 0; i < 3; i++) {
        out[o++] = e[i]!;
        out[o++] = e[4 + i]!;
        out[o++] = e[8 + i]!;
        out[o++] = t[i]!;
      }
    }
  }
}

/** How a hand holds something: the turn of its frame (rig.ts handFrame) in the thing's own, where in the thing's the wrist is, and the fingers. */
export interface Grip {
  q: THREE.Quaternion;
  wrist: THREE.Vector3;
  pose: HandPose;
}

/** From the wrist to what a closed hand holds: along the fingers, and out of the palm to the middle of a rod in it. */
export const GRASP = { along: 0.078, out: 0.03 } as const;

const PALM_OF = [1, -1] as const;

/**
 * The hand `side` (0 left) closed on the point `at`, its fingers' knuckles `along` and its thumb `thumb`, `deep` of the way
 * out of the palm to what it holds.
 */
export function gripAt(side: 0 | 1, at: THREE.Vector3, along: THREE.Vector3, thumb: THREE.Vector3, pose: HandPose, out: Grip = { q: Q(), wrist: V(), pose }, reach: number = GRASP.along, deep: number = GRASP.out): Grip {
  handFrame(along, thumb, out.q);
  out.pose = pose;
  out.wrist.set(-reach, 0, -deep * PALM_OF[side]).applyQuaternion(out.q).add(at);
  return out;
}

type Gun = Exclude<WeaponId, 'fists'>;

/** The right hand on the grip, the left under the barrel, and the left on the grip (out of a left-hand window). */
export interface GunGrips {
  right: Grip;
  left: Grip;
  port: Grip;
}

/** Each gun's grips, right hand's and left's, in the weapon frame (sim/pose.ts: x to the gun's left, y up, z ahead). */
const grips = new Map<string, GunGrips>();
/** How far the grips rake back (rad). */
const RAKE = 0.3;

export function gunGrips(gun: Gun): GunGrips {
  let g = grips.get(gun);
  if (!g) {
    const pts = WEAPON_POINTS[isGun(gun) ? gun : 'pistol'];
    const up = new THREE.Vector3(0, Math.cos(RAKE), Math.sin(RAKE));
    const v = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
    // The web of the hand high on the grip's back, the knuckles down its right side a little across it.
    const right = gripAt(1, v(pts.grip).add(new THREE.Vector3(0, 0.012, 0)), new THREE.Vector3(0.14, -0.12, 1), up, HAND.trigger, undefined, 0.074, 0.028);
    let left: Grip;
    if (gun === 'pistol') {
      // Round the fingers of the other hand from the left, the thumbs one over the other.
      left = gripAt(0, new THREE.Vector3(0.002, -0.07, 0.034), new THREE.Vector3(-0.42, -0.12, 0.9), up, HAND.forend, undefined, 0.074, 0.05);
    } else if (gun === 'rocket') {
      left = gripAt(0, v(pts.fore), new THREE.Vector3(-0.1, 0, 1), new THREE.Vector3(0, 1, 0), HAND.grip);
    } else {
      // Under the forend from the left, along it and across.
      const along = new THREE.Vector3(-0.62, 0.02, 0.78);
      const palm = new THREE.Vector3(-0.35, 1, 0);
      left = gripAt(0, v(pts.fore).add(new THREE.Vector3(0, 0.034, 0)), along, new THREE.Vector3().crossVectors(palm, along), HAND.forend, undefined, 0.07, 0.034);
    }
    const port = gripAt(0, v(pts.grip).add(new THREE.Vector3(0, 0.012, 0)), new THREE.Vector3(-0.14, -0.12, 1), up, HAND.trigger, undefined, 0.074, 0.028);
    g = { right, left, port };
    grips.set(gun, g);
  }
  return g;
}

/** A cigarette from its filter's end (the origin) to its lit one (+y), between the first two fingers of the right hand and out of the back of it. */
export const CIGARETTE = gripAt(1, new THREE.Vector3(0, 0.036, 0.0225), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), HAND.smoke, undefined, 0.132, 0.016);
export const CIGARETTE_LONG = 0.1;

const both = (make: (side: 0 | 1, inward: number) => Grip): readonly [Grip, Grip] => [make(0, -1), make(1, 1)];
const O = new THREE.Vector3();
/** Hands on a steering wheel's rim (its frame: x out from the hub, y up along the rim, z down the column), on handlebars (x along the bar, z ahead), and at rest on the thighs. */
export const WHEEL_GRIP = both((side, inward) => gripAt(side, O, new THREE.Vector3(inward * 0.4, 0.3, 0.9), new THREE.Vector3(0, 1, 0), HAND.wheel, undefined, 0.075, 0.024));
export const BAR_GRIP = both((side, inward) => gripAt(side, O, new THREE.Vector3(inward * 0.12, -0.4, 0.9), new THREE.Vector3(inward, 0, 0), HAND.grip, undefined, 0.072, 0.028));
export const LAP_GRIP = both((side, inward) => gripAt(side, O, new THREE.Vector3(inward * 0.45, -0.12, 0.9), new THREE.Vector3(inward, 0.15, 0), HAND.relaxed, undefined, 0.08, 0.02));
/** Flat on the sides of whoever sits ahead (x to his left, y up his back, z ahead). */
export const WAIST_GRIP = both((side, inward) => gripAt(side, O, new THREE.Vector3(inward * 0.8, -0.1, 0.58), new THREE.Vector3(0, 1, 0), HAND.relaxed, undefined, 0.085, 0.022));
