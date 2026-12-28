// Where the axis of the old port meets the diagonal West End. The cuts at the
// bridges and the two lanes give the pavement, the street mesh and the footpaths
// identical endpoints, including the curved approaches round the point.
import type { ParkingSpot, Rect } from '../layout';
import type { CountryRoad } from './index';
import { blockFaces, sweep } from './blockFaces';
import { Centreline } from './centreline';
import { LineIndex, OutlineIndex, offsetLine, shoreCurve } from '../outline';

export const QUAY = { minX: -3658, minZ: -26, maxX: -3268, maxZ: 256 };
export const WEST_END = { minX: -3838, minZ: -153, maxX: -3658, maxZ: 162 };
// Hotel forecourt, Fir Street service court and the two mews either side
// of Cedar Street. Keep a full driving aisle between each row and the shops.
export const MOTOR_COURTS: readonly Rect[] = [
  { minX: -3786, minZ: 8.5, maxX: -3759, maxZ: 16.75 },
  { minX: -3289, minZ: 92.5, maxX: -3271, maxZ: 106 },
  { minX: -3550, minZ: 161.5, maxX: -3519, maxZ: 176 },
  { minX: -3497, minZ: 159.5, maxX: -3464, maxZ: 173.5 },
];
export const DOWNTOWN_PARKING: ParkingSpot[] = [];
// Angle the noses out. With all three bays occupied a van can leave in one turn.
for (const x of [-3782, -3772.4, -3762.8]) DOWNTOWN_PARKING.push({ x, z: 14.15, heading: -Math.PI / 2 - 0.34 });
for (const [x, z, count] of [[-3286, 96, 4], [-3544, 165, 5], [-3489, 163, 5]] as const) {
  for (let i = 0; i < count; i++) DOWNTOWN_PARKING.push({ x: x + 4 * i, z, heading: 0 });
}

export const HARBOUR_FRONT = -3838;
export const CEDAR_PIER_HEAD = { minX: -3956, minZ: 49, maxX: -3940, maxZ: 76 };
export const PIER_WAY = { minX: CEDAR_PIER_HEAD.maxX, minZ: 56, maxX: HARBOUR_FRONT, maxZ: 66 };
export const PIER_Z = 61;
export const POINT_EDGE = Float64Array.from(shoreCurve([
  [-3658, 162, 'quay', 'cut'], [-3692, 157, 'quay'], [-3735, 138, 'quay'], [-3758, 111, 'quay'],
  [-3806, 98, 'quay'], [-3838, 81, 'quay', 'cut'], [-3838, -88, 'quay', 'cut'],
  [-3829, -113, 'quay'], [-3798, -131, 'quay'], [-3769, -146, 'quay'],
  [-3742, -136, 'quay'], [-3710, -103, 'quay'], [-3691, -62, 'quay'],
  [-3658, -26, 'quay', 'cut'], [-3658, 162, 'quay', 'cut'],
], 4).pts);
const point = new OutlineIndex([POINT_EDGE], true);
export const onPoint = (x: number, z: number) => x >= WEST_END.minX && x <= WEST_END.maxX && z >= WEST_END.minZ && z <= WEST_END.maxZ && point.contains(x, z);
// The second cove is open to the Narrows. Carry the sea wall round it to
// the north kerb of Pacific Way, leaving the ship channel under the span.
export const PENDER_EDGE = Float64Array.from(shoreCurve([
  [-3470, -26, 'quay', 'cut'], [-3446, -36, 'quay'], [-3403, -65, 'quay'],
  [-3339, -62, 'quay'], [-3300, -45, 'quay'], [-3268, -34, 'quay'],
  [-3239, -36, 'quay'], [-3207, -16, 'quay'], [-3196, 16, 'quay'],
  // Cut back the east corner to leave a boat length astern on the
  // straight run past the west pylon.
  [-3225, 48, 'quay'], [-3247, 77, 'quay'], [-3263, 91, 'quay'],
  [-3268, 107, 'quay', 'cut'], [-3268, 111, 'quay', 'cut'],
], 3.2).pts);
const wharf = new OutlineIndex([Float64Array.from([...PENDER_EDGE, -3268, -26])], true);
export const DOWNTOWN_RIM = Float64Array.from([-3658, 256, ...POINT_EDGE, ...PENDER_EDGE, -3268, 256]);
export const onDowntown = (x: number, z: number) =>
  (x >= QUAY.minX && x <= QUAY.maxX && z >= QUAY.minZ && z <= QUAY.maxZ) ||
  (x >= -3470 && x <= -3190 && z >= -70 && z <= 107 && wharf.contains(x, z)) || onPoint(x, z);

