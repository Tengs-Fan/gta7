// Cathedral Reach. The northern strait cuts through a rib of the Crown Range.
// Two metre triangles carry both levels, from the deep channel up its scoured banks
// and from the cavern's underside to the open ridge above.
import { lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { SLIDES } from '../bluffs';
import { valueNoise } from './lakeland';
import { mountainSurvey } from './mountainSurvey';
import type { StaticGrid } from '../colliders';
import { SEABED_Y, WATER_Y } from '../constants';
import { addProp, type CityLayout, type Rect } from '../layout';
import { traceField } from '../outline';
import { CROWN_WEST, crownSeam } from './crownSeam';
import { highlineCut, highlineEdge } from './highline';
import { ravenGround } from './raven';

export const CAVERN = 'Cathedral Reach';
export const CAVERN_STEP = 2;
export const CAVERN_BOX: Rect = { minX: -3320, minZ: -400, maxX: CROWN_WEST, maxZ: -10 };
export const CAVERN_TUNNEL: Rect = { minX: -3256, minZ: -306, maxX: -3128, maxZ: -58 };
const { minX, minZ, maxX, maxZ } = CAVERN_BOX;
const nx = (maxX - minX) / CAVERN_STEP + 1;
const nz = (maxZ - minZ) / CAVERN_STEP + 1;

/** Ice followed a shallow S-bend, opening north toward the headland and south toward the bridge. */
export function cavernAxis(z: number): number {
  return -3193 + 4 * Math.sin((z + 191) * -0.032) - 54 * smoothstep(254, 397, -z) + 35 * smoothstep(-92, 50, z);
}

function portal(x: number, south: boolean): number {
  const u = x + 3192;
  const z = south ? -83 + 10 * Math.cos(u * 0.069) + 3 * Math.sin(u * 0.18) - 0.11 * u
    : -281 + 6 * Math.sin(u * 0.09) - 0.18 * u + 3 * Math.cos(u * 0.29);
  // Both cuts close on a whole survey point where they meet the solid banks.
  return x === CAVERN_TUNNEL.minX || x === CAVERN_TUNNEL.maxX ? Math.round(z / CAVERN_STEP) * CAVERN_STEP : z;
}

/** The two portals are cut along straight segments between surveyed stakes across x. */
export function cavernLip(x: number, south: boolean): number {
  const p = Math.floor(x / CAVERN_STEP) * CAVERN_STEP;
  return lerp(portal(p, south), portal(p + CAVERN_STEP, south), (x - p) / CAVERN_STEP);
}

/** Positive out at sea. On each two metre column the cut is linear in x. */
export function cavernEdge(x: number, z: number): number {
  return Math.max(cavernLip(x, false) - z, z - cavernLip(x, true));
}

const noise = (x: number, z: number, scale: number, seed: number) => valueNoise(x, z, scale, seed) - 0.5;
const sq = (v: number) => v * v;
function mantle(x: number, z: number, seam: number): number {
  // Two tilted masses with steep seaward cuts. Thin ribs follow the dip of the
  // exposed bed rather than coinciding with the axis of the passage.
  const u = x + 3192, v = z + 191;
  const joint = u + v * 0.44 + 2.1 * Math.sin(z * 0.095);
  const split = Math.sin(joint * 0.097) + 0.24 * Math.cos(x * 0.19 - z * 0.098);
  const grit = 1.2 * Math.sin(z * 0.54 - x * 0.23) + 0.9 * Math.sin(x * 0.62 + z * 0.46);
  const low = 39 + 4.3 * Math.cos(0.089 * x + 0.071 * z) + 2.1 * Math.sin(v * 0.318) + grit;
  const west = 67 * Math.exp(-sq((u + 35 + 0.35 * v) / 54) - sq((v + 33) / 66));
  const east = 54 * Math.exp(-sq((u - 71 - 0.28 * v) / 51) - sq((v - 24) / 75));
  const rock = low + Math.max(west, east) + 0.47 * Math.min(west, east)
    + (7 + 0.07 * (west + east)) * (0.59 - Math.abs(split));
  const coast = 8 * Math.sin(x * 0.097) + 3 * Math.sin(x * 0.28 + z * 0.17);
  const head = -347 + coast - smoothstep(-3150, -3080, x) * 26;
  const toe = -31 + 0.84 * coast;
  const breakwater = 11 * Math.sin(v * 0.081) + 33 * noise(u, z, 41, 87) + 12 * noise(x, z, 15, 34);
  const inlet = x - minX - 23 + breakwater * smoothstep(16, 66, Math.abs(v));
  const ledge = 3.9 * noise(u, z, 9, 947) + 2.7 * Math.sin(v * 0.24 + 0.27 * u);
  const wall = smoothstep(0, 29, inlet + 2.2 * Math.sin(z * 0.094) + ledge * smoothstep(1, 18, inlet));
  const land = smoothstep(head, head + 40, z) * (1 - smoothstep(toe - 37, toe, z))
    * wall;
  return lerp(lerp(SEABED_Y, rock, land), seam, smoothstep(maxX - 56, maxX, x));
}

/** Three heights per stake. The bank is the foot of the solid earth. Under the
 * ridge, bed to soffit is navigable air or water and soffit to crest is stone. */
type Field = 'bank' | 'soffit' | 'crest';
let heights: Record<Field, Float32Array> | undefined;
function bake(): Record<Field, Float32Array> {
  const bank = new Float32Array(nx * nz), soffit = new Float32Array(nx * nz), crest = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = minZ + j * CAVERN_STEP;
    const axis = cavernAxis(z), seam = crownSeam(z);
    const opening = 1 - smoothstep(-320, -244, z) + smoothstep(-109, -55, z);
    const bays = Math.cos(z * 0.082) * 2.5 + 4.3 * noise(z, 0, 26, 108);
    for (let i = 0; i < nx; i++) {
      const x = minX + i * CAVERN_STEP, k = i + j * nx;
      const across = x - axis;
      const side = Math.abs(across);
      // The strand slopes gently at first before it pitches almost upright.
      const flake = noise(x, z, 6, 317);
      const joint = noise(x + 0.4 * z, z, 17, 731);
      const wall = 32.5 + 8 * opening + bays + 5.6 * joint + 2.8 * flake;
      const edge = across < 0 ? axis - CAVERN_TUNNEL.minX : CAVERN_TUNNEL.maxX - axis;
      const gradient = smoothstep(wall, Math.max(wall + 5, edge), side);
      const ridge = highlineCut(x, z, mantle(x, z, seam));
      const floor = lerp(SEABED_Y, ridge, gradient);
      const dip = 5.5 * joint + 2.3 * flake + 1.4 * noise(x, z, 3, 257);
      const arch = 12.0 + Math.max(0, 1 - sq(across / 45)) * (16 + 3.1 * Math.sin(z * 0.12 + x * 0.024));
      const score = 4.7 * (0.35 - Math.abs(noise(0.6 * x, z + x * 0.29 + dip, 9, 12) * 1.8));
      bank[k] = floor;
      crest[k] = ridge;
      soffit[k] = Math.max(floor, Math.min(arch + dip + score, ridge - 8));
    }
  }
  return { bank, soffit, crest };
}

