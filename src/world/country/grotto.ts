// A flooded adit behind Opal Falls. The only cut in the Crown's outer
// survey is the bottom metre of the four cells across the plunge pool.
import { clamp, lerp, smoothstep } from '../../core/math';
import { SLIDES } from '../bluffs';
import { WATER_Y } from '../constants';
import { mkRect, rectContains } from '../layout';
import { crownGround, crownRay } from './crown';
import { valueNoise } from './lakeland';
import { mountainSurvey } from './mountainSurvey';
import { OPAL_FALLS } from './opalFalls';

export const GROTTO = 'The Stillhouse';
export const GROTTO_STEP = 0.5;
export const GROTTO_BOX = mkRect(-2456, -98, -2410, -48);
export const GROTTO_MOUTH = { x: OPAL_FALLS.x, z: -49, half: 4 };
export const GROTTO_BEND = { x: -2435, z: -61 };
const { minX, minZ, maxX, maxZ } = GROTTO_BOX;
const step = GROTTO_STEP;
const nx = (maxX - minX) / step + 1,
  nz = (maxZ - minZ) / step + 1;

// The entrance turns twice. Even at the waterline the buttress between
// the first and last legs blocks the entire chamber from the open lake.
const course = [
  [0, -47, 3.12],
  [-0.3, -55.6, 2.84],
  [0.35, -58.6, 3.03],
  [3.7, -60.6, 3.05],
  [9.4, -61.2, 3.48],
  [15, -61, 3.14],
  [18.7, -65.4, 3.61],
  [19.8, -73, 4.27],
] as const;

function passage(u: number, z: number): number {
  let edge = -Infinity;
  for (let i = 1; i < course.length; i++) {
    const [x0, z0, a] = course[i - 1]!,
      [x1, z1, b] = course[i]!;
    const dx = x1 - x0,
      dz = z1 - z0;
    const t = clamp(((u - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz), 0, 1);
    edge = Math.max(edge, lerp(a, b, t) - Math.hypot(u - x0 - dx * t, z - z0 - dz * t));
  }
  return edge;
}

const noise = (x: number, z: number, scale: number, salt: number) => valueNoise(x, z, scale, salt) - 0.5;

export function atGrottoMouth(x: number, z: number): boolean {
  return z >= GROTTO_MOUTH.z && z <= maxZ && Math.abs(x - GROTTO_MOUTH.x) <= GROTTO_MOUTH.half;
}

// The waist is where ceiling and floor meet. Both draw and collide on
// the same half metre triangles, including the pockets between columns.
function carve(x: number, z: number): [number, number] {
  const u = x - GROTTO_MOUTH.x;
  const top = crownGround(x, z);
  if (z >= GROTTO_MOUTH.z && !atGrottoMouth(x, z)) return [top, top];
  const grain = noise(u, z, 1.7, 47),
    fold = noise(u, z, 6.5, 917);
  const ribs = Math.sin(u * 1.06 + z * 0.54 + 2 * fold);
  const near = smoothstep(-56, -49, z);
  // The lagoon opens north of the second bend. Its western wall
  // curves round a freestanding column above a second, smaller pool.
  const bay = 14.1 - Math.hypot((u - 19.8) * 0.89, (z + 79.5) * 0.99);
  const elbow = 5.5 - Math.hypot(u - 10.4, z + 81.5);
  const post = Math.hypot((u - 11.8) * 0.88, (z + 75.6) * 0.69) - 1.53;
  const room = Math.max(bay, elbow) + 2.34 * fold + 0.78 * grain + 0.42 * ribs;
  const channel = passage(u, z) + 0.59 * grain + (0.84 * fold + 0.21 * ribs) * (1 - near);
  const d = Math.min(Math.max(channel, room), post + 0.22 * ribs);
  const waist = Math.min(top, 3.6 + 1.9 * fold + 0.38 * ribs + 0.81 * grain);
  const pond = 1 - smoothstep(-77, -64, z);
  const landing = -z - 78.6 + 0.12 * (u - 20) - 4.4 * smoothstep(18, 9, u) + 1.48 * fold;
  const shore = smoothstep(-5, 5, landing);
  const shallows = lerp(-3.64 + 0.64 * fold, 0.74, shore);
  const rocks = 1 - smoothstep(0.02, 2.65, d);
  const bed = lerp(-4.91 + 0.88 * fold, shallows, pond) + (0.26 * grain + 0.11 * ribs) * (1 - shore);
  const stone = bed + rocks * (0.56 + 0.67 * grain + 0.21 * ribs);
  const open = smoothstep(-0.14, 0.87, d);
  let floor = Math.min(top, lerp(waist, stone, open));
  const vault = smoothstep(-1.7, 4, room);
  const arch = Math.sqrt(smoothstep(0.0, 4 + 5 * vault, d));
  const height = 4.12 + vault * (5.8 + Math.max(room, 0) * 0.42);
  const ceiling = Math.min(top, lerp(waist, height + 0.76 * ribs + 1.54 * grain + 2.5 * fold, arch));
  if (z >= GROTTO_MOUTH.z) {
    // The bottom and sides still meet the original headwall on its lattice.
    const notch = smoothstep(0.04, 1.25, d);
    floor = lerp(top, Math.min(top, stone), notch * smoothstep(maxZ, GROTTO_MOUTH.z, z));
    return [floor, top];
  }
  // Eroded arch a half-metre inside the sheet. Its two shoulders return to
  // the bed. The last row slopes up to the retained cliff at z = -49.
  const lip = 2.04 - 0.41 * (u + 0.44) ** 2 + 0.78 * grain + 0.23 * Math.sin(4.7 * u + 1.1 * z);
  const soffit = lerp(ceiling, Math.min(ceiling, lip), smoothstep(-52.3, -49.5, z));
  return [floor, Math.max(floor, soffit)];
}

function survey() {
  const bed = new Float32Array(nx * nz),
    roof = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const [lo, hi] = carve(minX + step * i, minZ + step * j);
      const k = i + j * nx;
      bed[k] = lo;
      roof[k] = hi;
    }
  return { bed, roof };
}

