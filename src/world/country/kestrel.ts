// Mount Kestrel, west of the Valley and north across the channel from Raven Head.
// Carve the road, lodge and trails into the rock once. Wheels, footsteps, the map and the
// terrain renderer use the same triangle of that two-metre survey at every point.
import { clamp, lerp, smoothstep } from '../../core/math';
import { SLIDES } from '../bluffs';
import { SEABED_Y, WATER_Y } from '../constants';
import { mkRect, rectContains, type Rect } from '../layout';
import { BRIDGE_BOX } from './kestrelBridge';
import { lineLength, LineIndex, nearestOnLine, OutlineIndex, traceField } from '../outline';
import { valueNoise } from './lakeland';
import { TRAM_STOPS, TRAM_TOWERS, tramPoint } from './kestrelLift';
import {
  bayEdge, drivewayEdge, KESTREL_LENGTH, KESTREL_TRAIL, kestrelPoint, kestrelProjection, LODGE,
  LODGE_PAD, roadHeight, SUMMIT, TRAM_PADS, TURNAROUND, TURNOUTS,
} from './kestrelRoute';

export { BRIDGE_BOX, BRIDGE_CHANNEL, BRIDGE_SLAB, bridgeHeight, KESTREL_BRIDGE, KESTREL_HALF } from './kestrelBridge';
export { TRAM_LENGTH, TRAM_STOPS, TRAM_TOWERS, tramHeight, tramPoint } from './kestrelLift';
export {
  KESTREL_LENGTH, KESTREL_ROAD, KESTREL_TRAIL, KESTREL_WALKS, kestrelPoint, kestrelProjection,
  kestrelRoadDistance, kestrelRoadEdge, kestrelTrailEdge, LODGE, LODGE_PAD, SUMMIT, TRAM_PADS, TURNAROUND, TURNOUTS,
} from './kestrelRoute';

export const KESTREL = 'Mount Kestrel';
export const KESTREL_BOX = mkRect(-3008, -1024, -2432, -608);
export const KESTREL_STEP = 2;

/** Fraction of a shower falling as snow at this point on the mountain. */
export function kestrelSnow(x: number, y: number, z: number): number {
  if (y <= 103 || !rectContains(KESTREL_BOX, x, z)) return 0;
  return smoothstep(103, 129, y);
}

const { minX, minZ, maxX, maxZ } = KESTREL_BOX;
const nx = (maxX - minX) / KESTREL_STEP + 1;
const nz = (maxZ - minZ) / KESTREL_STEP + 1;

// Headlands, coves below the two lookouts, a steep north wall, a low shingle beach by the bridge.
const coast = new Float64Array([
  -2991, -775, -2972, -809, -2978, -852, -2959, -863, -2940, -898, -2915, -925, -2901, -917,
  -2874, -972, -2843, -997, -2816, -976, -2792, -1005, -2750, -1007, -2728, -1010, -2689, -992, -2662, -984,
  -2626, -998, -2611, -972, -2586, -980, -2564, -945, -2520, -939, -2490, -911, -2495, -884,
  -2470, -870, -2449, -853, -2458, -821, -2441, -790, -2446, -748, -2463, -731, -2479, -690,
  -2514, -686, -2562, -661, -2586, -680, -2603, -654, -2638, -656, -2654, -638, -2706, -618,
  -2741, -627, -2775, -620, -2823, -642, -2865, -638, -2877, -651, -2937, -646, -2986, -684,
  -2971, -722, -2991, -747,
]);
const land = new OutlineIndex([coast]);
const shore = new LineIndex([Float64Array.of(...coast, coast[0]!, coast[1]!)], 78);
const path = new LineIndex([KESTREL_TRAIL], 11);
const trailLength = lineLength(KESTREL_TRAIL);

// High points, the saddle and bowls to either side. The surveyed bends and traverses
// act as additional elevations so the road needs shallow cuts even on steep faces.
function survey(): Float64Array {
  const points = [
    [-2952, -706, 22], [-2941, -771, 39], [-2947, -839, 73], [-2917, -875, 105], [-2882, -897, 138],
    [-2868, -938, 149], [-2842, -949, 154], [-2816, -925, 138], [-2799, -933, 152], [-2790, -964, 174],
    [-2753, -976, 153], [-2723, -954, 158], [-2686, -969, 145], [-2652, -950, 131], [-2622, -943, 157],
    [-2573, -924, 139], [-2549, -887, 122], [-2506, -862, 100], [-2463, -839, 79], [-2473, -775, 71],
    [-2843, -704, 29], [-2776, -693, 32], [-2718, -681, 24], [-2662, -688, 26], [-2537, -703, 32],
    [-2892, -771, 53], [-2821, -792, 92], [-2773, -770, 56], [-2700, -757, 73], [-2602, -755, 69],
    [-2815, -839, 129], [-2735, -857, 123], [-2669, -823, 95], [-2555, -837, 97], [-2708, -924, 136],
  ].flat();
  for (let s = 0; s < KESTREL_LENGTH; s += 20) {
    const p = kestrelPoint(s);
    points.push(p.x, p.z, p.y);
  }
  for (const p of [SUMMIT, LODGE, ...TRAM_STOPS, ...TURNOUTS]) points.push(p.x, p.z, p.y);
  return Float64Array.from(points);
}

