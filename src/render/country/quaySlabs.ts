// Pavement tops and exposed kerbs follow the surveyed coastline point for point.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import type { GeoBuilder } from '../geo';

const TILE = { kind: 'world', scale: 4 } as const;

export function slab(g: GeoBuilder, outline: ArrayLike<number>, y: number, hole?: ArrayLike<number>): void {
  const points = (p: ArrayLike<number>) => Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[2 * i], p[2 * i + 1]));
  const outer = points(outline), holes = hole ? [points(hole)] : [];
  const all = hole ? [...outer, ...holes[0]!] : outer;
  // Clockwise from above. Earcut emits the opposite winding in the x,z plane.
  for (const ids of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const a = all[ids[0]!]!, b = all[ids[2]!]!, c = all[ids[1]!]!;
    g.tri(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y, [a.x / 4, -a.y / 4, b.x / 4, -b.y / 4, c.x / 4, -c.y / 4]);
  }
}

export function wall(g: GeoBuilder, p: ArrayLike<number>, y: number, inside = false, closed = true): void {
  let s = 0;
  for (let i = 0; i < p.length - (closed ? 0 : 2); i += 2) {
    const k = inside ? i : p.length - 2 - i;
    const j = (k + (inside ? 2 : -2) + p.length) % p.length;
    g.wall(p[k]!, p[k + 1]!, p[j]!, p[j + 1]!, y, CURB_H, TILE, undefined, s);
    s += Math.hypot(p[k]! - p[j]!, p[k + 1]! - p[j + 1]!);
  }
}
