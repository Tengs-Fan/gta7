// Mount Kestrel, west of the Valley and north across the channel from Raven Head.
// Carve the road, lodge and trails into the rock once. Wheels, footsteps, the map and the
// terrain renderer use the same triangle of that two-metre survey at every point.
import { PACIFIC_OFFSET } from './coastalSurvey';
import { clamp, lerp, smoothstep } from '../../core/math';
import { SLIDES } from '../bluffs';
import { mountainSurvey } from './mountainSurvey';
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
export const KESTREL_BOX = mkRect(-3776, -1024, -3200, -608);
export const KESTREL_STEP = 2;

const { minX, minZ, maxX, maxZ } = KESTREL_BOX;
const nx = (maxX - minX) / KESTREL_STEP + 1;
const nz = (maxZ - minZ) / KESTREL_STEP + 1;

// Headlands, coves below the two lookouts, a steep north wall, a low shingle beach by the bridge.
const coast = new Float64Array([
  -3759, -775, -3740, -809, -3746, -852, -3727, -863, -3708, -898, -3683, -925, -3669, -917,
  -3642, -972, -3611, -997, -3584, -976, -3560, -1005, -3518, -1007, -3496, -1010, -3457, -992, -3430, -984,
  -3394, -998, -3379, -972, -3354, -980, -3332, -945, -3288, -939, -3258, -911, -3263, -884,
  -3238, -870, -3217, -853, -3226, -821, -3209, -790, -3214, -748, -3231, -731, -3247, -690,
  -3282, -686, -3330, -661, -3354, -680, -3371, -654, -3406, -656, -3422, -638, -3474, -618,
  -3509, -627, -3543, -620, -3591, -642, -3633, -638, -3645, -651, -3705, -646, -3754, -684,
  -3739, -722, -3759, -747,
]);
const land = new OutlineIndex([coast]);
const shore = new LineIndex([Float64Array.of(...coast, coast[0]!, coast[1]!)], 78);
const path = new LineIndex([KESTREL_TRAIL], 11);
const trailLength = lineLength(KESTREL_TRAIL);

