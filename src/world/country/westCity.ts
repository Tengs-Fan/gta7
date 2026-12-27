// Cedar Harbour south of Kiln Point. The street survey is shared by the lane graph, the block
// fronts, both pavements and the chart. A pair of older wharves determines the spacing of the bridges.
import { mkRect, rectContains, type ParkingSpot, type Rect } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, reversed, shoreCurve, type Shore } from '../outline';
import { Centreline } from './centreline';
import { INLET_JUNCTIONS } from './inletRoads';
import type { CountryRoad } from './index';

export const SOUTHBANK = 'Southbank';
export const WEST_BOX = mkRect(-3750, 702, -3020, 1080);
const shore: Shore[] = [
  [-3602, 708, 'quay', 'cut'], [-3511, 708, 'quay', 'cut'], [-3502, 720, 'quay', 'cut'],
  [-3477, 720, 'quay', 'cut'], [-3468, 708, 'quay', 'cut'], [-3377, 708, 'quay', 'cut'],
  [-3334, 722, 'quay'], [-3281, 716, 'quay', 'cut'], [-3204, 716, 'quay', 'cut'],
  [-3190, 734, 'quay', 'cut'], [-3166, 734, 'quay', 'cut'], [-3152, 726, 'rock'],
  [-3088, 713, 'rock'], [-3046, 729, 'rock'], [-3027, 773, 'rock'], [-3038, 811, 'rock'],
  [-3026, 848, 'quay', 'cut'], [-3026, 920, 'quay', 'cut'], [-3040, 952, 'rock'],
  [-3033, 994, 'rock'], [-3049, 1043, 'rock'], [-3090, 1064, 'rock'], [-3140, 1060, 'rock'],
  [-3176, 1045, 'quay'], [-3216, 1064, 'quay'], [-3319, 1071, 'quay', 'cut'],
  [-3339, 1061, 'quay', 'cut'], [-3393, 1061, 'quay', 'cut'], [-3421, 1074, 'quay', 'cut'],
  [-3517, 1074, 'quay', 'cut'], [-3565, 1059, 'rock'], [-3607, 1062, 'rock'],
  [-3658, 1075, 'rock'], [-3717, 1053, 'rock'], [-3744, 1006, 'rock'], [-3738, 967, 'rock'],
  [-3721, 927, 'rock'], [-3730, 884, 'rock'], [-3745, 847, 'rock'], [-3732, 785, 'rock'],
  [-3705, 747, 'rock'], [-3665, 735, 'rock'], [-3630, 718, 'rock'],
];
const coast = shoreCurve([...shore, shore[0]!], 6);
/** Closed land polygon, open polyline returning to the first point, and kind of each stretch of the latter. */
export const WEST_LAND = Float64Array.from(coast.pts);
export const WEST_EDGE = Float64Array.from([...coast.pts, ...coast.pts.slice(0, 2)]);
export const WEST_BANK = coast.edge;
const ground = new OutlineIndex([WEST_LAND], true);
export const onWestCity = (x: number, z: number) => rectContains(WEST_BOX, x, z) && ground.contains(x, z);
export const westShore = new LineIndex([WEST_EDGE], 45);

// The central street starts at the square between the two bridge landings.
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
    WEST_SIDES.push({ road, path: d > 0 ? path : reversed(path) });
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

/** The two road links are also walks. Leave flat ground through the crossings at both ends. */
export const WEST_BRIDGES = [2, 4].map(i => {
  const landing = survey[0]![i]!;
  const x = landing[0];
  const z = INLET_JUNCTIONS.find(q => q.x === x && q.z > 490)!.z;
  const road = street(across[i]!, [[x, z], landing], false);
  const rect = mkRect(x - 9, z + 10, x + 9, landing[1] - 10);
  return { x, road, rect, north: i === 2 ? 556 : 594, south: 692 };
});
export const KILN_BRIDGE = WEST_BRIDGES[0]!;
export const KEEL_BRIDGE = WEST_BRIDGES[1]!;
export const KEEL_MAST = KEEL_BRIDGE.north - 2;

// A closed loop along the middle of four roads. Omit each side's last point at the corner.
const loop = (n: ArrayLike<number>, e: ArrayLike<number>, s: ArrayLike<number>, w: ArrayLike<number>) =>
  Float64Array.from([n, e, reversed(s), reversed(w)].flatMap(p => Array.from(p).slice(0, -2)));
export const WEST_RIM = Array.from(offsetLine(loop(rows[0]!.pts, columns[8]!.pts, rows[3]!.pts, columns[0]!.pts), -WEST_HALF, true));
// Open the perimeter pavement on the two approaches until the deck sits above the kerb.
for (const { x, rect } of WEST_BRIDGES) {
  const z = rect.maxZ + 5, end = rect.maxZ - 12;
  const a = x - WEST_HALF, b = x + WEST_HALF;
  WEST_RIM.splice(WEST_RIM.indexOf(x), 2, a, z, a, end, b, end, b, z);
}
const section = (a: Point, b: Point) => sections.get(a)!.get(b)!;
export interface WestBlock {
  id: number;
  row: number;
  col: number;
  role: 'city' | 'plaza' | 'park';
  kerb: Float64Array;
  /** Axis-aligned frontage envelope, at least 11 m from each centre line. */
  build: Rect;
}
export const WEST_BLOCKS: WestBlock[] = [];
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
    WEST_BLOCKS.push({ id: WEST_BLOCKS.length, row, col, role, kerb: offsetLine(loop(n, e, s, w), WEST_HALF, true), build });
  }
}

const roads = new LineIndex(WEST_ROADS.map(r => Float64Array.from(r.pts)), 24);
export const westRoadDistance = (x: number, z: number) => roads.dist(x, z);
// Share the actual outlines with the tyre contact surface. Distance to the centreline
// alone rounds off the square intersection pads at the four ends of the boulevard.
const streets = new OutlineIndex([Float64Array.from(WEST_RIM), ...WEST_BLOCKS.map(b => b.kerb)], true);
export const onWestStreet = (x: number, z: number) => streets.contains(x, z);

// Small groups of parallel spaces on the waterside of the promenade, clear of the bridge approaches.
export const WEST_PARKING: ParkingSpot[] = [];
for (const [x, z, direction] of [
  [-3638, 742.5, -1], [-3500, 735, -1], [-3294, 733.6, -1], [-3112, 740, -1],
  [-3112, 1044, 1], [-3278, 1056, 1], [-3454, 1047, 1], [-3658, 1035, 1],
] as const) {
  for (let i = -2; i <= 2; i++) WEST_PARKING.push({ x: x + i * 7.2, z, heading: direction * Math.PI / 2 });
}
