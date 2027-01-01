// The city's streets as they lie on the ground: each a centre line between two junctions, and each block the shape its
// kerbs leave. The junctions keep their grid names (i, j) and their four arms; where they stand and how the streets run
// between them is the street plan's business (streetPlan.ts).

import type { BluffPlan } from './bluffs';
import type { CityLayout, Rect, RoadLine } from './layout';
import type { Quarter } from './gables';
import type { SightPlan } from './sights';

export interface Street {
  /** Its place in layout.streets. */
  id: number;
  /** The junctions at its ends (j * (n + 1) + i): from west to east or from north to south, by the grid's names. */
  a: number;
  b: number;
  line: RoadLine;
  width: number;
  /** The centre line from a to b as x, z pairs: two points on a straight street. */
  pts: Float64Array;
  /**
   * Metres along pts from a, and from b, to where the junction there ends: its lanes, its stop lines and its crossings
   * start from it (a zebra lies from the trim to CROSSWALK_W further, the lanes on from there). On the grid half the
   * crossing road's width.
   */
  trimA: number;
  trimB: number;
}

/** A kerb that belongs to no block, walked with the pavement on the same side as a block's outline (its right). */
export interface Kerb {
  pts: Float64Array;
  /** The pavement's far edge, opposite each point: SIDEWALK_W off, or the coast where it is nearer (the water's edge). */
  back: Float64Array;
  /**
   * The ring road's outer kerb, a kerb along the quay round a sea cell or across the canal's green banks, or no kerb: the
   * edge of the blocks along those banks, whose pavement (`pts` to `back`) is the block's.
   */
  kind: 'ring' | 'quay' | 'bank';
  /** Whether it runs round to its first point; one broken at a bridge or at a county road's mouth is open. */
  closed: boolean;
}

export type CoastEdge = 'quay' | 'beach' | 'rock' | 'cliff';

/** A closed curve of the land's edge, x, z pairs clockwise seen from above with the land inside, and what each edge (from its point to the next) is. */
export interface Coast {
  pts: Float64Array;
  edge: CoastEdge[];
}

/** The beach: the sand falls evenly from top[k] (the boardwalk's edge) to foot[k] (the end of the slope under the sea), both at the same z, from north to south. */
export interface Beach {
  top: Float64Array;
  foot: Float64Array;
}

/** A run of cells: bi..bi2 by bj..bj2. */
export interface CellRange {
  bi: number;
  bj: number;
  bi2: number;
  bj2: number;
}

/** A private drive into a block: paving with a turning circle at its end, off the lane graph. */
export interface PlanDrive {
  pts: Float64Array;
  width: number;
  circle: number;
}

/**
 * The city's shape: where its junctions stand and how its streets run. A street is named by its place in the grid,
 * `h<i>,<j>` from junction (i, j) to (i + 1, j) and `v<i>,<j>` from (i, j) to (i, j + 1). The county's gateways, (0, 2) and
 * (0, 8), stay where the grid has them.
 */
