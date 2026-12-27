// Cedar Harbour south of Kiln Point. The street survey is shared by the lane graph, the block
// fronts, both pavements and the chart. Rivet Avenue crosses the old yards between the two quays.
import { mkRect, rectContains, type CityLayout, type ParkingSpot, type Rect } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, reversed, shoreCurve, type Shore } from '../outline';
import { Centreline } from './centreline';
import { INLET_JUNCTIONS, YARD_LINE } from './inletRoads';
import { COURT_WALKS } from './rivetYard';
import { COURT_SOUTH_Z, laySeawall, YARD_WALK_Z } from './westSeawall';
import type { CountryRoad } from './index';

export const SOUTHBANK = 'Southbank';
export const RIVET_Z = 624;
export const WEST_BOX = mkRect(-3750, YARD_LINE.z, -3020, 1080);
const shore: Shore[] = [
  [YARD_LINE.east, YARD_LINE.z, 'quay', 'cut'], [-3310, 582, 'quay', 'cut'], [-3326, 594, 'quay', 'cut'],
  [-3326, 614, 'quay', 'cut'], [-3303, 625, 'quay', 'cut'], [-3303, 663, 'quay', 'cut'],
  [-3316, 675, 'rock'], [-3314, 699, 'rock'],
  [-3303, 711, 'quay'], [-3281, 716, 'quay', 'cut'], [-3204, 716, 'quay', 'cut'],
  [-3190, 734, 'quay', 'cut'], [-3166, 734, 'quay', 'cut'], [-3152, 726, 'rock'],
  [-3088, 713, 'rock'], [-3046, 729, 'rock'], [-3027, 773, 'rock'], [-3038, 811, 'rock'],
  [-3026, 848, 'quay', 'cut'], [-3026, 920, 'quay', 'cut'], [-3040, 952, 'rock'],
  [-3033, 994, 'rock'], [-3049, 1043, 'rock'], [-3090, 1064, 'rock'], [-3140, 1060, 'rock'],
  [-3176, 1045, 'quay'], [-3216, 1064, 'quay'], [-3319, 1071, 'quay', 'cut'],
  [-3339, 1061, 'quay', 'cut'], [-3393, 1061, 'quay', 'cut'], [-3421, 1074, 'quay', 'cut'],
  [-3517, 1074, 'quay', 'cut'], [-3565, 1059, 'rock'], [-3607, 1062, 'rock'],
  [-3658, 1075, 'rock'], [-3717, 1053, 'rock'], [-3744, 1006, 'rock'], [-3738, 967, 'rock'],
  [-3721, 927, 'rock'], [-3730, 884, 'rock'], [-3745, 847, 'rock'], [-3732, 785, 'rock'],
  [-3705, 747, 'rock'], [-3665, 735, 'rock'], [-3630, 718, 'quay', 'cut'],
  [-3624, 686, 'quay', 'cut'], [-3624, 660, 'quay', 'cut'], [-3636, 650, 'quay', 'cut'],
  [-3636, 617, 'quay', 'cut'], [-3627, 606, 'quay', 'cut'], [-3627, 578, 'rock'],
  [YARD_LINE.west, YARD_LINE.z, 'quay', 'cut'],
];
const coast = shoreCurve(shore, 6);
// The polygon closes across the yard. The sea wall and foam stop at its ends.
export const WEST_EDGE = Float64Array.from([...coast.pts, YARD_LINE.west, YARD_LINE.z]);
export const WEST_BANK = coast.edge;
const ground = new OutlineIndex([WEST_EDGE], true);
export const onWestCity = (x: number, z: number) => rectContains(WEST_BOX, x, z) && ground.contains(x, z);
export const westShore = new LineIndex([WEST_EDGE], 45);

// The central street starts at the square between Kiln Lane and Keel Street.
type Point = [x: number, z: number];
const survey: Array<Array<Point | null>> = [
  [[-3706, 772], [-3638, 760], [-3564, 752], null,         [-3428, 752], [-3336, 746], [-3248, 746], [-3150, 756], [-3074, 766]],
  [[-3706, 854], [-3638, 854], [-3564, 854], [-3496, 854], [-3428, 854], [-3336, 846], [-3248, 846], [-3150, 846], [-3060, 860]],
  [[-3694, 946], [-3628, 946], [-3564, 946], [-3496, 946], [-3428, 946], [-3336, 938], [-3242, 938], [-3150, 938], [-3060, 948]],
  [[-3694, 1019], [-3628, 1019], [-3564, 1027], [-3496, 1031], [-3428, 1031], [-3336, 1041], [-3242, 1041], [-3150, 1027], [-3074, 1027]],
];
const along = ['Reef Esplanade', 'Cordage Ave', 'Douglas Ave', 'Spindrift Dr'];
const across = ['Alder Way', 'Cooper St', 'Kiln Lane', 'Wren Lane', 'Keel St', 'Aster St', 'Forester St', 'Halyard St', 'Basin Dr'];
const surveyRow = (row: number) => survey[row]!.filter((p): p is Point => !!p);
export const WEST_CORNERS = [0, 3].flatMap(r => [survey[r]![0]!, survey[r]![8]!]);
export const WEST_JUNCTIONS = survey.flatMap(row => row.filter((p): p is Point => !!p));
export const WEST_ROADS: CountryRoad[] = [];
export const WEST_SIDES: Array<{ road: string; path: Float64Array }> = [];
export const WEST_HALF = 5;
export const WEST_WALK = 7.5;

