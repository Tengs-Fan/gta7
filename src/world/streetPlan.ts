// The shape of San Azura: where its streets run, which of them are closed, where the sea comes in and where the coast lies.
// Nothing else in the game holds a coordinate that this plan could move.
//
// The city's eleven streets from north to south (V) and eleven from west to east (H) are drawn here as a road engineer
// draws them: straights, joined by arcs of a stated radius. Junction (i, j) stands where V i crosses H j.
//
// The models. Central Ave is San Francisco's Market Street: north of it the old town stands nearly straight, south of it
// a second grid hangs from it at 28 degrees, and the triangles between the two are the city's odd blocks. Westside is a
// small grid tilted against Harbor Blvd. Hillcrest's streets wind round its Green like contour lines. The docks keep to
// the harbour's quays. Ocean Dr is an arc of 680 m round one point out in the bay (Copacabana, Naples).

import { GRID_N } from './constants';
import type { Beach, Coast, CoastEdge } from './streets';

/** A corner of a line: where its two straights would meet, and the radius of the arc that joins them (none: a line's end). */
type Corner = readonly [x: number, z: number, r?: number];
/** A coast's corner: a curve runs through them all, and is sharp ('cut') at a quay's corners. */
type Shore = readonly [x: number, z: number, edge: CoastEdge, cut?: 'cut'];

/** Water inside the grid: the cells it takes, and the streets that cross its mouth though no block borders them. */
export interface PlanSea {
  name: string;
  cells: ReadonlyArray<readonly [number, number]>;
  bridges: readonly string[];
}