export interface StreetPlan {
  name: string;
  /** Where each junction (i, j) stands: x, z at 2 * (j * (n + 1) + i). */
  nodes: Float64Array;
  /** What a street runs through between its junctions, x, z pairs from a to b (Cartier Canal's stretches v3,<j> among them). */
  bends?: Readonly<Record<string, readonly number[]>>;
  /** Run a smooth line along each whole grid line through its junctions and bends; else they are joined as they are. */
  smooth?: boolean;
  /** One block over several cells, the streets between them closed; today's when left out. */
  superblocks?: readonly CellRange[];
  /**
   * The cells without a block, by the water in them, the streets that cross its mouth though no block borders them, and
   * the quay (m) left round it where the coast is not given (a sidewalk's width when left out); today's when left out.
   */
  sea?: ReadonlyArray<{ name: string; cells: ReadonlyArray<readonly [number, number]>; bridges?: readonly string[]; quay?: number }>;
  /** The land's edge without the canal, which is cut along line 3; round the ring road with today's bays when left out. */
  coast?: readonly Coast[];
  beach?: Beach;
  /** The blocks' private drives, each from its street into the block its circle lies in. */
  drives?: readonly PlanDrive[];
  /** Hillcrest Green's hill: its half axes, how far out its top is level, and its height (m). */
  hill?: { rx: number; rz: number; plateau: number; height: number };
  /** Azur Point's seaward side as bluffs (world/bluffs.ts). */
  bluffs?: BluffPlan;
  /** Where a spur of Azur Point's level top reaches out north to the shore, over deep water: its end, and half how wide it is (m). */
  spur?: readonly [x: number, z: number, r: number];
  /** How far (m) from the canal's middle the blocks begin: green banks between them and the water. At the water when left out. */
  valley?: number;
  /** Steel arches over the bridges by which the horizontal street `j` crosses the canal: half their span (m) and how high they rise over the deck. */
  arches?: ReadonlyArray<{ j: number; half: number; rise: number }>;
  /** Green islands off the coast, reached by water: clockwise, a point every 3 m, `sandy` how much of their shore is sand (0 to 1, the county's is 0.66). */
  islands?: ReadonlyArray<{ name: string; pts: Float64Array; sandy: number }>;
  /** The middle of a headland left to itself: a track of trodden earth along it, thickets and groves on either side. */
  wild?: Float64Array;
  /** How much further (m) than the grid's the world reaches south: whole cells of the StaticGrid (12 m). */
  southSea?: number;
  /** The landmarks (sights.ts): each on the block over its cell, before the street on the side it fronts. */
  sights?: readonly SightPlan[];
  /** The blocks with rows of narrow gabled houses (gables.ts). */
  quarters?: readonly Quarter[];
  /** Whether the yards behind the rows each have their use (courts.ts). */
  courts?: boolean;
  /** The cell of the block with the old distillery (distillery.ts). */
  distillery?: { bi: number; bj: number };
  /** Wooden jetties along the axes, a boat moored on the west side of each. */
  jetties?: ReadonlyArray<{ rect: Rect; boat: 'dinghy' | 'speedboat' }>;
  /** The streetcar's loop by its corners, junctions (i, j) joined along the grid's lines, anticlockwise on the map; every street of it an avenue. */
  streetcar?: ReadonlyArray<readonly [number, number]>;
  /** Cars park along the kerbs: the lanes are as narrow as a city's, and KERB_LANE_W of the carriageway is left on either side (kerbParking.ts). */
  kerbside?: boolean;
  /** Whether the city lies too far north for palms. */
  north?: boolean;
  /** Quays of the harbour with a use of their own (world/quays.ts), each a rectangle over its lawn. */
  quays?: readonly Quay[];
  /** The bearing (rad, from east through south) at which the mountains across the bay begin: open sea before it. In the south-east when left out. */
  mountainsFrom?: number;
}

/** `market`: stalls either side of a lane, `sand`: a small beach, `boats`: a yard by the jetties. */
export interface Quay {
  use: 'market' | 'sand' | 'boats';
  rect: Rect;
  /** The market's lane: its middle, and from where to where its stalls stand. */
  lane?: { x: number; z0: number; z1: number };
  /** The way people stroll there, from the promenade's walk and back to it (sidewalks.ts): x, z pairs. */
  stroll?: readonly (readonly [number, number])[];
}

/** The straight grid: the city as it was. */
export const GRID_PLAN: StreetPlan = { name: 'grid', nodes: new Float64Array(0) };

export const streetKey = (vertical: boolean, i: number, j: number) => `${vertical ? 'v' : 'h'}${i},${j}`;

/** Where the straight grid's junctions stand, as a plan has them. */
export function gridNodes(layout: CityLayout): Float64Array {
  return Float64Array.from(layout.hLines.flatMap((h) => layout.vLines.flatMap((v) => [v.pos, h.pos])));
}

