// Pilot Rock, the forested island opposite the outlet of Glass Inlet.
// Heights, collision, sight lines, the shoreline and the chart all come from
// the same two-metre survey. The landing opens to the east, toward Cedar Pier.
import { clamp, lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { SLIDES } from '../bluffs';
import type { StaticGrid } from '../colliders';
import { SEABED_Y, WATER_Y } from '../constants';
import { IDENTITY } from '../frame';
import { addProp, mkRect, rectContains, type CityLayout } from '../layout';
import { closedCurve, LineIndex, OutlineIndex, traceField } from '../outline';
import { PASS_ROCK_VARIANTS } from './hills';
import { valueNoise } from './lakeland';
import { mountainSurvey } from './mountainSurvey';
import { PILOT_COTTAGE, PILOT_LIGHT } from './pilotStation';

export const PILOT_ROCK = 'Pilot Rock';
export const PILOT_BOX = { minX: -4208, minZ: 148, maxX: -3892, maxZ: 512 };
export const PILOT_STEP = 2;
export const PILOT_PIER = { minX: -3964, minZ: 279, maxX: -3918, maxZ: 285 };
export const PILOT_HEAD = { minX: -3918, minZ: 270, maxX: -3912, maxZ: 294 };
export const PILOT_DECK = 0.28;
export const PILOT_LANDING = { x: PILOT_HEAD.maxX - 0.85, z: 286.2 };
export const PILOT_DINGHY = { x: PILOT_HEAD.maxX - 0.85, z: PILOT_HEAD.minZ + 5 };
export const PILOT_GUIDE = { x: -3967, z: 286.8 };
export const PILOT_POSTS = [
  { x: -3998.9, z: 308, angle: Math.PI / 2 },
  { x: -4013.0, z: 378, angle: -Math.PI / 2 },
  { x: -4049, z: 373, angle: Math.PI / 2 },
];
export const PILOT_FORK = { x: -3994, z: 308 };
export const PILOT_BLUFF = { x: -4072, z: 208, y: 25 };
const { minX, minZ, maxX, maxZ } = PILOT_BOX;

const headland = closedCurve([
  [-4084, 172], [-4055, 185], [-4043, 177], [-4016, 193], [-4013, 209],
  [-3996, 222], [-3967, 212], [-3947, 238], [-3961, 258], [-3952, 277],
  [-3942, 300], [-3927, 309], [-3938, 343], [-3962, 347], [-3984, 360],
  [-3972, 394], [-3952, 403], [-3963, 425], [-3955, 437], [-3977, 451],
  [-4003, 449], [-4017, 471], [-4039, 483], [-4057, 474], [-4076, 455],
  [-4068, 424], [-4090, 413], [-4110, 434], [-4147, 428], [-4157, 402],
  [-4146, 377], [-4161, 361], [-4138, 334], [-4140, 318], [-4172, 316],
  [-4187, 306], [-4183, 286], [-4164, 276], [-4153, 245], [-4135, 258],
  [-4111, 239], [-4134, 204], [-4111, 201], [-4099, 181],
], 5);
const inland = new OutlineIndex([headland]);
const cliff = new LineIndex([Float64Array.of(...headland, headland[0]!, headland[1]!)], 44);

// Surveyed grades keep the climbs gentle through the folds in the granite.
// Each trail starts at the landing or at the exact same fork as its neighbour.
const base = PILOT_LIGHT.y;
type Station = readonly [x: number, z: number, h: number];
const fork: Station = [PILOT_FORK.x, PILOT_FORK.z, 4.2];
const saddle: Station = [-4046, 371, 16.3];
const stations: Station[][] = [
  [[-3962, 282, PILOT_DECK], [-3976, 282, 0.5], [-3988, 296, 2.85], fork],
  [fork, [-4011, 320, 6.7], [-4022, 338, 9.4], [-4010, 358, 12.8],
    [-4016, 379, 15.5], [-4013, 393, base], [-4013, 410, base], [-4013, 432, base], [-4009, 432, base]],
  [[-4021, 410, base], [-4013, 410, base]],
  [fork, [-4013, 294, 7.6], [-4019, 270, 11.1], [-4011, 250, 14.4],
    [-4028, 232, 18.6], [-4050, 229, 22], [-4072, 208, PILOT_BLUFF.y],
    [-4091, 222, 22.5], [-4080, 245, 19.8], [-4098, 267, 17.3], [-4122, 284, 15.4],
    [-4114, 306, 13.6], [-4081, 311, 12.1], [-4076, 342, 14], saddle, [-4016, 379, 15.5]],
  [saddle, [-4049, 397, base], [-4048, 425, base], [-4031, 439, base], [-4013, 432, base]],
];
// A walk bends through each survey mark. Share the original endpoints
// exactly, so joining trails have one footpath node at every fork.
function footpath(line: Station[]): Station[] {
  const out: Station[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const p = line[i - 2] ?? a, q = line[i + 1] ?? b;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5);
    for (let j = 1; j < n; j++) {
      const t = j / n, u = 1 - t;
      const at = (k: 0 | 1) => lerp(a[k], b[k], t * t * (1 + 2 * u))
        + 0.5 * u * t * (u * (b[k] - p[k]) - t * (q[k] - a[k]));
      out.push([at(0), at(1), lerp(a[2], b[2], t)]);
    }
    out.push(b);
  }
  return out;
}
const grades = stations.map(footpath);
export const PILOT_TRAILS = grades.map(line => Float64Array.from(line.flatMap(([x, z]) => [x, z])));
const paths = new LineIndex(PILOT_TRAILS, 13);
export const pilotTrailDistance = (x: number, z: number) => paths.dist(x, z);
export const PILOT_WALK = Float64Array.of(PILOT_DINGHY.x, PILOT_DINGHY.z, -3915, 282,
  -3920, 282, -3926, 282, -3932, 282, -3938, 282, -3944, 282, -3950, 282, -3956, 282, -3962, 282);