// The high broken spine behind the walkable summit. Each tooth has a long buttress
// falling down one face and a short, much steeper face towards its neighbour.
const crags = [
  [-2891, -897, 157, 0.33], [-2865, -909, 187, 0.11], [-2844, -925, 216, -0.36],
  [-2824, -933, 191, -0.44], [-2795, -957, 197, -0.05], [-2696, -972, 171, -0.25],
  [-2615, -942, 186, -0.37], [-2581, -905, 171, 0.32], [-2537, -886, 147, 0.72],
  [-2900, -793, 118, 0.4], [-2855, -789, 133, 0.31], [-2828, -798, 123, 0.23],
  [-2766, -851, 141, -0.43], [-2534, -845, 113, 0.31],
] as const;

function mountainside(x: number, z: number, stations: Float64Array): number {
  const coastDist = shore.dist(x, z) * (land.contains(x, z) ? 1 : -1);
  if (coastDist < -14) return SEABED_Y;
  const stone = valueNoise(x, z, 8, 913) - 0.5;
  const cracks = valueNoise(x, z, 17, 743) - 0.5;
  const bank = coastDist + 10 * cracks + 5 * stone;
  if (bank <= 0) return Math.max(SEABED_Y, WATER_Y + bank);
  // Inverse-distance interpolation. A 17 m radius lets neighbouring readings blend across a shoulder.
  let sum = 0, weight = 0;
  for (let i = 0; i < stations.length; i += 3) {
    const w = 1 / ((stations[i]! - x) ** 2 + (stations[i + 1]! - z) ** 2 + 17 * 17);
    sum += stations[i + 2]! * w * w;
    weight += w * w;
  }
  let h = sum / weight;
  // Erosion follows the grain of the rock. Narrow ribs remain on the faces between gullies.
  const folds = valueNoise(x, z, 41, 361) - 0.5;
  const grain = x + z * 0.37 + 14 * folds;
  for (const [px, pz, crest, skew] of crags) {
    const a = x - px, b = z - pz;
    const reach = Math.max(Math.abs(a), Math.abs(b));
    if (reach > 76) continue;
    const ridge = Math.abs(a + b * skew + 10 * cracks + 4 * stone);
    const peak = crest - Math.hypot(ridge * 0.82, b * 1.52) - 0.48 * ridge;
    if (peak > h) h = lerp(peak, h, smoothstep(54, 76, reach));
  }
  const ribs = Math.abs(2 * valueNoise(grain, z, 25, 717) - 1);
  const relief = 29 * (0.32 - ribs) + 12 * stone + 19 * (valueNoise(grain, z, 12, 512) - 0.5);
  const face = h + relief * smoothstep(4, 86, h);
  // Salt ledges at the waterline, followed by two scarps whose lips break into spurs and ravines.
  const run = 30 + 0.09 * h + 12 * folds;
  const t = bank / run;
  const lip = clamp(0.51 + 0.21 * folds + 0.12 * cracks, 0.34, 0.69);
  const lower = smoothstep(0.07, lip - 0.04, t);
  const upper = smoothstep(lip + 0.03, 1, t);
  const breakAt = clamp(lip + 0.19 * (ribs - 0.35) + 0.085 * stone, 0.24, 0.78);
  return WATER_Y + 3.2 * smoothstep(0, 5, bank) + (face - 2.2) * lerp(upper, lower, breakAt);
}

// Level seats in the rock for the tram tower feet.
const footings = TRAM_TOWERS.map(({ z, ground }) => {
  const [a, b] = TRAM_STOPS;
  return { ...tramPoint((z - a.z) / (b.z - a.z)), y: ground };
});

function padGap(b: Rect, x: number, z: number): number {
  return Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
}

