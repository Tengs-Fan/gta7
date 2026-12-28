// Authored time trials resolved onto the road graph. Gates sit at junctions
// and on the bends the racer must take between them.

import type { CountyJunction } from '../world/country';
import { type Axis, axisOf, laneHeading, laneX, laneZ, type RoadNetwork } from '../world/roads';

export const STREET_RUN_IDS = ['magnolia', 'coastline', 'dockside', 'laslomas', 'harbour'] as const;
export type StreetRunId = typeof STREET_RUN_IDS[number];
export type StreetRunMedal = 'bronze' | 'silver' | 'gold';

export interface StreetRunCheckpoint {
  x: number;
  z: number;
  radius: number;
  label: string;
  nodeId: number;
}

export interface StreetRunCourse {
  id: StreetRunId;
  name: string;
  /** Paid and timed, but outside the original completion checklist. */
  bonus?: boolean;
  description: string;
  distance: number;
  gold: number;
  silver: number;
  bronze: number;
  /** Cash for a gold finish. Silver pays 70%, bronze 45%. */
  reward: number;
  start: { x: number; z: number; heading: number };
  checkpoints: readonly StreetRunCheckpoint[];
  /** Connected node sequence, including the start node again at the end. */
  nodes: readonly number[];
}

/**
 * Named points outside the street grid. The first two mark the apexes of the Collines Highway's two curves round
 * the west of the county (each curve's middle vertex). Between the Hollister T and the Creek T the highway runs 1.1 km
 * round them, and without a gate there a U-turn back through Dry Creek and down Creek Road (0.8 km), or a line across
 * the fields (0.6 km), would cut it; through gates at both apexes a line across the fields saves only about 45 m on the
 * road's own racing line.
 */
const ROUTE_MARKS = {
  'northwest curve': [-1277.3, -215.3],
  'southwest curve': [-1294.9, 214.4],
  // The west coast. On a long curve, give the driver the instruction on
  // entry, where the two adjacent chords still look almost straight.
  club: [-3316, 35],
  hairpin: [-3247, 35, 'Hairpin left'],
  wharf: [-3218, 6, 'Left'],
  'north quay': [-3247, -23, 'Straight'],
  lanterns: [-3380, -34, 'Left'],
  pender: [-3408, 16],
  market: [-3608, 16],
  sails: [-3798, -44],
  pier: [-3798, 56],
  lookout: [-3426, 116],
  bridge: [-3408, 406],
  keel: [-3428, 854],
  'cordage west': [-3166, 871],
  'cordage east': [-3104, 938],
  main: [-3050, 955],
  kingsway: [-3050, 847],
  'diagonal south': [-3110, 822],
  'diagonal north': [-3160, 741],
  cambie: [-3220, 716],
  tideglass: [-3178, 290, 'Left'],
  expo: [-3222, 216, 'Straight'],
  stadium: [-3308, 216],
} as const;
type RouteMark = keyof typeof ROUTE_MARKS;

/** A course's corner: a grid junction (i, j), or a named junction or bend beyond the grid. */
type Waypoint = readonly [number, number] | CountyJunction | RouteMark;

interface CourseDesign {
  bonus?: boolean;
  id: StreetRunId;
  name: string;
  description: string;
  /**
   * The corners in order: between two grid corners the course runs along the lines (one straight, then the other); to or
   * from a county junction or bend it takes the shortest way on (roads.findRoute), never back the way it came.
   */
  corners: readonly Waypoint[];
  /** Its length (m) on the straight grid, for which the times are. */
  metres: number;
  gold: number;
  silver: number;
  bronze: number;
  reward: number;
}

// Medal times come from the course bot's laps with whole-junction gates and the green wave: about 35, 40 and 39 s
// through an empty city, a median 1-4 s slower through traffic. Gold asks for at most a 20 m/s average (1.35-1.6 times
// the bot's clear lap), silver allows a lift or two, bronze a crash.
const DESIGNS: readonly CourseDesign[] = [
  {
    id: 'magnolia', name: 'Maple Rush',
    description: 'Wide avenues, four fast corners. Find your rhythm through the city.',
    corners: [[5, 2], [8, 2], [8, 5], [5, 5], [5, 2]],
    metres: 1072, gold: 55, silver: 70, bronze: 95, reward: 1000,
  },
  {
    id: 'coastline', name: 'Coastline Circuit',
    description: 'Open the throttle on Shore Drive, then bring it home along Sunset.',
    corners: [[8, 2], [10, 2], [10, 7], [8, 7], [8, 2]],
    metres: 1290, gold: 65, silver: 85, bronze: 115, reward: 1400,
  },
  {
    id: 'dockside', name: 'Dockside Switchback',
    description: 'A technical run through the docks and twice over the canal. Brake early and link the turns.',
    corners: [[2, 8], [5, 8], [5, 9], [4, 9], [4, 10], [2, 10], [2, 8]],
    metres: 948, gold: 52, silver: 66, bronze: 90, reward: 1250,
  },
];

