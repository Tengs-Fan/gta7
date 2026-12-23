// The city's bus stops: a sign on a lamp post every so often (render/busStops.ts draws it), beside which people wait
// (sim/streetLife.ts). They come from the layout alone and add nothing solid to it.

import { hashInts, type Prop } from './layout';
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
}

/** No nearer each other than this (m). */
const APART = 130;

export function busStops(world: StaticWorld): BusStop[] {
  const { layout } = world;
  const lamps: Array<{ p: Prop; i: number; h: number }> = [];
  layout.props.forEach((p, i) => {
    if (p.kind !== 'lamp' || !layout.blocks.some((b) => b.district !== 'park' && p.x > b.rect.minX && p.x < b.rect.maxX && p.z > b.rect.minZ && p.z < b.rect.maxZ)) return;
    // (A few face a lane that is closed or a square.)
    if (![2, 4].every((d) => [-3, 0, 3].every((a) => world.isOnRoad(p.x + Math.sin(p.rot) * d + Math.cos(p.rot) * a, p.z + Math.cos(p.rot) * d - Math.sin(p.rot) * a)))) return;
    lamps.push({ p, i, h: hashInts(layout.seed, 0xb05, i) >>> 0 });
  });
  lamps.sort((a, b) => a.h - b.h || a.i - b.i);
  const out: BusStop[] = [];
  for (const { p, i, h } of lamps) {
    if (out.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < APART)) continue;
    // (Facing the road, the near side's traffic comes from the left: the queue stands beyond the sign, off to the right.)
    out.push({ prop: i, x: p.x, y: p.y, z: p.z, rot: p.rot, side: -1, line: 1 + (h % 5) });
  }
  return out;
}
