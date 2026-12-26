// The Crown Range. The western cirque drains to the Narrows, the eastern
// one holds Opal Lake. A lower saddle leaves the north shore open to Westwind.
import { lerp, smoothstep } from '../../core/math';
import { SLIDES } from '../bluffs';
import { SEABED_Y, WATER_Y } from '../constants';
import { frameAt, inPlanRect, localX, localZ } from '../frame';
import { mkRect, rectContains } from '../layout';
import { valueNoise } from './lakeland';
import { mountainSurvey } from './mountainSurvey';
import { opalTrailCut } from './opalTrail';
import { opalCut } from './opalFalls';
import { fallsWalkCut } from './fallsWalk';
import { highlineCut } from './highline';
import { CROWN_EAST, crownGradeHeight, crownProjection, OPAL_LOOKOUT, OPAL_STATION, opalApron } from './crownRoute';
import { CROWN_WEST, crownSeam } from './crownSeam';

export const CROWN = 'Crown Range';
export const CROWN_BOX = mkRect(-3104, -608, -2208, 672);
export const CROWN_STEP = 2;
export const CROWN_PEAK = { x: -2696, z: -248 };
export const TALON_PEAK = { x: -2682, z: 394 };
// A sandstone spur on the north side of the lookout. The long axis runs
// along its grass ledge and local +z faces the deck.
export const RAM_LEDGE = frameAt(0, 0, -2552, -20, -0.62);
export const OPAL_LAKE = { x: -2455, z: 50 };
// The four edges run inland so the fresh water and coastal effects can blend under dry ground.
export const OPAL_BASIN = mkRect(-2562, -100, -2348, 200);
const { minX, minZ, maxX, maxZ } = CROWN_BOX;
const nx = (maxX - minX) / CROWN_STEP + 1;
const nz = (maxZ - minZ) / CROWN_STEP + 1;

// Each arête has a steep headwall, a longer dip slope, and a spur running
// out to the next col. x, z, summit, drift in x per metre south, three grades.
const crests = [
  [-2990, -266, 102, -0.27, 1.1, 0.88, 0.68],
  [-2926, -164, 164, 0.28, 1.35, 1.1, 0.87],
  [-2950, -131, 140, -0.22, 0.89, 1.03, 0.87],
  [-2870, -282, 178, -0.49, 1.07, 0.96, 0.98],
  [-2772, -248, 202, -0.37, 1.16, 1.21, 1.38],
  [-2737, -259, 219, 0.20, 1.38, 1.54, 1.41],
  [-2690, -256, 251, -0.36, 1.29, 1.54, 1.49],
  [-2665, -228, 223, -0.05, 1.14, 1.45, 1.28],
  [-2608, -266, 197, 0.30, 1.13, 0.85, 0.98],
  [-2507, -196, 178, 0.13, 0.99, 0.79, 0.88],
  [-2443, -219, 132, -0.71, 0.91, 0.73, 0.85],
  [-2393, -302, 91, 0.41, 0.62, 0.80, 0.38],
  [-2309, -96, 68, -0.35, 0.75, 0.84, 0.57],
  [-2945, 247, 139, 0.35, 1.01, 0.96, 0.93],
  [-2896, 328, 183, 0.37, 1.11, 1.33, 0.92],
  [-2842, 372, 199, -0.27, 1.04, 1.14, 1.1],
  [-2746, 374, 197, 0.09, 0.86, 1.08, 0.86],
  [-2692, 349, 216, -0.27, 0.88, 1.51, 1.18],
  [-2670, 395, 237, 0.31, 1.32, 1.16, 1.16],
  [-2614, 371, 181, 0.32, 1.15, 0.92, 1.29],
  [-2538, 412, 147, -0.22, 0.8, 0.93, 0.79],
  [-2457, 416, 155, 0.15, 1.01, 1.14, 0.92],
  [-2433, 396, 121, 0.73, 0.99, 1.07, 0.93],
  [-2330, 364, 69, 0.37, 0.69, 0.81, 0.58],
  // Two lower teeth separate the traverses on each side of the pass.
  [-2760, 99, 143, -0.12, 1.25, 0.81, 0.74],
  [-2710, 150, 124, 0.35, 0.94, 0.99, 0.73],
  [-2684, 67, 104, -0.39, 1.06, 0.79, 0.84],
] as const;

const noise = (x: number, z: number, size: number, seed: number) => valueNoise(x, z, size, seed) - 0.5;

