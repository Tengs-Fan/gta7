// Westwind Air's Lakefront passenger flight. Each pose depends only on the direction and elapsed time,
// so a camera can look ahead and skipping to the berth gives the same result as flying all the way.
import { DEG, smoothstep } from '../core/math';
import { CITY_SEED, WATER_Y } from './constants';
import type { CityLayout } from './layout';

/** Waterline centres on the north sides of the piers. Deck elevations are in world metres. */
export const WESTWIND = [
  { name: 'Azur Pier', x: 566, z: 24, heading: -Math.PI / 2, deck: 0.45 },
  { name: 'Cedar Pier', x: -3771, z: 100, heading: -Math.PI / 2, deck: 0.38 },
] as const;

/** A narrow continuation of each pier reaches the float beside the rear passenger door. */
export const GANGWAY = { x: 1.8, halfWidth: 0.7, end: 3, apron: 9 };
export function hasWestwind(layout: CityLayout): boolean {
  return layout.plan.name === 'lakefront' && layout.seed === CITY_SEED;
}

export const FLIGHT_TIME = 141;
const [azur, cedar] = WESTWIND;

/** The engine and the blades follow the same run-up from stopped to idle. */
export function propellerRPM(throttle: number): number {
  return (690 + 1560 * throttle) * smoothstep(0, 0.12, throttle);
}

// Flight plan in seconds, metres, m/s and m/s². Matching velocity and acceleration at
// each waypoint keeps the tangent and the bank continuous, including through north.
type Waypoint = [t: number, x: number, z: number, vx: number, vz: number, ax: number, az: number];
type Height = [t: number, y: number, vy: number, ay: number];

// Round Hillcrest, over Dry Creek, between the ridge turbines at z = -363 and -253,
// then turn north over Lake Collines. Roll the south wing up over the low
// saddle for a view of Crown Range, then turn in off Raven Head.
const crossing: Waypoint[] = [
  [32, 470.55, -517.14, -34.99, -15.57, -3.21, 4.91],
  [38, 222.82, -521.1, -45.16, 12.39, -0.87, 3.22],
  [46, -175.25, -374.87, -55.28, 18, -1.29, -1.39],
  [56, -774.05, -285.28, -63.16, 0.26, -0.34, -1.37],
  [65, -1352.55, -301.23, -64.79, 1.01, 0.27, 1.48],
  [70, -1661.04, -274.88, -58.41, 6.04, 0.96, -1.97],
  [74, -1887.28, -282.97, -54.85, -13.23, 0.51, -6.08],
  [76, -1996.61, -319.8, -54.75, -22.55, -0.38, -3.05],
  [79.5, -2192.48, -405.68, -57.42, -23.01, -1.04, 2.89],
  [82, -2338.91, -449.4, -59.37, -10.48, -0.52, 5.97],
  [85, -2518.71, -460.55, -60.07, 0.61, -0.12, 1.22],
  [88, -2699.88, -460.5, -60.37, -3.03, 0.23, -3.73],
  [91, -2878.39, -486.68, -58.06, -12.89, 1.1, -1.22],
  [94, -3048.84, -524.67, -55.91, -10.88, 0.48, 1.72],
  [98, -3267.3, -557.62, -52.86, -6.47, 1.12, 0.62],
  [102, -3467.44, -573.54, -46.78, 0.39, 1.73, 3.26],
  [105, -3598.25, -554.13, -39.54, 13.59, 3.4, 5.22],
  [109, -3722.92, -464.01, -21.59, 29.81, 5.2, 2.63],
];

// The first turn swings clear of the Ferris wheel before the takeoff run east of Sable Beach.
// Approach Cedar Pier from outside Raven Head and turn west short of the last moored cruiser.
const westbound: Waypoint[] = [
  [0, azur.x, azur.z, 0, 0, 0, 0],
  [3, azur.x - 3.6, azur.z, -3, 0, -1.1, 0],
  [8, 546.58, 9.14, -0.63, -6.74, 2.12, -1.15],
  [14, 576.92, -43.27, 8.3, -11.43, 0.11, -1.79],
  [21, 616.13, -190.26, 1.58, -30.48, -0.72, -1.55],
  [25, 613.28, -321.3, -4.88, -34.47, -3.31, -0.22],
  ...crossing,
  [114, -3769.78, -296.01, -0.27, 34.61, 1.82, -0.48],
  [119, -3765.38, -133.08, 0.22, 29.84, -0.28, -1.26],
  [128, -3762.68, 58.77, 0.76, 11.8, 0.38, -1.25],
  [133, -3759.08, 96.11, -0.58, 1.73, -0.02, -1.21],
  [139, cedar.x + 1.5, cedar.z, -1.8, 0, 1.1, 0],
  [FLIGHT_TIME, cedar.x, cedar.z, 0, 0, 0, 0],
];