// High points, the saddle and bowls to either side. The surveyed bends and traverses
// act as additional elevations so the road needs shallow cuts even on steep faces.
function survey(): Float64Array {
  const points = [
    [-3720, -706, 22], [-3709, -771, 39], [-3715, -839, 73], [-3685, -875, 105], [-3650, -897, 138],
    [-3636, -938, 149], [-3610, -949, 154], [-3584, -925, 138], [-3567, -933, 152], [-3558, -964, 174],
    [-3521, -976, 153], [-3491, -954, 158], [-3454, -969, 145], [-3420, -950, 131], [-3390, -943, 157],
    [-3341, -924, 139], [-3317, -887, 122], [-3274, -862, 100], [-3231, -839, 79], [-3241, -775, 71],
    [-3611, -704, 29], [-3544, -693, 32], [-3486, -681, 24], [-3430, -688, 26], [-3305, -703, 32],
    [-3660, -771, 53], [-3589, -792, 92], [-3541, -770, 56], [-3468, -757, 73], [-3370, -755, 69],
    [-3583, -839, 129], [-3503, -857, 123], [-3437, -823, 95], [-3323, -837, 97], [-3476, -924, 136],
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
  [-3659, -897, 157, 0.33], [-3633, -909, 187, 0.11], [-3612, -925, 216, -0.36],
  [-3592, -933, 191, -0.44], [-3563, -957, 197, -0.05], [-3464, -972, 171, -0.25],
  [-3383, -942, 186, -0.37], [-3349, -905, 171, 0.32], [-3305, -886, 147, 0.72],
  [-3668, -793, 118, 0.4], [-3623, -789, 133, 0.31], [-3596, -798, 123, 0.23],
  [-3534, -851, 141, -0.43], [-3302, -845, 113, 0.31],
] as const;

function mountainside(x: number, z: number, stations: Float64Array): number {
  const coastDist = shore.dist(x, z) * (land.contains(x, z) ? 1 : -1);
  if (coastDist < -14) return SEABED_Y;
  const stone = valueNoise(x + PACIFIC_OFFSET, z, 8, 913) - 0.5;
  const cracks = valueNoise(x + PACIFIC_OFFSET, z, 17, 743) - 0.5;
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
  const folds = valueNoise(x + PACIFIC_OFFSET, z, 41, 361) - 0.5;
  const grain = x + PACIFIC_OFFSET + z * 0.37 + 14 * folds;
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
    const apron = lerp(8 - 0.8 * (z + 628), y, smoothstep(6, 16, Math.abs(x + 3480)));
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
  [-3748, -778, 17, 15, 12, 0.2], [-3754, -854, 10, 14, 11, -0.42], [-3724, -882, 18, 16, 17, -0.25],
  [-3654, -957, 15, 12, 9, -0.25], [-3641, -967, 18, 13, 28, 0.47], [-3618, -990, 20, 9, 8, -0.4],
  [-3573, -995, 12, 15, 7, -0.28], [-3564, -1007, 10, 8, 14, -0.37],
  [-3480, -998, 27, 13, 14, 0.5], [-3460, -988, 17, 17, 44, -0.82], [-3438, -1001, 7, 8, 17, -0.22],
  [-3374, -985, 17, 13, 11, 0.52], [-3346, -963, 20, 17, 16, 0.12],
  [-3277, -904, 16, 21, 26, -0.57], [-3247, -874, 11, 14, 6, 0.38], [-3235, -830, 14, 16, 14, -0.21],
  [-3212, -821, 6, 8, 7, -0.05], [-3217, -799, 9, 10, 8, 0.29], [-3221, -782, 12, 10, 54, 0.29],
  [-3222, -766, 14, 14, 29, -0.64], [-3217, -757, 11, 14, 9, -0.18], [-3227, -752, 15, 10, 34, 0.65],
  [-3236, -739, 18, 9, 8, 0.65], [-3280, -693, 12, 9, 9, 0.68],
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
        const crack = valueNoise(x + PACIFIC_OFFSET, z, 6, 548) - 0.5;
        const edge = Math.max(Math.abs(u), Math.abs(v), 0.68 * Math.abs(v + u), 0.86 * Math.abs(v - u)) + 0.32 * crack;
        const crown = high * (0.92 - 0.36 * u + 0.19 * v) + 6 * crack;
        const at = j * nx + i;
        h[at] = Math.max(h[at]!, lerp(crown, SEABED_Y, smoothstep(0.24, 1.15, edge)));
      }
    }
  }
}

const court = mkRect(-3418, -891, -3382, -866);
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

export const { ground: kestrelGround, top: kestrelTop, ray: kestrelRay } = mountainSurvey(KESTREL_BOX, KESTREL_STEP, bakeHeight);

let outlines: Float64Array[][] | undefined;
export function kestrelContours(): Float64Array[][] {
  return outlines ??= [WATER_Y, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200].map((level) =>
    traceField((x, z) => kestrelGround(x, z) - level, minX, minZ, maxX, maxZ, KESTREL_STEP));
}

export function isKestrel(x: number, z: number): boolean {
  return rectContains(KESTREL_BOX, x, z) && kestrelGround(x, z) > WATER_Y;
}

/** Loose faces shed cars and people by the same rule as Azur Point. */
export function kestrelSlide(x: number, z: number): { x: number; z: number; slope: number } | null {
  if (rectContains(BRIDGE_BOX, x, z) || kestrelGround(x, z) <= WATER_Y) return null;
  const gx = (kestrelGround(x + 1, z) - kestrelGround(x - 1, z)) / 2;
  const gz = (kestrelGround(x, z + 1) - kestrelGround(x, z - 1)) / 2;
  const slope = Math.hypot(gx, gz);
  return slope > SLIDES ? { x: -gx / slope, z: -gz / slope, slope } : null;
}
