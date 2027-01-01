// The city's bus stops: a sign on a lamp post every so often (render/busStops.ts draws it), beside which people wait
// (sim/streetLife.ts). They come from the layout alone and add nothing solid to it.

import { hashInts, type Prop } from './layout';
import { throughAvenues } from '../sim/driver';
import { laneAlong, laneHeading, laneRight, type Lane, type RoadNetwork } from './roads';
import { LineIndex } from './outline';
import type { StaticWorld } from './staticWorld';
import { streetcarLine, trackNear } from './streetcar';
import { ownStops } from './streetcarStreet';

export interface BusStop {
  /** The lamp post's index among the props, its foot, and which way the road is (as Prop.rot). */
  prop: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  /** The way along the kerb (1 or -1 times (cos rot, -sin rot)) on which people wait. */
  side: 1 | -1;
  /** Which of the city's lines stops here. */
  line: number;
  /** The lane along the kerb, which buses use, and how far down it (m) the sign stands. */
  lane: Lane;
  s: number;
  /** No bus calls here: a stop the streetcar has to itself, on a pole of its wires (streetcarStreet.ts). */
  streetcarOnly?: true;
}

/** The streetcar's stops are no farther apart along its track than about this (m). */
const STREETCAR_GAP = 350;
/** No nearer each other than this (m). */
const APART = 130;
/** A sign is at least this far down its lane, so that the bus has left the junction behind it, and this far from the lane's end (m). */
const FROM_START = 16;
const FROM_END = 14;
/** ... and at most this far from the middle of the lane. */
const KERB = 5;
/** Round a bend to the left the way in to the kerb leads out over it: no stop where the lane turns more than this (rad) over a bus's way in. */
const OUTSIDE = 0.3;
const WAY_IN = 24;
/** No stop nearer than this (m) to the safehouse on a plan whose kerbs take cars: they stand along its street. */
const HOME = 45;

/** How far (rad) the lane turns to the left over a bus's way in to s and its length past it. */
function leftOver(lane: Lane, s: number): number {
  const d = laneHeading(lane, s + 6) - laneHeading(lane, s - WAY_IN);
  return Math.atan2(Math.sin(d), Math.cos(d));
}

/** The lane a bus can call at (x, z) from: one buses use, that point off its right side with nothing between. */
function laneAt(roads: RoadNetwork, x: number, z: number): { lane: Lane; s: number } | null {
  let best: { lane: Lane; s: number } | null = null;
  let near = KERB;
  for (const lane of throughAvenues(roads)) {
    const s = laneAlong(lane, x, z);
    const off = laneRight(lane, x, z);
    if (off <= 0 || off >= near || s < FROM_START || s > lane.length - FROM_END || leftOver(lane, s) > OUTSIDE) continue;
    near = off;
    best = { lane, s };
  }
  return best;
}