/**
 * Les Collines County's: west along Maple Ave and over the Maple Causeway, through Dry Creek and round the Collines
 * Highway, through the apexes of its two curves out west, home over the Southgate Bridge and north up Bellevue Ave. Its
 * medal times come from the course bot's lap through an empty world (street_runs.test.ts: about 106 s over 3 km), at
 * the city's margins: gold asks for at most a 20 m/s average (1.46 times the bot's lap), silver and bronze as far
 * behind it as the city's are behind theirs.
 */
const COUNTY_DESIGNS: readonly CourseDesign[] = [
  {
    id: 'laslomas', name: 'Les Collines Loop',
    description: 'Out to the farms and back. Mind the cows; they have the right of way and they know it.',
    corners: [[2, 2], [0, 2], 'drycreek', 'hollister', 'northwest curve', 'southwest curve', 'creek', [0, 8], [2, 8], [2, 2]],
    metres: 3046, gold: 155, silver: 198, bronze: 270, reward: 2200,
  },
];

// From Fir past the club, then a left hairpin around the east wharf.
// The keyboard driver took about 3m25s on an empty circuit.
const HARBOUR_LIGHTS: CourseDesign = {
  id: 'harbour', name: 'Harbour Lights', bonus: true,
  description: 'Launch under Pender Gate, brake for the left hairpin, then cross Orca Bridge into Southbank.',
  corners: [
    'club', 'hairpin', 'wharf', 'north quay', 'lanterns', 'pender', 'market',
    'sails', 'pier', 'lookout', 'bridge', 'keel', 'cordage west', 'cordage east',
    'main', 'kingsway', 'diagonal south', 'diagonal north', 'cambie', 'tideglass',
    'expo', 'stadium', 'club',
  ],
  metres: 3570, gold: 225, silver: 275, bronze: 360, reward: 2400,
};