// Each surface is on the same diagonal as the other two, including at the portals.
// Only the crest and underside are clipped. The bank runs continuously under both.
const field = (name: Field) => mountainSurvey(CAVERN_BOX, CAVERN_STEP, () => (heights ??= bake())[name]);
const bank = field('bank');
export const cavernBank = bank.ground;
export const cavernCrest = field('crest').ground;
export const cavernSoffit = field('soffit').ground;

function covered(x: number, z: number): boolean {
  return x >= CAVERN_TUNNEL.minX && x <= CAVERN_TUNNEL.maxX && z >= CAVERN_TUNNEL.minZ && z <= CAVERN_TUNNEL.maxZ
    && cavernEdge(x, z) <= 0;
}

export function cavernCeiling(x: number, z: number): number {
  return covered(x, z) ? cavernSoffit(x, z) : Infinity;
}

export function cavernGround(x: number, z: number, levelY = Infinity): number {
  const ridge = levelY > SEABED_Y && covered(x, z) && levelY >= cavernSoffit(x, z);
  const y = ridge ? cavernCrest(x, z) : cavernBank(x, z);
  return x < CAVERN_TUNNEL.minX ? Math.max(y, ravenGround(x, z)) : y;
}

let contours: Float64Array[][] | undefined;
export function cavernContours(): Float64Array[][] {
  return contours ??= [WATER_Y, 20, 40, 60, 80, 100, 120].map(level =>
    traceField((x, z) => cavernGround(x, z, level === WATER_Y ? WATER_Y : Infinity) - level,
      minX, minZ, maxX, maxZ, CAVERN_STEP));
}

