// Kestrel Road climbs from the bridge in three long traverses. Both ends run out level,
// and the grade eases before each hairpin so a driver can brake and look into the turn.
import { clamp, smoothstep, type V3 } from '../../core/math';
import { lineCum, LineIndex, nearestOnLine, pointsOn } from '../outline';
import { Centreline } from './centreline';
import { mountainProjection } from './mountainProjection';

export const KESTREL_HALF = 4.25;
export const KESTREL_ROAD = Float64Array.from(new Centreline(-3480, -628, Math.PI)
  .arc(32, 90, 14).corner(-3568, -660, 50, -3628, -678).corner(-3628, -678, 50, -3660, -678).to(-3660, -678).arc(34, -180, 36)
  .corner(-3558, -746, 70, -3478, -724).corner(-3478, -724, 75, -3380, -724).corner(-3380, -724, 80, -3298, -744).corner(-3298, -744, 72, -3280, -744).to(-3280, -744).arc(30, 180, 36)
  .corner(-3335, -804, 56, -3398, -792).corner(-3398, -792, 60, -3458, -792).corner(-3458, -792, 58, -3568, -815).corner(-3568, -815, 72, -3636, -815).to(-3636, -815).arc(29, -180, 36)
  .corner(-3578, -873, 52, -3533, -895).corner(-3533, -895, 50, -3468, -895).to(-3412, -895).pts);
const stations = lineCum(KESTREL_ROAD);
export const KESTREL_LENGTH = stations[stations.length - 1]!;
const station = pointsOn(KESTREL_ROAD);
// Paint and time the same cross sections, leaving the lodge forecourt for braking.
export const TRAM_RACE = { start: 9, finish: KESTREL_LENGTH - 48 } as const;

export const TURNAROUND = { x: -3412, y: 132, z: -898, r: 14 };
export const LODGE = { x: -3426, y: 132, z: -875 };
export const LODGE_PAD = { minX: -3446, minZ: -889, maxX: -3406, maxZ: -861 };
export const TRAM_PADS = [
  { minX: -3468, minZ: -669, maxX: -3444, maxZ: -643 },
  { minX: -3396, minZ: -891, maxX: -3372, maxZ: -865 },
] as const;
export const SUMMIT = { x: -3546, y: 168, z: -947 };

export const KESTREL_TRAIL = new Float64Array([
  -3444, -886, -3450, -897, -3450, -911, -3472, -922, -3497, -923, -3506, -930,
  -3504, -936, -3487, -944, -3482, -950, -3489, -956, -3506, -958, -3524, -948, -3537, -943, SUMMIT.x, SUMMIT.z,
]);
export const KESTREL_WALKS = [
  KESTREL_TRAIL,
  new Float64Array([-3407, -871, -3395, -871]),
  new Float64Array([-3404, -894, -3394, -887]),
];
const walks = new LineIndex(KESTREL_WALKS, 16);

export function kestrelTrailEdge(x: number, z: number): number {
  return Math.min(walks.dist(x, z) - 1.7, Math.hypot(x - SUMMIT.x, z - SUMMIT.z) - 4.5);
}

// Integral of a grade changing from 0 to 1 over 20 m. Subtracting two ramps eases in and out of a turn.
function ramp(s: number): number {
  return s <= -10 ? 0 : s >= 10 ? s : (s + 10) ** 2 / 40;
}

function climb(s: number): number {
  const run = ramp(s - 10) - ramp(s - KESTREL_LENGTH + 50);
  const turns = ramp(s - 201) - ramp(s - 308) + ramp(s - 693) - ramp(s - 787) + ramp(s - 1146) - ramp(s - 1237);
  return run - 0.53 * turns;
}

const grade = (LODGE.y - 8) / climb(KESTREL_LENGTH);
export function roadHeight(s: number): number {
  // Gain the first half metre a little sooner, easing into the lower station drive.
  const early = smoothstep(0, 16, s) - smoothstep(22, 65, s);
  return 8 + grade * climb(Math.max(0, s)) + 0.44 * early;
}

/** Metres uphill from the north end of the bridge, heading in the direction of increasing s. */
export function kestrelPoint(s: number): V3 & { heading: number } {
  s = clamp(s, 0, KESTREL_LENGTH);
  const { x, z } = station(s);
  const a = station(Math.max(0, s - 3));
  const b = station(Math.min(KESTREL_LENGTH, s + 3));
  return { x, z, y: roadHeight(s), heading: s < 3 ? -Math.PI + s / 32 : Math.atan2(b.x - a.x, b.z - a.z) };
}

export const kestrelProjection = mountainProjection(KESTREL_ROAD, 28);

export function kestrelRoadDistance(x: number, z: number): number {
  const p = kestrelProjection(x, z);
  return p.s < 0 ? nearestOnLine(KESTREL_ROAD, x, z).d : p.d;
}

function turnout(x: number, z: number) {
  const { s } = kestrelProjection(x, z);
  return { ...kestrelPoint(s), x, z, s };
}
export const TURNOUTS = [turnout(-3708, -712), turnout(-3236, -774)] as const;

/** Parking bays outside the hairpins. The approaches widen towards the bend. */
export function bayEdge(x: number, z: number, i: 0 | 1): number {
  const bay = TURNOUTS[i];
  const u = (x - bay.x) * (i ? 1 : -1);
  const v = Math.abs(z - bay.z);
  return Math.max(u - 6, -19 - u, v - 19, (u - 6 + (v - 9) * 1.15) * 0.66);
}

// Round the inside corners so the bike can ride directly from the lower stop onto the climb.
function flare(a: number, b: number, width: number): number {
  const blend = Math.max(0, width - Math.abs(a - b));
  return Math.min(a, b) - blend * blend / (4 * width);
}

export function drivewayEdge(x: number, z: number): number {
  return flare(Math.max(Math.abs(z + 649) - 3.7, Math.abs(x + 3478) - 11), Math.max(Math.abs(x + 3469) - 3, Math.abs(z + 654) - 9), 6);
}

/** Negative on asphalt, including the two viewpoints, the lower stop's drive and the lodge turning circle. */
export function kestrelRoadEdge(x: number, z: number): number {
  return Math.max(z + 628, Math.min(flare(kestrelProjection(x, z).d - KESTREL_HALF, drivewayEdge(x, z), 9),
    bayEdge(x, z, 0), bayEdge(x, z, 1),
    Math.hypot(x - TURNAROUND.x, z - TURNAROUND.z) - TURNAROUND.r));
}
