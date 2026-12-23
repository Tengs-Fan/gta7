// How someone sits on a motorbike: his hips on the seat, his back bent to the bars, hands closed on the grips, the balls
// of his feet on the pegs (or flat on a scooter's floorboard), a foot on the ground while it stands, and a passenger's
// hands at the rider's waist. In the bike's frame (x to its left, y up from the ground, z ahead); CrowdView.onBike draws it.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import type { BikeModel, BikeStyle } from '../bikeModels';

/** Where the ankle is over the sole of a flat foot, and how far the ball of the foot is ahead of it (m, height 1). */
export const ANKLE = 0.075;
export const BALL = 0.12;
/** The hip joints over the seat he sits on. */
const SIT = 0.085;

interface Posture {
  /** How far the chest leans ahead (rad), and how much of that is in the bend of his back. */
  readonly lean: number;
  readonly curl: number;
  /** The same tucked in at speed. */
  readonly fast: number;
  /** How far the toes point down on the peg (rad), and how far out the knees go. */
  readonly toes: number;
  readonly knees: number;
}

const POSTURES: Readonly<Record<BikeStyle, readonly [Posture, Posture]>> = {
  sport: [
    { lean: 0.98, curl: 0.42, fast: 0.16, toes: 0.28, knees: 0.12 },
    { lean: 0.6, curl: 0.28, fast: 0.2, toes: 0.2, knees: 0.3 },
  ],
  scooter: [
    { lean: 0.22, curl: 0.14, fast: 0.1, toes: 0, knees: 0.22 },
    { lean: 0.24, curl: 0.16, fast: 0.05, toes: 0.05, knees: 0.55 },
  ],
};

/** Standing with someone on it a bike leans this far to its left, onto his foot (rad), and he slides over by `over` and down by `down` to reach the ground (m), and sits up by `up` (rad). */
export const STILL: Readonly<Record<BikeStyle, { readonly lean: number; readonly over: number; readonly down: number; readonly up: number; readonly toes: number }>> = {
  sport: { lean: 0.31, over: 0.14, down: 0.07, up: 0.26, toes: 0.62 },
  scooter: { lean: 0.17, over: 0.06, down: 0.015, up: 0.06, toes: 0 },
};

export interface RidePose {
  readonly hip: THREE.Vector3;
  lean: number;
  curl: number;
  knees: number;
  /** The ankles (left, right) on the pegs, and how far the toes point down there. */
  readonly feet: readonly [THREE.Vector3, THREE.Vector3];
  toes: number;
}

export const makeRidePose = (): RidePose => ({ hip: new THREE.Vector3(), lean: 0, curl: 0, knees: 0, feet: [new THREE.Vector3(), new THREE.Vector3()], toes: 0 });

/** Someone of height `s` in seat `seat` of bike `m`, `still` (0..1) of the way to a foot on the ground, at `speed` m/s. */
export function ridePose(m: BikeModel, seat: number, s: number, still: number, speed: number, out: RidePose): RidePose {
  const i = seat > 0 ? 1 : 0;
  const p = POSTURES[m.style][i]!;
  const { hip, feet } = m.seats[i]!;
  const stop = STILL[m.style];
  // (A shorter rider slides further off the seat for the ground.)
  const less = Math.max(0, 1 - s);
  out.hip.set(i ? 0 : (stop.over + 1.4 * less) * still, m.seatTop[i]! + SIT * s - (i ? 0 : (stop.down + 0.5 * less) * still), hip.z);
  // (A shorter rider reaches further for the same bars.)
  out.lean = p.lean + p.fast * smoothstep(14, 34, speed) + (i ? 0 : 0.5 * (1 - s) - stop.up * still);
  out.curl = p.curl;
  out.knees = p.knees;
  out.toes = p.toes;
  const [sn, cs] = [Math.sin(p.toes), Math.cos(p.toes)];
  for (const k of [0, 1] as const) {
    const f = feet[k]!;
    // On the pegs he stands with the ball of the foot; a floorboard takes the whole of it.
    const board = m.style === 'scooter' && i === 0;
    const back = board ? 0.02 : BALL * cs - ANKLE * sn;
    out.feet[k]!.set(f.x, f.y + (ANKLE * cs + (board ? 0 : BALL * sn)) * s, f.z - back * s);
  }
  return out;
}