function sculpt(x: number, z: number, y: number): number {
  const { d, s } = kestrelProjection(x, z);
  const road = roadHeight(s);
  // Leave room for the outermost triangle carrying the road as well as the shoulder.
  if (d < 26) y = lerp(road, y, smoothstep(7.25, 26, d));
  for (const i of [0, 1] as const) {
    const gap = bayEdge(x, z, i);
    if (gap < 12) {
      const apron = lerp(road, TURNOUTS[i].y, smoothstep(5, 11, d));
      y = lerp(apron, y, smoothstep(3, 12, gap));
    }
  }
  const low = Math.min(drivewayEdge(x, z), padGap(TRAM_PADS[0], x, z));
  if (low < 16) {
    const flat = lerp(road, TRAM_STOPS[0].y, clamp((d - 5) / 9, 0, 1));
    y = lerp(flat, y, smoothstep(3, 16, low));
  }
  // Meet the bridge level, then drop below its solid north abutment.
  if (z >= -628) {
    const apron = lerp(8 - 0.8 * (z + 628), y, smoothstep(6, 16, Math.abs(x + 2712)));
    return lerp(apron, SEABED_Y, smoothstep(-616, maxZ, z));
  }
  const top = Math.min(padGap(LODGE_PAD, x, z), padGap(TRAM_PADS[1], x, z),
    Math.hypot(x - TURNAROUND.x, z - TURNAROUND.z) - TURNAROUND.r, padGap(court, x, z));
  if (top < 16) y = lerp(LODGE.y, y, smoothstep(3, 16, top));
  for (const p of footings) {
    if (Math.abs(z - p.z) < 12) y = lerp(p.y, y, smoothstep(6.5, 12, Math.hypot(x - p.x, z - p.z)));
  }

  const gap = path.dist(x, z);
  if (gap < 8) {
    const at = nearestOnLine(KESTREL_TRAIL, x, z).s;
    const up = clamp((at - 25) / (trailLength - 32), 0, 1);
    y = lerp(lerp(LODGE.y, SUMMIT.y, up), y, smoothstep(3.8, 8, gap));
  }
  return lerp(SUMMIT.y, y, smoothstep(8, 14, Math.hypot(x - SUMMIT.x, z - SUMMIT.z)));
}

// Wave-cut granite benches and detached sea stacks. The same rock planes continue
// down into the water, so a dinghy can tuck between them but never through one.
// x, z, half widths, height, horizontal shear per metre along z.
const benches = [
  [-2980, -778, 17, 15, 12, 0.2], [-2986, -854, 10, 14, 11, -0.42], [-2956, -882, 18, 16, 17, -0.25],
  [-2886, -957, 15, 12, 9, -0.25], [-2873, -967, 18, 13, 28, 0.47], [-2850, -990, 20, 9, 8, -0.4],
  [-2805, -995, 12, 15, 7, -0.28], [-2796, -1007, 10, 8, 14, -0.37],
  [-2712, -998, 27, 13, 14, 0.5], [-2692, -988, 17, 17, 44, -0.82], [-2670, -1001, 7, 8, 17, -0.22],
  [-2606, -985, 17, 13, 11, 0.52], [-2578, -963, 20, 17, 16, 0.12],
  [-2509, -904, 16, 21, 26, -0.57], [-2479, -874, 11, 14, 6, 0.38], [-2467, -830, 14, 16, 14, -0.21],
  [-2444, -821, 6, 8, 7, -0.05], [-2449, -799, 9, 10, 8, 0.29], [-2453, -782, 12, 10, 54, 0.29],
  [-2454, -766, 14, 14, 29, -0.64], [-2449, -757, 11, 14, 9, -0.18], [-2459, -752, 15, 10, 34, 0.65],
  [-2468, -739, 18, 9, 8, 0.65], [-2512, -693, 12, 9, 9, 0.68],
] as const;

function seaBenches(h: Float32Array): void {
  for (const [cx, cz, rx, rz, high, tilt] of benches) {
    const j0 = Math.ceil((cz - rz * 1.3 - minZ) / KESTREL_STEP);
    for (let j = Math.max(1, j0); j < nz - 1; j++) {
      const z = minZ + j * KESTREL_STEP;
      if (z > cz + rz * 1.3) break;
      const v = (z - cz) / rz;
      const x0 = cx + tilt * (z - cz);
      const i0 = Math.ceil((x0 - rx * 1.3 - minX) / KESTREL_STEP);
      for (let i = Math.max(1, i0); i < nx - 1; i++) {
        const x = minX + i * KESTREL_STEP;
        if (x > x0 + rx * 1.3) break;
        const u = (x - x0) / rx;
        const crack = valueNoise(x, z, 6, 548) - 0.5;
        const edge = Math.max(Math.abs(u), Math.abs(v), 0.68 * Math.abs(v + u), 0.86 * Math.abs(v - u)) + 0.32 * crack;
        const crown = high * (0.92 - 0.36 * u + 0.19 * v) + 6 * crack;
        const at = j * nx + i;
        h[at] = Math.max(h[at]!, lerp(crown, SEABED_Y, smoothstep(0.24, 1.15, edge)));
      }
    }
  }
}