function stopsAtLamps(world: StaticWorld): BusStop[] {
  const { layout } = world;
  const lamps: Array<{ p: Prop; i: number; h: number }> = [];
  const home = layout.plan.kerbside ? layout.pois.find((p) => p.kind === 'safehouse') : undefined;
  layout.props.forEach((p, i) => {
    if (p.kind !== 'lamp') return;
    const on = layout.shape ? layout.cells[layout.shape.cellAt(p.x, p.z)] : layout.blocks.find((b) => p.x > b.rect.minX && p.x < b.rect.maxX && p.z > b.rect.minZ && p.z < b.rect.maxZ);
    if (!on || on.district === 'park' || (home && Math.hypot(p.x - home.x, p.z - home.z) < HOME)) return;
    // (A few face a lane that is closed or a square.)
    if (![2, 4].every((d) => [-3, 0, 3].every((a) => world.isOnRoad(p.x + Math.sin(p.rot) * d + Math.cos(p.rot) * a, p.z + Math.cos(p.rot) * d - Math.sin(p.rot) * a)))) return;
    lamps.push({ p, i, h: hashInts(layout.seed, 0xb05, i) >>> 0 });
  });
  lamps.sort((a, b) => a.h - b.h || a.i - b.i);
  const out: BusStop[] = [];
  for (const { p, i, h } of lamps) {
    if (out.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < APART)) continue;
    const at = laneAt(world.roads, p.x, p.z);
    if (!at) continue;
    // (Facing the road, the near side's traffic comes from the left: the queue stands beyond the sign, off to the right.)
    out.push({ prop: i, x: p.x, y: p.y, z: p.z, rot: p.rot, side: -1, line: 1 + (h % 5), ...at });
  }
  // The streetcar calls at the stops along its line, and where they lie far apart it has its own, after the city's so that those keep their numbers.
  for (const track of streetcarLine(world.roads) ?? []) {
    const along = new Set(track.pieces.flatMap((p) => (p.lane ? [`${p.lane.from},${p.lane.to}`] : [])));
    const on = (lane: Lane) => along.has(`${lane.from},${lane.to}`);
    const by = new LineIndex([track.pts], 10);
    const posts = lamps.flatMap(({ p, i, h }) => {
      if (by.dist(p.x, p.z) > 9.5) return [];
      const near = trackNear(track, p.x, p.z);
      if (near.d > 9 || out.some((s) => s.prop === i)) return [];
      const at = laneAt(world.roads, p.x, p.z);
      return at && on(at.lane) ? [{ p, i, h, at, m: near.s }] : [];
    });
    const called = out.filter((s) => on(s.lane)).map((s) => trackNear(track, s.x, s.z).s).sort((a, b) => a - b);
    called.forEach((from, k) => {
      const gap = k + 1 < called.length ? called[k + 1]! - from : called[0]! + track.length - from;
      const n = Math.ceil(gap / STREETCAR_GAP);
      for (let j = 1; j < n; j++) {
        const off = (m: number) => Math.abs((((m - from - (gap * j) / n) % track.length) + track.length * 1.5) % track.length - track.length / 2);
        const best = posts.reduce<(typeof posts)[number] | null>((b, q) => (b && off(b.m) <= off(q.m) ? b : q), null);
        if (!best || off(best.m) > gap / n / 2 || out.some((s) => s.prop === best.i)) continue;
        out.push({ prop: best.i, x: best.p.x, y: best.p.y, z: best.p.z, rot: best.p.rot, side: -1, line: 1 + (best.h % 5), ...best.at });
      }
    });
  }
  return out;
}

// Signs on lamp posts stay put across games. The streetcar calls this before
// and after adding its own poles, so always append those stops separately.
const lampStops = new WeakMap<StaticWorld, BusStop[]>();

export function busStops(world: StaticWorld): BusStop[] {
  let lamps = lampStops.get(world);
  if (!lamps) lampStops.set(world, (lamps = stopsAtLamps(world)));
  const out = lamps.map((s) => ({ ...s }));
  ownStops(world).forEach((s) => out.push({ ...s, side: -1, line: 1 + (hashInts(world.layout.seed, 0xb05, s.prop) >>> 0) % 5, streetcarOnly: true }));
  return out;
}

export interface StreetcarStop {
  /** Its number among the bus stops, and how far (m) along the track its sign stands. */
  stop: number;
  s: number;
}

/** The stops a streetcar calls at on each track, in the order it comes to them; null on a plan without a line. */
export function streetcarStops(world: StaticWorld, stops: readonly BusStop[]): readonly [StreetcarStop[], StreetcarStop[]] | null {
  const line = streetcarLine(world.roads);
  if (!line) return null;
  const [a, b] = line.map((track) => {
    const along = new Set(track.pieces.flatMap((p) => (p.lane ? [`${p.lane.from},${p.lane.to}`] : [])));
    return stops.flatMap((p, stop) => (along.has(`${p.lane.from},${p.lane.to}`) ? [{ stop, s: trackNear(track, p.x, p.z).s }] : [])).sort((x, y) => x.s - y.s);
  });
  return [a!, b!];
}