/** Leave 16 m of tangent on each approach to the lights. A pair of equal radius arcs makes
 * up the transverse displacement with matching headings at both ends and at the inflection. */
function sweep(line: Centreline, [ax, az]: Point, [bx, bz]: Point, east: boolean): void {
  const across = east ? az - bz : bx - ax;
  if (!across) {
    line.to(bx, bz);
    return;
  }
  const l = ((east ? bx - ax : bz - az) - 32) / 2;
  const d = across / 2;
  const r = (l * l + d * d) / (2 * Math.abs(d));
  const turn = 360 * Math.atan2(d, l) / Math.PI;
  const n = Math.max(1, Math.round(l / 11));
  line.to(ax + (east ? 16 : 0), az + (east ? 0 : 16)).arc(r, turn, n).arc(r, -turn, n).to(bx, bz);
}

// Street lengths between kerb corners, oriented so the road is always on the walker's left.
function sides(road: string, pts: Float64Array, east: boolean): void {
  for (const d of [WEST_WALK, -WEST_WALK]) {
    const path = offsetLine(pts, d);
    const k = east ? 0 : 1;
    path[k]! += WEST_WALK;
    path[path.length - 2 + k]! -= WEST_WALK;
    // Split by the promenade entrance so pedestrians can leave the
    // through street there without an extra road node or traffic light.
    let walk = path;
    if (!east && path[1]! < YARD_WALK_Z && path[3]! > YARD_WALK_Z) {
      walk = Float64Array.of(path[0]!, path[1]!, path[0]!, YARD_WALK_Z, path[2]!, path[3]!);
    } else if (east && pts[1] === RIVET_Z) {
      const z = path[1]!;
      walk = Float64Array.of(path[0]!, z, COURT_WALKS[0], z, COURT_WALKS[1], z, path[2]!, z);
    }
    WEST_SIDES.push({ road, path: d > 0 ? walk : reversed(walk) });
  }
}

const sections = new Map<Point, Map<Point, Float64Array>>();
function street(name: string, nodes: Point[], east: boolean): CountryRoad {
  const [x, z] = nodes[0]!;
  const line = new Centreline(x, z, east ? Math.PI / 2 : 0);
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]!, b = nodes[i]!;
    const start = line.pts.length - 2;
    sweep(line, a, b, east);
    const path = Float64Array.from(line.pts.slice(start));
    if (!sections.has(a)) sections.set(a, new Map());
    sections.get(a)!.set(b, path);
    sides(name, path, east);
  }
  const road: CountryRoad = { name, pts: line.pts, radii: line.radii, kind: 'country', width: WEST_HALF * 2, lanes: 1, priority: 1 };
  WEST_ROADS.push(road);
  return road;
}
const rows = along.map((name, i) => street(name, surveyRow(i), true));
const columns = across.map((name, i) => street(name, survey.map(row => row[i]).filter((p): p is Point => !!p), false));

// The two old shipyard streets run at grade through the new district.
export const YARD_STREETS = [2, 4].map(i => {
  const landing = survey[0]![i]!;
  const x = landing[0];
  const z = INLET_JUNCTIONS.find(q => q.x === x && q.z > 490)!.z;
  const crossing: Point = [x, RIVET_Z];
  WEST_JUNCTIONS.push(crossing);
  return { x, z, crossing, road: street(across[i]!, [[x, z], crossing, landing], false) };
});
export const RIVET_AVE = street('Rivet Ave', YARD_STREETS.map(s => s.crossing), true);

// A closed loop along the middle of four roads. Omit each side's last point at the corner.
const loop = (n: ArrayLike<number>, e: ArrayLike<number>, s: ArrayLike<number>, w: ArrayLike<number>) =>
  Float64Array.from([n, e, reversed(s), reversed(w)].flatMap(p => Array.from(p).slice(0, -2)));