/** One block over the cells bi..bi2 by bj..bj2, the streets between them closed. */
export interface PlanSuperblock {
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

export interface CityPlan {
  name: string;
  /** x, z of junction (i, j) at 2 * (j * (GRID_N + 1) + i). Those in the sea, which no street reaches, have a place too. */
  nodes: Float64Array;
  /**
   * The points a street runs through between its two junctions, as x, z pairs: `h<i>,<j>` leaves junction (i, j) for
   * (i + 1, j), `v<i>,<j>` for (i, j + 1), and line 3 is the canal. A finished line: straight from point to point, dense
   * on the arcs.
   */
  bends: Record<string, number[]>;
  superblocks: readonly PlanSuperblock[];
  sea: readonly PlanSea[];
  /** The land's edge down to the foot of the beach, clockwise from above, the canal left out of it. */
  coast: Coast[];
  /** Where the sand begins and where its slope ends under the sea, both at the same z, from north to south. */
  beach: Beach;
  /** Cortez Canal's middle line, from sea to sea. */
  canal: Float64Array;
  drives: PlanDrive[];
  /** The pier's middle line and the marina's, from the boardwalk out. */
  pier: Float64Array;
  marina: Float64Array;
}

/** The line that is water, and how wide. */
export const CANAL_LINE = 3;

// ---------------------------------------------------------------------------
// The drawing

/** Central Ave's slope through the old town, and the two streets that run beside it. */
const SLANT = 0.53;
const slant = (z0: number) => (x: number) => z0 + SLANT * (x + 180);
const central = slant(-88);
const market = slant(-22);
const canalSt = slant(70);

/** The point out in the bay that Ocean Dr, Reef St, the boardwalk and the beach all bend round. */
export const BAY = { x: 1076, z: 85 } as const;
const OCEAN_R = 681;
const REEF_R = 773;
const SAND_R = 655;
/** The beach's width at its middle, and at its two horns. */
const SAND_W = 110;
const HORN_W = 45;

const bayX = (r: number, z: number) => BAY.x - Math.sqrt(r * r - (z - BAY.z) ** 2);

/** The corners of an arc round the bay from height z0 to z1: its two ends, and between them the corner it rounds. */
function bayArc(r: number, z0: number, z1: number): Corner[] {
  const at = (z: number) => ({ x: bayX(r, z), z, tx: (BAY.z - z) / r, tz: -Math.sqrt(1 - ((z - BAY.z) / r) ** 2) });
  const a = at(z0);
  const b = at(z1);
  const t = ((b.x - a.x) * b.tz - (b.z - a.z) * b.tx) / (a.tx * b.tz - a.tz * b.tx);
  return [[a.x, a.z, 0], [a.x + a.tx * t, a.z + a.tz * t, r], [b.x, b.z, 0]];
}

const V: readonly (readonly Corner[])[] = [
  // Harbor Blvd: cut across the north-west corner, straight through the two links' junctions, a bow between them.
  [[-434, -350], [-470, -268, 0], [-491, -160, 150], [-495, -40, 200], [-490, 70, 200], [-470, 190, 200], [-470, 392]],
  // Palmetto St wanders through Westside's tilted grid.
  [[-392, -402], [-388, -268, 80], [-408, -205, 60], [-368, -44, 90], [-402, 90, 90], [-366, 230, 120], [-350, 392]],
  [[-290, -488], [-272, -375, 100], [-292, -268, 100], [-322, -140, 200], [-320, -10, 200], [-266, 262, 300], [-222, 524]],
  // Cortez Canal, bent round the old town.
  [[-131, -590], [-238, 30, 350], [-94, 585]],
  [[-32, -520], [-70, -438, 45], [-42, -355, 45], [-72, -272, 60], [-75, -190, 100], [-92, -42, 100], [-143, 74, 60], [-143, 130, 100], [-131, 205, 80], [-104, 300, 80], [-34, 530]],
  [[62, -520], [10, -400, 90], [26, -262, 90], [-10, -188, 90], [-33, -10, 90], [-92, 118, 90], [-74, 215, 90], [-38, 310, 90], [26, 535]],
  [[165, -520], [90, -255, 60], [52, -178, 60], [30, 22, 60], [-32, 140, 50], [-14, 215, 60], [40, 320, 60], [98, 540]],
  // Delgado St goes round the Green's east side and swerves where the slanted grid meets Southgate's.
  [[222, -520], [270, -400, 70], [184, -246, 70], [126, -165, 60], [108, 62, 60], [48, 176, 50], [47, 232, 60], [100, 299, 60], [176, 535]],
  // Sunset Ave sweeps from the hill to the south shore.
  [[368, -520], [368, -372, 100], [294, -235, 150], [232, -120, 150], [215, 121, 200], [212, 270, 200], [238, 355, 200], [296, 545]],
  [[452, -515], [462, -388, 90], ...bayArc(REEF_R, -345, 500), [446, 540]],
  [[545, -384], [551, -352, 70], ...bayArc(OCEAN_R, -310, 500), [562, 525]],
];

const H: readonly (readonly Corner[])[] = [
  // Northshore Blvd runs over the mouths of Gull Bay and Northshore Bay and rounds the north-east corner into Ocean Dr.
  [[-292, -484], [-205, -502, 200], [-80, -504, 200], [62, -512, 200], [222, -500, 200], [362, -506, 200], [514, -500, 95], [545, -384]],
  // Hillcrest Rd, with a crescent each side of Sunset Ave.
  [[-436, -346], [-390, -402, 40], [-272, -352, 40], [-205, -372, 40], [-115, -372, 40], [-46, -354, 40], [10, -376, 40], [100, -376, 40], [250, -388, 40], [274, -390, 27], [314, -340, 27], [350, -381, 27], [390, -376, 27], [414, -338, 40], [562, -309]],
  [[-480, -268], [-292, -268, 200], [-225, -284, 150], [-140, -286, 150], [-60, -272, 200], [85, -262, 200], [294, -234, 200], [380, -222, 200], [490, -192]],
  [[-505, -166], [-400, -192, 80], [-320, -204, 60], [-196, -205, 60], [-75, -194, 60], [238, -150, 60], [380, -146, 60], [470, -138]],
  [[-510, -92], [-400, -118, 60], [-310, -140, 60], [-262, -146, 80], [-150, -146, 80], [232, -92, 60], [316, -80, 60], [440, -80]],
  [[-512, -14], [-384, -38, 150], [-268, -94, 90], [-176, central(-176), 70], [215, central(215), 150], [300, 148, 150], [420, 144]],
  [[-510, 80], [-396, 60, 60], [-320, -8, 60], [-180, market(-180), 60], [205, market(205), 100], [310, 212, 100], [440, 204]],
  [[-492, 160], [-380, 142, 60], [-300, 84, 60], [-262, 70, 60], [-165, canalSt(-165), 60], [196, canalSt(196), 60], [324, 292, 100], [460, 268]],
  [[-480, 268], [-266, 268, 180], [-225, 276, 200], [-120, 306, 200], [-30, 306, 200], [104, 314, 200], [228, 334, 200], [342, 354, 200], [490, 322]],
  [[-480, 388], [-350, 392, 100], [-200, 398, 100], [-85, 408, 100], [70, 412, 100], [262, 422, 100], [378, 432, 100], [540, 405]],
  [[-224, 516], [-165, 526, 200], [-48, 534, 200], [74, 512, 200], [220, 540, 200], [340, 530, 200], [430, 514, 200], [566, 492]],
];

/** Junctions no street reaches, in the sea off the two western corners. */
const DROWNED: Record<string, readonly [number, number]> = { '0,0': [-470, -470], '1,0': [-385, -480], '0,10': [-470, 500], '1,10': [-345, 505] };

const SUPERBLOCKS: readonly PlanSuperblock[] = [
  { bi: 5, bj: 0, bi2: 6, bj2: 1 }, // Hillcrest Green
  { bi: 5, bj: 6, bi2: 6, bj2: 6 }, // Civic Plaza
  { bi: 6, bj: 9, bi2: 7, bj2: 9 }, // the Azura Bowl
  { bi: 0, bj: 3, bi2: 0, bj2: 4 },
  { bi: 1, bj: 2, bi2: 1, bj2: 3 },
  { bi: 1, bj: 5, bi2: 1, bj2: 6 },
  { bi: 0, bj: 7, bi2: 1, bj2: 7 }, // the rail yard behind the docks
  // Elm St and Market St stop at the canal: long blocks on both banks.
  { bi: 2, bj: 2, bi2: 2, bj2: 3 },
  { bi: 3, bj: 2, bi2: 3, bj2: 3 },
  { bi: 2, bj: 5, bi2: 2, bj2: 6 },
  { bi: 3, bj: 5, bi2: 3, bj2: 6 },
  { bi: 6, bj: 4, bi2: 7, bj2: 4 }, // the triangle on Central Ave
  { bi: 5, bj: 7, bi2: 6, bj2: 7 },
  { bi: 8, bj: 3, bi2: 8, bj2: 4 },
  { bi: 8, bj: 5, bi2: 8, bj2: 6 },
  { bi: 8, bj: 7, bi2: 9, bj2: 7 },
  // Hotels on the crescent, and the south horn.
  { bi: 9, bj: 2, bi2: 9, bj2: 3 },
  { bi: 9, bj: 8, bi2: 9, bj2: 9 },
];

const SEAS: readonly PlanSea[] = [
  { name: 'Hillcrest Cove', cells: [[0, 0], [1, 0]], bridges: [] },
  { name: 'Port Basin', cells: [[0, 9], [1, 9]], bridges: [] },
  { name: 'Gull Bay', cells: [[4, 0]], bridges: ['h4,0'] },
  { name: 'Northshore Bay', cells: [[7, 0], [8, 0]], bridges: ['h7,0', 'h8,0'] },
  { name: 'Pelican Harbor', cells: [[0, 5], [0, 6]], bridges: ['v0,5', 'v0,6'] },
  { name: 'Coral Bay', cells: [[8, 9]], bridges: ['h8,10'] },
];

/** The city's shore: from the causeway round the north, down the crescent, along the spit and back past the docks. */
const SHORE_NORTH: readonly Shore[] = [
  [-498, -292, 'rock'], [-490, -330, 'rock'], [-456, -374, 'rock'], [-420, -416, 'rock'], [-370, -432, 'quay'], [-322, -440, 'quay'], [-322, -486, 'quay'], [-292, -516, 'quay'], [-200, -528, 'quay'], [-60, -530, 'quay'],
  // Gull Bay, then the cape.
  [-10, -526, 'rock'], [-8, -480, 'rock'], [-18, -418, 'rock'], [-4, -398, 'rock'], [12, -432, 'rock'], [30, -484, 'cliff'], [24, -545, 'cliff'], [40, -590, 'cliff'], [50, -640, 'cliff'], [72, -670, 'cliff'], [98, -676, 'cliff'], [126, -656, 'cliff'], [132, -606, 'cliff'], [160, -562, 'cliff'], [210, -532, 'rock'],
  // Northshore Bay, then round the north-east corner.
  [240, -490, 'rock'], [268, -432, 'quay'], [306, -402, 'quay'], [352, -406, 'quay'], [396, -416, 'quay'], [416, -470, 'rock'], [418, -524, 'rock'], [446, -546, 'rock'], [510, -530, 'rock'], [558, -470, 'rock'], [582, -390, 'rock'], [576, -330, 'rock'],
];
const SHORE_SOUTH: readonly Shore[] = [
  // The spit, Coral Bay, the south shore.
  [640, 566, 'rock'], [706, 640, 'rock'], [728, 682, 'rock'], [706, 690, 'rock'], [642, 640, 'rock'], [584, 588, 'rock'], [510, 546, 'rock'], [414, 550, 'rock'], [400, 520, 'quay'], [380, 482, 'quay'], [344, 466, 'quay'], [312, 480, 'quay'], [322, 524, 'quay'], [312, 554, 'quay'], [215, 562, 'quay'], [130, 548, 'quay'], [70, 536, 'quay'], [0, 550, 'quay'], [-90, 564, 'quay'], [-200, 552, 'quay'],
  // Port Basin: a wharf along Dock St and two finger piers.
  [-250, 542, 'quay', 'cut'], [-268, 424, 'quay', 'cut'], [-330, 424, 'quay', 'cut'], [-332, 510, 'quay', 'cut'], [-362, 510, 'quay', 'cut'], [-364, 424, 'quay', 'cut'], [-410, 424, 'quay', 'cut'], [-412, 535, 'quay', 'cut'], [-442, 535, 'quay', 'cut'], [-444, 424, 'quay', 'cut'], [-505, 424, 'quay', 'cut'], [-505, 300, 'quay', 'cut'],
  // Pelican Harbor.
  [-498, 180, 'quay'], [-456, 134, 'quay'], [-424, 108, 'quay'], [-414, 50, 'quay'], [-436, 26, 'quay'], [-490, 26, 'quay'], [-508, 0, 'quay'], [-509, -70, 'quay'], [-505, -190, 'quay'],
];
/** The beach's two ends, by height. */
const SAND_Z = [-285, 505] as const;

const DRIVES: readonly (readonly Corner[])[] = [
  [[-212, -371], [-228, -330, 22], [-218, -308]],
  [[238, -242], [248, -286, 24], [276, -302]],
  [[338, -228], [368, -262, 24], [372, -300]],
  [[-128, -285], [-120, -306, 14], [-134, -330]],
  [[457, -440], [482, -436, 18], [492, -414]],
];

// ---------------------------------------------------------------------------
// From the drawing to lines

type P2 = readonly [number, number];
/** Metres between the points of an arc. */
const STEP = 4;

/** A line's points: each corner rounded with its radius, smaller where its straights are too short for it. */
export function roundCorners(c: readonly Corner[]): P2[] {
  const out: P2[] = [[c[0]![0], c[0]![1]]];
  let used = 0;
  for (let k = 1; k < c.length - 1; k++) {
    const [px, pz, r0 = 0] = c[k]!;
    const ux = px - c[k - 1]![0];
    const uz = pz - c[k - 1]![1];
    const vx = c[k + 1]![0] - px;
    const vz = c[k + 1]![1] - pz;
    const lu = Math.hypot(ux, uz);
    const lv = Math.hypot(vx, vz);
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    const half = Math.tan(Math.abs(turn) / 2);
    // A corner may use what the last one left of the straight before it, and a little over half of the one after.
    const free = k + 2 < c.length && c[k + 1]![2] ? lv * 0.55 : lv;
    const t = Math.min(r0 * half, lu - used, free);
    used = t;
    if (t < 0.05) {
      out.push([px, pz]);
      continue;
    }
    const r = t / half;
    const sx = px - (ux / lu) * t;
    const sz = pz - (uz / lu) * t;
    const side = Math.sign(turn);
    // The arc's centre lies on the side it turns to (x east, z south: a positive turn is to the right).
    const cx = sx - (uz / lu) * r * side;
    const cz = sz + (ux / lu) * r * side;
    const m = Math.max(2, Math.ceil((Math.abs(turn) * r) / STEP));
    const a0 = Math.atan2(sz - cz, sx - cx);
    for (let q = 0; q <= m; q++) out.push([cx + r * Math.cos(a0 + (turn * q) / m), cz + r * Math.sin(a0 + (turn * q) / m)]);
  }
  const e = c[c.length - 1]!;
  out.push([e[0], e[1]]);
  return out.filter((p, k) => k === 0 || Math.hypot(p[0] - out[k - 1]![0], p[1] - out[k - 1]![1]) > 1e-3);
}

/** Where two lines cross, as places along each (a point's index and the fraction to the next); null when they do not. */
function crossing(a: readonly P2[], b: readonly P2[]): { x: number; z: number; s: number; t: number } | null {
  // Two lines that end in the same point: a corner of the ring road that is only a bend.
  for (const s of [0, a.length - 1]) {
    for (const t of [0, b.length - 1]) if (Math.hypot(a[s]![0] - b[t]![0], a[s]![1] - b[t]![1]) < 0.01) return { x: a[s]![0], z: a[s]![1], s, t };
  }
  for (let i = 0; i + 1 < a.length; i++) {
    const [ax, az] = a[i]!;
    const rx = a[i + 1]![0] - ax;
    const rz = a[i + 1]![1] - az;
    // A line's ends run on a little, so one that stops at another's kerb still meets it.
    const s0 = i === 0 ? -15 / Math.hypot(rx, rz) : 0;
    const s1 = i + 2 === a.length ? 1 + 15 / Math.hypot(rx, rz) : 1;
    for (let j = 0; j + 1 < b.length; j++) {
      const [bx, bz] = b[j]!;
      const qx = b[j + 1]![0] - bx;
      const qz = b[j + 1]![1] - bz;
      const d = rx * qz - rz * qx;
      if (Math.abs(d) < 1e-9) continue;
      const s = ((bx - ax) * qz - (bz - az) * qx) / d;
      const t = ((bx - ax) * rz - (bz - az) * rx) / d;
      const l = Math.hypot(qx, qz);
      if (s >= s0 && s <= s1 && t >= (j === 0 ? -15 / l : 0) && t <= (j + 2 === b.length ? 1 + 15 / l : 1)) return { x: ax + rx * s, z: az + rz * s, s: i + s, t: j + t };
    }
  }
  return null;
}

/** A smooth closed or open curve through a shore's corners, each point with its edge's kind. */
function shoreCurve(c: readonly Shore[]): { pts: number[]; edge: CoastEdge[] } {
  const pts: number[] = [];
  const edge: CoastEdge[] = [];
  const g = (k: number) => c[Math.max(0, Math.min(c.length - 1, k))]!;
  for (let k = 0; k < c.length - 1; k++) {
    const p = g(k);
    const q = g(k + 1);
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const len = Math.hypot(dx, dz);
    if (p[3] && q[3]) {
      pts.push(p[0], p[1]);
      edge.push(p[2]);
      continue;
    }
    // Tangents as long as this stretch, in the direction from the neighbour before to the one after.
    const tangent = (a: Shore, b: Shore, sharp: boolean): P2 => {
      if (sharp) return [dx, dz];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [((b[0] - a[0]) / l) * len, ((b[1] - a[1]) / l) * len];
    };
    const [ax, az] = tangent(g(k - 1), q, !!p[3]);
    const [bx, bz] = tangent(p, g(k + 2), !!q[3]);
    const m = Math.max(1, Math.round(len / 8));
    for (let s = 0; s < m; s++) {
      const t = s / m;
      const t2 = t * t;
      const t3 = t2 * t;
      const h0 = 2 * t3 - 3 * t2 + 1;
      const h1 = t3 - 2 * t2 + t;
      const h2 = 3 * t2 - 2 * t3;
      const h3 = t3 - t2;
      pts.push(h0 * p[0] + h1 * ax + h2 * q[0] + h3 * bx, h0 * p[1] + h1 * az + h2 * q[1] + h3 * bz);
      edge.push(p[2]);
    }
  }
  return { pts, edge };
}

const flat = (p: readonly P2[]) => Float64Array.from(p.flatMap((q) => [q[0], q[1]]));

function drawPlan(): CityPlan {
  const n = GRID_N;
  const vs = V.map(roundCorners);
  const hs = H.map(roundCorners);
  const nodes = new Float64Array(2 * (n + 1) * (n + 1));
  const along = new Map<string, { s: number; t: number }>();
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const c = crossing(vs[i]!, hs[j]!);
      const at = c ?? (DROWNED[`${i},${j}`] && { x: DROWNED[`${i},${j}`]![0], z: DROWNED[`${i},${j}`]![1] });
      if (!at) throw new Error(`Streets ${i} and ${j} do not meet`);
      nodes[2 * (j * (n + 1) + i)] = at.x;
      nodes[2 * (j * (n + 1) + i) + 1] = at.z;
      if (c) along.set(`${i},${j}`, c);
    }
  }
  // The links' junctions carry the county's roads: exactly where they stand, not a rounding away.
  for (const j of [2, 8]) nodes[2 * j * (n + 1)] = Math.round(nodes[2 * j * (n + 1)]! * 1e6) / 1e6;
  const bends: Record<string, number[]> = {};
  const between = (line: readonly P2[], a: number, b: number) => {
    const out: number[] = [];
    for (let k = Math.ceil(a + 1e-3); k <= Math.floor(b - 1e-3); k++) if (k >= 0 && k < line.length) out.push(line[k]![0], line[k]![1]);
    return out;
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const a = along.get(`${i},${j}`);
      const e = along.get(`${i + 1},${j}`);
      const s = along.get(`${i},${j + 1}`);
      if (a && e && i < n) bends[`h${i},${j}`] = between(hs[j]!, a.t, e.t);
      if (a && s && j < n) bends[`v${i},${j}`] = between(vs[i]!, a.s, s.s);
    }
  }

  // The beach begins on the bay's own arc; the sand narrows towards the horns.
  const m = 48;
  const top: number[] = [];
  const foot: number[] = [];
  for (let k = 0; k <= m; k++) {
    const z = SAND_Z[0] + ((SAND_Z[1] - SAND_Z[0]) * k) / m;
    const x = bayX(SAND_R, z);
    const end = Math.min(1, Math.min(k, m - k) / (m * 0.22));
    top.push(x, z);
    foot.push(x + HORN_W + (SAND_W - HORN_W) * end * end * (3 - 2 * end), z);
  }
  // The rocks north and south of it meet the boardwalk's edge, where the land's edge goes out round the sand.
  const north = shoreCurve([...SHORE_NORTH, [top[0]!, top[1]!, 'beach']]);
  const south = shoreCurve([[top[2 * m]!, top[2 * m + 1]!, 'rock'], ...SHORE_SOUTH, SHORE_NORTH[0]!]);
  const pts = [...north.pts, top[0]!, top[1]!, ...foot, ...south.pts];
  const edge: CoastEdge[] = [...north.edge, ...Array.from({ length: m + 2 }, (): CoastEdge => 'beach'), ...south.edge];

  return {
    name: 'bend',
    nodes,
    bends,
    superblocks: SUPERBLOCKS,
    sea: SEAS,
    coast: [{ pts: Float64Array.from(pts), edge }],
    beach: { top: Float64Array.from(top), foot: Float64Array.from(foot) },
    canal: flat(vs[CANAL_LINE]!),
    drives: DRIVES.map((d) => ({ pts: flat(roundCorners(d)), width: 7, circle: 9 })),
    pier: Float64Array.of(BAY.x - SAND_R - 1, BAY.z, BAY.x - SAND_R + 200, BAY.z),
    marina: Float64Array.of(bayX(SAND_R, 446) - 1, 446, bayX(SAND_R, 446) + 170, 446),
  };
}

let plan: CityPlan | null = null;

/** The plan of San Azura, drawn once. */
export function streetPlan(): CityPlan {
  return (plan ??= drawPlan());
}