/** A compact, stable race clock for both HUD and saved personal bests. */
export function formatRunTime(seconds: number): string {
  const tenths = Math.max(0, Math.floor(seconds * 10 + 1e-6));
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

/** A finish uses all the milliseconds the medal and the personal best use. */
export function formatFinishTime(ms: number): string {
  return formatRunTime(ms / 1000) + String(ms % 100).padStart(2, '0');
}

export function runMedal(course: StreetRunCourse, seconds: number): StreetRunMedal | null {
  if (seconds <= 0 || seconds > course.bronze) return null;
  if (seconds <= course.gold) return 'gold';
  return seconds <= course.silver ? 'silver' : 'bronze';
}

/** How many course junctions ahead of the racer the green wave holds. */
export const GREEN_WAVE_GATES = 2;

/**
 * The junctions held green for a racer whose next gate is `checkpoint`: the next GREEN_WAVE_GATES gates' junctions (the
 * finish line's aside), each along the axis the course comes into it on (the first time, if the course passes a
 * junction twice). Unsignalised junctions have nothing to hold.
 */
export function greenWave(course: StreetRunCourse, roads: RoadNetwork, checkpoint: number): Array<{ nodeId: number; axis: Axis }> {
  const out: Array<{ nodeId: number; axis: Axis }> = [];
  for (let k = checkpoint; k < checkpoint + GREEN_WAVE_GATES && k < course.checkpoints.length - 1; k++) {
    const nodeId = course.checkpoints[k]!.nodeId;
    const node = roads.nodes[nodeId]!;
    if (!node.signal || out.some((h) => h.nodeId === nodeId)) continue;
    const first = course.nodes.indexOf(nodeId, 1);
    const previous = roads.nodes[course.nodes[first - 1]!]!;
    out.push({ nodeId, axis: axisOf(roads.lanesBetween(previous.id, nodeId)[0]!.dir) });
  }
  return out;
}

/** The city's three courses (the county's: buildCountyRunCourses). */
export function buildStreetRunCourses(roads: RoadNetwork): StreetRunCourse[] {
  return DESIGNS.map((design) => buildCourse(roads, design));
}

/** Les Collines County's course, through the city's gateways. */
export function buildCountyRunCourses(roads: RoadNetwork): StreetRunCourse[] {
  return COUNTY_DESIGNS.map((design) => buildCourse(roads, design));
}

/** The bonus lap needs Cedar Harbour, which only the Lakefront plan has. */
export function allStreetRunCourses(roads: RoadNetwork): StreetRunCourse[] {
  const courses = [...buildStreetRunCourses(roads), ...buildCountyRunCourses(roads)];
  if (roads.layout.plan.name === 'lakefront') courses.push(buildCourse(roads, HARBOUR_LIGHTS));
  return courses;
}

function buildCourse(roads: RoadNetwork, design: CourseDesign): StreetRunCourse {
  const named = (w: Waypoint): w is RouteMark => typeof w === 'string' && w in ROUTE_MARKS;
  // Locate each mark once. Remember its cue for the gate, even on a bend.
  const outer = roads.nodes.slice(roads.gridNodeCount);
  const bend = (x: number, z: number) => outer.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)).id;
  const gated = new Map<number, string | undefined>();
  const ids = design.corners.map(w => {
    if (!named(w)) return typeof w === 'string' ? roads.junction(w).id : roads.id(...w);
    const [x, z, cue] = ROUTE_MARKS[w];
    const id = bend(x, z);
    gated.set(id, cue);
    return id;
  });
  const nodes = [ids[0]!];
  // Explicit orthogonal segments keep each course's pacing authored rather
  // than allowing a shortest-path tie to move a turn to a different street.
  for (let segment = 1; segment < design.corners.length; segment++) {
    const from = design.corners[segment - 1]!;
    const to = design.corners[segment]!;
    if (typeof from === 'string' || typeof to === 'string') {
      nodes.push(...roads.findRoute(nodes[nodes.length - 1]!, ids[segment]!, nodes[nodes.length - 2] ?? -1)!.slice(1));
      continue;
    }
    let [i, j] = from;
    const [toI, toJ] = to;
    while (i !== toI || j !== toJ) {
      if (i !== toI) i += Math.sign(toI - i);
      else j += Math.sign(toJ - j);
      nodes.push(roads.id(i, j));
    }
  }
  const lane = roads.lanesBetween(nodes[0]!, nodes[1]!)[0]!;
  // On a legal lane, beyond the crosswalk. Finishing here gives the player a
  // full loop and leaves the same course nearest when T is pressed to retry.
  const start = { x: laneX(lane, 12), z: laneZ(lane, 12), heading: laneHeading(lane, 12) };
  const checkpoints: StreetRunCheckpoint[] = [];
  let distance = 0;
  let px = start.x;
  let pz = start.z;
  for (let index = 1; index < nodes.length; index++) {
    const node = roads.nodes[nodes[index]!]!;
    distance += Math.hypot(node.x - px, node.z - pz);
    px = node.x;
    pz = node.z;
    // A gate at every junction and on the bends the design names.
    if (roads.isBend(node) && !gated.has(node.id)) continue;
    const previous = roads.nodes[nodes[index - 1]!]!;
    const next = roads.nodes[nodes[index + 1] ?? nodes[1]!]!;
    const [inLane, outLane] = [roads.lanesBetween(previous.id, node.id)[0]!, roads.lanesBetween(node.id, next.id)[0]!];
    const bent = !!roads.layout.shape && outLane.line.index >= 0;
    const inDir = bent ? laneHeading(inLane, inLane.length) : Math.atan2(node.x - previous.x, node.z - previous.z);
    const outDir = bent ? laneHeading(outLane, 0) : Math.atan2(next.x - node.x, next.z - node.z);
    const turn = Math.atan2(Math.sin(outDir - inDir), Math.cos(outDir - inDir));
    const road = outLane.line;
    const instruction = gated.get(node.id) ?? (Math.abs(turn) < (bent ? 0.6 : 0.1) ? 'Straight' : turn < 0 ? 'Right' : 'Left');
    // The whole junction box plus 3 m: a tight inside line through a corner passes near the box's corner. At a bend,
    // the road's whole width and 3 m either side.
    checkpoints.push({ x: node.x, z: node.z, radius: (roads.isBend(node) ? road.width / 2 : Math.hypot(node.halfX, node.halfZ)) + 3, label: `${instruction} · ${road.name}`, nodeId: node.id });
  }
  checkpoints.push({ x: start.x, z: start.z, radius: 8, label: 'Finish', nodeId: nodes[0]! });
  distance += Math.hypot(start.x - px, start.z - pz);
  // On a plan that bends the same corners lie further apart or nearer: the medals ask for the same average.
  const { metres, ...course } = design;
  const k = roads.layout.shape ? distance / metres : 1;
  const times = { gold: Math.round(design.gold * k), silver: Math.round(design.silver * k), bronze: Math.round(design.bronze * k) };
  return { ...course, ...times, start, checkpoints, nodes, distance: Math.round(distance) };
}