// Open the outer rim where it turns north into the yards. Its two ends
// continue the outside kerbs of the Foundry Crescent junctions to the metre.
const ring = Array.from(offsetLine(loop(rows[0]!.pts, columns[8]!.pts, rows[3]!.pts, columns[0]!.pts), -WEST_HALF, true));
const kiln = YARD_STREETS[0]!.x, keel = YARD_STREETS[1]!.x;
const reefZ = ring[ring.indexOf(kiln) + 1]!;
export const WEST_RIM = [
  keel + WEST_HALF, YARD_LINE.z, keel + WEST_HALF, reefZ, ...ring.slice(ring.indexOf(keel) + 2),
  ...ring.slice(0, ring.indexOf(kiln)), kiln - WEST_HALF, reefZ, kiln - WEST_HALF, YARD_LINE.z,
];
const section = (a: Point, b: Point) => sections.get(a)!.get(b)!;
export interface WestBlock {
  id: number;
  row: number;
  col: number;
  role: 'city' | 'plaza' | 'park';
  /** Axis-aligned frontage envelope, at least 11 m from each centre line. */
  build: Rect;
}
export const WEST_BLOCKS: WestBlock[] = [];
export const WEST_KERBS: Float64Array[] = [];
for (let row = 0; row < 3; row++) {
  const top = survey[row]!, bottom = survey[row + 1]!;
  for (let i = 0; i < 8; i++) {
    if (!top[i]) continue;
    const j = top[i + 1] ? i + 1 : i + 2;
    const nw = top[i]!, ne = top[j]!, sw = bottom[i]!, se = bottom[j]!;
    const n = section(nw, ne), w = section(nw, sw), e = section(ne, se);
    const s = j === i + 1 ? section(sw, se) : [...section(sw, bottom[i + 1]!), ...section(bottom[i + 1]!, se).slice(2)];
    const build = mkRect(Math.max(nw[0], sw[0]) + 11, Math.max(nw[1], ne[1]) + 11,
      Math.min(ne[0], se[0]) - 11, Math.min(sw[1], se[1]) - 11);
    const role = row === 0 && i === 2 ? 'plaza' : row === 2 && i === 0 ? 'park' : 'city';
    const col = i === 3 ? 7 : i > 3 ? i - 1 : i;
    WEST_KERBS.push(offsetLine(loop(n, e, s, w), WEST_HALF, true));
    WEST_BLOCKS.push({ id: WEST_BLOCKS.length, row, col, role, build });
  }
}

// Rivet Yard. Split the large mill blocks with an open rail court on the
// alignment of the market clock. Smaller lots face out to both waterfronts.
for (const [north, south, row] of [[YARD_LINE.z, RIVET_Z - WEST_HALF, -2], [RIVET_Z + WEST_HALF, reefZ, -1]] as const) {
  const a = kiln + WEST_HALF, b = keel - WEST_HALF;
  // Keep the north edge last. At the survey join there is no kerb across it.
  WEST_KERBS.push(Float64Array.of(b, north, b, south, a, south, a, north));
  const minZ = row === -2 ? 555 : RIVET_Z + 11;
  const maxZ = row === -2 ? RIVET_Z - 11 : 702;
  const yards = [[-3608, kiln - 11], [kiln + 11, -3505], [-3487, keel - 11], [keel + 11, -3349]];
  for (const [col, pair] of yards.entries()) {
    const build = mkRect(pair[0]!, minZ, pair[1]!, maxZ);
    WEST_BLOCKS.push({ id: WEST_BLOCKS.length, row, col, role: 'city', build });
  }
}

const roads = new LineIndex(WEST_ROADS.map(r => Float64Array.from(r.pts)), 24);
export const westRoadDistance = (x: number, z: number) => roads.dist(x, z);
// Share the actual outlines with the tyre contact surface. Distance to the centreline
// alone rounds off the square intersection pads at the four ends of the boulevard.
const streets = new OutlineIndex([Float64Array.from(WEST_RIM), ...WEST_KERBS], true);
export const onWestStreet = (x: number, z: number) => streets.contains(x, z);

// Small groups of parallel spaces on the waterside of the promenade, clear of the yard streets.
export const WEST_PARKING: ParkingSpot[] = [];
for (const [x, z, direction, count = 5] of [
  [-3638, 742.5, -1], [-3514, 735, -1, 3], [-3481.6, 735, -1, 2], [-3294, 733.6, -1], [-3112, 740, -1],
  [-3112, 1044, 1], [-3278, 1056, 1], [-3454, 1047, 1], [-3658, 1035, 1],
] as const) {
  for (let i = 0; i < count; i++) {
    WEST_PARKING.push({ x: x + (i - (count - 1) / 2) * 7.2, z, heading: direction * Math.PI / 2 });
  }
}

export function layWestCity(layout: CityLayout): void {
  const walk = (ax: number, az: number, bx: number, bz: number) => layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  for (const { path: p } of WEST_SIDES) {
    for (let k = 2; k < p.length; k += 2) walk(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
  }
  const d = WEST_WALK;
  for (const [x, z] of WEST_JUNCTIONS) for (const side of [-d, d]) {
    walk(x - d, z + side, x + d, z + side);
    walk(x + side, z - d, x + side, z + d);
  }
  // Walkers follow the rails under the cranes, crossing Rivet Avenue
  // at the lights on each end of the block.
  for (const x of COURT_WALKS) {
    walk(x, YARD_WALK_Z, x, RIVET_Z - d);
    walk(x, RIVET_Z + d, x, COURT_SOUTH_Z);
  }
  laySeawall(layout);
}
