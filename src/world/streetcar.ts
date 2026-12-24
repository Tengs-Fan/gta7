// The streetcar's line: a loop of avenues (StreetPlan.streetcar), a track each way in the inner lanes. Its path is the sim's
// own lanes and turns, so the car that drives it (sim) and the rails and wires laid along it (render) cannot come apart.

import type { CityLayout } from './layout';
import { wideRight, type Lane, type RoadNetwork, type Turn } from './roads';

/** From the middle of one rail to the middle of the other (m). */
export const GAUGE = 1.5;
/** The contact wire's height over the road (m). */
export const WIRE_Y = 5.6;
/** The path has a point this often (m) in a bend, and one in SPARSE of them on the straight. */
const STEP = 0.48;
const SPARSE = 8;
/** It is rounded over so many points either way: into a bend of 12 m over 3 m or so, a hand's breadth inside the lanes' own line. */
const EASE = 7;

/** The stretch of a track, from `from` to `to` m along it, that is one lane or the turn after one. */
export interface StreetcarPiece {
  lane: Lane | null;
  turn: Turn | null;
  from: number;
  to: number;
}

export interface StreetcarTrack {
  /** Closed: x, z pairs with the first point again at the end, and the metres to each. */
  pts: Float64Array;
  cum: Float64Array;
  length: number;
  /** In order from the start: a lane, its turn, the next lane, and so on round. */
  pieces: readonly StreetcarPiece[];
}

const lines = new WeakMap<RoadNetwork, readonly [StreetcarTrack, StreetcarTrack] | null>();

/** The two tracks, the anticlockwise one first; null on a plan without a line. */
export function streetcarLine(roads: RoadNetwork): readonly [StreetcarTrack, StreetcarTrack] | null {
  let line = lines.get(roads);
  if (line === undefined) {
    const loop = nodesRound(roads.layout, roads);
    line = loop && [track(roads, loop), track(roads, [...loop].reverse())];
    lines.set(roads, line);
  }
  return line;
}

/** The loop's junctions, each once. */
function nodesRound(layout: CityLayout, roads: RoadNetwork): number[] | null {
  const corners = layout.plan.streetcar;
  if (!corners) return null;
  return corners.flatMap(([i, j], k) => {
    const [p, q] = corners[(k + 1) % corners.length]!;
    const n = Math.max(Math.abs(p - i), Math.abs(q - j));
    return Array.from({ length: n }, (_, m) => roads.id(i + Math.sign(p - i) * m, j + Math.sign(q - j) * m));
  });
}