/** A swimmer can take a step onto the bank beneath a very different slope above. */
export function cavernSlide(x: number, z: number, levelY = Infinity): { x: number; z: number; slope: number } | null {
  if (cavernGround(x, z, levelY) <= WATER_Y) return null;
  const east = Math.min(maxX, x + 1);
  const gx = (cavernGround(east, z, levelY) - cavernGround(x - 1, z, levelY)) / (east - x + 1);
  const gz = (cavernGround(x, z + 1, levelY) - cavernGround(x, z - 1, levelY)) / 2;
  const slope = Math.hypot(gx, gz);
  return slope > SLIDES ? { x: -gx / slope, z: -gz / slope, slope } : null;
}

// Include every surveyed corner touching a clipped portal cell, even on the open
// side of the cut, so a rotor cannot descend through the tip of a rock spur.
export const cavernTop = mountainSurvey(CAVERN_BOX, CAVERN_STEP, () => {
  const { bank, crest } = heights ??= bake();
  const h = bank.slice();
  const b = CAVERN_TUNNEL;
  for (let x = b.minX; x < b.maxX; x += CAVERN_STEP) {
    const lo = Math.min(cavernLip(x, false), cavernLip(x + CAVERN_STEP, false));
    const hi = Math.max(cavernLip(x, true), cavernLip(x + CAVERN_STEP, true));
    for (let j = Math.floor((lo - minZ) / CAVERN_STEP); j <= Math.ceil((hi - minZ) / CAVERN_STEP); j++) {
      const k = (x - minX) / CAVERN_STEP + j * nx;
      h[k] = crest[k]!;
      h[k + 1] = crest[k + 1]!;
    }
  }
  return h;
}).top;

/** First hit against the bank or the vaulted shell. Over a triangle each surface
 * and the two mouth cuts are planes, so clipping a segment takes four linear tests. */