function onGrade(x: number, z: number): number {
  let best = Infinity, y = 0;
  for (const path of grades) for (let k = 1; k < path.length; k++) {
    const [a, b, h] = path[k - 1]!, [u, v, high] = path[k]!;
    const dx = u - a, dz = v - b;
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
    const dist = (x - a - dx * t) ** 2 + (z - b - dz * t) ** 2;
    if (dist < best) {
      best = dist;
      y = lerp(h, high, t);
    }
  }
  return y;
}

function yard(x: number, z: number): number {
  return Math.min(Math.hypot(x - PILOT_LIGHT.x, z - PILOT_LIGHT.z) - 10,
    Math.max(Math.abs(x - PILOT_COTTAGE.x) - 12, Math.abs(z - PILOT_COTTAGE.z) - 10));
}

function landing(x: number, z: number): number {
  return Math.hypot((x + 3963) * 0.7, z - 282);
}

function island(x: number, z: number): number {
  const bay = 1 - smoothstep(15, 42, landing(x, z));
  const edge = (inland.contains(x, z) ? 1 : -1) * cliff.dist(x, z);
  if (edge <= -23) return SEABED_Y;
  const noise = (span: number, salt: number) => valueNoise(x, z, span, salt) - 0.5;
  const crack = noise(4.5, 68), strata = noise(14, 809), fold = noise(36, 440);
  const d = edge + (6.7 * crack + 12 * strata + 16 * fold) * (1 - 0.96 * bay);
  if (d < -14) return SEABED_Y;
  // Shelves run northeast across the island. Trees take root above the dark
  // splash line. At the east landing the shelves give way to two sand spits.
  const ribs = Math.sin(0.19 * x + 0.11 * z + fold * 3);
  const crest = 16.5 + 7 * Math.cos((z - 210) / 43) + 11 * fold + 6 * strata + 1.5 * ribs + 2 * crack;
  // A bench of wet rock just above the water, then a scarp, with gaps
  // where the cuts run inland. Keep the underlying ridges off the trail.
  const cut = 0.9 * ribs + 2 * strata;
  const toe = Math.max(SEABED_Y, WATER_Y + 0.63 * d);
  const shelf = 2.25 + 0.8 * ribs + 2.4 * strata + 1.3 * crack;
  const terrace = lerp(toe, shelf, smoothstep(0.6, 6, d));
  const bluff = lerp(terrace, crest, smoothstep(6.5 + 3 * cut, 22 - 3 * cut, d));
  const high = lerp(bluff, Math.max(shelf, crest), smoothstep(20, 34, d));
  const sand = WATER_Y + d * 0.117 - Math.max(0, -d - 4) * 0.58;
  let h = lerp(high, sand, bay);
  const trail = paths.dist(x, z);
  if (trail < 13) h = lerp(onGrade(x, z), h, smoothstep(3.3, 13, trail));
  h = lerp(PILOT_DECK, h, smoothstep(7, 13, landing(x, z)));
  h = lerp(base, h, smoothstep(2.8, 12, yard(x, z)));
  return lerp(PILOT_BLUFF.y, h, smoothstep(6, 15, Math.hypot(x - PILOT_BLUFF.x, z - PILOT_BLUFF.z)));
}