/** The ankle of the foot he has on the ground, in the bike's frame without its lean: under his hip, on the ball of it where the seat is high. */
export function footDown(m: BikeModel, pose: RidePose, s: number, spread: number, out: THREE.Vector3): THREE.Vector3 {
  const { lean, toes } = STILL[m.style];
  const x = (pose.hip.x + spread) * Math.cos(lean) + pose.hip.y * Math.sin(lean);
  return out.set(x + 0.03, (ANKLE * Math.cos(toes) + BALL * Math.sin(toes)) * s, pose.hip.z + 0.1);
}

/** Where in his own trunk's frame, up from his hips, a passenger takes hold of the rider: his waist, `side` +1 the left. */
export function waist(side: number, s: number, build: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(side * 0.145 * build, 0.17 * s, 0.075 * build);
}

/** Getting on: `u` 0 (beside it on his feet) to 1 (riding). Getting off is the same backwards. */
export interface Swing {
  /** Turned to face the way the bike does. */
  turned: number;
  /** His hips over to the seat, how much higher than between the two (m), and his bow over the bars as the leg goes round. */
  over: number;
  lift: number;
  bow: number;
  /** The foot nearer the bike, from the ground up to its peg. */
  stance: number;
  /** His hands on the bars: the one on his side, and the other. */
  near: number;
  far: number;
}

const bump = (u: number, a: number, b: number, c: number): number => smoothstep(a, b, u) * (1 - smoothstep(b, c, u));

/** `step`: up on the peg with the near foot first, as onto a horse, where the seat is too high to reach with a foot on the ground. */
export function swingAt(u: number, step: boolean, out: Swing): Swing {
  out.turned = smoothstep(0, 0.24, u);
  out.over = step ? smoothstep(0.14, 0.78, u) : smoothstep(0.12, 0.8, u);
  out.lift = (step ? 0.13 : 0.03) * bump(u, 0.24, 0.52, 0.84);
  out.bow = bump(u, 0.06, 0.46, 0.9);
  out.stance = step ? smoothstep(0.05, 0.24, u) : smoothstep(0.82, 1, u);
  out.near = smoothstep(0.04, 0.18, u);
  out.far = smoothstep(0.26, 0.46, u);
  return out;
}

/** The leg he swings over: when, and its ankle: out on his side of the bike, up from the ground (or over the tail), ahead of his hips (m). */
const OVER: ReadonlyArray<readonly [u: number, x: number, y: number, z: number, tail: 0 | 1]> = [
  [0.26, 0, 0, 0, 0],
  [0.38, 0.4, 0.62, -0.42, 0],
  [0.5, 0.16, 0.2, -0.56, 1],
  [0.6, -0.24, 0.16, -0.42, 1],
  [0.74, -0.34, -0.44, -0.3, 1],
];

/**
 * The swinging ankle at `u`: from the ground at `start`, back and up over the tail (`tail` its height) and down to `end`,
 * where he rides with it. x is out on the side he gets on from (`side`), z about his hips at `z`.
 */
export function swungFoot(u: number, side: number, z: number, tail: number, start: THREE.Vector3, end: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const n = OVER.length;
  const at = (i: number, a: 1 | 2 | 3): number => {
    if (i >= n) return a === 1 ? end.x * side : a === 2 ? end.y : end.z;
    if (i <= 0) return a === 1 ? start.x * side : a === 2 ? start.y : start.z;
    const k = OVER[i]!;
    return a === 2 ? k[2] + k[4] * tail : a === 3 ? z + k[3] : k[1];
  };
  const when = (i: number): number => (i >= n ? 0.94 : OVER[Math.max(0, i)]![0]);
  let i = 0;
  while (i < n - 1 && u > when(i + 1)) i++;
  const f = Math.min(1, Math.max(0, (u - when(i)) / (when(i + 1) - when(i))));
  const curve = (a: 1 | 2 | 3): number => {
    const [p0, p1, p2, p3] = [at(i - 1, a), at(i, a), at(i + 1, a), at(i + 2, a)];
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  };
  return out.set(side * curve(1), curve(2), curve(3));
}

/** Where he stands beside the bike (out from its middle, m), before and after. */
export const BESIDE = 0.52;
/** Too high a seat to swing over to from the ground. */
export const stepsUp = (m: BikeModel, seat: number): boolean => seat > 0 || m.seatTop[0] > 0.95;
