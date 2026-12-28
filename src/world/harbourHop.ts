// A local, single-ended passenger launch. The three legs form one continuous
// harbour circuit, independent of Soundline's intercity timetable.
import { FERRY_RAMP, underWay, type FerryPose, type Mark } from './coastalFerry';
import { WATER_Y } from './constants';
import { frameAt, toWorld } from './frame';

export const HOP_BOW = 3.56;
export const HOP_DECK = 1.24;
export const HOP_DWELL = 24;
export const HOP_HALF_WIDTH = 2.14;
export const HOP_HALF_LENGTH = 4.65;

// +z on the terminal frame faces out to sea. Align the side door with
// the stop, leaving the outer face of both piers free for private boats.
function stop(name: string, x: number, z: number, rot: number) {
  const frame = frameAt(0, 0, x, z, rot);
  const heading = rot - Math.PI / 2;
  const board = toWorld(frame, 0.55, -3.96);
  const exit = toWorld(frame, 0.55, -5.73);
  const post = toWorld(frame, -1.24, -3.85);
  return { name, x, z, heading, frame, board, exit, post };
}
export const HOP_STOPS = [
  stop('Cedar Pier', -3897.55, 68.54, 0),
  stop('Pilot Rock', -3915.55, 296.54, 0),
  stop('Rivet Yard', -3638.54, 634.45, -Math.PI / 2),
] as const;

function leg(from: number, to: number, track: Mark[]) {
  const duration = track[track.length - 1]![0] + 2 * FERRY_RAMP;
  return { from, to, track, duration, interval: duration + HOP_DWELL - 2 * FERRY_RAMP };
}

// Time, position, velocity and acceleration in the XZ plane. Swing clear
// of Cedar's floatplane on the way out and run south of the visitor berth.
export const HOP_LEGS = [
  leg(0, 1, [
    [0, -3897.55, 68.54, 0, 0, -0.69, 0],
    [5, -3905.8, 68.86, -3.03, 0.34, -0.42, 0.37],
    [10, -3919.5, 80.36, -1.47, 4.69, 0.81, 0.66],
    [15, -3917.37, 109, 2.18, 6.74, 0.49, 0.46],
    [23, -3889, 173, 4.04, 8.19, -0.17, -0.05],
    [31, -3868, 239, 0.62, 8.39, -0.7, -0.1],
    [37, -3876, 281, -4.1, 4.92, -0.56, -0.84],
    [42, -3901, 296.2, -4.61, 0.43, 0.56, -0.36],
    [48, -3915.55, 296.54, 0, 0, 0.54, 0],
  ]),
  // Turn into the channel just beyond the T-head. The cove here is
  // narrow, so make the turn at walking speed before opening up.
  leg(1, 2, [
    [0, -3915.55, 296.54, 0, 0, -0.55, 0],
    [4.7, -3921.18, 296.54, -1.94, 0, -0.03, 0.04],
    [9, -3926.16, 300.89, 0.4, 1.57, 0.71, -0.07],
    [14, -3916.38, 307.33, 3.2, 2.21, 0.49, 0.59],
    [24, -3868, 363, 5.57, 6.42, 0, 0.03],
    [48, -3742, 528, 5.54, 6.61, 0.07, 0],
    [65, -3667, 644, 3.85, 4.95, -0.06, -0.58],
    [72, -3645.12, 661.72, 2.72, -0.32, -0.08, -0.8],
    [77, -3638.66, 653.25, 0.19, -3.01, -0.17, -0.19],
    [80, -3638.54, 644, 0, -2.84, 0, 0.29],
    [87, -3638.54, 634.45, 0, 0, 0, 0.43],
  ]),
  // West of Kiln Point. Enter the harbour from the south and ease
  // west alongside the pier instead of crossing the moorings.
  leg(2, 0, [
    [0, -3638.54, 634.45, 0, 0, 0, -0.69],
    [6, -3639, 622.8, -0.48, -3.65, -0.32, -0.54],
    [17, -3679, 565, -6.1, -5.97, -0.12, -0.08],
    [31, -3750, 473, -2.49, -7.85, 0.28, -0.11],
    [44, -3771.5, 367, -1.8, -8.03, -0.08, 0],
    [59, -3809, 244, -2.96, -8.29, 0, 0],
    [73, -3845, 137, -1.61, -6.41, 0.04, 0.17],
    [81, -3854, 95, -0.91, -3.71, -0.1, 0.36],
    [87, -3864, 78, -2.76, -2.03, -0.43, 0.31],
    [93, -3884, 69, -2.77, -0.39, 0.17, 0.18],
    [98, -3893.07, 68.54, -1.80, 0, 0.36, 0],
    [103, -3897.55, 68.54, 0, 0, 0.35, 0],
  ]),
];

export function hopBoarding(index: number): number {
  let t = HOP_DWELL - FERRY_RAMP;
  for (let i = 0; i < index; i++) t += HOP_LEGS[i]!.interval;
  return t;
}
export const HOP_PERIOD = HOP_LEGS.reduce((t, leg) => t + leg.interval, 0);

export function hopCrossing(index: number, elapsed: number): FerryPose {
  const { track, from, to, duration } = HOP_LEGS[index]!;
  if (elapsed > FERRY_RAMP && elapsed < duration - FERRY_RAMP) {
    const p = underWay(track, elapsed - FERRY_RAMP);
    if (p) return p;
  }
  const { x, z, heading } = HOP_STOPS[elapsed < duration / 2 ? from : to]!;
  return { x, y: WATER_Y, z, heading, speed: 0, heel: 0 };
}

export function hopAt(time: number) {
  let index = 0, t = (time % HOP_PERIOD + HOP_PERIOD) % HOP_PERIOD;
  while (t >= HOP_LEGS[index]!.interval) t -= HOP_LEGS[index++]!.interval;
  const elapsed = t - HOP_DWELL + FERRY_RAMP;
  return { index, elapsed, pose: hopCrossing(index, elapsed), hop: true };
}