function bakeHeight(): Float32Array {
  const h = new Float32Array(((maxX - minX) / PILOT_STEP + 1) * ((maxZ - minZ) / PILOT_STEP + 1));
  for (let z = minZ, n = 0; z <= maxZ; z += PILOT_STEP) {
    for (let x = minX; x <= maxX; x += PILOT_STEP) h[n++] = island(x, z);
  }
  return h;
}

export const { ground: pilotGround, top: pilotTop, ray: pilotRay } = mountainSurvey(PILOT_BOX, PILOT_STEP, bakeHeight);

let contours: Float64Array[][] | undefined;
export function pilotContours(): Float64Array[][] {
  return contours ??= [WATER_Y, 4, 8, 12, 16, 20, 24, 28].map(level =>
    traceField((x, z) => pilotGround(x, z) - level, minX, minZ, maxX, maxZ, PILOT_STEP));
}

export function pilotSlope(x: number, z: number) {
  const dx = 0.5 * (pilotGround(x + 1, z) - pilotGround(x - 1, z));
  const dz = 0.5 * (pilotGround(x, z + 1) - pilotGround(x, z - 1));
  const slope = Math.hypot(dx, dz);
  return { x: -dx / (slope || 1), z: -dz / (slope || 1), slope };
}

export function pilotSlide(x: number, z: number) {
  if (pilotGround(x, z) <= WATER_Y) return null;
  const grade = pilotSlope(x, z);
  return grade.slope > SLIDES ? grade : null;
}

/** Lower values are exposed granite. Loose sand is confined to the cove. */
export function pilotCover(x: number, z: number) {
  const y = pilotGround(x, z), slope = pilotSlope(x, z).slope;
  const d = paths.dist(x, z), station = yard(x, z);
  return {
    sand: Math.max(landing(x, z) - 37, y * 1.5 - 1.44),
    rock: Math.min(y - 4 + 2.1 * Math.sin(0.18 * z + x * 0.073), (0.82 - slope) * 5),
    trail: Math.min(d - 1.58, station - 0.65, landing(x, z) - 6.5,
      Math.hypot(x - PILOT_BLUFF.x, z - PILOT_BLUFF.z) - 4.8),
  };
}

/** Granite ledges break up in the tide. Leave the landing and both sides
 * of the narrow spit clear for swimming up from a boat. */
function tidePools(layout: CityLayout): void {
  const rng = new Rng(4457);
  const { rocks, stones, solids } = layout.country.shoreThings;
  for (const shore of pilotContours()[0]!) {
    for (let i = 0; i < shore.length; i += 2) {
      const u = shore[i]!, v = shore[i + 1]!;
      if (landing(u, v) < 38 || rng.chance(0.47)) continue;
      const large = rng.chance(0.28);
      const radius = large ? 8 : 4;
      for (let j = 0; j < (large ? 5 : 2); j++) {
        const x = u + rng.range(-radius, radius), z = v + rng.range(-radius, radius);
        const y = pilotGround(x, z);
        if (y < -3.4 || y > 6 || paths.dist(x, z) < 6) continue;
        const size = large && j === 0 ? rng.range(2.8, 5.3) : rng.range(0.43, large ? 2.9 : 1.64);
        const rock = { x, y, z, size, variant: rng.int(0, PASS_ROCK_VARIANTS - 1), yaw: rng.range(0, 6.28), tint: rng.next() * 0.62 };
        if (size < 0.9) stones.push(rock);
        else {
          const r = size * 0.68;
          rocks.push(rock);
          solids.push({ rect: mkRect(x - r, z - r, x + r, z + r), y0: y - 0.2, y1: y + 0.75 * size, tag: 'rock', round: true });
        }
      }
    }
  }
}