// A buried bed of folded sediment runs across both faces. The finer cuts
// carry through the warped ribs, leaving snow on the shoulders between them.
function relief(x: number, z: number, fold: number, chip: number): number {
  const u = x + fold * 27 + chip * 5;
  const v = z + 23 * noise(x, z, 54, 182);
  let h = 21 + 28 * noise(x, z, 153, 34) + 14 * fold;
  for (let k = 0; k < crests.length; k++) {
    const peak = crests[k]!;
    const dz = v - peak[1];
    const dy = peak[2] - h;
    if (dy <= 0 || Math.abs(dz) * peak[6] >= dy) continue;
    const dx = u - peak[0] - peak[3] * dz;
    const cross = Math.abs(dx) * (dx < 0 ? peak[4] : peak[5]);
    if (cross >= dy) continue;
    const along = Math.abs(dz) * peak[6];
    h = Math.max(h, peak[2] - Math.sqrt(cross * cross + along * along) - 0.23 * Math.min(cross, along));
  }
  const grain = u - z * 0.36 + 11 * noise(x, z, 20, 841);
  const flutes = Math.abs(noise(grain, z * 0.57, 32, 539));
  const bed = Math.sin(h * 0.24 + v * 0.071 - u * 0.047 + 3 * fold);
  const chutes = Math.abs(noise(u + z * 0.19 - h * 0.37, z * 0.29, 17, 287));
  h += (32 * (0.16 - flutes) + 11 * chip + 1.25 * bed + 16 * fold + 13 * (chutes - 0.18)) * smoothstep(0, 105, h);
  // The shore below the plane is a series of low, wooded buttresses.
  const limit = 65 + 14 * fold + 201 * smoothstep(-417, -302, z);
  return Math.min(h, limit);
}