let field: ReturnType<typeof survey> | undefined;
export const grottoBed = mountainSurvey(GROTTO_BOX, step, () => (field ??= survey()).bed).ground;
export const grottoRoof = mountainSurvey(GROTTO_BOX, step, () => (field ??= survey()).roof).ground;

export function grottoCeiling(x: number, z: number): number {
  if (z > GROTTO_MOUTH.z || !rectContains(GROTTO_BOX, x, z)) return Infinity;
  const y = grottoRoof(x, z);
  return y > grottoBed(x, z) ? y : Infinity;
}

export function grottoGround(x: number, z: number, levelY = Infinity): number {
  if (rectContains(GROTTO_BOX, x, z)) {
    if (z > GROTTO_MOUTH.z && atGrottoMouth(x, z)) return grottoBed(x, z);
    const roof = grottoCeiling(x, z);
    if (roof !== Infinity && levelY < roof) return grottoBed(x, z);
  }
  return crownGround(x, z);
}

/** Occlusion along the passage. The upper stream and the trail stay outdoors. */
export function grottoDepth(x: number, y: number, z: number): number {
  if (z >= GROTTO_MOUTH.z || y > 21 || !rectContains(GROTTO_BOX, x, z)) return 0;
  const roof = grottoCeiling(x, z);
  if (roof === Infinity || y >= roof) return 0;
  return 0.4 * smoothstep(-49, -58, z) + 0.37 * Math.max(smoothstep(-2449, -2436, x), smoothstep(-65, -70, z)) + 0.23 * smoothstep(-61, -70, z);
}

export function grottoSlide(x: number, z: number, y: number) {
  if (grottoGround(x, z, y) <= WATER_Y) return null;
  const a = grottoGround(x + 0.5, z, y) - grottoGround(x - 0.5, z, y);
  const b = grottoGround(x, z + 0.5, y) - grottoGround(x, z - 0.5, y);
  const slope = Math.hypot(a, b);
  return slope > SLIDES ? { x: -a / slope, z: -b / slope, slope } : null;
}

// Walk the x, z and x+z crossings of the fine lattice. Between crossings
// every candidate is a plane. A ray in rock is below the bed OR between
// the roof and the original mountainside. Only the mouth has no roof.
export function grottoRay(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  t0: number,
  t1: number,
  includeCrown = false,
): number {
  let lo = t0,
    hi = t1;
  if (dx) {
    lo = Math.max(lo, ((dx > 0 ? minX : maxX) - ox) / dx);
    hi = Math.min(hi, ((dx > 0 ? maxX : minX) - ox) / dx);
  } else if (ox < minX || ox > maxX) hi = -Infinity;
  if (dz) {
    lo = Math.max(lo, ((dz > 0 ? minZ : maxZ) - oz) / dz);
    hi = Math.min(hi, ((dz > 0 ? maxZ : minZ) - oz) / dz);
  } else if (oz < minZ || oz > maxZ) hi = -Infinity;
  if (hi < lo) return includeCrown ? crownRay(ox, oy, oz, dx, dy, dz, t0, t1) : -1;
  if (includeCrown && lo > t0) {
    const hit = crownRay(ox, oy, oz, dx, dy, dz, t0, lo);
    if (hit >= 0) return hit;
  }

  const x = clamp(ox + dx * lo, minX, maxX);
  let z = clamp(oz + dz * lo, minZ, maxZ);
  const crossing = (u: number, speed: number) => {
    if (!speed) return Infinity;
    const a = (Math.sign(speed) * u) / step;
    return lo + ((Math.floor(a) + 1 - a) * step) / Math.abs(speed);
  };
  let tx = crossing(x, dx),
    tz = crossing(z, dz),
    td = crossing(x + z, dx + dz);
  let t = lo;
  const y = oy + dy * lo;
  let floor = y - grottoBed(x, z),
    roof = y - grottoRoof(x, z),
    outside = y - crownGround(x, z);
  do {
    const end = Math.min(tx, tz, td, hi);
    const u = clamp(ox + dx * end, minX, maxX),
      v = clamp(oz + dz * end, minZ, maxZ);
    const h = oy + dy * end;
    const f = h - grottoBed(u, v),
      r = h - grottoRoof(u, v),
      c = h - crownGround(u, v);
    let hit = floor < 0 ? 0 : f < 0 ? floor / (floor - f) : Infinity;
    if ((z + v) * 0.5 <= GROTTO_MOUTH.z && (outside < 0 || c < 0) && (roof >= 0 || r >= 0)) {
      const first = Math.max(outside < 0 ? 0 : outside / (outside - c), roof >= 0 ? 0 : roof / (roof - r));
      const last = Math.min(c < 0 ? 1 : outside / (outside - c), r >= 0 ? 1 : roof / (roof - r));
      if (first <= last) hit = Math.min(hit, first);
    }
    if (hit <= 1) return lerp(t, end, hit);
    t = end;
    z = v;
    floor = f;
    roof = r;
    outside = c;
    if (t === tx) tx += step / Math.abs(dx);
    if (t === tz) tz += step / Math.abs(dz);
    if (t === td) td += step / Math.abs(dx + dz);
  } while (t < hi);
  return includeCrown && hi < t1 ? crownRay(ox, oy, oz, dx, dy, dz, hi, t1) : -1;
}
