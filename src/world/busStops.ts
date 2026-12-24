// The city's bus stops: a sign on a lamp post every so often (render/busStops.ts draws it), beside which people wait
// (sim/streetLife.ts). They come from the layout alone and add nothing solid to it.

import { hashInts, type Prop } from './layout';
import { throughAvenues } from '../sim/driver';
import { laneAlong, laneHeading, laneRight, type Lane, type RoadNetwork } from './roads';
import type { StaticWorld } from './staticWorld';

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
}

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

export function busStops(world: StaticWorld): BusStop[] {
  const { layout } = world;
  const lamps: Array<{ p: Prop; i: number; h: number }> = [];
  layout.props.forEach((p, i) => {
    if (p.kind !== 'lamp') return;
    const on = layout.shape ? layout.cells[layout.shape.cellAt(p.x, p.z)] : layout.blocks.find((b) => p.x > b.rect.minX && p.x < b.rect.maxX && p.z > b.rect.minZ && p.z < b.rect.maxZ);
    if (!on || on.district === 'park') return;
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
  return out;
}