type Junction = readonly [number, number];
const inlet = [[-3798, -44], [-3720, -22], [-3608, 16], [-3508, 16], [-3408, 16], [-3316, 35]] as const;
const pacific = [[-3798, 56], [-3706, 88], [-3608, 116], [-3508, 116], [-3426, 116], [-3308, 116]] as const;
const granite = [[-3608, 216], [-3508, 216], [-3408, 216], [-3308, 216]] as const;
export const DOWNTOWN_JUNCTIONS: readonly Junction[] = [...inlet, ...pacific, ...granite];
export const DOWNTOWN_CORNERS = [pacific[0]];
export const DOWNTOWN_ROADS: CountryRoad[] = [];
export const DOWNTOWN_SECTIONS: Float64Array[] = [];
export const DOWNTOWN_WALKS: Float64Array[] = [];

// A cut continues with the next district, so only trim for a signal at this end.
function section(p: Float64Array, cut = false) {
  DOWNTOWN_SECTIONS.push(p);
  const n = p.length;
  for (const d of [-7.5, 7.5]) {
    const path = offsetLine(p, d);
    for (let j = 0; j < 2; j++) {
      path[j]! += 7.5 * Math.sign(p[j + 2]! - p[j]!);
      if (!cut) path[n - 2 + j]! -= 7.5 * Math.sign(p[n - 2 + j]! - p[n - 4 + j]!);
    }
    DOWNTOWN_WALKS.push(path);
  }
}
function add(name: string, { pts, radii }: Centreline) {
  const r: CountryRoad = { name, pts, radii, lanes: 1, kind: 'country', width: 10, priority: 1 };
  DOWNTOWN_ROADS.push(r);
  return r;
}
export const INLET_WALK: [number, number][] = [], PACIFIC_WALK: [number, number][] = [];
function street(name: string, nodes: readonly Junction[], east: boolean) {
  const line = new Centreline(...nodes[0]!, east ? Math.PI / 2 : 0);
  for (let j = 1; j < nodes.length; j++) {
    const start = line.pts.length - 2;
    sweep(line, nodes[j - 1]!, nodes[j]!, east);
    section(Float64Array.from(line.pts.slice(start)));
    if (nodes[j - 1]![0] < -3608 && (nodes === inlet || nodes === pacific)) {
      const p = DOWNTOWN_WALKS.at(nodes === inlet ? -1 : -2)!;
      const walk = nodes === inlet ? INLET_WALK : PACIFIC_WALK;
      for (let j = 0; j < p.length; j += 2) walk.push([p[j]!, p[j + 1]!]);
    }
  }
  return add(name, line);
}

street('Inlet St', inlet, true);
export const DOWNTOWN_PACIFIC = street('Pacific Way', pacific, true);
street('Granite St', granite, true);
street('Marine Pde', [inlet[0], pacific[0]], false);
street('Bayside St', [inlet[1], pacific[1]], false);
['Seawall Dr', 'Cedar St', 'Orca St', 'Fir St'].forEach((name, i) =>
  street(name, [inlet[i + 2]!, pacific[i + 2]!, granite[i]!], false));
const crescent = new Centreline(...inlet[0], Math.PI).to(-3798, -73).arc(39, -180, 14).to(...inlet[1]);
add('Sunset Cres', crescent);
section(Float64Array.from(crescent.pts));

// Continue Orca Street north around the shops and return along Inlet Street.
// Two easements keep the wharf road clear of the stone bank and the sea wall.
const pender = new Centreline(...inlet[4], Math.PI).to(-3408, -6).arc(28, -90, 8);
sweep(pender, [-3380, -34], [-3310, -23], true);
pender.to(-3247, -23).arc(29, -180, 16).to(...inlet[5]);
export const PENDER_ROAD = add('Pender St', pender);
section(Float64Array.from(pender.pts));

for (const x of [-3608, -3408, -3308]) section(Float64Array.of(x, 216, x, 256), true);
for (const z of [116, 216]) section(Float64Array.of(-3308, z, -3268, z), true);

const net = new LineIndex(DOWNTOWN_SECTIONS, 18);
export const cityRoadDistance = (x: number, z: number) => net.dist(x, z);
export const { blocks: DOWNTOWN_BLOCKS, open: margins } = blockFaces(DOWNTOWN_SECTIONS);