function surveyPoint(x: number, z: number): number {
  if (x < CROWN_WEST && z <= -10) return SEABED_Y;
  const fold = noise(x, z, 73, 783);
  const chip = noise(x, z, 8, 177);
  const cracks = noise(x, z, 22, 999);
  const shore = 68 * fold + 24 * cracks + 6 * chip;
  const north = z + 540 + 25 * Math.cos(x * 0.024) + shore;
  const south = 559 - z + 43 * Math.sin(x * 0.013) + shore;
  const inlet = x - CROWN_WEST + 19 + 14 * Math.cos(z * 0.029) + 17 * fold + 9 * cracks;
  const bank = Math.min(north, south, z < -10 ? Infinity : inlet, x - minX - 9);
  if (bank <= -9) return SEABED_Y;
  let h = relief(x, z, fold, chip);
  // Scour out a glacial bowl to the east of the summit road. A long pointed
  // shoal at the southern end catches the light from the pass.
  if (Math.abs(x - OPAL_LAKE.x) < 190 && Math.abs(z - OPAL_LAKE.z) < 228) {
    const a = z - OPAL_LAKE.z;
    const b = x - OPAL_LAKE.x - 0.28 * a + 14 * Math.sin(a * 0.037);
    const spur = 24 * (1 - smoothstep(0, 42, Math.hypot(b - 69, a + 9)));
    const cove = 22 * (1 - smoothstep(0, 46, Math.hypot(b + 67, a + 21)));
    const lip = Math.sqrt(b * b * 1.52 + a * a * 0.58) + 33 * fold + 15 * cracks + 5 * chip + spur - cove;
    const bowl = WATER_Y + (lip - 80) * (0.71 - 0.38 * smoothstep(0, 60, a));
    // Below the seven-metre coastal shelf the ice scoured out a deep trough.
    // A submerged moraine runs partway across it from the western headland.
    let bed = bowl;
    if (bowl < SEABED_Y) {
      const ridge = a + 0.47 * b + 19 + 11 * cracks + 6 * chip;
      const bar = (1 - smoothstep(0, 21, Math.abs(ridge))) * (1 - smoothstep(-38, 4, b));
      const depth = (SEABED_Y - bowl) * (1 - 0.88 * bar);
      bed = SEABED_Y - 33 * (1 - Math.exp(-depth / 33));
    }
    h = lerp(Math.min(h, bed), h, smoothstep(97, 159, lip));
  }
  if (x > -2514 && x < -2390 && z > -110 && z < -2) h = opalCut(x, z, h, chip, cracks);
  if (x > -2648 && x < -2490 && z > -114 && z < 55) {
    // The shoulder runs down from the west to a blunt, broken nose over
    // the water. A slight dip towards the deck exposes its grassy top.
    const u = localX(RAM_LEDGE, x, z), v = localZ(RAM_LEDGE, x, z);
    const ridge = v + 0.88 * Math.sin(u * 0.19) + 0.35 * chip;
    const brow = Math.hypot(Math.max(0, -48 - u, u - 6), ridge * 1.05);
    const lip = Math.max(0, brow - 6.9 - 0.78 * Math.cos(u * 0.24) - 0.6 * cracks);
    const ledge = 54.65 - u * 0.105 - v * 0.132 + 0.38 * Math.sin(0.19 * u + 0.2 * v) + 0.34 * chip;
    const face = 1.46 + 0.38 * cracks + 0.24 * chip + 0.22 * Math.sin(u * 0.81 + v * 0.33);
    h = Math.max(h, ledge - lip * (0.31 + smoothstep(0, 8, lip) * face));
  }
  h = lerp(SEABED_Y, h, smoothstep(-9, 42 + 20 * fold, bank));
  if (z < -10 && x < CROWN_WEST + 64) h = lerp(crownSeam(z), h, smoothstep(0, 64, x - CROWN_WEST));
  if (z >= -10 && z < 36 && x < CROWN_WEST + 64) {
    const shelf = lerp(SEABED_Y, h, smoothstep(-10, 36, z));
    h = lerp(shelf, h, smoothstep(CROWN_WEST, CROWN_WEST + 64, x));
  }
  // The old waterline is now inland. Roll into the existing tree belt near
  // Valley Loop, closing the former cove on the south side of the T.
  const apron = smoothstep(-12, 161, z) * (1 - smoothstep(210, 360, z));
  const edge = -2266 + 48 * apron + 12 * fold;
  if (x > edge - 93) h = lerp(h, -0.41 + 1.45 * apron * smoothstep(129, 169, z), smoothstep(edge - 93, edge, x));
  if (x > maxX - 8) h = lerp(h, SEABED_Y, smoothstep(maxX - 8, maxX, x));

  h = highlineCut(x, z, h);
  if (z < -142 || z > 298 || x < CROWN_WEST - 16 || x > CROWN_EAST + 6) return h;
  const { s, side, d } = crownProjection(x, z);
  if (d >= 48) return h;
  const extra = side < 0 ? opalApron(s) : 0;
  let level = crownGradeHeight(s);
  if (extra > 0) {
    // Break the crossfall gently outside the white line. The platform and its
    // approaches are level, separated from the sealed surface by the gravel bay.
    const flat = smoothstep(8, 15, d) * (1 - smoothstep(9, 22, Math.abs(s - OPAL_STATION)));
    level = lerp(level, crownGradeHeight(OPAL_STATION), flat);
  }
  // Cut the inner wall into benches. On the open side let the fill slope
  // down to the undisturbed hillside. The road and both gravel shoulders
  // sit on the same 2 m triangles the wheels follow.
  const gap = d - 8 - extra;
  const upper = h > level;
  const bench = 0.44 + 0.18 * foldsAt(s) + 0.09 * cracks;
  const cut = lerp(smoothstep(12, 40, gap), smoothstep(0, 11 + 6 * fold, gap), bench);
  const mix = upper ? cut : smoothstep(0, 40 - extra, gap);
  if (x > CROWN_EAST) return lerp(level, h, Math.max(mix, smoothstep(CROWN_EAST, CROWN_EAST + 6, x)));
  return lerp(level, h, mix);
}

function foldsAt(s: number): number {
  return Math.sin(s * 0.067) + 0.42 * Math.sin(s * 0.231);
}

function heights(): Float32Array {
  const h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = minX + i * CROWN_STEP, z = minZ + j * CROWN_STEP;
    h[j * nx + i] = opalTrailCut(x, z, fallsWalkCut(x, z, surveyPoint(x, z)));
  }
  return h;
}

export const { ground: crownGround, top: crownTop, ray: crownRay } = mountainSurvey(CROWN_BOX, CROWN_STEP, heights);

export function inCrown(x: number, z: number): boolean {
  return rectContains(CROWN_BOX, x, z) && crownGround(x, z) > WATER_Y;
}

export function crownSlide(x: number, z: number): { x: number; z: number; slope: number } | null {
  if (!inCrown(x, z) || (z < -10 && x < CROWN_WEST + 1)) return null;
  if (inPlanRect(OPAL_LOOKOUT.frame, OPAL_LOOKOUT.rect, x, z, 0.08)) return null;
  const a = crownGround(x + 1, z) - crownGround(x - 1, z);
  const b = crownGround(x, z + 1) - crownGround(x, z - 1);
  const grade = Math.hypot(a, b);
  return grade > SLIDES * 2 ? { x: -a / grade, z: -b / grade, slope: grade / 2 } : null;
}