function track(roads: RoadNetwork, loop: readonly number[]): StreetcarTrack {
  const lanes = loop.map((a, k) => {
    const b = loop[(k + 1) % loop.length]!;
    const lane = roads.lanesBetween(a, b).find((l) => l.index === 0);
    if (!lane) throw new Error(`the streetcar has no lane from ${a} to ${b}`);
    return lane;
  });
  // A point every STEP m along the lanes and turns as they are, and which of them each belongs to.
  const raw: number[] = [];
  const starts: number[] = [];
  const of: Array<Pick<StreetcarPiece, 'lane' | 'turn'>> = [];
  let over = 0;
  let last: readonly [number, number] | null = null;
  const add = (line: ArrayLike<number>, piece: Pick<StreetcarPiece, 'lane' | 'turn'>) => {
    of.push(piece);
    starts.push(raw.length / 2);
    for (let i = 0; i < line.length; i += 2) {
      const [x, z] = [line[i]!, line[i + 1]!];
      if (last) {
        const d = Math.hypot(x - last[0], z - last[1]);
        for (; over < d; over += STEP) raw.push(last[0] + ((x - last[0]) * over) / d, last[1] + ((z - last[1]) * over) / d);
        over -= d;
      }
      last = [x, z];
    }
  };
  lanes.forEach((lane, k) => {
    const next = lanes[(k + 1) % lanes.length]!;
    const turn = lane.turns.find((t) => t.to === next) ?? wideRight(lane, next);
    add(lane.pts ?? [lane.sx, lane.sz, lane.ex, lane.ez], { lane, turn: null });
    add(turn.pts, { lane: null, turn });
  });
  // Rounded, as track is laid: into a bend by degrees, and no corner where the lanes' own points only cut it.
  const n = raw.length / 2;
  const weights = Array.from({ length: 2 * EASE + 1 }, (_, i) => Math.exp(-2 * ((i - EASE) / (EASE / 2)) ** 2 / 4));
  const sum = weights.reduce((p, w) => p + w);
  const even = Array.from({ length: 2 * n }, (_, i) => weights.reduce((p, w, k) => p + w * raw[2 * ((((i >> 1) + k - EASE) % n + n) % n) + (i & 1)]!, 0) / sum);
  // On the straight a point every so often is enough.
  const heading = (k: number) => Math.atan2(even[2 * ((k + 1) % n)]! - even[2 * k]!, even[2 * ((k + 1) % n) + 1]! - even[2 * k + 1]!);
  const pts: number[] = [];
  const cum: number[] = [];
  const at = new Float64Array(n + 1);
  let s = 0;
  let way = heading(0);
  let kept = 0;
  for (let k = 0; k <= n; k++) {
    const [x, z] = [even[2 * (k % n)]!, even[2 * (k % n) + 1]!];
    if (k) s += Math.hypot(x - even[2 * k - 2]!, z - even[2 * k - 1]!);
    at[k] = s;
    const now = heading(k % n);
    if (k && k < n && k - kept < SPARSE && Math.abs(Math.sin(now - way)) < 2e-4) continue;
    // (A bend begins at the point before the one that turns.)
    if (k - kept > 1 && k < n && kept < k - 1 && Math.abs(Math.sin(now - way)) >= 2e-4) {
      pts.push(even[2 * k - 2]!, even[2 * k - 1]!);
      cum.push(at[k - 1]!);
    }
    pts.push(x, z);
    cum.push(s);
    way = now;
    kept = k;
  }
  const pieces = of.map((p, k) => ({ ...p, from: at[starts[k]!]!, to: k + 1 < of.length ? at[starts[k + 1]!]! : s }));
  return { pts: Float64Array.from(pts), cum: Float64Array.from(cum), length: s, pieces };
}

/** Where a track is `s` m along it (any s: it goes round), and the way it runs there (a unit). */
export function trackAt(t: StreetcarTrack, s: number): { x: number; z: number; dx: number; dz: number } {
  const w = ((s % t.length) + t.length) % t.length;
  let [lo, hi] = [0, t.cum.length - 1];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t.cum[m]! <= w) lo = m;
    else hi = m;
  }
  const [x0, z0, x1, z1] = [t.pts[2 * lo]!, t.pts[2 * lo + 1]!, t.pts[2 * hi]!, t.pts[2 * hi + 1]!];
  const len = t.cum[hi]! - t.cum[lo]!;
  const k = (w - t.cum[lo]!) / len;
  return { x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, dx: (x1 - x0) / len, dz: (z1 - z0) / len };
}

/** The metres along a track to the point of it nearest (x, z), and how far off that is. */
export function trackNear(t: StreetcarTrack, x: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  for (let k = 0; k + 1 < t.cum.length; k++) {
    const ax = t.pts[2 * k]!;
    const az = t.pts[2 * k + 1]!;
    // No nearer than the best for as many metres as it is farther here.
    const skip = t.cum[k]! + Math.hypot(x - ax, z - az) - best.d;
    if (skip > t.cum[k + 1]!) {
      while (k + 2 < t.cum.length && t.cum[k + 1]! < skip) k++;
      if (t.cum[k + 1]! >= skip) k--;
      continue;
    }
    const len = t.cum[k + 1]! - t.cum[k]!;
    const [ux, uz] = [(t.pts[2 * k + 2]! - ax) / len, (t.pts[2 * k + 3]! - az) / len];
    const along = Math.min(len, Math.max(0, (x - ax) * ux + (z - az) * uz));
    const d = Math.hypot(x - ax - ux * along, z - az - uz * along);
    if (d < best.d) best = { s: t.cum[k]! + along, d };
  }
  return best;
}