const court = mkRect(-2650, -891, -2614, -866);
let heights: Float32Array | undefined;
function bakeHeight(): Float32Array {
  const data = new Float32Array(nx * nz).fill(SEABED_Y);
  const stations = survey();
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const x = minX + i * KESTREL_STEP, z = minZ + j * KESTREL_STEP;
    const y = mountainside(x, z, stations);
    if (y > SEABED_Y) data[i + j * nx] = sculpt(x, z, y);
  }
  seaBenches(data);
  return data;
}

/** Same diagonal as GeoBuilder.heightGridWhere. The road and crags are both part of the ground. */
export function kestrelGround(x: number, z: number): number {
  if (x < minX || x > maxX || z < minZ || z > maxZ) return SEABED_Y;
  const h = heights ??= bakeHeight();
  const u = (x - minX) / KESTREL_STEP;
  const v = (z - minZ) / KESTREL_STEP;
  const i = Math.min(Math.floor(u), nx - 2);
  const j = Math.min(Math.floor(v), nz - 2);
  const a = i + j * nx;
  const du = u - i;
  const dv = v - j;
  if (du + dv < 1) return h[a]! * (1 - du - dv) + h[a + 1]! * du + h[a + nx]! * dv;
  return h[a + nx + 1]! * (du + dv - 1) + h[a + 1]! * (1 - dv) + h[a + nx]! * (1 - du);
}

let outlines: Float64Array[][] | undefined;
export function kestrelContours(): Float64Array[][] {
  return outlines ??= [WATER_Y, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200].map((level) =>
    traceField((x, z) => kestrelGround(x, z) - level, minX, minZ, maxX, maxZ, KESTREL_STEP));
}

export function isKestrel(x: number, z: number): boolean {
  return rectContains(KESTREL_BOX, x, z) && kestrelGround(x, z) > WATER_Y;
}

/** Highest lattice vertex under a helicopter's rotor, including the edges of the cells it overlaps. */
export function kestrelTop(x: number, z: number, radius: number): number {
  const h = heights ??= bakeHeight();
  const i0 = Math.max(0, Math.floor((x - radius - minX) / KESTREL_STEP));
  const i1 = Math.min(nx - 1, Math.ceil((x + radius - minX) / KESTREL_STEP));
  const j0 = Math.max(0, Math.floor((z - radius - minZ) / KESTREL_STEP));
  const j1 = Math.min(nz - 1, Math.ceil((z + radius - minZ) / KESTREL_STEP));
  let top = SEABED_Y;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) top = Math.max(top, h[i + j * nx]!);
  return top;
}

/** Loose faces shed cars and people by the same rule as Azur Point. */
export function kestrelSlide(x: number, z: number): { x: number; z: number; slope: number } | null {
  if (rectContains(BRIDGE_BOX, x, z) || kestrelGround(x, z) <= WATER_Y) return null;
  const gx = (kestrelGround(x + 1, z) - kestrelGround(x - 1, z)) / 2;
  const gz = (kestrelGround(x, z + 1) - kestrelGround(x, z - 1)) / 2;
  const slope = Math.hypot(gx, gz);
  return slope > SLIDES ? { x: -gx / slope, z: -gz / slope, slope } : null;
}

/** First hit of the actual terrain triangles. Between consecutive crossings of x, z or x+z
 * lattice lines, the vertical clearance over a triangle changes linearly. */
export function kestrelRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number): number {
  const x = ox + dx * t0, z = oz + dz * t0;
  if (Math.max(x, ox + dx * t1) < minX || Math.min(x, ox + dx * t1) > maxX ||
      Math.max(z, oz + dz * t1) < minZ || Math.min(z, oz + dz * t1) > maxZ) return -1;
  const next = (u: number, speed: number) => {
    if (speed === 0) return Infinity;
    const f = Math.sign(speed) * u / KESTREL_STEP;
    return t0 + (Math.floor(f) + 1 - f) * KESTREL_STEP / Math.abs(speed);
  };
  let tx = next(x, dx), tz = next(z, dz), td = next(x + z, dx + dz);
  let t = t0, prev = t0, above = 0;
  for (;;) {
    const ground = kestrelGround(ox + dx * t, oz + dz * t);
    const d = oy + dy * t - ground;
    if (d < 0 && ground > WATER_Y) return above > 0 ? prev + (t - prev) * above / (above - d) : t;
    if (t >= t1) return -1;
    above = d;
    prev = t;
    t = Math.min(tx, tz, td, t1);
    if (t === tx) tx += KESTREL_STEP / Math.abs(dx);
    if (t === tz) tz += KESTREL_STEP / Math.abs(dz);
    if (t === td) td += KESTREL_STEP / Math.abs(dx + dz);
  }
}
