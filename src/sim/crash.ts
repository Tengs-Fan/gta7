// What a blow does to a car's metal: how deep it dents, and the front wheel it bends. Both follow from the dents alone, which
// the network carries, so the server, a client's prediction and the renderer agree on them.

import { clamp, smoothstep } from '../core/math';
import type { Vehicle } from './entities';

/** How deep (m) a blow that changes a car's speed by `dv` m/s pushes its skin in: a knock at walking pace leaves a mark, one at 60 km/h crumples the corner. */
export function dentDepth(dv: number, durability: number): number {
  return Math.min(0.4, 0.019 * Math.max(0, dv - 1) * durability);
}

/** Front corners dented deeper than this (m) bend their wheel, fully from BENT_FULL. */
const BENT_FROM = 0.17;
const BENT_FULL = 0.36;

/** How far a front wheel of `v` is bent, 0..1, positive for its left one (they work against each other). */
export function wheelBend(v: Vehicle): number {
  let bend = 0;
  for (const d of v.dents) {
    if (d.lz < v.halfL * 0.3) continue;
    bend += Math.sign(d.lx) * smoothstep(0.3, 0.7, Math.abs(d.lx) / v.halfW) * smoothstep(BENT_FROM, BENT_FULL, d.depth);
  }
  return clamp(bend, -1, 1);
}