/** The straight grid's coast: the land's rectangle and the headlands without the water's rectangles, traced along their sides. */
export function gridCoast(layout: CityLayout): Coast[] {
  const { bounds: b } = layout;
  const land: Rect[] = [{ minX: b.landMinX, minZ: b.landMinZ, maxX: b.beachEndX, maxZ: b.landMaxZ }, ...layout.headlands.flatMap((h) => h.rects)];
  const water = layout.water.flatMap((w) => w.rects);
  const sorted = (v: number[]) => [...new Set(v)].sort((p, q) => p - q);
  // The beach begins at a point of the curve.
  const xs = sorted([...[...land, ...water].flatMap((r) => [r.minX, r.maxX]), b.beachStartX]);
  const zs = sorted([...land, ...water].flatMap((r) => [r.minZ, r.maxZ]));
  const W = xs.length + 1;
  const has = (r: Rect, x: number, z: number) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
  const dry = (i: number, k: number) => {
    if (i < 0 || k < 0 || i > xs.length - 2 || k > zs.length - 2) return false;
    const x = (xs[i]! + xs[i + 1]!) / 2;
    const z = (zs[k]! + zs[k + 1]!) / 2;
    return land.some((r) => has(r, x, z)) && !water.some((r) => has(r, x, z));
  };
  // Every side between a dry cell and a wet one, walked with the dry one on its right.
  const next = new Map<number, number[]>();
  const side = (i0: number, k0: number, i1: number, k1: number) => {
    const from = k0 * W + i0;
    next.set(from, [...(next.get(from) ?? []), k1 * W + i1]);
  };
  for (let k = 0; k < zs.length - 1; k++) {
    for (let i = 0; i < xs.length - 1; i++) {
      if (!dry(i, k)) continue;
      if (!dry(i, k - 1)) side(i, k, i + 1, k);
      if (!dry(i + 1, k)) side(i + 1, k, i + 1, k + 1);
      if (!dry(i, k + 1)) side(i + 1, k + 1, i, k + 1);
      if (!dry(i - 1, k)) side(i, k + 1, i, k);
    }
  }
  const out: Coast[] = [];
  const at = (key: number): [number, number] => [xs[key % W]!, zs[Math.floor(key / W)]!];
  for (const start of next.keys()) {
    const loop: Array<[number, number]> = [];
    for (let key = start, to = next.get(key)?.pop(); to !== undefined; key = to, to = next.get(key)?.pop()) loop.push(at(key));
    if (!loop.length) continue;
    const keep = loop.filter(([x, z], k) => {
      const [px, pz] = loop[(k + loop.length - 1) % loop.length]!;
      const [qx, qz] = loop[(k + 1) % loop.length]!;
      return (px !== qx && pz !== qz) || (x === b.beachStartX && z === pz);
    });
    const edge = keep.map(([x, z], k): CoastEdge => {
      const [qx, qz] = keep[(k + 1) % keep.length]!;
      return (x + qx) / 2 > b.beachStartX ? 'beach' : (z + qz) / 2 < b.landMinZ ? 'rock' : 'quay';
    });
    out.push({ pts: Float64Array.from(keep.flat()), edge });
  }
  return out;
}

/** The streets of the straight grid, in the order the road network numbers its segments. */
export function gridStreets(layout: CityLayout): Street[] {
  const { n, vLines, hLines, roadH, roadV } = layout;
  const out: Street[] = [];
  const across = (i: number, j: number, line: RoadLine) => (line.vertical ? hLines[j]!.width : vLines[i]!.width) / 2;
  const add = (i: number, j: number, i2: number, j2: number, line: RoadLine) => {
    out.push({ id: out.length, a: j * (n + 1) + i, b: j2 * (n + 1) + i2, line, width: line.width, pts: Float64Array.of(vLines[i]!.pos, hLines[j]!.pos, vLines[i2]!.pos, hLines[j2]!.pos), trimA: across(i, j, line), trimB: across(i2, j2, line) });
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      if (i < n && roadH[j * n + i]) add(i, j, i + 1, j, hLines[j]!);
      if (j < n && roadV[j * (n + 1) + i]) add(i, j, i, j + 1, vLines[i]!);
    }
  }
  return out;
}
