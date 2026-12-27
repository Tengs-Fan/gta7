// The Soundline double-ender. One hull shuttles all day, with a call on
// each side of Les Collines. Times are simulation seconds, distances metres.
import { wrapAngle } from '../core/math';
import { CITY_SEED, WATER_Y } from './constants';
import { frameAt, toWorld } from './frame';
import type { CityLayout } from './layout';
import { motionAxis } from './westwind';

export function hasSoundline(layout: CityLayout): boolean {
  return layout.plan.name === 'lakefront' && layout.seed === CITY_SEED;
}

/** Origin at the waterline amidships, +z out from shore. */
function stop(name: string, x: number, z: number, rot: number) {
  const frame = frameAt(0, 0, x, z, rot);
  return { name, x, z, frame };
}

export const COASTAL_STOPS = [
  stop('Seaview', -197, 568.8, 0),
  stop('Les Collines', -1896, 648, 0),
  stop('Tideglass', -3150, 302, Math.PI / 2),
] as const;

export const FERRY_DWELL = 22;
export const FERRY_RAMP = 3;
export const FERRY_DECK = 1.32;
export const FERRY_BOW = 8.65;

// Westbound time, x, z, velocity and acceleration. The first and last
// stretches run parallel to the wharves, so the bows clear the fenders.
export type Mark = readonly [number, number, number, number, number, number, number];
const sound: Mark[] = [
  [0, -197, 568.8, 0, 0, -0.78, 0],
  [9, -228, 568.8, -6.9, 0, -0.76, 0],
  [22, -373, 590, -15.1, 3.1, -0.35, 0.01],
  [43, -708, 650, -16.1, 2.0, 0, -0.064],
  [70, -1144, 688, -16.2, 0.3, 0, -0.085],
  [96, -1564, 672, -16.1, -1.21, 0, -0.052],
  [107, -1736, 655, -14.7, -1.2, 0.46, 0.07],
  [119, -1865, 648, -6.9, 0, 0.76, 0],
  [128, -1896, 648, 0, 0, 0.78, 0],
];
// Pass south of the disused crossing. Ease off outside the headland
// and follow the east bank of the channel up to Tideglass.
const narrows: Mark[] = [
  [0, -1896, 648, 0, 0, -0.62, 0],
  [8, -1916, 648, -5, 0, -0.55, 0],
  [18, -1982, 681, -8.8, 6.7, -0.53, 0.26],
  [32, -2164, 747, -15.8, 0.38, -0.22, -0.94],
  [52, -2488, 687, -16, -3.06, 0, 0.16],
  [74, -2844, 645, -16, -1.88, 0, -0.14],
  [87, -3034, 603, -12.7, -5.45, 0.45, -0.54],
  [99, -3119, 487, -1.2, -11.8, 0.67, 0.37],
  [110, -3118, 385, -0.69, -7.8, -0.61, 0.23],
  [120, -3145, 332, -2.19, -3.38, 0.42, 0.05],
  [126, -3150, 316, 0, -2.8, 0, 0.27],
  [136, -3150, 302, 0, 0, 0, 0.28],
];

function leg(from: number, to: number, track: Mark[]) {
  const length = track[track.length - 1]![0];
  const gate = from === 1 ? (to === 2 ? -3.3 : 3.3) : 0;
  const board = toWorld(COASTAL_STOPS[from]!.frame, gate, -8.6);
  return { from, to, track, gate, board, duration: length + 2 * FERRY_RAMP };
}

export const COASTAL_LEGS = [leg(0, 1, sound), leg(1, 2, narrows), leg(2, 1, narrows), leg(1, 0, sound)] as const;
const slot = (i: number) => COASTAL_LEGS[i]!.duration + FERRY_DWELL - 2 * FERRY_RAMP;
export const FERRY_PERIOD = 2 * (slot(0) + slot(1));

/** Phase at which the passenger boards. A short ramp movement at
 * either end of a ticket is part of the dwell, not extra travel time. */
export function boardingTime(index: number): number {
  let time = FERRY_DWELL - FERRY_RAMP;
  for (let i = 0; i < index; i++) time += slot(i);
  return time;
}

function berthed(at: number, back: boolean) {
  const { x, z } = COASTAL_STOPS[at]!;
  const heading = at === 2 ? (back ? 0 : Math.PI) : (back ? 1 : -1) * Math.PI / 2;
  return { x, y: WATER_Y, z, heading, speed: 0, heel: 0 };
}

/** Render the same wake and heading whether riding or watching from the bank. */
export function crossingAt(index: number, elapsed: number) {
  const { from, to, duration, track } = COASTAL_LEGS[index]!;
  const back = from > to;
  const t = (back ? duration - elapsed : elapsed) - FERRY_RAMP;
  const last = track[track.length - 1]!;
  if (t <= 0) return berthed(Math.min(from, to), back);
  if (t >= last[0]) return berthed(Math.max(from, to), back);
  return underWay(track, t, back) ?? berthed(elapsed < duration / 2 ? from : to, back);
}

/** A continuous position, tangent and heel between surveyed marks. The berth sets heading at rest. */
export function underWay(track: Mark[], t: number, back = false) {
  const direction = back ? -1 : 1;
  let i = 0;
  while (track[i + 1]![0] <= t) i++;
  const p = track[i]!, q = track[i + 1]!;
  const h = q[0] - p[0], dt = t - p[0];
  const [x, vx, ax] = motionAxis(dt, h, p[1], q[1], p[3], q[3], p[5], q[5]);
  const [z, vz, az] = motionAxis(dt, h, p[2], q[2], p[4], q[4], p[6], q[6]);
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-5) return null;
  const heading = wrapAngle(Math.atan2(direction * vx, direction * vz));
  const heel = (ax * vz - az * vx) / (speed * 9.81) * 0.22;
  return { x, y: WATER_Y, z, heading, speed, heel };
}

export type FerryPose = ReturnType<typeof crossingAt>;

export function soundlineAt(time: number) {
  let index = 0, t = ((time % FERRY_PERIOD) + FERRY_PERIOD) % FERRY_PERIOD;
  while (t >= slot(index)) t -= slot(index++);
  const elapsed = t - FERRY_DWELL + FERRY_RAMP;
  return { index, elapsed, pose: crossingAt(index, elapsed) };
}
