// The Southbank survey. Every street runs between actual junctions, including the
// three streets continuing south from the inlet. Trace the kerbs from the same lines.
import { mkRect, rectContains, type CityLayout, type ParkingSpot } from '../layout';
import { LineIndex, OutlineIndex, offsetLine, reversed } from '../outline';
import { blockFaces, diagonal, sweep } from './blockFaces';
import { POOL_RING, WEST_EDGE } from './westCoast';
import { Centreline } from './centreline';
import { INLET_JUNCTIONS, YARD_LINE } from './inletRoads';
import { COURT_WALKS } from './rivetYard';
import { publicPassages } from './southPlaces';
import { COURT_SOUTH_Z, laySeawall, SEAWALL_WALK, YARD_WALK_Z } from './westSeawall';
import type { CountryRoad } from './index';

export { WEST_BLOCKS } from './southParcels';
export { WEST_EDGE, WEST_BANK } from './westCoast';
export const SOUTHBANK = 'Southbank';
export const RIVET_Z = 624;
export const WEST_BOX = mkRect(-3764, YARD_LINE.z, -2770, 1086);
/** The streets of Cedar Harbour, the West End, Glass Inlet and Kiln Point: a city's blocks with a light on every corner. */
const PORT_BOX = mkRect(-3850, -155, -3150, YARD_LINE.z);
/** Whether (x, z) is in the second city, Southbank included, whose traffic and crowd are a city's and not the county's. */
export const inSecondCity = (x: number, z: number) => rectContains(PORT_BOX, x, z) || rectContains(WEST_BOX, x, z);
const ground = new OutlineIndex([WEST_EDGE, POOL_RING], true);
export const onWestCity = (x: number, z: number) => rectContains(WEST_BOX, x, z) && ground.contains(x, z);
export const westShore = new LineIndex([WEST_EDGE], 45);

type Point = [x: number, z: number];
export const WEST_ROADS: CountryRoad[] = [];
export const WEST_SIDES: Array<{ road: string; path: Float64Array }> = [];
export const WEST_HALF = 5;
export const WEST_WALK = 7.5;

// Street lengths between kerb corners, oriented so the road is always on the walker's left.
function sides(road: string, pts: Float64Array, east: boolean): void {
  for (const d of [WEST_WALK, -WEST_WALK]) {
    const path = offsetLine(pts, d);
    const k = east ? 0 : 1;
    path[k]! += WEST_WALK;
    path[path.length - 2 + k]! -= WEST_WALK;
    // Split the footway, not the road, at the waterfront path and the rail court.
    let walk = path;
    if (!east && path[1]! < YARD_WALK_Z) {
      walk = Float64Array.of(path[0]!, path[1]!, path[0]!, YARD_WALK_Z, path[2]!, path[3]!);
    } else if (east && pts[1] === RIVET_Z && pts[0] === -3564) {
      const z = path[1]!;
      walk = Float64Array.of(path[0]!, z, COURT_WALKS[0], z, COURT_WALKS[1], z, path[2]!, z);
    }
    WEST_SIDES.push({ road, path: d > 0 ? walk : reversed(walk) });
  }
}

const sections: Float64Array[] = [];
const junctions = new Map<string, { point: Point; arms: number }>();
function street(name: string, east: boolean, nodes: Point[]): CountryRoad {
  const [x, z] = nodes[0]!;
  const line = new Centreline(x, z, east ? Math.PI / 2 : 0);
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]!, b = nodes[i]!;
    const start = line.pts.length - 2;
    if (east && Math.abs(a[1] - b[1]) > 80) diagonal(line, a, b, true);
    else sweep(line, a, b, east);
    const path = Float64Array.from(line.pts.slice(start));
    sides(name, path, east);
    // The lane graph crosses the seam uninterrupted. This district's pavement starts at the seam.
    if (path[1]! < YARD_LINE.z) path[1] = YARD_LINE.z;
    sections.push(path);
    for (const point of [a, b]) if (point[1] >= YARD_LINE.z) {
      const key = point.join();
      if (!junctions.has(key)) junctions.set(key, { point, arms: 0 });
      junctions.get(key)!.arms++;
    }
  }
  const road: CountryRoad = { name, pts: line.pts, radii: line.radii, kind: 'country', width: WEST_HALF * 2, lanes: 1, priority: 1 };
  WEST_ROADS.push(road);
  return road;
}

// Three north-south spines, each with an uninterrupted view back to the downtown towers.
const avenues = [
  { name: 'Kiln Lane', stops: [752, 854, 946] },
  { name: 'Keel St', stops: [752, 854, 946, 1026] },
  { name: 'Cambie Ave', stops: [716, 854, 948, 1026] },
];
export const YARD_STREETS = INLET_JUNCTIONS.filter(j => j.southern).map(({ x, z }, index) => {
  const { name, stops } = avenues[index]!;
  const crossing: Point = [x, RIVET_Z];
  const south = stops.map((v): Point => [x, v]);
  return { x, z, crossing, road: street(name, false, [[x, z], crossing, ...south]) };
});

