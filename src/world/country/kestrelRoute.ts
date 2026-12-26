// Kestrel Road climbs from the bridge in three long traverses. Both ends run out level,
// and the grade eases before each hairpin so a driver can brake and look into the turn.
import { clamp, smoothstep, type V3 } from '../../core/math';
import { lineCum, LineIndex, nearestOnLine, pointsOn } from '../outline';
import { Centreline } from './centreline';

export const KESTREL_HALF = 4.25;
export const KESTREL_ROAD = Float64Array.from(new Centreline(-2712, -628, Math.PI)
  .arc(32, 90, 14).corner(-2800, -660, 50, -2860, -678).corner(-2860, -678, 50, -2892, -678).to(-2892, -678).arc(34, -180, 36)
  .corner(-2790, -746, 70, -2710, -724).corner(-2710, -724, 75, -2612, -724).corner(-2612, -724, 80, -2530, -744).corner(-2530, -744, 72, -2512, -744).to(-2512, -744).arc(30, 180, 36)
  .corner(-2567, -804, 56, -2630, -792).corner(-2630, -792, 60, -2690, -792).corner(-2690, -792, 58, -2800, -815).corner(-2800, -815, 72, -2868, -815).to(-2868, -815).arc(29, -180, 36)
  .corner(-2810, -873, 52, -2765, -895).corner(-2765, -895, 50, -2700, -895).to(-2644, -895).pts);
const stations = lineCum(KESTREL_ROAD);
export const KESTREL_LENGTH = stations[stations.length - 1]!;
const station = pointsOn(KESTREL_ROAD);
// Paint and time the same cross sections, leaving the lodge forecourt for braking.
export const TRAM_RACE = { start: 9, finish: KESTREL_LENGTH - 48 } as const;

export const TURNAROUND = { x: -2644, y: 132, z: -898, r: 14 };
export const LODGE = { x: -2658, y: 132, z: -875 };
export const LODGE_PAD = { minX: -2678, minZ: -889, maxX: -2638, maxZ: -861 };
export const TRAM_PADS = [
  { minX: -2700, minZ: -669, maxX: -2676, maxZ: -643 },
  { minX: -2628, minZ: -891, maxX: -2604, maxZ: -865 },
] as const;
export const SUMMIT = { x: -2778, y: 168, z: -947 };

export const KESTREL_TRAIL = new Float64Array([
  -2676, -886, -2682, -897, -2682, -911, -2704, -922, -2729, -923, -2738, -930,
  -2736, -936, -2719, -944, -2714, -950, -2721, -956, -2738, -958, -2756, -948, -2769, -943, SUMMIT.x, SUMMIT.z,
]);
export const KESTREL_WALKS = [
  KESTREL_TRAIL,
  new Float64Array([-2639, -871, -2627, -871]),
  new Float64Array([-2636, -894, -2626, -887]),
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

/** The nearest road segment is needed both to grade the land and to paint continuous stripes across the asphalt triangles. */
const REACH = 28;
const CELL = 16;
interface Segment { x: number; z: number; dx: number; dz: number; s: number; length: number }
const segments = new Map<number, Segment[]>();
for (let i = 1; i < stations.length; i++) {
  const x = KESTREL_ROAD[i * 2 - 2]!, z = KESTREL_ROAD[i * 2 - 1]!;
  const bx = KESTREL_ROAD[i * 2]!, bz = KESTREL_ROAD[i * 2 + 1]!;
  const s = stations[i - 1]!, length = stations[i]! - s;
  const line = { x, z, dx: (bx - x) / length, dz: (bz - z) / length, s, length };
  for (let j = Math.floor((Math.min(z, bz) - REACH) / CELL); j <= (Math.max(z, bz) + REACH) / CELL; j++) {
    for (let k = Math.floor((Math.min(x, bx) - REACH) / CELL); k <= (Math.max(x, bx) + REACH) / CELL; k++) {
      const key = j * 4096 + k;
      const list = segments.get(key);
      if (list) list.push(line);
      else segments.set(key, [line]);
    }
  }
}

/** s along the road, side positive to the right looking uphill. s = -100 more than 28 m away. */
export function kestrelProjection(x: number, z: number): { s: number; side: number; d: number } {
  const candidates = segments.get(Math.floor(z / CELL) * 4096 + Math.floor(x / CELL));
  let best = REACH * REACH, s = -100, side = REACH;
  if (candidates) for (const a of candidates) {
    const u = x - a.x, v = z - a.z;
    const along = Math.max(0, Math.min(a.length, a.dx * u + a.dz * v));
    const d2 = (u - along * a.dx) ** 2 + (v - along * a.dz) ** 2;
    if (d2 >= best) continue;
    best = d2;
    s = a.s + along;
    side = a.dx * v - a.dz * u;
  }
  return { s, side, d: Math.sqrt(best) };
}

export function kestrelRoadDistance(x: number, z: number): number {
  const p = kestrelProjection(x, z);
  return p.s < 0 ? nearestOnLine(KESTREL_ROAD, x, z).d : p.d;
}

function turnout(x: number, z: number) {
  const { s } = kestrelProjection(x, z);
  return { ...kestrelPoint(s), x, z, s };
}
export const TURNOUTS = [turnout(-2940, -712), turnout(-2468, -774)] as const;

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
  return flare(Math.max(Math.abs(z + 649) - 3.7, Math.abs(x + 2710) - 11), Math.max(Math.abs(x + 2701) - 3, Math.abs(z + 654) - 9), 6);
}

/** Negative on asphalt, including the two viewpoints, the lower stop's drive and the lodge turning circle. */
export function kestrelRoadEdge(x: number, z: number): number {
  return Math.max(z + 628, Math.min(flare(kestrelProjection(x, z).d - KESTREL_HALF, drivewayEdge(x, z), 9),
    bayEdge(x, z, 0), bayEdge(x, z, 1),
    Math.hypot(x - TURNAROUND.x, z - TURNAROUND.z) - TURNAROUND.r));
}