export function layPilotRock(layout: CityLayout): void {
  tidePools(layout);
  for (const path of PILOT_TRAILS) for (let i = 2; i < path.length; i += 2) {
    layout.country.walks.push({ ax: path[i - 2]!, az: path[i - 1]!, bx: path[i]!, bz: path[i + 1]!, spawn: true });
  }
  for (const rect of [PILOT_PIER, PILOT_HEAD]) {
    layout.decks.push({ name: PILOT_ROCK, y: PILOT_DECK, rect, frame: IDENTITY, bridge: false });
  }
}

export function onPilotRock(x: number, z: number): boolean {
  return rectContains(PILOT_BOX, x, z) && (pilotGround(x, z) > WATER_Y ||
    rectContains(PILOT_PIER, x, z) || rectContains(PILOT_HEAD, x, z));
}

export function plantPilotRock(layout: CityLayout): void {
  const rng = new Rng(0xfa110);
  // Clear the station, the climbing trail, and the view toward the south and
  // east from the lantern. From the ferry the light should break the skyline.
  for (let z = minZ + 8; z < maxZ; z += 5) for (let x = minX + 8; x < maxX; x += 5) {
    const u = x + rng.range(-2.1, 2.1), v = z + rng.range(-2.1, 2.1);
    const y = pilotGround(u, v);
    if (y < 2.6 || paths.dist(u, v) < 3.5 || landing(u, v) < 22 || yard(u, v) < 5 ||
        Math.hypot(u - PILOT_BLUFF.x, v - PILOT_BLUFF.z) < 8 || pilotSlope(u, v).slope > 1.04) continue;
    const garden = (v > 385 && u > -4061) || (v < 214 && Math.abs(u - PILOT_BLUFF.x) < 23);
    const grove = valueNoise(u, v, 25, 331);
    if (rng.next() > (garden ? 0.29 : 0.38 + 0.67 * grove)) continue;
    const small = garden ? rng.chance(0.64) : rng.chance(0.28);
    const kind = small ? 'bush' : rng.chance(0.93) ? 'pine' : 'tree';
    const scale = small ? rng.range(0.9, 1.7) : garden ? rng.range(0.56, 0.81) : kind === 'tree' ? rng.range(0.76, 1.3) : rng.range(0.72, 1.72);
    const tree = addProp(layout, kind, u, v, rng.next() * Math.PI * 2, scale, y);
    if (kind === 'tree') tree.maple = true;
  }
  addProp(layout, 'lamp', -3959, 279.7, 0, 1, PILOT_DECK);
  addProp(layout, 'lamp', -3918.6, 284.5, Math.PI, 1, PILOT_DECK);
}

export function addPilotRail(grid: StaticGrid): void {
  for (const z of [279.15, 284.85]) grid.addBox(-3950.08, z - 0.11, -3919.83, z + 0.11, PILOT_DECK, PILOT_DECK + 1.16, 'wall');
  for (const x of [PILOT_HEAD.minX + 0.32, PILOT_HEAD.maxX - 0.32]) for (const z of [PILOT_HEAD.minZ + 0.62, PILOT_HEAD.maxZ - 0.62]) {
    grid.addCircle(x, z, 0.17, PILOT_DECK, PILOT_DECK + 1.8, 'pillar');
  }
  for (const p of PILOT_POSTS) {
    const y = pilotGround(p.x, p.z);
    grid.addCircle(p.x, p.z, 0.13, y - 0.12, y + 2.51, 'pillar');
  }
  const { x, y, z } = PILOT_BLUFF;
  grid.addBox(x - 5, z - 5, x + 4, z - 4.8, y - 1, y + 1.03, 'wall');
  grid.addBox(PILOT_GUIDE.x - 0.15, PILOT_GUIDE.z - 1.69, PILOT_GUIDE.x + 0.15, PILOT_GUIDE.z + 1.69, PILOT_DECK, 2.95, 'wall');
}