export const RIVET_AVE = street('Rivet Ave', true, [[-3564, 624], [-3428, 624], [-3324, 624], [-3220, 624], [-3156, 624]]);
street('Reef Esplanade', true, [[-3706, 770], [-3564, 752], [-3428, 752], [-3324, 719], [-3220, 716]]);
street('Cordage Ave', true, [[-3706, 854], [-3638, 854], [-3564, 854], [-3496, 854], [-3428, 854], [-3324, 854], [-3220, 854], [-3050, 955]]);
street('Douglas Ave', true, [[-3694, 946], [-3628, 946], [-3564, 946], [-3496, 946], [-3428, 946], [-3324, 924], [-3220, 948], [-3120, 966]]);
street('Spindrift Dr', true, [[-3694, 1019], [-3628, 1019], [-3496, 1034], [-3428, 1026]]);
street('Alder Way', false, [[-3706, 770], [-3706, 854], [-3694, 946], [-3694, 1019]]);
street('Cooper St', false, [[-3638, 854], [-3628, 946], [-3628, 1019]]);
street('Wren Lane', false, [[-3496, 854], [-3496, 946], [-3496, 1034]]);
street('Aster St', false, [[-3324, 624], [-3324, 719], [-3324, 854], [-3324, 924]]);

// The southeast roads follow the diagonal freight alignment out to Breaker Point.
street('Kingsway', true, [[-3220, 716], [-3050, 847], [-2854, 939]]);
street('Breaker St', true, [[-3156, 713], [-3050, 735], [-2949, 747], [-2854, 755]]);
street('Freight Way', true, [[-2949, 834], [-2854, 834]]);
street('Aster Quay', true, [[-3220, 1026], [-3120, 1028], [-3050, 1028], [-2854, 998]]);
street('Halyard St', false, [[-3156, 624], [-3156, 713]]);
street('Main St', false, [[-3050, 735], [-3050, 847], [-3050, 955], [-3050, 1028]]);
street('Anchor St', false, [[-2949, 747], [-2949, 834]]);
street('Basin Dr', false, [[-2854, 755], [-2854, 834], [-2854, 939], [-2854, 998]]);
street('Farrier St', false, [[-3120, 966], [-3120, 1028]]);

const vertices = [...junctions.values()];
export const WEST_JUNCTIONS = vertices.map(v => v.point);
export const WEST_CORNERS = vertices.filter(v => v.arms === 2).map(v => v.point);
const { blocks, open } = blockFaces(sections, WEST_HALF);
// The first cut is the west side of Kiln Lane. Its kerb runs around the whole city.
// The remaining kerbs stop at the mill blocks in the adjoining survey.
export const WEST_RIM = Array.from(reversed(open[0]!));
export const WEST_KERBS = [...blocks, ...open.slice(1)];

const roads = new LineIndex(WEST_ROADS.map(r => Float64Array.from(r.pts)), 24);
export const westRoadDistance = (x: number, z: number) => roads.dist(x, z);
const streets = new OutlineIndex([Float64Array.from(WEST_RIM), ...WEST_KERBS], true);
export const onWestStreet = (x: number, z: number) => streets.contains(x, z);

export const WEST_PARKING: ParkingSpot[] = [];
for (const [x, z, direction, count = 5] of [
  [-3673, 751, -1], [-3514, 735, -1, 3], [-3481.6, 735, -1, 2], [-3070, 713, -1],
  [-2885, 736, -1], [-3078, 868, 1, 3], [-2897, 1018, 1], [-3152, 1044, 1], [-3454, 1047, 1], [-3658, 1035, 1],
] as const) {
  for (let i = 0; i < count; i++) {
    WEST_PARKING.push({ x: x + (i - (count - 1) / 2) * 7.2, z, heading: direction * Math.PI / 2 });
  }
}

const beachWalk = WEST_SIDES.find(s => s.road === 'Reef Esplanade' && s.path[0]! < -3690)!;
export const WEST_PASSAGES = publicPassages(beachWalk.path, SEAWALL_WALK);

export function layWestCity(layout: CityLayout): void {
  const walk = (ax: number, az: number, bx: number, bz: number) => layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  for (const p of [...WEST_SIDES.map(s => s.path), ...WEST_PASSAGES]) {
    for (let k = 2; k < p.length; k += 2) walk(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
  }
  const d = WEST_WALK;
  for (const [x, z] of WEST_JUNCTIONS) for (const side of [-d, d]) {
    walk(x - d, z + side, x + d, z + side);
    walk(x + side, z - d, x + side, z + d);
  }
  for (const x of COURT_WALKS) {
    walk(x, YARD_WALK_Z, x, RIVET_Z - d);
    walk(x, RIVET_Z + d, x, COURT_SOUTH_Z);
  }
  laySeawall(layout);
}