// Both berths face west, so only the crossing runs backwards. Under time reversal
// the velocities change sign and the accelerations stay the same.
const eastbound: Waypoint[] = [
  [0, cedar.x, cedar.z, 0, 0, 0, 0],
  [3, cedar.x - 3.6, cedar.z, -3, 0, -1.1, 0],
  [8, -3790.53, 86.39, -1.09, -6.22, 1.56, -1.03],
  [13, -3787.25, 44.86, 0.16, -11.03, -0.57, -1.33],
  [21, -3790.24, -109.22, -0.07, -29.29, 0.04, -1.57],
  [25, -3787.21, -234.48, 2.58, -32.91, 1.14, -0.53],
  ...crossing.slice().reverse().map(([t, x, z, vx, vz, ax, az]): Waypoint => [FLIGHT_TIME - t, x, z, -vx, -vz, ax, az]),
  [115, 604.36, -357.99, 8.96, 32.88, -3.98, 0.26],
  [119, 615.56, -231.18, -0.89, 29.73, -0.48, -1.12],
  // Allow a full swing of the tracking camera between the wing and the Ferris wheel.
  [128, 596.86, -40.27, -3.37, 12.17, 0.35, -1.12],
  [133, 585.42, 10.12, -2.65, 6.75, -0.96, -2.02],
  [138, azur.x + 3.6, azur.z, -3, 0, 1.1, 0],
  [FLIGHT_TIME, azur.x, azur.z, 0, 0, 0, 0],
];

// Height above the water. Both departures reach the saddle high enough for
// a full camera orbit. Hold the ridge until clear of the last shoulder,
// then flare out of the descent and settle the floats.
const altitude: Height[] = [
  [0, 0, 0, 0],
  [21, 0, 0, 0],
  [25, 11, 5.4, 0.65],
  [39, 96, 5.3, -0.17],
  [54, 152, 1.67, -0.19],
  [68, 161, 0.19, -0.035],
  [80, 161, -0.28, -0.13],
  [92, 145, -3.08, -0.4],
  [99, 113, -5.92, -0.28],
  [105, 74, -6.76, -0.03],
  [115, 10, -4.5, 0.27],
  [119, 0, 0, 0],
  [FLIGHT_TIME, 0, 0, 0],
];

function segment(path: readonly (Waypoint | Height)[], t: number): number {
  let i = 0;
  while (path[i + 1]![0] <= t) i++;
  return i;
}

/** Quintic Hermite interpolation and its two time derivatives. u runs from 0 to 1 over h seconds. */
export function motionAxis(t: number, h: number, p0: number, p1: number, v0: number, v1: number, a0: number, a1: number) {
  const u = t / h;
  const b = h * v0;
  const c = h * h * a0 / 2;
  // Residuals at the far end after following the initial velocity and acceleration alone.
  const d = p1 - p0 - b - c;
  const v = h * v1 - b - 2 * c;
  const a = h * h * a1 / 2 - c;
  const f = 10 * d - 4 * v + a;
  const g = -15 * d + 7 * v - 2 * a;
  const j = 6 * d - 3 * v + a;
  return [
    p0 + u * (b + u * (c + u * (f + u * (g + u * j)))),
    (b + u * (2 * c + u * (3 * f + u * (4 * g + u * 5 * j)))) / h,
    (2 * c + u * (6 * f + u * (12 * g + u * 20 * j))) / (h * h),
  ] as const;
}

/** From 0 at Azur Pier or 1 at Cedar Pier. Angles in radians, positive pitch nose up, positive bank port wing down. */
export function flightAt(from: number, seconds: number) {
  const t = seconds;
  if (t <= 0 || t >= FLIGHT_TIME) {
    const { x, z, heading } = WESTWIND[t <= 0 ? from : 1 - from]!;
    return { x, y: WATER_Y, z, heading, pitch: 0, bank: 0, speed: 0, throttle: 0 };
  }
  const path = from === 0 ? westbound : eastbound;
  const i = segment(path, t);
  const p = path[i]!, q = path[i + 1]!;
  const span = q[0] - p[0], elapsed = t - p[0];
  const [x, vx, ax] = motionAxis(elapsed, span, p[1], q[1], p[3], q[3], p[5], q[5]);
  const [z, vz, az] = motionAxis(elapsed, span, p[2], q[2], p[4], q[4], p[6], q[6]);
  const h = segment(altitude, t);
  const a = altitude[h]!, b = altitude[h + 1]!;
  const [height, vy] = motionAxis(t - a[0], b[0] - a[0], a[1], b[1], a[2], b[2], a[3], b[3]);

  const v = Math.hypot(vx, vz);
  // Coordinated turns lean into the lateral acceleration. The water keeps both floats level on the run.
  const bank = Math.atan2(ax * vz - az * vx, 9.81 * v) * smoothstep(21, 25, t) * (1 - smoothstep(114, 119, t));
  // The wing needs a higher angle of attack at low speed. Rotate before liftoff and hold the nose up through touchdown.
  const alpha = (4.5 - 3 * smoothstep(32, 60, v)) * DEG;
  const pitch = Math.atan2(vy, v) + alpha * smoothstep(17, 21, t) * (1 - smoothstep(119, 123, t));
  const power = 0.27 * smoothstep(0, 1.5, t) + 0.73 * smoothstep(6, 16, t)
    - 0.26 * smoothstep(32, 54, t) - 0.32 * smoothstep(77, 103, t)
    - 0.22 * smoothstep(114, 120, t);
  const throttle = power * (1 - smoothstep(137, FLIGHT_TIME, t));
  // Keep the berth orientation when the last fraction of a millimetre per second rounds to zero.
  const heading = v < 0.001 ? WESTWIND[i === 0 ? from : 1 - from]!.heading : Math.atan2(vx, vz);
  return { x, y: WATER_Y + height, z, heading, pitch, bank, speed: Math.hypot(v, vy), throttle };
}