export function cavernRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number): number {
  const hit = bank.ray(ox, oy, oz, dx, dy, dz, t0, t1);
  const end = hit >= 0 ? hit : t1;
  const b = CAVERN_TUNNEL;
  let x = ox + dx * t0, y = oy + dy * t0, z = oz + dz * t0;
  if (Math.max(x, ox + dx * end) < b.minX || Math.min(x, ox + dx * end) > b.maxX ||
      Math.max(z, oz + dz * end) < b.minZ || Math.min(z, oz + dz * end) > b.maxZ) return hit;
  const next = (u: number, speed: number) => {
    if (speed === 0) return Infinity;
    const f = Math.sign(speed) * u / CAVERN_STEP;
    return t0 + (Math.floor(f) + 1 - f) * CAVERN_STEP / Math.abs(speed);
  };
  let tx = next(x, dx), tz = next(z, dz), td = next(x + z, dx + dz);
  let lo = 0, hi = 1;
  const clip = (a: number, b: number) => {
    if (a < 0 && b < 0) return false;
    if (a < 0) lo = Math.max(lo, a / (a - b));
    if (b < 0) hi = Math.min(hi, a / (a - b));
    return lo <= hi;
  };
  let t = t0;
  while (t < end) {
    const u = Math.min(tx, tz, td, end);
    const ex = ox + dx * u, ey = oy + dy * u, ez = oz + dz * u;
    const mx = (ex + x) / 2;
    lo = 0;
    hi = 1;
    if (mx >= b.minX && mx <= b.maxX && Math.max(z, ez) >= b.minZ && Math.min(z, ez) <= b.maxZ &&
        clip(z - cavernLip(x, false), ez - cavernLip(ex, false)) &&
        clip(cavernLip(x, true) - z, cavernLip(ex, true) - ez) &&
        clip(y - cavernSoffit(x, z), ey - cavernSoffit(ex, ez)) &&
        clip(cavernCrest(x, z) - y, cavernCrest(ex, ez) - ey)) return lerp(t, u, lo);
    t = u;
    x = ex; y = ey; z = ez;
    if (t === tx) tx += CAVERN_STEP / Math.abs(dx);
    if (t === tz) tz += CAVERN_STEP / Math.abs(dz);
    if (t === td) td += CAVERN_STEP / Math.abs(dx + dz);
  }
  return hit;
}

/** Solid cores for the collision grid. Inset each within the real rock, so
 * shots hit the surveyed shell first and the water remains fully navigable. */
export function addCavernColliders(grid: StaticGrid): void {
  const b = CAVERN_TUNNEL;
  const step = 8;
  for (let x = b.minX; x < b.maxX; x += step) for (let z = b.minZ; z < b.maxZ; z += step) {
    let low = SEABED_Y, high = Infinity;
    for (let i = x; i <= x + step; i += CAVERN_STEP) {
      if (z < cavernLip(i, false) || z + step > cavernLip(i, true)) {
        high = -Infinity;
        break;
      }
      for (let j = z; j <= z + step; j += CAVERN_STEP) {
        low = Math.max(low, cavernSoffit(i, j));
        high = Math.min(high, cavernCrest(i, j));
      }
    }
    // Vehicle boxes stay horizontal on a climb. Keep the uphill end of a
    // wheelbase out of the core as it crosses the next block of the ridge.
    high -= 1.25;
    if (low < high) grid.addBox(x, z, x + step, z + step, low, high, 'terrain');
  }
}

/** Windswept pockets on the two shoulders of the strait. Keep the sheer faces
 * bare and bed the downhill edge of each root flare in the surveyed stone. */
export function plantCavern(layout: CityLayout): void {
  const rng = new Rng(89131);
  for (let i = minX + 32; i < maxX - 9; i += 7.3) for (let j = minZ; j < maxZ; j += 7.3) {
    const x = i + rng.range(1, 6), z = j + rng.range(1, 6);
    const y = cavernGround(x, z);
    if (y < 2 || y > 90 || y <= ravenGround(x, z)) continue;
    const along = Math.abs(cavernEdge(x, z));
    const alpine = smoothstep(53, 93, y);
    const grove = 0.47 + Math.sin(0.11 * x + 0.039 * z) * 0.18 + 0.37 * (1 - smoothstep(8, 47, along));
    if (!rng.chance(grove * (1 - alpine))) continue;
    const dx = cavernGround(x + 1, z) - cavernGround(x - 1, z);
    const dz = cavernGround(x, z + 1) - cavernGround(x, z - 1);
    if (dx * dx + dz * dz > 4.5) continue;
    const size = rng.range(0.76, 1.82) * (1 - 0.25 * alpine);
    let foot = y - 0.12;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      foot = Math.min(foot, cavernGround(x + 0.26 * size * Math.cos(a), z + 0.26 * size * Math.sin(a)) - 0.04);
    }
    if (y - foot < 0.82 && highlineEdge(x, z) > 1.8) addProp(layout, 'pine', x, z, rng.range(0, Math.PI * 2), size, foot);
  }
}
